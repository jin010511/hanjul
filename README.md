# Hanjul 한 줄 — Read the one line that decides your scholarship

**Paste a scholarship notice. Hanjul extracts every eligibility rule with the exact sentence it came from, checks them against your profile, and answers `MEETS ALL PARSED RULES` / `CHECK N ITEMS` / `DOES NOT MEET` — never a guess, never without a quote. Runs entirely in your browser.**

> **AI reads the notice. Rules decide. The sentence is the receipt.**

- **Live demo:** https://jin010511.github.io/hanjul/
- **Video (2:35, 1080p, English narration + burned-in captions):** [`demo/hanjul-demo-1080p.mp4`](demo/hanjul-demo-1080p.mp4)
- **Track:** ForgeHacks December 2026 — **AI + Education** · solo build
- **Stack:** static HTML + CSS + vanilla ES modules, **no build step, no server, no account, no LLM API**

![Hanjul thumbnail](docs/img/thumbnail.png)

---

## The problem

A Korean university scholarship notice is a 1,000–2,000-word wall of Korean legalese where **one sentence decides your eligibility**. Real 2027-1 notices say:

- “**전 등록휴학 후 복학생은 모든 장학금 선발에서 제외**” — students returning from a registered leave are excluded from every scholarship.
- “**2027학년도에 휴학 계획이 없는 학생**” vs. “**휴학생 등 모든 학적 신청가능**” — the *same* national scholarship reads differently at two universities.
- “**전체 학기 평균평점 3.0/4.3(3.3/4.5) 이상**” — two GPA scales in one line.
- “**소득분위 9분위 이하(2026-2학기 소득분위 '라구간' 이하)**” — because from 2027-1 the 10-bracket income scale was regrouped into five bands (가 = 1–3, 나 = 4–6, 다 = 7–8, 라 = 9, 마 = 10).
- “**(복학생, 전학, 휴학, 졸업, 해외 교환학생, 군입대 및 해외연수 예정자 등)**” — the exclusion list is in the *next* parentheses, not the sentence with “신청 불가”.

Keyword search (“장학금”) cannot answer the only question a student has: **do I qualify?** Students give up, or apply when they are not eligible, or miss a line and lose the tuition.

## What Hanjul does

Three views, one page:

1. **Notice** — open one of **9 real 2027-1 notices** (7 Korean + 2 English, collected 2026-12-21 with source URL and date) or paste your own. Every sentence is colour-coded by a classifier I trained on 424 labelled sentences: **eligibility (blue) · exclusion (red) · deadline (amber) · document (green) · amount (purple) · process (grey)**. Next to the notice, **Extracted rules** cards show the English condition, the original quote, rule type (`REQUIRED` / `EXCLUSION` / `UNPARSED` / `DEADLINE` / `DOCUMENT` / `AMOUNT` / `PROCESS` / `WARNING`), and a SHA-256 quote hash. Click a quote to jump to and flash the sentence; click a sentence to find its rule.
2. **Profile** — nine fields: academic status, year, last-semester credits, GPA + scale, income bracket, birth year, major field, special status, nationality. **Every field can be “I don’t know”.** Four synthetic example profiles are included.
3. **Verdict** — one big, unmistakable stamp: `MEETS ALL PARSED RULES` (green, ✓, solid), `CHECK N ITEMS` (amber, ?, dashed), `DOES NOT MEET` (red, ✗, double border). Rule-by-rule table with **calculation shown in monospace** (`GPA 3.4/4.5 → 3.25/4.3 ≥ 3.0/4.3 ✓`), check items with **copyable phone scripts in English and Korean** quoting the sentence, your situation, and the phone number parsed from the notice; document checklist; deadline timeline with remaining days; **`.ics` calendar** (`Asia/Seoul`); CSV export; print/PDF.

![Notice view](docs/img/notice.png)
![Verdict: CHECK](docs/img/verdict-check.png)

### The iron rules (enforced by tests)

1. **Any unknown profile field, any `UNPARSED` requirement, or any unresolved exception blocks green.** No parseable required rule at all → `CHECK`, not green.
2. **EXCLUSION sentences are checked by CHALLENGER** — exception wording in an adjacent sentence or inside the same sentence (“단, …”, “제외”, “불가”, “unless”, “however”) either resolves to its own evaluated rule or downgrades a `PASS` to `CHECK`.
3. **Every rule carries its exact original quote**, verified as a verbatim substring of the notice (NFC + whitespace normalised) and hashed with SHA-256. If the quote is not found, the rule is **void**.
4. Any `FAIL` → `DOES NOT MEET`. Otherwise any `CHECK` → `CHECK N ITEMS`. Green only when at least one `REQUIRED` rule was parsed and every `REQUIRED`/`EXCLUSION` rule is `PASS`.

## How the AI works (no LLM API, no cloud)

```
text → ① segment (lines + sentences, dates/decimals protected, list markers glued)
     → ② classify  (own TF-IDF + logistic regression, pure JS inference)
     → ③ extract   (dates, GPA + scale, credits, income bracket/band, age/birth, year, major, docs, phones)
     → ④ predicate (English rule + structured condition; quote + sha256)
     → ⑤ CHALLENGER(exception cues in neighbouring / inline wording)
     → ⑥ decide    (3-valued logic: REQUIRED = AND, EXCLUSION = NOT, UNKNOWN propagates)
     → Verdict + Receipt (rule id, quote, calculation, parser/model version)
```

### Real numbers (measured on the 10 collected notices)

| What | Result | Where |
|---|---|---|
| Dataset | **10 real 2027-1 notices** (7 Korean + 2 English + 1 English guide excerpt), **424 sentences**, 70 multi-label rows, single annotator (written cue guideline + sentence review) | `research/annotations.csv`, `research/sources.json` |
| Class distribution (multi-label) | eligibility 111 · exclusion 55 · deadline 38 · document 63 · amount 30 · process 91 · other 121 | `research/results/classifier_cv.json` |
| Sentence classifier | char_wb(1–4) + word(1–2) TF-IDF → one-vs-rest logistic regression (`class_weight=balanced`), **5-fold GroupKFold by notice** | `research/train_export.py`, `data/model.json` |
| Classifier CV | **macro-F1 0.497** (7 classes; content classes 0.490) · eligibility F1 0.647 · exclusion 0.510 · deadline 0.636 · process 0.497 · document 0.444 · amount 0.205 · other 0.541 | `docs/EVAL.md` |
| Keyword baseline | macro-F1 0.698 with hand-written keyword cues (in-distribution; see honest note in EVAL.md) | `docs/EVAL.md` |
| Slot extraction | micro-F1 **1.000** (125/125 slots) against the curated guideline — in-distribution, single annotator | `research/eval_slots.py` |
| Python ↔ JS parity | max probability difference **5.0 × 10⁻⁹** over 20 fixtures | `tests/unit/classifier_parity.test.mjs` |
| End-to-end (notice × profile) | **36 pairs**, human-adjudicated gold: agreement **34/36 (94.4%)**, **false greens: 0**, 4 `MEETS` (Hongik × 3 profiles, Inha Ilwoo × international), 2 false negatives (safe direction) | `research/results/e2e_results.json` |
| Tests | **51 Node unit tests** (3-valued logic, GPA scales, income map, CHALLENGER, `.ics`, CSV, parity) + **39 Playwright E2E checks** (1440px & 390px, console errors 0, zero network requests after load) | `tests/` |
| Privacy | **0 network requests after initial load**; no account, no upload, no external LLM; profile and tick marks only in `localStorage`, with a clear button | verified by Playwright |

### Why the classifier is paired with a deterministic rule grammar

The classifier alone is a 424-sentence, 10-notice model: it is honest about what it can learn and it is used for **colour-coding and probabilities**. To make a wrong green essentially impossible, **rule candidates are the union of classifier labels and explicit text cues**, and anything that looks like a requirement but cannot be normalised becomes `UNPARSED → CHECK`. This is the “AI reads, rules decide, the sentence is the receipt” pattern: the model helps read; tested code decides.

## Repository layout

```
index.html · styles.css        static app (no build)
src/
  segment.js                   line/sentence segmentation (dates & decimals protected)
  classifier.js                pure-JS TF-IDF + logistic regression inference
  extract.js                   regex slot extraction, 2027 income band mapping (1–10 ↔ 가~마)
  predicate.js                 rule builder: REQUIRED / EXCLUSION / UNPARSED / DEADLINE / DOCUMENT / AMOUNT / PROCESS / WARNING
  challenger.js                CHALLENGER exception check
  engine.js                    3-valued engine, verdict, check items, expiry
  calendar.js · csv.js · store.js · hash.js · glossary.js · app.js
data/notices.json (9 bundled notices) · profiles.json (4 synthetic presets) · model.json (exported weights)
tests/unit/*.test.mjs          node --test (51 tests)
tests/e2e/e2e.py               Playwright E2E (39 checks)
research/                      dataset, training/export, CV, slot & E2E evaluations (copied from the build)
docs/EVAL.md · ARCHITECTURE.md · ADAPTION.md · BUILT-WITH-VIXENTIO.md · img/
demo/hanjul-demo-1080p.mp4     2:35 demo video (1080p, English narration + captions)
```

## Run it

No build, no dependencies. Any static file server:

```bash
cd repo
python3 -m http.server 8000
# open http://localhost:8000/
```

Tests:

```bash
node --test tests/unit/*.test.mjs          # 51 tests
python3 tests/e2e/e2e.py --base-url http://127.0.0.1:8765   # Playwright, 39 checks
```

Reproduce the model & evaluations (needs Python 3 with scikit-learn):

```bash
cd research
python3 build_dataset.py       # annotations.csv from notices/*.txt + label_overrides.json
python3 train_export.py        # 5-fold grouped CV + exports ../data/model.json + parity fixtures
NODE_BIN=node python3 eval_slots.py
node eval_e2e.mjs              # compares 36 notice×profile verdicts with e2e_gold.json
```

## Data & sources

All notices are **real, public 2027-1 scholarship notices** collected on **2026-12-21** (see `research/sources.json` for URLs and files):

- Soongsil University — 2027-1 on-campus scholarships (PDF, `ai.ssu.ac.kr`)
- Sejong University — 2027-1 National Scholarship I/II & Edelweiss II
- Kyung Hee University — 2027 10th KC Future Scholarship Foundation
- Yonsei University — 2027-1 University-Assigned Scholarship (Jinri/Jayu)
- Pukyong National University — 2027 Unhae Scholarship Foundation
- Ewha Womans University — 2027-1 KOSAF National Scholarship (1st round)
- Hongik University — 2027-1 National Scholarship application
- Inha University — 2027-1 Ilwoo Foundation Scholarship (English)
- SUNY Korea — Spring 2027 Scholarship / Financial Aid Application (English)
- Handong Global University — 2027 Spring Admission Guide, scholarships excerpt (English, annotations only)

Quotes remain the property of the respective institutions; they are reproduced here for the scholarship-reading demo. Example profiles are **synthetic**.

## Honest limitations

- **Single annotator, small sample**: labels were drafted from a written cue guideline and reviewed by one person; no independent double labelling. 10 notices, Korean-heavy; English is exercised on two notices.
- **Classifier CV F1 is modest (0.497)** because folds hold out entire unseen notices; the hand-written keyword baseline (0.698) benefits from being written while reading these same notices. Slot extraction micro-F1 1.000 is agreement with the same extraction guideline, not proof of generalisation to new layouts.
- **Pasted text only**: no PDF/HWP upload or OCR; table structure can be lost.
- **Conservative by design**: unknown, unparsed or exception wording produces `CHECK` — there are 19 `CHECK` verdicts out of 36 pairs. That is intentional: a missed green costs a real opportunity, so Hanjul asks a human instead of guessing.
- **Not legal advice**: final eligibility is decided by the scholarship office. Hanjul shows the sentence so you can ask the right question.
- **Sponsor perks**: Adaption credits and Vixentio access were not received during the build, so neither service is claimed as used (`docs/ADAPTION.md`, `docs/BUILT-WITH-VIXENTIO.md`).

## How we used AI

Built for ForgeHacks December 2026 by an AI coding assistant (Pickle) in the user’s workspace, using AI coding tools for code, data extraction, tests, documentation and video; the user set the concept and constraints. The app **does not call any LLM**: its only learned component is the sentence classifier trained in `research/train_export.py` and exported to `data/model.json`.

## Built with

`javascript` · `html` · `css` · `nlp` · `machine-learning` · `education` · `scholarship` · `korean` · `github-pages` · `static-site` · `accessibility` · `privacy` · `human-in-the-loop`

## License

MIT (code). Notice texts and quotes © their respective universities/foundations, used for the demo.
