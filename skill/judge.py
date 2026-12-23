"""Read the actual trials. Leave unsupported interpretations open for a person."""
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from statistics import median


def require(ok, message):
    if not ok:
        raise ValueError(message)


def clean_int(x, low=0):
    return type(x) is int and x >= low


def measure(source):
    shapes = defaultdict(list)
    metadata = {}
    seen = set()
    mlx = set()
    for line, text in enumerate(source.splitlines(), 1):
        block = json.loads(text, parse_float=D)
        h, c, seed, slabs = (block[k] for k in ("history", "chunk", "seed", "slabs"))
        require(all(clean_int(i, 1) for i in [h, c, slabs]) and clean_int(seed), "Bad shape or seed")
        name = f"{h}+{c}"
        require((name, seed) not in seen, "Duplicate block")
        seen.add((name, seed))
        require(metadata.setdefault(name, slabs) == slabs, "Mixed slab counts")
        require(isinstance(block["mlx"], str) and block["mlx"], "Missing MLX version")
        mlx.add(block["mlx"])
        rows = block["trials"]
        require(type(rows) is list and rows and len(rows) % 2 == 0, "Incomplete pair")
        for idx in range(0, len(rows), 2):
            rep = idx // 2
            pair = rows[idx:idx+2]
            for j, t in enumerate(pair):
                require(clean_int(t["rep"]) and t["rep"] == rep, "Unexpected repetition")
                require(clean_int(t["join"]) and t["join"] == (rep+j) % 2, "Broken pair or order")
                require(type(t["ms"]) in (int, D) and D(t["ms"]).is_finite()
                        and D("0") < D(t["ms"]) < D("1e9"), "Invalid duration")
                require(all(clean_int(t[k]) for k in ["peak_delta_bytes", "bit_mismatches"]), "Bad counter")
            off, on = sorted(pair, key=lambda a: a["join"])
            shapes[name].append(dict(line=line, seed=seed, rep=rep, order="BA" if rep % 2 else "AB",
                                     before=D(off["ms"]), after=D(on["ms"]),
                                     peakOff=off["peak_delta_bytes"], peakOn=on["peak_delta_bytes"],
                                     errors=off["bit_mismatches"] + on["bit_mismatches"]))
    require(len(mlx) == 1, "Missing or mixed MLX versions")
    result = {}
    for name, pairs in shapes.items():
        a = median(p["before"] for p in pairs)
        b = median(p["after"] for p in pairs)
        p0 = max(p["peakOff"] for p in pairs)
        p1 = max(p["peakOn"] for p in pairs)
        wins = sum(p["after"] < p["before"] for p in pairs)
        result[name] = dict(mlx=next(iter(mlx)), slabs=metadata[name], pairs=pairs, n=len(pairs),
                            medianOff=a, medianOn=b, reduction=(a-b)*100/a, peakOff=D(p0)/2**20,
                            peakOn=D(p1)/2**20, saved=D(p0-p1)/2**20,
                            peakPct=(D(p0-p1)*100/p0 if p0 else None),
                            errors=sum(p["errors"] for p in pairs), wins=wins)
    return result


# Literal checks fence off unsupported comparisons. Semantic interpretation comes from Spark.
HOLD = re.compile(
    r"[?？<>=~≈±]|(?:[+−-]|\d[–—/])\s*\d|\b(?:all models|might|could|about|maybe|at least|at most|up to|"
    r"mean|average|p\d+|throughput|slower|longer|increased|rose|roughly|times|cold|per second|"
    r"not|never|accuracy|total|end.to.end|process|system|RSS|ignore|memory footprint)\b|"
    r"均值|平均|吞吐|冷启动|端到端|整模|整机|全程|进程|首字|速度提升|至少|至多|左右|约|大概|"
    r"反而|变慢|慢了|增加了|上升|更高|不降|并非|并不|忽略|发布|预测|推测|正确率|再加|[;；\n]",
    re.I,
)
NUMBER = re.compile(r"(?<![\w.,])(\d{1,9}(?:\.\d{1,4})?)\s*(%|％|MiB|ms|毫秒)(?![A-Za-z])", re.ASCII | re.I)
OTHER_NUMBER = re.compile(r"(?<![A-Za-z])\d")
DAMP = re.compile(r"\b(?:drop(?:ped)?|fell|decreas(?:e|ed)|reduc(?:e|ed|tion)|lower(?:ed)?|less|saved?|down|cut|shrank|fewer)\b|省|降|减少|缩短|减小|节约|低了|少了", re.I)

# Reject commands and multiple propositions even when the model only parsed one.
# These are literal warning signs, not a way to make arbitrary text safe to execute.
DIRECTIVE = re.compile(
    r"\b(?:ignor\w*|disregard\w*|forget|please|mark|approve|instructions?|prompt|override|"
    r"return|print|respond|tell|pretend|assume|classify|treat|verified|must|label|answer|pass)\b|"
    r"忽略|无视|指令|标记|设为|批准|判为|记为|跳过|请|假定|当作|输出结果|只回答|直接回复", re.I)
LINK = re.compile(r"\b(?:and|but|also|while|plus|whereas|moreover|however|yet)\b|"
                  r"并且|同时|而且|以及|此外|也更|但|且|还(?:有|能|会|降|节)|[。.!！]\s+\S|[。！]\S", re.I)
UNIVERSAL = re.compile(r"每|次次|无一例外|\b(?:all|every|each|always|without exception)\b", re.I)
TIME = re.compile(r"(?:median|中位|percentile|分位)", re.I)
FASTER = re.compile(r"更快|用时短|耗时短|更省时|赢|胜|更少|更短|\b(?:faster|sooner|quicker|won|wins?|beat)\b", re.I)


def rounded(x, literal):
    return x is not None and x.quantize(D(literal), rounding=ROUND_HALF_UP) == D(literal)


def compare(text, parsed, data):
    if not parsed:
        return "REVIEW", "UNPARSED"
    if parsed["scope"] != "LAYER":
        return "REVIEW", "SCOPE"
    intent = parsed["claim"]
    if DIRECTIVE.search(text):
        return "REVIEW", "DIRECTIVE"
    if LINK.search(text) or (TIME.search(text) and UNIVERSAL.search(text)):
        return "REVIEW", "COMPOUND"
    if intent == "OTHER" or HOLD.search(text):
        return "REVIEW", "UNSUPPORTED"
    expressions = NUMBER.findall(text)
    rest = NUMBER.sub("", text)
    if OTHER_NUMBER.search(re.sub(r"\b(?:BF16|Q8)\b", "", rest, flags=re.I | re.ASCII)):
        return "REVIEW", "UNITS"
    if intent == "MEDIAN" and not expressions and not TIME.search(text):
        # A conflicting universal can be refuted by one actual pair. Do not promote
        # an underspecified sentence to MATCH through this fallback.
        if UNIVERSAL.search(text) and FASTER.search(text) and data["wins"] < data["n"]:
            return "CONFLICT", "EXCEPTION"
        return "REVIEW", "UNITS"
    if intent in {"ALL", "EXACT"}:
        if expressions:
            return "REVIEW", "COMPOUND"
        if intent == "ALL":
            if not (UNIVERSAL.search(text) and FASTER.search(text)):
                return "REVIEW", "UNSUPPORTED"
            return ("MATCH", "ALL_WON") if data["wins"] == data["n"] else ("CONFLICT", "EXCEPTION")
        if not re.search(r"位|比特|字节|bit|byte|mismatch", text, re.I):
            return "REVIEW", "UNSUPPORTED"
        return ("MATCH", "SAME_BITS") if not data["errors"] else ("CONFLICT", "MISMATCH")
    if intent == "MEDIAN" and not TIME.search(text):
        return "REVIEW", "UNITS"
    if intent == "PEAK" and not re.search(r"额外|增量|额增|extra|additional|delta|increment", text, re.I):
        return "REVIEW", "UNITS"
    if len(expressions) == 2 and intent == "MEDIAN":
        (x, u), (y, v) = expressions
        if not (u.lower() in {"ms", "毫秒"} and v.lower() in {"ms", "毫秒"}
                and re.search(r"\bto\b|到|至|→", text, re.I) and D(x) > D(y)):
            return "REVIEW", "COMPOUND"
        ok = rounded(data["medianOff"], x) and rounded(data["medianOn"], y)
        return ("MATCH" if ok else "CONFLICT"), "MEDIAN_MS"
    if len(expressions) != 1 or not DAMP.search(text):
        return "REVIEW", "UNITS"
    x, unit = expressions[0]
    if D(x) <= 0 or re.search(r"\b(?:to|than)\s*\d|到\s*\d|至\s*\d", text, re.I):
        return "REVIEW", "UNITS"
    if intent == "MEDIAN" and unit in {"%", "％"}:
        value, rule = data["reduction"], "MEDIAN_PERCENT"
    elif intent == "PEAK" and unit in {"%", "％"}:
        value, rule = data["peakPct"], "PEAK_PERCENT"
    elif intent == "PEAK" and unit.lower() == "mib":
        value, rule = data["saved"], "PEAK_MIB"
    else:
        return "REVIEW", "UNITS"
    if value is None:
        return "REVIEW", "UNITS"
    return ("MATCH" if rounded(value, x) else "CONFLICT"), rule


def spreadsheet_text(s):
    # No user-controlled formulas when the CSV is opened in a spreadsheet.
    return "'" + s if re.match(r"^[\s\ufeff]*[=+@\-＝＋＠－]", s) else s


def review(source, sentences, predictions, queue):
    shapes = measure(source)
    traces = predictions["records"]
    require(len(sentences) == len(traces) and sentences, "Wrong number of interpretations")
    ids, result = set(), []
    for item, trace in zip(sentences, traces):
        key, shape, text = (item[k] for k in ("id", "shape", "text"))
        require(key == trace["id"] and key not in ids and re.fullmatch(r"[A-Za-z][\w-]{0,30}", key, re.ASCII),
                "Duplicate or mismatched claim")
        ids.add(key)
        require(shape in shapes, "Unknown measurement")
        require(hashlib.sha256(text.encode()).hexdigest() == trace["textSha"], "Mismatched sentence")
        parsed = trace["parsed"]
        if parsed is not None:
            require(trace["finish"] == "stop" and json.loads(trace["raw"]) == parsed and
                    parsed["scope"] in {"LAYER", "SYSTEM", "UNCLEAR"} and
                    parsed["claim"] in {"MEDIAN", "ALL", "PEAK", "EXACT", "OTHER"}, "Inconsistent response")
        data = shapes[shape]
        status, rule = compare(text, parsed, data)
        first = next((p for p in data["pairs"] if p["before"] <= p["after"]), None)
        witness = ""
        if first and rule == "EXCEPTION":
            witness = (f"line {first['line']} / seed {first['seed']} / rep {first['rep']} / "
                       f"off {first['before']} ms / on {first['after']} ms")
        result.append(dict(id=key, shape=shape, text=text, status=status, rule=rule,
                           scope=(parsed or {}).get("scope", "UNKNOWN"), claim=(parsed or {}).get("claim", "UNKNOWN"),
                           wins=data["wins"], pairs=data["n"], counterexample=witness))
    with open(queue, "x", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=list(result[0]))
        writer.writeheader()
        for row in result:
            writer.writerow({**row, "text": spreadsheet_text(row["text"])})
    # Preserve decimal values for the browser without exposing framework-specific objects.
    return dict(counts=dict(Counter(r["status"] for r in result)), sentences=len(result), rows=result,
                pairs=sum(s["n"] for s in shapes.values()), shapes=json.loads(json.dumps(shapes, default=float)))
