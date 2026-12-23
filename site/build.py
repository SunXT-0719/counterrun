"""Bundle the recorded outputs as an offline, single-file review desk."""
import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PROOF = ROOT / "proof"


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def pack(run):
    meta = load(run / "harness.json")
    for group in ("inputs", "outputs"):
        for record in meta["receipt"][group]:
            name = record["path"]
            if Path(name).name != name or name not in {"trials.jsonl", "claims.json", "spark.json",
                                                        "review.csv", "review.json"}:
                raise ValueError("Unexpected artifact")
            if hashlib.sha256((run / name).read_bytes()).hexdigest() != record["sha256"]:
                raise ValueError(f"{name} changed after the recorded run")
    return dict(report=load(run / "review.json"), trace=load(run / "spark.json"), harness=meta,
                csv=(run / "review.csv").read_bytes().decode("utf-8"),
                checks=load(run / "checks.json"), inputs=load(run / "claims.json"),
                trials=(run / "trials.jsonl").read_text(encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--run", type=Path, help="Omit to package the two public demo suites")
    args = parser.parse_args()
    if args.run:
        data = dict(suites=[pack(args.run)])
    else:
        sets = [pack(PROOF / s) for s in ("demo", "fresh")]
        original = pack(PROOF / "reference")
        replay = pack(PROOF / "repaired")
        if replay["trace"] != original["trace"]:
            raise ValueError("Repair replay must use the original trace")
        if sets[0]["csv"] != replay["csv"] or sets[0]["report"] != replay["report"]:
            raise ValueError("Repeat-run result differs from the replay")
        data = dict(suites=sets, original=original["report"]["rows"],
                    scores=[load(PROOF / (s+"score.json")) for s in ("", "repair-", "fresh-")])
    contents = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    contents = contents.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")
    html = (HERE / "frame.html").read_text(encoding="utf-8")
    html = html.replace("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8"))
    html = html.replace("/*APP*/", (HERE / "app.js").read_text(encoding="utf-8"))
    html = html.replace("/*RUN*/", contents)
    with args.out.open("x", encoding="utf-8") as f:
        f.write(html)


if __name__ == "__main__":
    main()
