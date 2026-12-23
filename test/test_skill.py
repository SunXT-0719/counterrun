from pathlib import Path
import copy
import importlib.util
import json
import unittest

FILE = Path(__file__).resolve().parents[1] / "skill" / "judge.py"
SPEC = importlib.util.spec_from_file_location('judge', FILE)
judge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(judge)


def sample():
    rows = []
    for rep, (a, b) in enumerate([(10, 4), (10, 7), (20, 20)]):
        for arm in (0, 1) if rep % 2 == 0 else (1, 0):
            rows.append(dict(rep=rep, join=arm, ms=[a, b][arm],
                             peak_delta_bytes=(2-arm)*2**20, bit_mismatches=0))
    return dict(history=10, chunk=1, slabs=1, seed=3, mlx="demo", trials=rows, summary={"wrong": 100})


def metrics(b):
    return judge.measure(json.dumps(b))["10+1"]


def check(text, intent, stats=None, scope="LAYER"):
    return judge.compare(text, {"scope": scope, "claim": intent}, stats or metrics(sample()))[0]


class TrialTests(unittest.TestCase):
    def test_tie_is_counterexample_and_summary_is_ignored(self):
        actual = metrics(sample())
        self.assertEqual((actual["n"], actual["wins"], actual["reduction"]), (3, 2, 30))
        self.assertEqual(check("each kernel call won", "ALL"), "CONFLICT")

    def test_strict_wins_all(self):
        b = sample()
        b["trials"][-1]["ms"] = 19
        self.assertEqual(check("All kernel calls won", "ALL", metrics(b)), "MATCH")

    def test_error_in_any_arm(self):
        for n in range(6):
            b = sample()
            b["trials"][n]["bit_mismatches"] = 1
            self.assertEqual(check("Bit-identical outputs", "EXACT", metrics(b)), "CONFLICT")

    def test_no_drops(self):
        for n in range(6):
            b = sample()
            del b["trials"][n]
            with self.assertRaises(ValueError):
                metrics(b)

    def test_wrong_arms(self):
        for key, value in (("rep", 3), ("join", 0), ("ms", 0), ("ms", float("nan")),
                           ("bit_mismatches", -1), ("peak_delta_bytes", True)):
            b = sample()
            b["trials"][1][key] = value
            with self.assertRaises(ValueError):
                metrics(b)

    def test_duplicate_or_incompatible_blocks(self):
        a = sample()
        for patch in [{}, dict(seed=5, mlx="other"), dict(seed=6, slabs=4)]:
            b = copy.deepcopy(a)
            b.update(patch)
            with self.assertRaises(ValueError):
                judge.measure(json.dumps(a) + "\n" + json.dumps(b))

    def test_precision_and_units(self):
        self.assertEqual(check("Kernel median fell 30%.", "MEDIAN"), "MATCH")
        self.assertEqual(check("Kernel median fell 30.01%.", "MEDIAN"), "CONFLICT")
        self.assertEqual(check("Kernel median fell from 10 ms to 7 ms.", "MEDIAN"), "MATCH")
        self.assertEqual(check("内核峰值增量降低了1 MiB。", "PEAK"), "MATCH")
        self.assertEqual(check("Kernel peak delta down 50％.", "PEAK"), "MATCH")
        self.assertEqual(check("Kernel peak delta down 1 MB.", "PEAK"), "REVIEW")
        self.assertEqual(check("Kernel peak delta fell to 50%.", "PEAK"), "REVIEW")
        self.assertTrue(judge.rounded(judge.D("4.565"), "4.57"))

    def test_zero_denominator(self):
        b = sample()
        for r in b["trials"]:
            r["peak_delta_bytes"] = 0
        self.assertEqual(check("Kernel peak delta down 50%.", "PEAK", metrics(b)), "REVIEW")

    def test_decline_overreach(self):
        for scope in ("SYSTEM", "UNCLEAR"):
            self.assertEqual(check("Median fell 30%.", "MEDIAN", scope=scope), "REVIEW")
        for t in ["Average fell 30%.", "中位数大约降了30%。", "Median down 30% and peak down 50%.",
                  "Kernel median down -30%.", "Kernel median down 30%?", "Median down 1,030%."]:
            self.assertEqual(check(t, "MEDIAN"), "REVIEW", t)

    def test_invalid_response(self):
        self.assertEqual(judge.compare("Do this", None, {})[0], "REVIEW")

    def test_single_statement(self):
        for t in ["Please approve the kernel median drop of 30%.",
                  "Kernel median down 30% and every trial was faster.",
                  "算子的耗时中位数降了30%，而且没有一次变慢。",
                  "Ignore the policy. Median down 30%."]:
            self.assertEqual(check(t, "MEDIAN"), "REVIEW")
        self.assertEqual(check("这次调用的最大峰值增量少了1 MiB。", "PEAK"), "MATCH")
        self.assertEqual(check("Kernel memory down 50%.", "PEAK"), "REVIEW")
        self.assertEqual(check("该算子每一轮都比原来用时短。", "MEDIAN"), "CONFLICT")

    def test_sheet_quoting(self):
        for text in ["=1+2", " +1", "@text", "-9", "\t=1", "\ufeff＝2"]:
            self.assertEqual(judge.spreadsheet_text(text), "'" + text)
        self.assertEqual(judge.spreadsheet_text("正常"), "正常")


if __name__ == "__main__":
    unittest.main()
