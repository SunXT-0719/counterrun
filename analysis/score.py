"""Run after the review is complete. Expected answers never enter the application pipeline."""
import json
import re
import sys
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skill"))
from judge import NUMBER, measure, rounded, compare  # noqa: E402

LABELS = ["MATCH", "CONFLICT", "REVIEW"]


def numbers(text, stats):
    """Match printed quantities regardless of what the writer says those numbers mean."""
    values = NUMBER.findall(text)
    if not values:
        return "REVIEW"
    for x, u in values:
        choices = {"%": ["reduction", "peakPct"], "％": ["reduction", "peakPct"],
                   "mib": ["saved"], "ms": ["medianOff", "medianOn"], "毫秒": ["medianOff", "medianOn"]}
        if not any(rounded(stats[m], x) for m in choices[u.lower()]):
            return "CONFLICT"
    return "MATCH"


def keyword(text):
    """Bilingual places, actions and quantifiers. Uses the identical downstream rules."""
    def hit(expr):
        return re.search(expr, text, re.I)
    if hit(r"端到端|系统|整机|整模|模型|服务|进程|system|end.to.end|process|machine|model|server"):
        scope = "SYSTEM"
    elif hit(r"算子|单层|本层|内核|这一层|调用|operator|attention|kernel|layer|call\b"):
        scope = "LAYER"
    else:
        scope = "UNCLEAR"
    if hit(r"逐位|逐比特|位级|bitwise|bit.identical|mismatch|bit.for.bit"):
        claim = "EXACT"
    elif hit(r"每|次次|无一例外|all\b.*(?:runs|pairs)|every|always|each|without exception"):
        claim = "ALL"
    elif hit(r"峰值|高水位|peak|high.water"):
        claim = "PEAK"
    elif hit(r"中位|median|50th percentile"):
        claim = "MEDIAN"
    else:
        claim = "OTHER"
    return dict(scope=scope, claim=claim)


def score(run):
    def load(f):
        return json.loads(f.read_text(encoding="utf-8"))
    data = load(run / "review.json")
    trace = load(run / "spark.json")
    source = (run / "trials.jsonl").read_bytes()
    sentences = load(run / "claims.json")
    if source != (ROOT / "cases/trials.jsonl").read_bytes():
        raise ValueError("This scoring rubric is for the frozen reference set only")
    if sentences == load(ROOT / "cases/claims.json"):
        gold = load(ROOT / "analysis/expected.json")
    elif sentences == load(ROOT / "cases/fresh.json"):
        gold = load(ROOT / "analysis/fresh-expected.json")
    else:
        raise ValueError("These sentences do not belong to an evaluation set")
    measurements = measure(source.decode("utf8"))
    rows = data["rows"]
    if [r["id"] for r in rows] != list(gold):
        raise ValueError("Wrong set or order")
    answers = {}
    for r in rows:
        key, text, stats = r["id"], r["text"], measurements[r["shape"]]
        answers[key] = dict(gold=gold[key]["verdict"], numbers=numbers(text, stats),
                            keywords=compare(text, keyword(text), stats)[0], spark=r["status"])
    metrics = {}
    for name in ["numbers", "keywords", "spark"]:
        table = [[0 for _ in LABELS] for _ in LABELS]
        for a in answers.values():
            table[LABELS.index(a["gold"])][LABELS.index(a[name])] += 1
        metrics[name] = dict(correct=sum(table[i][i] for i in range(len(LABELS))),
                             unsafe=table[1][0]+table[2][0], deferred=sum(row[2] for row in table), matrix=table,
                             errors=[k for k, a in answers.items() if a[name] != a["gold"]])
    fields = {k: sum(gold[r["id"]][k] == r[k] for r in rows) for k in ["scope", "claim"]}
    times = [r["ms"] for r in trace["records"]]
    return dict(n=len(rows), labels=LABELS, metrics=metrics, answers=answers, fieldAgreement=fields,
                medianRequestMs=median(times), requestTotalMs=round(sum(times), 1))


if __name__ == "__main__":
    print(json.dumps(score(Path(sys.argv[1])), indent=2, ensure_ascii=False))
