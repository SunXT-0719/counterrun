"""Independent read-back of the CSV, the trial pairs and all quantities in the review."""
import csv
import json
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path


def check(ok, why):
    if not ok:
        raise ValueError(why)


def middle(values):
    seq = sorted(values)
    return (seq[(len(seq)-1)//2] + seq[len(seq)//2]) / 2


def verify(root):
    def load(name):
        return json.loads((root / name).read_text(encoding="utf-8"))

    claims, trace = load("claims.json"), load("spark.json")["records"]
    report = load("review.json")
    with (root / "review.csv").open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    check(len(rows) == len(claims) == len(trace) == len(report["rows"]) == report["sentences"], "Row count")
    dataset = defaultdict(dict)
    for line, text in enumerate((root / "trials.jsonl").read_text(encoding="utf-8").splitlines(), 1):
        block = json.loads(text)
        group = dataset[str(block["history"]) + "+" + str(block["chunk"])]
        for t in block["trials"]:
            key = block["seed"], t["rep"], t["join"]
            check(key not in group, "Repeated arm")
            group[key] = line, t
    check(dataset.keys() == report["shapes"].keys(), "Shape set")
    pairs, misses = 0, 0
    for name, group in dataset.items():
        stats = report["shapes"][name]
        seen = set()
        for pair in stats["pairs"]:
            key = pair["seed"], pair["rep"]
            check(key not in seen, "Repeated pair")
            seen.add(key)
            for arm, duration, peak in [(0, "before", "peakOff"), (1, "after", "peakOn")]:
                line, original = group[(*key, arm)]
                check(pair["line"] == line and pair[duration] == original["ms"]
                      and pair[peak] == original["peak_delta_bytes"], "Incorrect backreference")
            check(pair["errors"] == sum(group[(*key, i)][1]["bit_mismatches"] for i in [0, 1]), "Bit count")
        check(2*len(seen) == len(group) and len(seen) == stats["n"], "Lost trials")
        wins = sum(group[(*k, 0)][1]["ms"] > group[(*k, 1)][1]["ms"] for k in seen)
        check(stats["wins"] == wins, "Win count")
        check(stats["errors"] == sum(t["bit_mismatches"] for _, t in group.values()), "Errors")
        pairs += len(seen)
        misses += len(seen)-wins
        times = [middle(group[(*k, arm)][1]["ms"] for k in seen) for arm in [0, 1]]
        peaks = [max(group[(*k, arm)][1]["peak_delta_bytes"] for k in seen)/1048576 for arm in [0, 1]]
        for k, v in zip(["medianOff", "medianOn", "peakOff", "peakOn", "reduction", "saved"],
                        times + peaks + [100*(1-times[1]/times[0]), peaks[0]-peaks[1]]):
            check(math.isclose(stats[k], v, rel_tol=1e-10, abs_tol=1e-9), k)
        if peaks[0]:
            check(math.isclose(stats["peakPct"], 100*(1-peaks[1]/peaks[0]), abs_tol=1e-9), "Peak %")
        else:
            check(stats["peakPct"] is None, "Undefined peak %")
    check(report["pairs"] == pairs, "Pair total")
    for csvrow, sentence, interpretation, row in zip(rows, claims, trace, report["rows"]):
        check(sentence["id"] == interpretation["id"] == row["id"], "Crossed order")
        check(all(row[k] == v for k, v in sentence.items()), "Changed sentence")
        for k, v in row.items():
            value = str(v)
            if k == "text" and value.replace("\ufeff", "").lstrip().startswith(tuple("=+@-＝＋＠－")):
                value = "'" + value
            check(csvrow[k] == value, f"CSV field {k} in {row['id']}")
        check(row["status"] in {"MATCH", "CONFLICT", "REVIEW"}, "Unknown label")
        for k, v in (interpretation["parsed"] or {}).items():
            check(row[k] == v, "Changed model interpretation")
        measured = report["shapes"][row["shape"]]
        check((row["pairs"], row["wins"]) == (measured["n"], measured["wins"]), "Wrong denominator")
        if row["rule"] in {"ALL_WON", "EXCEPTION"}:
            check((row["status"] == "MATCH") == (row["wins"] == row["pairs"]), "Quantifier error")
        if "counterexample" in row:
            if row["rule"] == "EXCEPTION":
                p = next(p for p in measured["pairs"] if p["before"] <= p["after"])
                prefix = f"line {p['line']} / seed {p['seed']} / rep {p['rep']} / "
                check(row["counterexample"].startswith(prefix), "First exception")
            else:
                check(not row["counterexample"], "Spurious counterexample")
    check(report["counts"] == Counter(row["status"] for row in rows), "Disposition totals")
    return dict(rows=len(rows), shapes=len(dataset), pairs=pairs, observations=2*pairs,
                nonWins=misses, csv="verified", quantities="verified")


if __name__ == "__main__":
    print(json.dumps(verify(Path(sys.argv[1]))))
