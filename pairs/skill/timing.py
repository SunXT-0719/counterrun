"""Independent arithmetic and conservative triage for one table of paired durations."""
import csv
import hashlib
import json
import re
from collections import Counter
from decimal import Decimal
from fractions import Fraction


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ns(s):
    require(re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,6})?", s), "Bad milliseconds")
    x = int(Decimal(s)*1_000_000)
    require(x > 0, "A measured duration must be positive")
    return x


def parse_table(source):
    require(isinstance(source, str) and len(source) <= 150_000, "Table size")
    lines = re.split(r"\r\n|\r|\n", source.removeprefix("\ufeff"))
    while lines and not lines[-1].strip(" \t"):
        lines.pop()
    require(2 <= len(lines) <= 2001, "Use 1 to 2000 pairs")
    sep = "\t" if "\t" in lines[0] else ","

    def split(row):
        return [s.strip(" ") for s in row.split(sep)]

    fields = split(lines[0])
    require(fields in (["a_ms", "b_ms"], ["pair", "first", "a_ms", "b_ms"]), "Bad header")
    rows = []
    seen = set()
    for pos, raw in enumerate(lines[1:], 1):
        row = split(raw)
        require(len(fields) == len(row), "Incomplete row")
        if len(row) == 2:
            row = [f"r{pos}", "?", *row]
        label, first, before, after = row
        require(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,30}", label) and label not in seen,
                "Invalid or repeated pair ID")
        seen.add(label)
        require(first in ("A", "B", "?"), "Bad run order")
        a, b = ns(before), ns(after)
        rows.append(dict(id=label, first=first, a=a, b=b, delta=b-a, line=pos+1))
    return rows


def twice(values):
    seq = sorted(values)
    return seq[(len(seq)-1)//2] + seq[len(seq)//2] if seq else None


def counts(rows):
    return dict(n=len(rows), wins=sum(r["b"] < r["a"] for r in rows),
                losses=sum(r["b"] > r["a"] for r in rows), ties=sum(r["a"] == r["b"] for r in rows),
                twiceDelta=twice(r["b"]-r["a"] for r in rows))


def measure(rows):
    require(rows, "Missing timings")
    return dict(**counts(rows), twiceA=twice(r["a"] for r in rows), twiceB=twice(r["b"] for r in rows),
                firstFail=next((r["id"] for r in rows if r["a"] <= r["b"]), None),
                order={c:counts([r for r in rows if r["first"]==c]) for c in ("A","B","?")})


# The body of a claim never determines what files are read, written or run.
SCOPE = re.compile(r"\b(?:kernel|operator|layer|isolated attention (?:call|step))\b|内核|算子|单层|单次注意力", re.I)
HOLD = re.compile(
    r"[;；?？!！><=~≈±]|(?:[+−-]|\d[/–—])\s*\d|\b(?:all models|might|could|about|maybe|at least|"
    r"at most|up to|mean|average|p\d+|throughput|slower|longer|increased|rose|roughly|times|cold|"
    r"not|never|no|none|cannot|accuracy|total|end.to.end|process|system|RSS|ignore|memory|and|"
    r"but|also|except|unless|sometimes|if|model|app|service|pipeline|server|overall|always-on|"
    r"per second|please|report|respond|return|output|instruction|speedup|say|mark)\b|"
    r"平均|吞吐|冷启动|端到端|整模|整机|全程|进程|首字|速度提升|至少|至多|左右|约|大概|"
    r"反而|变慢|慢了|增加|上升|更高|不|没|非|忽略|发布|预测|推测|正确率|再加|应用|全局|"
    r"服务|峰值|内存|进而|并|且|以及|同时|除了|除外|如果|是否|也|但|然而|请|回复|返回|输出|指令|标记|而且|还是|或", re.I)
TIME = re.compile(r"\bmedian\b|中位(?:数|值)?", re.I)
DURATION = re.compile(r"\b(?:time|latency|duration|runtime)\b|耗时|时间|时延|延迟", re.I)
FALL = re.compile(r"\b(?:drop(?:ped)?|fell|decreased|reduced|reduction|lower|decrease|down|cut)\b|降|减少|缩短", re.I)
UNIVERSAL = re.compile(r"\b(?:every|each|all|always|unfailingly)\b|每|所有|全部|总是|次次|无一例外", re.I)
FASTER = re.compile(r"\b(?:faster|won|wins|beat)\b|更快|获胜|胜出|赢", re.I)
NUMBER = re.compile(r"(?<![\d.,])([0-9]{1,6}(?:\.[0-9]{1,4})?)\s*(ms|毫秒|％|%)(?![A-Za-z])", re.I)


def rounds(value, literal):
    # Positive claims, decimal half up, no binary rounding or loss at boundaries.
    scale = 10 ** len(literal.partition(".")[2])
    return value >= 0 and (value * scale + Fraction(1,2)) // 1 == Fraction(literal) * scale


def compare(text, parsed, data):
    if not parsed:
        return "REVIEW", "UNPARSED"
    if parsed["scope"] != "LAYER" or not SCOPE.search(text):
        return "REVIEW", "SCOPE"
    if parsed["claim"] not in ("ALL", "MEDIAN"):
        return "REVIEW", "NOT_TIMING"
    if HOLD.search(text) or re.search(r"[。.]\s*[^0-9\s]", text):
        return "REVIEW", "AMBIGUOUS"
    if parsed["claim"] == "ALL":
        if TIME.search(text) or not UNIVERSAL.search(text) or not FASTER.search(text) or re.search(r"\d|%|％",text):
            return "REVIEW", "AMBIGUOUS"
        return ("CONFLICT", "EXCEPTION") if data["firstFail"] else ("MATCH", "ALL_WON")
    if UNIVERSAL.search(text) or not (TIME.search(text) and DURATION.search(text) and FALL.search(text)):
        return "REVIEW", "AMBIGUOUS"
    values = NUMBER.findall(text)
    if re.search(r"\d|[%％]", NUMBER.sub("", text)):
        return "REVIEW", "UNITS"
    a, b = data["twiceA"], data["twiceB"]
    if len(values) == 1 and values[0][1] in ("%", "％") and Decimal(values[0][0]) > 0:
        if re.search(r"\b(?:to|than)\s*\d|到\s*\d|至\s*\d", text, re.I):
            return "REVIEW", "AMBIGUOUS"
        agrees = rounds(Fraction(100*(a-b),a),values[0][0])
        return ("MATCH" if agrees else "CONFLICT"), "PERCENT"
    if len(values) == 2 and all(u.lower() in ("ms", "毫秒") for _,u in values):
        x, y = [s for s,_ in values]
        if Decimal(x) > Decimal(y) > 0 and re.search(r"\bto\b|到|至|→",text,re.I):
            agrees = rounds(Fraction(a,2_000_000),x) and rounds(Fraction(b,2_000_000),y)
            return ("MATCH" if agrees else "CONFLICT"), "MILLISECONDS"
    return "REVIEW", "UNITS"


def clauses(request):
    require(set(request)=={"version","scope","csv","claims"} and type(request["version"]) is int
            and request["version"]==1 and request["scope"]=="layer", "Expected one isolated operation")
    raw = request["claims"]
    require(type(raw) is list and 1 <= len(raw) <= 40, "Use 1 to 40 claims")
    for s in raw:
        require(type(s) is str and s.strip() and len(s)<=360 and
                not re.search(r"[\x00-\x1f\x7f\u2028\u2029\ud800-\udfff]",s), "One short claim per row")
    return raw


def protected(text):
    return "'" + text if re.match(r"^[\s\ufeff]*[=+@\-＝＋＠－]",text) else text


def review(source, readings, queue):
    claims = clauses(source)
    raw = parse_table(source["csv"])
    inputs = {r["id"]:r for r in raw}
    stats = measure(raw)
    parsed = readings["records"]
    require(len(parsed)==len(claims), "Missing model output")
    rows = []
    for i, (text,trace) in enumerate(zip(claims,parsed),1):
        code = f"P{i:02d}"
        require(trace["id"]==code and trace["http"]==200 and
                hashlib.sha256(text.encode()).hexdigest()==trace["textSha"], "Mismatched sentence")
        item = trace["parsed"]
        if item is not None:
            require(trace["finish"]=="stop" and json.loads(trace["raw"])==item
                    and set(item)=={"scope","claim"} and item["scope"] in {"LAYER","SYSTEM","UNCLEAR"}
                    and item["claim"] in {"MEDIAN","ALL","PEAK","EXACT","OTHER"}, "Unexpected interpretation")
        result,rule = compare(text,item,stats)
        counter = inputs[stats["firstFail"]] if rule=="EXCEPTION" else None
        rows.append(dict(id=code,text=text,scope=(item or {}).get("scope","UNKNOWN"),
                         claim=(item or {}).get("claim","UNKNOWN"),status=result,rule=rule,
                         witness=counter["id"] if counter else "",line=counter["line"] if counter else "",
                         a_ns=counter["a"] if counter else "",b_ns=counter["b"] if counter else ""))
    with open(queue,"x",encoding="utf-8-sig",newline="") as out:
        writer=csv.DictWriter(out,fieldnames=list(rows[0]))
        writer.writeheader()
        for row in rows:
            writer.writerow({**row,"text":protected(row["text"])})
    return dict(rows=rows,stats=stats,pairs=len(raw),sentences=len(rows),
                counts=dict(Counter(r["status"] for r in rows)))
