# Adaption — status and honest plan

**Status during the ForgeHacks December 2026 build: Adaption was not used.**

- The participant perk (Adaption 500 credits) requires the ForgeHacks Discord `#participant-perks` channel; the Discord perks were **not redeemed** during this build and no Adaption account/credits were available.
- The Adaption workshop (“Fine-Tuning Custom AI Models With or Without Your Own Data”, 2026-12-22 09:00 KST) was after this build session and could not be attended/used in time.
- Hanjul therefore makes **no claim of Adaption usage** and has **no runtime dependency** on Adaption. Everything is local and reproducible without any external service.

## What would be done if credits/access become available

The dataset and export pipeline are ready for an Adaption AutoScientist run:

1. **Task**: sentence-level multi-label classification of scholarship notice sentences into 7 classes (`eligibility`, `exclusion`, `deadline`, `document`, `amount`, `process`, `other`).
2. **Data**: `research/annotations.csv` (424 sentences from 10 real notices, `notice_id` column for grouped splits; `research/sources.json` for provenance).
3. **Split**: GroupKFold by `notice_id` (same folds as `research/train_export.py`) so held-out notices stay unseen.
4. **Compare**: Adaption fine-tuned model vs. the local model exported in `data/model.json` on the same grouped folds — per-class precision/recall/F1 and macro-F1, recorded in this file and in `README.md` if run.
5. **Integration (only if privacy allows)**: pre-computed predictions for the bundled notices could be shipped as a static comparison card; **no API key would ever be placed in the browser**, and the runtime would remain local.

Any future result will be added here with the exact command, dataset hash and per-class numbers — or the section will keep saying “not used”.
