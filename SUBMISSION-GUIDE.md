# Hanjul — Devpost & YouTube submission kit (ForgeHacks December 2026)

> **Do not submit yet.** The brief says: final Devpost submission and `entries.json` edit happen later, after the user sends the YouTube link. Everything below is copy-paste ready.

- **Track:** AI + Education
- **Live demo:** https://jin010511.github.io/hanjul/
- **Repository:** https://github.com/jin010511/hanjul
- **Video file:** `contest-board/projects/forgehacks-dec-2026/demo/hanjul-demo-1080p.mp4` (also `downloads/hanjul-demo-1080p.mp4`) — 1920×1080, 2:35, English TTS narration + burned-in captions
- **Thumbnail:** `contest-board/projects/forgehacks-dec-2026/evidence/thumbnail.png`

---

## 1. YouTube upload (user does this from the phone)

**File:** `downloads/hanjul-demo-1080p.mp4` · **Thumbnail:** `evidence/thumbnail.png` · **Visibility:** Public (required by Devpost) · **Category:** Education · **Language:** English · **Audience:** Not made for kids

### YouTube title (74 chars max; use this exactly)

```
Hanjul — Read the one line that decides your scholarship | ForgeHacks 2026
```

### YouTube description (copy separately)

```
Paste a scholarship notice. Hanjul extracts every eligibility rule with the exact sentence it came from, checks them against your profile, and answers MEETS ALL PARSED RULES / CHECK N ITEMS / DOES NOT MEET — never a guess, never without a quote. Runs entirely in your browser: no account, no upload, no external LLM, zero network requests after load.

Try it live: https://jin010511.github.io/hanjul/
Code: https://github.com/jin010511/hanjul
Built for ForgeHacks December 2026 (AI + Education), solo.

Chapters
0:00 One line in a 2,000-word notice
0:15 Same 2027 scholarship, different rules at every university
0:34 Reading a notice: colour-coded sentences, rule cards, quote hashes
0:53 The verdict: CHECK 5 ITEMS vs MEETS ALL PARSED RULES (and why green is blocked)
1:28 Calculations, copyable English/Korean phone scripts, checklist, .ics
1:47 How it works: own n-gram classifier + 3-valued rule engine + real numbers
2:17 Limits and what's next

Real 2027-1 notices collected from Soongsil, Sejong, Kyung Hee, Yonsei, Pukyong, Ewha, Hongik, Inha, SUNY Korea and Handong (sources in the repo). Quotes belong to the respective institutions. Example profiles are synthetic. Not legal advice — the scholarship office decides.

#ForgeHacks #EdTech #Scholarship #NLP #JavaScript #AI #Education
```

### YouTube tags (optional, comma-separated)

```
ForgeHacks, hackathon, scholarship, education, NLP, machine learning, JavaScript, local-first, privacy, Korean, accessibility
```

---

## 2. Devpost project page

### Title (≤ 60 characters)

```
Hanjul — The line that decides your scholarship
```
(47 characters)

### Short description / tagline

```
Paste a scholarship notice. Hanjul extracts every eligibility rule with its exact sentence, checks them against your profile, and answers MEETS / CHECK / DOES NOT MEET — with quotes, calculations and phone scripts. Runs entirely in your browser.
```

### Track

**AI + Education**

### "Try it out" links

- Live: `https://jin010511.github.io/hanjul/`
- Repo: `https://github.com/jin010511/hanjul`
- Video: `https://www.youtube.com/watch?v=<USER_YOUTUBE_ID>` ← **fill in after upload**

### Built with (tags)

```
javascript, html, css, nlp, machine-learning, education, scholarship, korean, github-pages, static-site, accessibility, privacy, human-in-the-loop
```

---

### Full written description (copy each section)

#### Inspiration

I'm a university student on leave. Last December I was reading a 2027-1 scholarship notice — about 2,000 words of Korean legalese — when one sentence hit me:

> **“전 등록휴학 후 복학생은 모든 장학금 선발에서 제외(등록대체)”**
> Students who return after a registered leave of absence are excluded from every scholarship.

I almost missed it. The same week, the *same* 2027 national scholarship read differently at other universities: one said “휴학생 등 모든 학적 신청가능” (all academic statuses may apply), another said “2027학년도에 휴학 계획이 없는 학생” (no plan to take a leave in 2027). GPAs appeared as “3.0/4.3(3.3/4.5)”, income as “9분위 이하('라구간' 이하)” while Korea was regrouping the 10-bracket scale into five bands (가~마), and an exclusion list sat in a separate parenthesis after the sentence that said “신청 불가”.

Students read these notices, search for the word “장학금”, and still cannot answer the only question that matters: **do I qualify?** They give up, or waste an application on a rule they missed, or lose the tuition because of a deadline buried in a footnote. Hanjul (한 줄, “one line”) reads the notice so the student can see the exact line that decides it.

#### What it does

Hanjul has three views on one page and never sends a byte anywhere:

1. **Notice** — open one of **nine real 2027-1 notices** (seven Korean, two English, collected 2026-12-21 with source URL and date) or paste your own. Every sentence is colour-coded: blue eligibility, red exclusion, amber deadline, green document, purple amount, grey process. Beside it, **Extracted rules** cards show an English condition, the original quote, the rule type (`REQUIRED`, `EXCLUSION`, `UNPARSED`, `DEADLINE`, `DOCUMENT`, `AMOUNT`, `PROCESS`, `WARNING`), classifier confidence, and a SHA-256 quote hash. Click a quote to jump to and flash the sentence; click a sentence to find its rule.
2. **Profile** — nine fields: academic status (enrolled, on leave, returning, graduating, incoming freshman, transfer, re-admitted, exchange, extended semester, partial enrolment), year, last-semester credits, GPA and scale (4.3 / 4.5), income bracket (1–10), birth year, major field, special status, nationality. **Every field can be “I don’t know”.** Four synthetic example profiles are included.
3. **Verdict** — one large three-valued stamp: **`MEETS ALL PARSED RULES`** (green, ✓, solid border), **`CHECK N ITEMS`** (amber, ?, dashed), **`DOES NOT MEET`** (red, ✗, double border). Below it: a rule-by-rule table with the calculation in monospace (`GPA 3.4/4.5 → 3.25/4.3 ≥ 3.0/4.3 ✓`); check items that each come with a **copyable phone script in English and Korean** quoting the sentence, the student’s situation, and the phone number parsed from the notice; a document checklist with issue-date validity quote; a deadline timeline with remaining days and a **`.ics` calendar** (`Asia/Seoul`, 24h reminder); a benefits summary; warnings; CSV export; print/PDF.

The iron rules, enforced by tests: any `UNPARSED` requirement, any unknown profile field, or any unresolved exception wording **blocks green** (→ `CHECK`); if no required rule can be parsed the verdict is `CHECK`, not green; exclusion sentences are re-checked by a **CHALLENGER** for `단,` / `제외` / `불가` / `unless` wording in the same or neighbouring sentence; every rule’s quote must be a **verbatim substring** of the notice (NFC + whitespace normalised) and is hashed — if the quote is not found, the rule is void.

#### How we built it

Everything runs in the browser as static HTML/CSS/vanilla ES modules on GitHub Pages — no build step, no server, no accounts, no LLM API.

```
text → segment → classify → extract slots → normalise predicates → CHALLENGER → 3-valued engine → verdict + receipt
```

- **Segment** (`src/segment.js`): splits lines and sentences while protecting dates (`2026. 12. 22.`) and decimals (`3.7`), and glues list markers (`1.`, `가.`, `①`) to their sentence.
- **Classifier** (`src/classifier.js`, `data/model.json`): trained in Python (`research/train_export.py`) on **424 sentences from 10 real 2027-1 notices** that I collected and labelled (7 multi-label classes; 70 multi-label rows). Features: `char_wb` 1–4 gram + word 1–2 gram TF-IDF (lowercase, digit runs collapsed to `0`, sublinear tf, L2), one-vs-rest logistic regression (`class_weight=balanced`, C=4). Exported to 510 KB of JSON (5,391 char + 747 word terms) and re-implemented in pure JavaScript. **Python ↔ JS probability parity: max difference 5×10⁻⁹ over 20 fixtures** — no runtime ML library.
- **Slots** (`src/extract.js`): regex grammar for Korean/English dates and times (2-digit years, weekday parentheses, `By 2:00 PM January 8, 2027`), GPA pairs `3.0/4.3(3.3/4.5)`, verbal GPA, credits with the 8th-semester exception, percentile, income (`N분위 이하`, `N구간까지`, `‘가’~‘라’`, bands), age/birth, year, major, nationality, enrolment statuses, documents, amounts, phones, emails. Includes the exact 2027 reform mapping: **가 = 1–3, 나 = 4–6, 다 = 7–8, 라 = 9, 마 = 10**.
- **Predicates** (`src/predicate.js`): the classifier labels are OR-ed with explicit text cues so a modest classifier can never hide a requirement; headings, intros and quota lines are not rules; subgroup allowances and “ask your college” notes become `WARNING`; credit exceptions are attached to the credits rule; planned later rounds (“2차 예정”) are not parsed as the current deadline.
- **CHALLENGER** (`src/challenger.js`): exception cues inline and in adjacent sentences; resolved by a neighbouring rule or the rule’s PASS becomes CHECK.
- **Engine** (`src/engine.js`): three-valued logic (PASS/FAIL/CHECK) with unknown propagation; GPA scale conversion `gpa × target/own` and worst/best-case bounds when the notice omits the scale; returning-student caution when a notice says “재학생” only; exclusion evaluator (status lists, `not_status`, returning after a registered leave, leave cancellation, major, unknown); cross-rule conflict check; nearest upcoming application deadline.
- **Receipt**: every rule keeps `rule_id`, original quote, quote SHA-256, parser/model version. `.ics` is generated in `src/calendar.js` with `VTIMEZONE Asia/Seoul`; CSV export in `src/csv.js`; profile/ticks only in `localStorage` with a clear button (`src/store.js`).

**Measured on the real notices (all in the repo):**
- 10 notices, 424 sentences, 70 multi-label rows; class support eligibility 111 · exclusion 55 · deadline 38 · document 63 · amount 30 · process 91 · other 121.
- Classifier **5-fold GroupKFold CV by notice**: macro-F1 **0.497**, content macro-F1 0.490 (eligibility 0.647, exclusion 0.510, deadline 0.636, document 0.444, amount 0.205, process 0.497, other 0.541).
- Slot extraction vs. curated guideline: micro-F1 **1.000** (125/125 slots; in-distribution).
- End-to-end: **36 notice × profile pairs**, human-adjudicated gold: agreement **34/36 (94.4%)**, **false greens 0**, 4 `MEETS` (Hongik × 3 profiles, Inha Ilwoo × international), 2 false negatives (safe direction).
- **51 Node unit tests** + **39 Playwright E2E checks** (1440px & 390px, console errors 0, zero network requests after initial load, no horizontal overflow at 390px, `.ics` and CSV downloads, localStorage persistence/clearing, keyboard tabs).

#### Challenges

1. **Exclusions hide in the next sentence.** Pukyong’s notice ends one line with “신청 불가” and puts “(복학생, 전학, 휴학, 졸업, 해외 교환학생, 군입대…)” in the next parenthesis; Inha has a “not eligible:” header followed by three bullets. I had to track bullet lists and, for every exclusion, take status words only from the clause next to the exclusion cue — otherwise the *subject* of the sentence (“재학예정인 학생 … 대학원생 제외”) gets misread as excluding enrolled students.
2. **Mixed GPA scales and missing scales.** Notices write “3.0/4.3(3.3/4.5)”. When only “GPA 3.7 or higher” is written, assuming 4.3 or 4.5 can be wrong. Hanjul converts with the displayed formula when scales are known, and otherwise uses worst/best-case bounds: PASS only if the profile clears the harder 4.3 interpretation, FAIL only if it misses the easier 4.5 interpretation, else CHECK.
3. **Income bracket reform.** From 2027-1 the numeric 1–10 brackets became five bands (가 1–3, 나 4–6, 다 7–8, 라 9, 마 10). Notices mix “9분위 이하” and “‘라구간’ 이하”. I verified the reform table against official university announcements and encode the mapping explicitly.
4. **Making green hard on purpose.** The temptation is to let the classifier decide. Instead, rule candidates are the union of classifier labels and text cues, anything unparseable becomes `UNPARSED → CHECK`, and the verdict is green only when at least one REQUIRED rule was parsed and every REQUIRED/EXCLUSION is PASS. That produces 19 CHECK verdicts out of 36 — on purpose.
5. **Honest ML under small data.** With 10 notices, holding out whole notices makes the classifier’s job hard (macro-F1 0.497). I kept the grouped CV, reported the shortfall from the 0.85 target, and used the model for colour/probabilities while a deterministic rule grammar does the deciding.
6. **Zero-network privacy.** No external fonts, no CDN, no analytics, no remote images; three local JSON fetches on load. Playwright counts all requests across every interaction and asserts zero after load.
7. **Bilingual phone scripts.** A student calling a Korean office needs Korean text quoting the exact sentence and their situation; the judge reading the demo needs English. Both are generated per check item from the rule quote and profile.

#### Accomplishments

- **Zero false greens** across 36 adjudicated notice × profile pairs; 34/36 agreement (the 2 misses are false negatives, not false greens).
- **All 236 extracted rules** across the 9 bundled notices (23 REQUIRED · 10 EXCLUSION · 4 UNPARSED · 14 DEADLINE · 34 DOCUMENT · 28 AMOUNT · 77 PROCESS · 46 WARNING) keep a verbatim quote verified by substring check and SHA-256 (unit-tested).
- **Real classifier, real inference**: 424 labelled sentences, grouped 5-fold CV, exported weights, pure-JS inference matching Python to 5×10⁻⁹.
- **A complete local-first experience**: pasted notice, colour-coded reading, rules, 3-valued verdict with calculations, phone scripts, checklist, timeline + `.ics`, CSV/print, localStorage with clear, 390px mobile layout, keyboard/aria-live accessibility, 0 console errors, 0 network requests after load.
- **A 2:35 English demo video** with burned-in captions, built from real screenshots and real evaluation numbers.
- **Honest documentation**: EVAL.md with per-class tables and limitations, ADAPTION.md and BUILT-WITH-VIXENTIO.md stating that sponsor perks were not received and not used.

#### What we learned

- “AI reads, rules decide, the sentence is the receipt” is not a slogan — it dictates the architecture. A 424-sentence classifier is good at colouring and flagging, not at guaranteeing eligibility; the guarantee comes from conservative gating and verbatim quotes.
- Uncertainty must have a UI, not just a label. The `CHECK N ITEMS` path — with a quote, a calculation, and a phone script — is the product, not a failure state.
- Korean scholarship notices are a stress test for Korean NLP: no spaces inside numbers (`3.0/4.3(3.3/4.5)`), dates with weekday parentheses (`12. 16.(수) 16:00`), list markers on their own lines, tables flattened into text, and two income-bracket vocabularies in the same sentence.
- Writing the evaluator before trusting the feature paid off: dead-line parsing of “2차 예정”, income table cells, and exclusion subjects were caught by tests and human gold pairs, not by eyeballing.

#### What’s next

- **More notices, more languages**: expand the labelled set beyond 10 notices (including English templates) and add per-notice holdout reporting; keep the single-annotator limitation visible until a second labeller joins.
- **PDF / HWP upload** with layout retention (currently pasted text only; tables can lose structure).
- **Office verification loop**: log the answer you get when you call, and share verified clarifications back (with the quote).
- **Better classifier**: compare against a fine-tuned model on the same grouped folds if credits/access are available (see `docs/ADAPTION.md`), while keeping runtime local and no API keys in the browser.
- **University-specific checklists** and multi-language UI.

#### Built with

`javascript` · `html` · `css` · `nlp` · `machine-learning` · `education` · `scholarship` · `korean` · `github-pages` · `static-site` · `accessibility` · `privacy` · `human-in-the-loop` · scikit-learn (offline training only)

#### How we used AI

- Built for ForgeHacks December 2026 by an AI coding assistant (Pickle) in the user’s workspace, using AI coding tools for implementation, notice extraction, tests, documentation and video; the user chose the concept (“Hanjul”) and enforced the principles (honest uncertainty, no hallucinated answers, no automatic submission).
- The app **does not call any LLM or paid API**: its only learned component is the sentence classifier trained in `research/train_export.py` on the 424-sentence dataset and exported to `data/model.json`; inference is pure JavaScript in `src/classifier.js`.
- **Adaption was not used** (500-credit perk not received; no account/credits). **Vixentio was not used** (perk not received). Details and an honest plan are in `docs/ADAPTION.md` and `docs/BUILT-WITH-VIXENTIO.md`.
- All notice texts are public documents collected from official university pages on 2026-12-21; example profiles are synthetic; no real student data was collected.

#### Limitations & ethics

- Not legal advice: Hanjul only structures the notice’s own sentences and shows the quote; the scholarship office decides.
- Single annotator, 10 notices, 424 sentences — small; no independent double labelling.
- Classifier grouped-CV macro-F1 0.497 (target was 0.85): reported honestly; mitigated by rule-cue union + `UNPARSED → CHECK`.
- Pasted text only; no PDF/HWP parsing.
- Conservative: 19 of 36 pairs are `CHECK`; 2 of 36 differ from gold, both false negatives (Sejong × freshman, Ewha × freshman).
- Every quoted sentence belongs to the respective university/foundation and is reproduced for the demo; source URLs are in `research/sources.json` and `data/notices.json`.

#### Sources

- Soongsil University 2027-1 on-campus scholarships — https://ai.ssu.ac.kr/api-server/resource/download/478
- Sejong University 2027-1 National Scholarship I/II & Edelweiss II — https://www.sejong.ac.kr/kor/intro/notice7.do?articleNo=897688&mode=view
- Kyung Hee University KC Future Scholarship Foundation — https://janghak.khu.ac.kr/janghak/user/bbs/BMSR00040/view.do?boardId=560090&menuNo=12300032
- Yonsei University 2027-1 University-Assigned Scholarship — https://www.yonsei.ac.kr/bbs/sc/58/945040/artclView.do
- Pukyong National University 2027 Unhae Scholarship Foundation — https://itc.pknu.ac.kr/html/06/01.php?category_idx=0&idx=529&keyword=&mode=read&pagenum=0&search_select=
- Ewha Womans University 2027-1 KOSAF National Scholarship — https://cmsguide.ewha.ac.kr/naturea/data/notice.do?articleNo=803420&mode=view
- Hongik University 2027-1 National Scholarship — https://www.hongik.ac.kr/kr/newscenter/notice.do?articleNo=160513&mode=view&noCat=24
- Inha University 2027-1 Ilwoo Foundation Scholarship (EN) — https://eng.inha.ac.kr/bbs/kr/8/46484/artclView.do
- SUNY Korea Spring 2027 Scholarship / Financial Aid — https://www.sunykorea.ac.kr/en/html/sub03/030507.html?GotoPage=1&mode=V&no=b5baab48df6869ed11d3ca8482deb6a2
- Handong Global University 2027 Spring Admission Guide (scholarships excerpt) — https://www.handong.edu/ext/bbs/download.dcp?id=16397
- 2027 학자금 지원구간 개편 (5구간 가~마, 가=1~3 / 나=4~6 / 다=7~8 / 라=9 / 마=10): BaekSeok Culture University notice 2026-11-23, SNU notice 2026-09-28 (cross-checked; mapping used in `src/extract.js`).

All collected 2026-12-21 KST.

---

## 3. Devpost gallery (upload 8 images from `evidence/`)

| # | File | Caption |
|---|---|---|
| 1 | `evidence/thumbnail.png` | Hanjul — Read the one line that decides your scholarship. AI reads, rules decide, the sentence is the receipt. |
| 2 | `evidence/01-notice-desktop-1440.png` | Notice view: nine real 2027-1 notices, colour-coded sentences, extracted rules with verbatim quotes and SHA-256 hashes. |
| 3 | `evidence/03-verdict-check-desktop-1440.png` | Hero case — Soongsil internal × returning student: CHECK 5 ITEMS, never green. One sentence excludes returning students after a registered leave. |
| 4 | `evidence/04-verdict-meets-desktop-1440.png` | Hongik National × returning student: MEETS ALL PARSED RULES — green only because every parsed rule passes and nothing is unknown or unparsed. |
| 5 | `evidence/10-verdict-meets-inha-desktop-1440.png` | Inha Ilwoo × international student: MEETS ALL PARSED RULES with GPA conversion and credit threshold shown. |
| 6 | `evidence/12-check-card-script.png` | Each check item comes with copyable English and Korean phone scripts quoting the sentence, the profile and the phone number from the notice. |
| 7 | `evidence/06-notice-mobile-390.png` | 390px mobile layout: colour-coded notice, no horizontal overflow. |
| 8 | `evidence/11-rule-jump-highlight-desktop-1440.png` | Clicking a rule quote jumps to and flashes the exact sentence in the notice. |

Optional extras: `evidence/14-deadline-timeline.png`, `evidence/13-document-checklist.png`, `evidence/02-profile-desktop-1440.png`, `demo/frame_check_22.png` (pipeline + real numbers).

---

## 4. Checklist before clicking Submit on Devpost

- [ ] User uploaded `hanjul-demo-1080p.mp4` to YouTube as **Public**, pasted the title/description above, and sent the link.
- [ ] Live demo `https://jin010511.github.io/hanjul/` returns HTTP 200 and console errors 0.
- [ ] GitHub repo `https://github.com/jin010511/hanjul` is public with README rendered.
- [ ] Devpost: title (≤60 chars), short description, track **AI + Education**, video link, repo link, live link, written description (sections above), 8 gallery images with captions, Built with tags.
- [ ] Do **not** edit `entries.json` until the Devpost submission is actually completed (5/5 step check), then add the row and save screenshots to `evidence/`.
