# Counterrun · 哪一轮没有更快？

**The median fell 14.70%. Did the new path win every time?** In one measured shape, the answer is no. Seed 606, repetition 8 took **113.022792 → 117.185875 ms**. Five other pairs also got slower. A defensible sentence for a reviewer would say “The median fell from 113.15 to 96.52 ms, with 30 wins in 36 pairs.”

[Open the interactive desk](https://sunxt-0719.github.io/counterrun/) · [Save offline](https://raw.githubusercontent.com/SunXT-0719/counterrun/main/docs/index.html) · [Read the CSV](proof/demo/review.csv) · [Reproduce](GETTING_STARTED.md) · [检查步骤](WALKTHROUGH.md)

**[Try your own paired timings](https://sunxt-0719.github.io/counterrun/pairs.html#en) · [导入自己的计时表](https://sunxt-0719.github.io/counterrun/pairs.html)**

Paste two columns from a spreadsheet. In a separate 24-pair experiment the median fell by 7.68%, yet only 9 pairs got faster. Find the first exception, split the results by run order or [run the local Spark check on your own statements](pairs/README.md). The original study and its archived scores are unchanged.

![Review desk with 36 paired runs, including six slower trials](screenshots/05-desk.png)

A maintainer checking a performance PR can read the original sentence, follow a counterexample to its raw line, inspect the model output and export a review decision. The bilingual desk works as one HTML file with no external assets. It replays recorded work. New inference is a separate local command.

## From statement to evidence

1. A writer binds one sentence to one measured shape. The local **Spark-X2.6-1.7B Q4_K_M** model sees only the quoted sentence. Its two jobs are to identify the scope and to tell a change in median time from a win in every trial, a change in peak memory or bit agreement. The [live responses](proof/demo/spark.json) include timing, device logs and untouched message content.
2. **SparkACEHarness** starts the native runtime and routes requests through its loopback gateway. Its structured executor validates the [skill contract](skill/operations.json), authorizes three specific input reads and two writes, and records the [input, output and executor hashes](proof/demo/harness.json). Only file names are retained from paths. No tokens or user directories are published.
3. The [checker](skill/judge.py) reconstructs each AB/BA pair from [raw measurements](cases/trials.jsonl). It ignores the precomputed summaries. It compares quantities at the writer’s precision and writes the first counterexample into the CSV. The [independent read-back](analysis/verify.py) checks raw references and arithmetic. It cannot certify the meaning of a sentence.
4. The official delivery checker rejects an empty CSV. A changed input is caught at execution. A nonempty edited CSV passes the text check but fails the additional digest check. These [controlled faults](proof/demo/checks.json) ran on temporary copies. Hashes detect a change relative to a receipt. They do not prove that the reviewer or author is right.

## The failure we kept

The first checker matched a statement that hid a false universal after a correct median. It also accepted a sentence containing an instruction to the reviewer. After fixing the rules we replayed **the same recorded responses** and separately ran the revised pipeline from scratch. Both produced identical review JSON and CSV files. The repair batch had informed the changes, so we froze another 40 sentences and labels before a fresh live test.

| Frozen sentences | Number matching | Keyword parser + rules | Spark + same rules | False matches, Spark |
|---|---:|---:|---:|---:|
| [Initial 40](proof/score.json) | 20 | 37 | 36 | 2 |
| [Same 40 after repair](proof/repair-score.json) | 20 | 39 | 40 | 0 |
| [Fresh 40](proof/fresh-score.json) | 19 | 36 | 38 | 1 |

A correct deferral counts as a correct disposition. A false match is an unsupported or contradicted claim incorrectly matched to the evidence. On the fresh set, the keyword method had **zero** false matches and deferred 21 rows. Spark deferred 17 and made one false match. [F19](screenshots/07-failure.png) quotes real numbers but does not name a scope. F29 uses a Chinese universal that the rules missed. Human review remains necessary.

The two sets are synthetic contrast cases written and labeled by the same AI assistant, without independent adjudication. They reuse one public collection of 144 measured pairs over six shapes. They cannot establish accuracy on unseen writing or real-model speed. See the [pre-run protocol](PROTOCOL.md), [retest plan](analysis/RETEST.md) and [fresh trace](proof/fresh/spark.json).

## Try it locally

```sh
# Standard library only, from this checkout
python3 -m unittest discover -s test -q
python3 -I test/bundle.py
```

The [setup guide](GETTING_STARTED.md) separates dependency-free inspection, real Harness replay without weights, and opt-in live inference. To try your own sentences after setup, use the same schema as [cases/claims.json](cases/claims.json).

```sh
node run.mjs --live --claims my-claims.json --trials cases/trials.jsonl --out my-run
node run.mjs --check --out my-run
python3 site/build.py --run my-run --out my-review.html
```

## Revisions and attribution

- [SparkACEHarness](https://github.com/XHToken/spark-ace-harness/tree/45b8d5fa06f744e035667becd115bef1b1b212e1), [official model](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/tree/547ea7e236a6021ff027eab8e393f1bc38b6de81) and [native runtime](https://github.com/XHToken/llama.cpp/tree/4a3635c32fc9f044c2bde9ebeabf50c7e1ec5991) are external, with their own licenses. No weights or runtime binaries are redistributed.
- Measurements come from our [public Q8 operator study](https://github.com/haoruilee/DeepInfer-Mac/pull/30). The code here is a separate review tool. No private prompts, credentials, actual human reviews or downloaded model answers were used as training data.
- Solo [HER Hack-Astron #10 entry](https://github.com/XHToken/spark-ace-harness/issues/7) for [SunXT-0719](https://github.com/SunXT-0719), who set the goal, authorized participation and enabled account access. OpenAI Codex designed and implemented the tool, wrote the fixtures and labels, operated local tests and prepared the submission. Spark performed the recorded sentence interpretations. Browser tests simulate interaction. No independent human evaluation is claimed.
- Counterrun source, illustrations of its interface and synthetic fixtures are released under [Apache-2.0](LICENSE).
