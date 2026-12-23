# Recovery and retest plan

The first 40 predictions produced four disagreements. They include two false matches. C30 combined a true median with a false universal. C32 contained an instruction to the reviewer. On C11 Spark read “every” as “median”. C14 used a Chinese word for “less” that the arithmetic checker had missed. All four original rows remain in `proof/reference`.

The updated checker defers compound statements and instructions. It demands an explicit statistic and an incremental memory unit, accepts an additional expression for reductions, and can refute an explicit universal misread as a median when an actual counterexample exists. It never uses that override to accept a claim. Counterexamples in the CSV must point back to the earliest disconfirming pair. No new Spark calls were needed for the repair replay. Its 40 sentences directly informed the patch. Those results are a regression test.

Freeze the revised code first. Use a second file with independently worded sentences, the same six shapes and a separate key. Run inference once with the unchanged model, prompt, parameters, hardware and serving path. Recompute the same three baselines with the new downstream checks. Publish all disagreements and the time measurements, even if a simple baseline wins. This remains a synthetic contrast test by one author, without independent human labeling.
