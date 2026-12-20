# Architecture — Hanjul

Hanjul is a static, build-free web app: HTML + CSS + vanilla ES modules. Data is loaded once from bundled JSON files; after that the page makes **zero network requests**. There is no server, no account, no LLM API, no analytics and no external font.

```
┌──────────────────────────── browser tab (local only) ────────────────────────────┐
│ index.html + styles.css                                                          │
│ app.js  ── fetch once: data/notices.json · data/profiles.json · data/model.json  │
│                                                                                  │
│  Notice  ──► segment.js  ──► classifier.js (TF-IDF + logistic regression, pure JS)│
│                 │               │                                                │
│                 │               ├─ colour-coded sentences (Reader)              │
│                 ▼               ▼                                                │
│            extract.js  ──► predicate.js  ──► challenger.js                        │
│            (slots, regex)  (rules + quote + sha256) (exception cues)             │
│                                                   │                              │
│                                                   ▼                              │
│                                              engine.js  (3-valued logic)         │
│                                    ┌──────────────┼──────────────┐               │
│                                    ▼              ▼              ▼               │
│                              Verdict stamp   Check items     calendar.js (.ics)  │
│                              rule table      phone scripts   csv.js · print      │
│                                                                                  │
│ Profile ── store.js (localStorage: profile, ticks, custom text; clear button)     │
└──────────────────────────────────────────────────────────────────────────────────┘
```

## Modules

| Module | Responsibility |
|---|---|
| `src/segment.js` | Split notice text into sentence/list items. Protects dates (`2026. 12. 22.`), decimals (`3.7`), and glues list markers (`1.`, `가.`, `①`) to the following sentence. |
| `src/classifier.js` | Pure-JS inference for `data/model.json`: `char_wb` 1–4 + word 1–2 TF-IDF (lowercase, digits → `0`, sublinear tf, L2), sigmoid per class at threshold 0.5. Mirrors scikit-learn `TfidfVectorizer` + `LogisticRegression` (parity max diff 5e-9). |
| `src/extract.js` | Deterministic slot extraction: dates/times (Korean & English, 2-digit years, weekday parentheses, AM/PM), GPA pairs `3.0/4.3(3.3/4.5)`, verbal GPA, credits + 8th-semester exception, percentile, income (`N분위 이하`, `N구간까지`, `‘가’~‘라’`, band chars), age/birth, year, major, nationality, enrollment statuses, documents, amounts, phones, emails. Also the 2027 income band table (가=1–3, 나=4–6, 다=7–8, 라=9, 마=10). |
| `src/predicate.js` | Rule builder. For each segment: classifier labels are OR-ed with explicit text cues (so a weak classifier can never hide a requirement). Produces typed rules: `REQUIRED`, `EXCLUSION`, `UNPARSED`, `DEADLINE`, `DOCUMENT`, `AMOUNT`, `PROCESS`, `WARNING`. Every rule stores `quote`, `quote_sha256`, `quoteVerified`, `confidence`, `parser_version`. Headings/intros/quota notes are not rules. Conditional notes (subgroup allowances, “ask your college”) become `WARNING`, never verdict rules. Credit exceptions are attached to the credits rule. Later planned rounds (“2차 예정”) are excluded from deadline parsing. |
| `src/challenger.js` | CHALLENGER: scans inline and neighbouring exception cues (`단,`, `다만`, `제외`, `불가`, `않는`, `아닌`, `unless`, `however` …). Resolved by a neighbouring rule → link; not resolved → the rule's `PASS` is downgraded to `CHECK`. |
| `src/engine.js` | Three-valued engine (`PASS` / `FAIL` / `CHECK`) with unknown propagation. GPA scale conversion (`gpa × target/own`) and worst/best-case bounds when the notice omits the scale. Income threshold/range. Returning-student caution when a notice says 재학생 only. Exclusion term evaluator (status, `not_status`, `returning_registered_leave`, `leave_cancel`, `major`, `unknown`). Cross-rule conflict check (enrollment FAIL → CHECK when another rule's quote mentions that status). Verdict aggregation and expiry (nearest upcoming application deadline). |
| `src/calendar.js` | RFC 5545 `.ics` with `VTIMEZONE Asia/Seoul`, one `VEVENT` + 24h `VALARM` per deadline. |
| `src/csv.js` | CSV escaping + summary sheet (verdict, rules with calculations, deadlines, documents, check items). |
| `src/store.js` | `localStorage` (`hanjul.v1.*`) for profile, selected notice, checklist ticks, pasted notice; `clearAll()`. |
| `src/hash.js` | Synchronous SHA-256 (UTF-8) + quote normalisation (`NFC` + whitespace collapse) and substring verification. |
| `src/glossary.js` | Korean scholarship terms in plain English. |
| `src/app.js` | UI controller: tabs (keyboard ArrowLeft/Right/Home/End), notice list, pasted notice, rules filter, sentence ↔ rule linking, profile form (every field has “I don't know”), presets, verdict rendering, copy buttons, `.ics`/CSV/print export, `aria-live` announcements. |

## Rule grammar

Conditions on `REQUIRED` rules (`conditions[]`, AND-ed):

`enrollment_in` · `nationality_in` · `gpa_min` (with `alternatives[]` for mixed scales, or `scale: null` bounds) · `credits_min` (with `exceptions[]`) · `percentile_min` · `income_max` · `income_range` · `age_max` (with `birthFrom`) · `year_range` · `year_max` · `major_in` (with `restricted` flag) · `no_leave_plan` · `tuition_payment_planned` · `semesters_registered_max`.

Exclusion terms: `status` · `not_status` · `returning_registered_leave` · `leave_cancel` · `major` · `unknown`.

Decision table:

| Condition | Verdict |
|---|---|
| Any evaluated rule `FAIL` | `DOES NOT MEET` (count = failing rules) |
| No `REQUIRED` rule parsed | `CHECK 1 ITEM` (“No parseable requirement…”) |
| Any `REQUIRED`/`UNPARSED`/`EXCLUSION` is `CHECK` | `CHECK N ITEMS` |
| ≥1 `REQUIRED` rule and all `PASS` | `MEETS ALL PARSED RULES` |

## Quote verification

`quote_sha256 = sha256(normalize_quote(quote))`, `normalize_quote` = Unicode NFC + collapse whitespace + trim. `verifyQuote(quote, notice.text)` must be true, otherwise the rule gets `quoteVerified: false` and is **voided** in `app.js` / evaluation (`!rule.voided`). Unit tests assert every rule over all 9 bundled notices is verbatim and hashed.

## Privacy model

- No server, no cookies, no analytics, no third-party scripts, no webfonts, no remote images.
- Three local JSON fetches on load (notices, profiles, model); **Playwright asserts 0 requests afterwards** across all UI interactions, downloads and reload interactions.
- The pasted notice and profile never leave the tab; persistence is only `localStorage` under `hanjul.v1.*` with a “Clear saved data” button (verified to remove every key).

## Accessibility & responsiveness

- `role=tablist`/`tab`/`tabpanel` with arrow-key navigation; skip link; visible `:focus-visible` outlines; `aria-live` verdict announcements; keyboard Enter/Space on sentence/quote links; `prefers-reduced-motion` disables smooth scrolling.
- Three distinct verdict channels: colour + icon + border style + wording (✓ solid green / ? dashed amber / ✗ double red).
- Breakpoints at 1180 / 860 / 430 px; E2E checks zero horizontal overflow at 390×844 on Notice, Profile and Verdict; screenshots for 390px and 1440px in `evidence/`.
- Print stylesheet hides chrome and exports the verdict cleanly.

## Build environment notes

This is a build-free static site; `tests/e2e/e2e.py` needs Python Playwright with Chromium and satisfies `LD_LIBRARY_PATH` when run in a sandbox without system libs. `tests/unit/*.test.mjs` need Node ≥ 18 and no packages.
