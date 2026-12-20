# Multi-agent build record — no Vixentio access

**Status: Vixentio was not used.** The participant perk (Vixentio free access for a team’s AI coding agents) requires the ForgeHacks Discord `#participant-perks` channel, which was not redeemed during this build; no Vixentio account, board or agent orchestration was available. This file records the **actual** build process in the same format the Vixentio Prize asks for, and does not claim otherwise.

## Actual build process (2026-12-21 KST, tool-driven subagent run)

The build was carried out by one background AI assistant execution (Pickle) with a plan written the day before (`contest-board/projects/forgehacks-dec-2026/PLAN.md`). Work was split into sequential “stages” with separate artifacts, and each stage was verified before the next one started:

| Stage | Time (KST, approx.) | Output / artifact | Verification |
|---|---|---|---|
| 0. Brief, plan, GitHub check | 02:10–02:15 | PLAN read; `gh api user` = `jin010511`; `gh repo create` refused (integration permission) → user asked to create repo | reported to main via `tell_main` |
| 1. Data collection | 02:15–02:25 | 10 real notices (HTML/PDF), `research/sources.json`, `research/notices/*.txt` | source URLs + collection date 2026-12-21 |
| 2. Dataset & labelling | 02:20–02:33 | `research/annotations.csv` (424 sentences), `label_overrides.json` (26 reviewed fixes) | class counts, sentence review |
| 3. Classifier & JS port | 02:25–02:32 | `research/train_export.py`, `data/model.json` (510 KB), `src/classifier.js` | 5-fold GroupKFold CV, 20-fixture Python↔JS parity 5e-9 |
| 4. Rule engine | 02:28–02:47 | `segment.js`, `extract.js`, `predicate.js`, `challenger.js`, `engine.js`, `calendar.js`, `csv.js`, `hash.js`, `store.js` | 51 Node unit tests |
| 5. UI | 02:36–02:39 | `index.html`, `styles.css`, `app.js`, `glossary.js`, `data/profiles.json` | Playwright E2E 39 checks, console 0, network-after-load 0 |
| 6. Evaluation | 02:33–02:45 | `research/results/*.json` (CV, slots, E2E 36 pairs), `e2e_gold.json` | false greens 0, agreement 34/36 |
| 7. Video & thumbnail | 02:40–02:48 | `demo/build_video.py`, `demo/hanjul-demo-1080p.mp4` (2:35), `evidence/thumbnail.png` | ffprobe 1920×1080 h264 + aac; frame checks |
| 8. Docs & submission kit | 02:48–02:58 | README, docs/, `SUBMISSION-GUIDE.md`, `REVIEW.md` | cross-checked numbers against JSON/CSV |
| 9. Deploy | pending | push to `jin010511/hanjul`, GitHub Pages | live HTTP 200 + console 0 |

## Division of roles (even without Vixentio, the pipeline is four independent checkers)

Inside the app the pipeline is deliberately divided into four roles with different failure modes, and disagreements remain visible on screen:

1. **Reader** — the trained sentence classifier (`src/classifier.js`), shows per-class probabilities and colour.
2. **Extractor** — deterministic slot grammar (`src/extract.js`), pulls numbers, dates, documents, phones.
3. **Challenger** — `src/challenger.js`, looks for exception cues beside/in a rule and downgrades unresolved passes to CHECK.
4. **Clerk** — `src/engine.js`, three-valued logic, shows the calculation and produces the receipt (rule id, quote sha256, parser/model version).

## What would have been done with Vixentio

- Run `extract-builder`, `rule-builder`, `qa-builder` and `reviewer` agents in parallel on the same repository, capture board screenshots and per-agent timing under `evidence/vixentio/`, and record them here.
- Until that happens, this file remains an honest record of a single-agent, staged build — not a Vixentio submission claim.
