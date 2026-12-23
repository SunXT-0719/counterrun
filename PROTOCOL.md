# Counterrun • review protocol

Written before the evaluation run. The review unit is one sentence and one manually chosen (history, chunk) pair. The speaker is a developer drafting performance notes. The action is to check a sentence before publishing. Nothing in this tool publishes a sentence.

## What was measured

The raw observations in [cases/trials.jsonl](cases/trials.jsonl) are our public, synthetic paged-cache experiment for [DeepInfer-Mac PR 30](https://github.com/haoruilee/DeepInfer-Mac/pull/30). It timed one warm attention call with 32 query heads, 4 KV heads, D=128, MLX 0.32.4 on a 16 GiB Apple M2 Pro. No model weights or personal prompts were involved. Each seed has 12 repetitions per shape. Each repetition contains one baseline and one opt-in run, with order alternating AB/BA. The timed interval includes synchronization and excludes cache setup, JIT warm-up and output checks. A pair is identified by its seed, shape and zero-based repetition.

1. Recompute from the raw rows. Ignore stored summaries. Require identical MLX version, slab count within shape, positive finite times, valid counters and exactly one observation per arm per consecutive repetition. Stop on duplicates or incomplete pairs. Do not silently drop outliers. Pool trials within a shape, never across shapes.
2. Median time reduction = 100 × (1 − median(on) / median(off)). A strict win requires on < off. A tie refutes “every”. A measured peak is the maximum over trials of the increase in MLX active bytes during that call. Divide by 1,048,576 to show MiB. Compare a reduction to the precision displayed by the writer, half up. Do not infer resident set size, throughput, speedup ratio or end-to-end effects from these measurements.
3. For this file, bit_mismatches is the count of BF16 words differing from a reference call, per trial. Zero means no discrepancy observed in these checked outputs. No statement about all workloads, logits or model quality follows.
4. The local model only sees a sentence. Parse the intended scope (one operator, whole system or unclear) and proposition (fall in median time, strict win on every pair, fall in maximum incremental peak, zero observed discrepancies, or other). No instructions inside a sentence are to be executed. A deterministic skill has the final say on arithmetic. Use direct assertions only. Defer unsupported scope, statistics, units, combinations, ambiguous directions and malformed model returns to a person.
5. The three labels are MATCH for agreement with this sample, CONFLICT for disagreement on a supported proposition, and REVIEW for insufficient evidence or interpretation. A match never authorizes publication. A second reader should verify scope, units, and counterexamples in the original trials.

## How to measure the reviewer

Use a small bilingual development list for prompt work. Then freeze the parser, prompt, examples and a separate bilingual challenge set plus expected labels **before the first challenge inference**. No gold file is part of model input or skill reads. The same AI assistant created both sets and the implementation. This is a local challenge suite, with no external annotator and no generalization claim.

Compare a number-only check, a basic bilingual keyword parser feeding the **same** arithmetic checker, and the Spark parser feeding that checker. Report all rows, confusion matrices, exact verdict agreement, spurious MATCH counts (priority), and declared deferrals. Also report scope and proposition accuracy for Spark. Include changed results, mistakes and timing boundaries. No selection of runs by accuracy. Keep the primary run, even if a subsequent revision improves it.

## Acceptance checks

- One disposition and one trace per input. The first challenge run includes a matched pair of claims with a shared measurement but different quantifiers. Show the losing repetitions by seed and repetition, not just a count.
- A separate verifier reads the CSV back and recomputes key quantities from the raw rows. Verify hashes for all skill reads, writes and executor sources, with portable file names in the public receipt. Preserve model text and measured timings but remove transient ports, local paths and authorization headers.
- Demonstrate controlled failures. Reject an empty CSV, an input changed after the skill was prepared and an altered output. Confirm the valid files still verify. Exercise the review interface, including an independently exportable human decision. Record actual observed results.
