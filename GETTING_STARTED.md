# Running Counterrun

## 1. Inspect the captured work without dependencies

Download [the static page](https://raw.githubusercontent.com/SunXT-0719/counterrun/main/docs/index.html) with “Save link as” and open it locally, or open `docs/index.html` in a checkout. All CSS, scripts and records are in the file. The interface uses English and Chinese. **Walkthrough** shows recorded entries. **Desk** lets a reader inspect each pair, flag a row and export decisions. No model or server runs in the page.

In a checkout, Python 3.11+ can independently read back the CSV, confirm trial references, check counts, reproduce the v2 scores and rebuild the exact page.

```sh
python3 -m unittest discover -s test -q
python3 -I test/bundle.py
```

## 2. Run the actual Harness without downloading weights

Use a new empty parent directory. Tested on macOS 26.7.3 arm64, Apple M2 Pro, 16 GiB, Node 26.0.0, Python 3.14.0, Git and npm. The Python interpreter needs a wheel for rpds-py. The host imports the upstream Node modules directly. It does not need the desktop shell, a full Office install or a hosted API key.

```sh
git clone https://github.com/SunXT-0719/counterrun.git
git init harness
git -C harness remote add origin https://github.com/XHToken/spark-ace-harness.git
git -C harness fetch --depth 1 origin 45b8d5fa06f744e035667becd115bef1b1b212e1
git -C harness checkout --detach FETCH_HEAD
npm install --prefix . --ignore-scripts --no-audit --no-fund --save-exact fflate@0.8.3
python3 -m venv .venv
.venv/bin/python -m pip install --only-binary=:all: -r counterrun/requirements.txt
cd counterrun
node run.mjs --replay --out local-replay
cmp local-replay/review.csv proof/repaired/review.csv
node run.mjs --check --out local-replay
```

Use a **new output directory** on each run. Execution refuses to overwrite an existing one. The default replay reads the unedited first 40 model responses and runs the corrected structured skill. The CSV and JSON results should match `proof/repaired`. The wrapper records new execution timings. To check a captured v2 run with the pinned Harness sources, use `node run.mjs --check --out proof/demo` or `proof/fresh`. The historical v1 executor is preserved at [b9c4d51](https://github.com/SunXT-0719/counterrun/tree/b9c4d51) together with its original receipt and scores. The current executor must reject a v1 receipt because its source changed.

## 3. Opt into a live Spark run

The demonstrated live target is **macOS on Apple Silicon**. Read the [official model card](https://huggingface.co/XHToken/Spark-X2.6-1.7B-GGUF/tree/547ea7e236a6021ff027eab8e393f1bc38b6de81) first. The GGUF is **1,768,720,512 bytes** (about 1.77 GB), plus about 5 MB for the compressed native runtime, extraction space and dependencies. Install the pinned runtime from the Harness, then either point `SPARK_GGUF` at a matching local file or opt into the download below. No automatic weight download occurs during a run.

```sh
node ../harness/scripts/fetch-local-model.mjs
# For an existing compatible file, set SPARK_GGUF to its absolute path.
# Otherwise, only after the user agrees to the size, run this interactive helper.
sh fetch-weights.sh
```

```sh
node run.mjs --live --out local-demo
node run.mjs --check --out local-demo
node run.mjs --live --claims cases/fresh.json --out local-fresh
python3 -I analysis/score.py local-fresh
python3 site/build.py --run local-fresh --out my-desk.html
```

The program hashes the local GGUF, reads the pinned Harness revision, starts the Harness native runtime, and uses the authenticated loopback gateway. The host requests **one schema-constrained response per sentence**, temperature 0, seed 42, 4,096 context, 96 output tokens, thinking off, 4 CPU threads, 99 requested GPU layers and 64 MiB prompt cache. Our log shows 29 of 29 layers on Metal. Do not expect identical output or timing on every backend. `SPARK_HARNESS`, `SPARK_PYTHON` and `SPARK_GGUF` override the sibling paths. Only MTL0 was tested. Keep the pinned checkout free of local changes and put fflate in a Node resolution path above it.

## 4. Review your own run

The reader accepts the [public Q8 A/B logger format](https://github.com/SunXT-0719/DeepInfer-Mac/blob/45e65c26b913fe85967822ea7a17773d8296c832/experiments/qwen_q8_join_ab.py). Give the trial file a single measurement scope, hardware, precision, model shape, warm-up policy and revision. The logger does not encode every one of these properties, so check comparability yourself. No outlier removal, seed deduplication or hardware normalization happens automatically.

```json
[{"id":"A1","shape":"54909+256","text":"The median time of this kernel fell by 14.7%."}]
```

Save the array to `my-claims.json`. Use an ID beginning with an ASCII letter, a matching `history+chunk` and one short statement per row. The schema accepts up to 500 rows of 360 characters each. Use public or synthetic inputs. The raw sentences and logs are embedded in the delivered artifacts, so inspect them before sharing.

```sh
node run.mjs --live --claims my-claims.json --trials cases/trials.jsonl --out my-run
node run.mjs --check --out my-run
python3 site/build.py --run my-run --out my-run.html
```

The template is scoped to the paired single-layer Q8 experiment. A true universal cannot be established beyond the observed sample. Decimal comparison uses half-up rounding to the printed precision. The English and Chinese rules intentionally defer many claims, and can still accept mistakes. Every export keeps a human review column separate from the model judgment. The review desk uses in-tab memory only.

## 5. Optional browser regression test

```sh
npm install --ignore-scripts --no-audit --no-fund --no-save playwright-core@1.58.2
# Set CHROMIUM_BIN to a local Chromium executable.
node test/ui.mjs
```

The UI test uses a disposable offline context and exercises seven widths from 320 to 1,440 px. Votes and marks in this test are simulated browser actions. No human annotation is implied.
