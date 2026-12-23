# Can a lower median lose most rounds?

[Try the paired timing desk](https://sunxt-0719.github.io/counterrun/pairs.html#en) · [中文复核台](https://sunxt-0719.github.io/counterrun/pairs.html) · [24 pairs](example.csv) · [Review queue](example-run/queue.csv) · [Execution receipt](example-run/harness.json)

A reviewer looking at one microbenchmark sees two true statements.

- The median fell from 1.2884375 ms to 1.1895005 ms, a reduction of 7.68%.
- The candidate lost 15 of 24 pairs. The median of its within-pair differences was **+37.771 µs**.

Sorting each column separately can select values from different rounds. Calculating the difference inside each row first preserves the pairing. Tap the first orange bar, `s756-r01`. The measured times are 1.717958 and 1.731625 ms. One round is enough to rule out “faster every time”.

[![Paired timing review with the first counterexample selected](../screenshots/08-pairs.png)](https://sunxt-0719.github.io/counterrun/pairs.html#en)

## 用自己的数据试一下

1. 打开[配对计时](https://sunxt-0719.github.io/counterrun/pairs.html)，选择“导入数据”。把下面三行连同表头粘进去，或直接选 CSV 文件。
2. 查看每一轮。B 在第一轮省了 0.15 毫秒，第二轮慢了 0.06 毫秒。两种先后顺序各只有一次记录，不足以判断顺序是否影响结果。
3. “导出配对数据”保存统一格式的表，“下载复核摘要”保存文本。若输入确实是同一算子或单层在相同条件下的测量，可以另写几句待核对的表述，导出 `my-pairs.json` 后按下文在本机运行 Spark。页面不会把计时表发给模型，也不会自动上传任何内容。
4. 新导入的表不会继承示例的结论。“恢复原表”可重新打开随页提供的记录。所有输入和结果都保留在导出的报告中，分享前请检查。

```csv
pair,first,a_ms,b_ms
p1,A,1.25,1.10
p2,B,1.18,1.24
```

## Bring one workload

Choose **Import data** and paste the table above, upload a local file or paste spreadsheet cells. Include the literal header. A is the baseline. B is the candidate. Keep one matched round per row, one workload per table, with a consistent warm-up policy and timing boundary. Avoid sorting the two columns independently. Each ID must be unique. The `first` column is A, B or ? for unknown relative order. If IDs and order are unavailable, a two-column table is enough.

```csv
a_ms,b_ms
1.25,1.10
1.18,1.24
```

The offline page uses integer nanoseconds, retains half-nanosecond medians, splits by run order and reports ties separately. The chart shows B − A. A positive value means B took longer. Arrow keys step through the records, and Home or End select the first or last filtered row. The minimum visible mark is two pixels. Inspect the selected pair for its exact value. Summary exports use the full table even when the view is filtered.

The parser accepts UTF-8 comma- or tab-delimited text, 1 to 2,000 pairs, up to 150,000 characters, with a 300 KB limit for local file selection. Times are positive milliseconds with one to six digits before the decimal point and at most six fractional digits. Use plain decimals without quotes or grouping separators. IDs use 1 to 31 ASCII letters, digits, dots, underscores or hyphens, beginning with a letter or digit. The page computes locally without requesting a model, storing your table or contacting a server. Manual links leave the page. Downloading the single [HTML file](../docs/pairs.html) also works offline.

## Check original statements with local Spark

This is optional. Only use the inference workflow for timings of the same isolated operation or layer. A table cannot establish whether the two computations were equivalent, whether the order was randomized or whether the difference is statistically significant. Check these independently.

1. Complete [the local setup](../GETTING_STARTED.md). Live mode requires the exact Spark weights and Harness revision from the main project. Review the download size before opting in. The paired workflow never downloads a model.
2. On the imported table, enter up to 40 short statements, one per line. Confirm the scope, save `my-pairs.json` and move it to the repository root. [The example input](example.json) shows its full format.
3. Run these commands from that root. Supply new names for the result directory and HTML file.

```sh
node pairs/run.mjs --live --input my-pairs.json --out my-run
node pairs/run.mjs --check --out my-run
node pairs/build.mjs --run my-run --out my-review.html
```

Open `my-review.html`. Inspect the comparison, the model's actual text and the reason for each disposition. Save the review queue to a spreadsheet. Keep the report private if the input is private. All data used for this submission are public or synthetic.

Spark sees one sentence at a time through the native Harness loopback gateway. It returns a scope and a type of assertion. It sees neither the raw trial table nor the computed answer. A separate [structured operation](skill/operations.json) reads the table, checks the sentence against its trace and writes a CSV and a report. A literal check for a stated operation or layer helps catch the missing scope illustrated by F19 in the original project. Only simple median decreases and universal wins are supported. Equal time conflicts with a strict universal. Unclear scope, memory, output equivalence, ambiguous wording and mixed statements should go to a person. The model and the wording checks can both make mistakes. A match still needs review.

In the recorded run, two sentences matched, three conflicted, five were deferred. P09 illustrates why the raw trace matters. Spark read a compound sentence as a median assertion. The checker deferred it because the sentence also claimed a win on every pair. These ten examples illustrate behavior. They are outside the [original frozen evaluation](../PROTOCOL.md) and supply no new accuracy estimate.

## Reproduce the records

With Node and Python 3, `node pairs/test.mjs` checks the standalone build, cross-checks two implementations on 275 tables, tests 22 invalid tables and exercises changed inputs, a tie and a decimal rounding boundary. The optional `node pairs/ui.mjs` needs the [browser test setup](../GETTING_STARTED.md). It exercises 12 widths in two languages, data entry, errors, keyboard navigation and four exports.

Once the pinned Harness and Python dependencies are ready, the following commands need no weights. The replay uses the recorded readings. The check verifies that the exact skill and Harness files match the recorded receipt, recomputes the numbers separately and runs the structured operation again in a temporary directory. The CSV and JSON must match byte for byte. It checks consistency of the saved records, without authenticating a person's identity or proving that the experimental design is valid.

```sh
node pairs/run.mjs --check --out pairs/example-run
node pairs/run.mjs --replay --out my-replay
node pairs/build.mjs --run my-replay --out my-replay.html
```

The example uses [published raw timing blocks](https://github.com/SunXT-0719/DeepInfer-Mac/blob/b1a7972bea2ca695e0a62be7e5f591639b06dd0d/paper/logs/q8-join-factorial/gapped-short.jsonl) from a separate four-arm experiment on synthetic inputs. It holds the causal mask fixed, varying only how the dequantized history and current values are assembled. A in this desk corresponds to original B, B to original D. At 128 history tokens and 16 new tokens, seeds 756 and 757 each have 12 measured blocks. First refers to relative order within a block. Other calls may occur between them. The wall time includes assembly and attention through evaluated output on one warm M2 Pro layer. Training, whole-model latency and end-user speed are outside the measurement.

To reconstruct the table, save that fixed-revision file and run `python3 -IB pairs/example.py gapped-short.jsonl`. The script checks the file digest and order before emitting CSV. The model, quantization and pinned runtime are in [the recorded trace](example-run/spark.json). The [primary project](../README.md) lists the participant, permission and AI roles. Codex also wrote this extension, composed the illustrative claims, ran the tests and generated the interface captures. The same Apache-2.0 license applies.
