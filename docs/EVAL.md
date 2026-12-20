# Evaluation — Hanjul

All numbers below come from files in `research/results/` and are reproducible with the scripts in `research/`.

## 1. Dataset

- **10 real 2027-1 scholarship notices**, collected **2026-12-21** from official university pages (7 Korean + 2 English notices + 1 English admission-guide scholarship excerpt). URLs and raw files: `research/sources.json`.
- **424 sentences** after segmentation (`research/build_dataset.py`), **70 multi-label rows**.
- Classes (multi-label): `eligibility` 111 · `exclusion` 55 · `deadline` 38 · `document` 63 · `amount` 30 · `process` 91 · `other` 121.

| Notice | Sentences |
|---|---:|
| Soongsil University — 2027-1 on-campus scholarships | 77 |
| Sejong University — 2027-1 National Scholarship I/II & Edelweiss II | 61 |
| Kyung Hee University — 2027 KC Future Scholarship Foundation | 36 |
| Yonsei University — 2027-1 University-Assigned Scholarship | 22 |
| Pukyong National University — 2027 Unhae Scholarship Foundation | 30 |
| Ewha Womans University — 2027-1 KOSAF National Scholarship | 56 |
| Hongik University — 2027-1 National Scholarship | 23 |
| Inha University — 2027-1 Ilwoo Foundation Scholarship (EN) | 63 |
| SUNY Korea — Spring 2027 Scholarship / Financial Aid (EN) | 28 |
| Handong Global University — 2027 Spring guide excerpt (EN) | 28 |

### Labelling method (honest disclosure)

- **One annotator.** Labels were drafted with the written cue guideline embedded in `research/build_dataset.py` (which mirrors how a careful reader scans for target lists, thresholds, documents, deadlines, exclusion wording), then reviewed sentence-by-sentence; 26 reviewed corrections are recorded with notes in `research/label_overrides.json`.
- No independent second labeller, so no inter-annotator agreement statistic exists. The guideline being rule-like is why the keyword baseline below scores high in-distribution.

## 2. Sentence classifier

Model: `TfidfVectorizer(analyzer='char_wb', ngram_range=(1,4), sublinear_tf=True)` + `TfidfVectorizer(analyzer='word', ngram_range=(1,2), sublinear_tf=True)` on lowercased text with digit runs collapsed to `0`, followed by one binary `LogisticRegression(class_weight='balanced', C=4)` per class (7th label `other` = no content label predicted). Exported to `data/model.json` (5,391 char terms, 747 word terms, 510 KB) and re-implemented in pure JS (`src/classifier.js`).

**Validation: 5-fold GroupKFold grouped by `notice_id`** — every sentence of a notice is in the same fold, so each fold tests on completely unseen notices.

| Class | Precision | Recall | F1 | Support |
|---|---:|---:|---:|---:|
| eligibility | 0.722 | 0.586 | 0.647 | 111 |
| exclusion | 0.553 | 0.473 | 0.510 | 55 |
| deadline | 0.750 | 0.553 | 0.636 | 38 |
| document | 0.741 | 0.318 | 0.444 | 63 |
| amount | 0.444 | 0.133 | 0.205 | 30 |
| process | 0.554 | 0.451 | 0.497 | 91 |
| other | 0.428 | 0.736 | 0.541 | 121 |
| **macro-F1 (7 classes)** | | | **0.497** | 424 |
| content macro-F1 (6 classes) | | | 0.490 | |

Per-fold macro-F1: 0.622 (held-out Soongsil), 0.409 (Hongik+Inha), 0.535 (Handong+Sejong), 0.464 (Ewha+SUNY), 0.428 (KHU+PKNU+Yonsei).

### Keyword baseline

A conventional keyword filter (one keyword list per class, OR-ed; `BASELINE_KEYWORDS` in `research/train_export.py`) gets **macro-F1 0.698** (eligibility 0.732, exclusion 0.817, deadline 0.723, document 0.810, amount 0.495, process 0.624, other 0.685).

**Reading this honestly:** the baseline is a hand-written rule set evaluated on the same notices the annotator read when inventing the cues, whereas the classifier is always tested on whole unseen notices. The classifier is therefore *not* a replacement for the rule layer — it is the “Reader” that colours sentences and supplies probabilities, while rule candidates are the **union of classifier labels and explicit condition patterns**, and anything unparsed becomes `UNPARSED → CHECK`. Target macro-F1 ≥ 0.85 from the planning document was **not reached**; the gap is real and is the main ML limitation of this build.

### Python ↔ JavaScript parity

20 fixtures (16 real sentences from 10 notices + 4 edge cases: short Korean, empty string, English GPA line, Korean date line). Max absolute probability difference **5.0 × 10⁻⁹** (only JSON rounding). Covered by `tests/unit/classifier_parity.test.mjs`.

## 3. Slot extraction

Production extractor `src/extract.js` vs the curated gold slots in `annotations.csv` (single annotator; gold updated to the documented extraction guideline after a review pass — see `build_dataset.py`).

| Field | Precision | Recall | F1 | Gold / predicted |
|---|---:|---:|---:|---:|
| date | 1.000 | 1.000 | 1.000 | 39 / 39 |
| gpa (with scale pair) | 1.000 | 1.000 | 1.000 | 2 / 2 |
| gpa_min | 1.000 | 1.000 | 1.000 | 3 / 3 |
| credits | 1.000 | 1.000 | 1.000 | 12 / 12 |
| percentile | 1.000 | 1.000 | 1.000 | 4 / 4 |
| income_max | 1.000 | 1.000 | 1.000 | 2 / 2 |
| income_band | 1.000 | 1.000 | 1.000 | 10 / 10 |
| income_range | 1.000 | 1.000 | 1.000 | 2 / 2 |
| age_max | 1.000 | 1.000 | 1.000 | 1 / 1 |
| birth_from | 1.000 | 1.000 | 1.000 | 1 / 1 |
| year_range | 1.000 | 1.000 | 1.000 | 4 / 4 |
| year_max | 1.000 | 1.000 | 1.000 | 2 / 2 |
| phone | 1.000 | 1.000 | 1.000 | 7 / 7 |
| doc | 1.000 | 1.000 | 1.000 | 38 / 38 |
| **micro** | **1.000** | **1.000** | **1.000** | 125 tp · 0 fp · 0 fn |

**Reading this honestly:** 1.000 means the production extractor and the gold slots follow the same written extraction guideline on the same 10 notices (in-distribution agreement), not that it extracts any unseen layout perfectly. It does validate the regex grammar, date/time parsing (including 2-digit years, `12. 16.(수) 16:00`, `By 2:00 PM January 8, 2027`), income band mapping (2027 reform: 가=1–3, 나=4–6, 다=7–8, 라=9, 마=10) and document normalisation.

## 4. End-to-end evaluation (notice × profile)

36 pairs = 9 bundled notices × 4 synthetic profiles. Gold verdicts were adjudicated by reading each notice against each profile (`research/e2e_gold.json` with notes), then compared with the real pipeline (`research/eval_e2e.mjs` imports the browser modules unchanged).

| Metric | Result |
|---|---:|
| Pairs | 36 |
| Agreement with gold | **34 / 36 (94.4%)** |
| **False green** (tool says `MEETS` when gold is `CHECK` or `DOES_NOT_MEET`) | **0** |
| False negative (`DOES_NOT_MEET` when gold is `MEETS`) | 1 |
| Verdict distribution | CHECK 19 · DOES_NOT_MEET 13 · MEETS 4 |

The 4 `MEETS` verdicts: Hongik National × (returning, enrolled, freshman) and Inha Ilwoo × international. Each requires at least one parsed `REQUIRED` rule and every `REQUIRED`/`EXCLUSION` rule `PASS`.

### The two mismatches (both in the safe direction)

| Pair | Hanjul | Gold | Why |
|---|---|---|---|
| Sejong National × freshman | `DOES_NOT_MEET` | `MEETS` | The notice exempts 신입생/편입생 from the grade standard (“성적 기준 미적용”), but Hanjul applies the common 6-credit/percentile-80 rule to everyone. False negative, not a false green. |
| Ewha National × freshman | `DOES_NOT_MEET` | `CHECK` | An incoming freshman has 0 credits; the notice lists 신입생 as an application row but does not say whether freshmen are exempt from the 12-credit/80-point standard. Gold says “ask”, Hanjul says “fail”. |

### Hero case: Soongsil internal × returning student

Profile: returning after leave, 3rd year, 18 credits, GPA 3.4/4.5, income bracket 4 (나), born 2004, engineering, Korean. Verdict: **CHECK 5 ITEMS**, never green:

| Rule | Type | What the notice says | Hanjul |
|---|---|---|---|
| R17 | EXCLUSION | “1) 2027학년도 1학기 전 등록휴학 후 복학생은 모든 장학금 선발에서 제외(등록대체)” | **CHECK** — the registered-leave history is not a profile field; `returning_registered_leave` triggers a phone script |
| R15 | UNPARSED | “가. 2027학년도 1학기 국가장학금을 신청하고 서류제출(가구원동의 포함)을 완료한 자” | CHECK — prerequisite action cannot be verified from the profile |
| R16 | REQUIRED | “나. … 등록금 납부 예정인 자” | CHECK — tuition payment plan is not a profile field |
| R21 | UNPARSED | “라. 정규등록 8학기 이내인 자…” | CHECK — semesters registered is not a profile field |
| R20 | UNPARSED | “※ 건축학부 건축학전공: 10학기인 자는…” | CHECK — Architecture special case, kept visible |

Passing rules include “신청대상: 2027학년도 1학기 재학생 및 복학예정자” (returning allowed) and “직전학기 15학점 이상” (18 ≥ 15 ✓ with the 4학년 8학기 12학점 exception attached).

## 5. Test & browser checks

- **Node unit tests: 51 tests, 51 pass** (`node --test tests/unit/*.test.mjs`) covering: SHA-256 & quote verification; segmentation; classifier parity & metadata; income band mapping; Korean/English date parsing incl. time; GPA scale conversion & mixed scales; credits exception; enrichment of conditions; unknown profile field → CHECK; exclusion status lists, returning-after-registered-leave, leave-cancel, not-enrolled; CHALLENGER (unresolved neighbour, resolved neighbour, inline exception); 3-valued aggregation (FAIL > CHECK > MEETS, zero rules → CHECK); expiry selection; check items with EN/KO scripts; `.ics` content & escaping; CSV; localStorage store; full pipeline invariants over all 9 notices (every rule quote verbatim + hash; no unknown profile is green; MEETS count = 4).
- **Playwright E2E: 39 checks, 39 pass** (`tests/e2e/e2e.py`, desktop 1440×1000 + mobile 390×844): console errors 0, page errors 0, **0 network requests after initial load**, privacy banner, 9 notices, glossary, quote → sentence flash, hero CHECK, phone script & calculation, checklist, timeline, copy button, `.ics` download with `VTIMEZONE Asia/Seoul`, CSV download, Hongik × returning MEETS, Hongik × international (income unknown) CHECK, Inha × international MEETS, PKNU × returning DOES NOT MEET, closed-notice banner, all-unknown profile CHECK, custom pasted notice, localStorage persistence & clearing, keyboard tab navigation (ArrowLeft/Right), no horizontal overflow at 390px on all views.
- Screenshots from the E2E run are in `evidence/` (with `thumbnail.png`).

## 6. Limitations

- Single annotator, 10 notices, 424 sentences — small; no significance tests.
- Classifier CV macro-F1 0.497 (10 unseen notices); the keyword baseline is stronger in-distribution but does not generalise beyond its keywords, which is why both are combined with conservative `UNPARSED` gating.
- Gold slots were reconciled to the documented extraction guideline (in-distribution 1.000).
- E2E gold has 36 pairs with 2 disagreements (both false negatives). There is no false-green case in this set, but the engine still cannot guarantee every possible notice is parsed; unmatched requirement wording falls to `CHECK` rather than green.
- No PDF/HWP file parsing; pasted text only. Structural table loss is possible.
- Not legal advice.
