"""Quick independent checks with the Python standard library. No ML dependencies."""
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile


root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('readback', root / 'analysis' / 'verify.py')
readback = importlib.util.module_from_spec(spec)
spec.loader.exec_module(readback)


def check(test, why):
    if not test:
        raise ValueError(why)


def main():
    for run in ("reference", "repaired", "demo", "fresh"):
        path = root / "proof" / run
        audit = json.loads((path / "harness.json").read_text())
        for record in audit["receipt"]["inputs"] + audit["receipt"]["outputs"]:
            name = record["path"]
            check(name in {"trials.jsonl", "claims.json", "spark.json", "review.csv", "review.json"}, "Name")
            check(hashlib.sha256((path / name).read_bytes()).hexdigest() == record["sha256"], name)
        check((path / "trials.jsonl").read_bytes() == (root / "cases/trials.jsonl").read_bytes(), "Trials")
        summary = readback.verify(path)
        check(summary == json.loads((path / "checks.json").read_text())["checks"], "Recorded checks")
        print(run, summary)
    for run, score in (("fresh", "fresh-score"), ("repaired", "repair-score"), ("demo", "demo-score")):
        result = subprocess.check_output([sys.executable, "-I", root / "analysis/score.py", root / "proof" / run])
        check(json.loads(result) == json.loads((root / "proof" / (score + ".json")).read_text()), "Scoring")
    with tempfile.TemporaryDirectory() as work:
        out = Path(work) / "index.html"
        subprocess.run([sys.executable, "-I", root / "site/build.py", "--out", out], check=True)
        check(out.read_bytes() == (root / "docs/index.html").read_bytes(), "HTML changed")
    print("All recorded results read back. The two live v2 scores, replay score and review desk reproduce.")


if __name__ == "__main__":
    main()
