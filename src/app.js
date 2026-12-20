// Hanjul — UI controller (vanilla ES module, no framework, no build).
// Loads bundled JSON (notices, profiles, model.json) once, then everything runs locally.

import { loadModel } from './classifier.js';
import { buildSegments } from './segment.js';
import { buildRules, PARSER_VERSION, profileSummaryLine, STATUS_EN } from './predicate.js';
import { runChallenger } from './challenger.js';
import { evaluateRules, decide, buildCheckItems, expiryInfo } from './engine.js';
import { buildIcs } from './calendar.js';
import { buildSummaryCsv, downloadText } from './csv.js';
import { bracketToBand } from './extract.js';
import { GLOSSARY } from './glossary.js';
import * as store from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const UNKNOWN = 'unknown';
const EMPTY_PROFILE = {
  enrollment: UNKNOWN, year: UNKNOWN, credits: UNKNOWN, gpa: UNKNOWN, gpaScale: UNKNOWN,
  income: UNKNOWN, birthYear: UNKNOWN, major: UNKNOWN, special: UNKNOWN, nationality: UNKNOWN,
};

const FIELDS = [
  { key: 'enrollment', label: 'Academic status', ko: '학적', type: 'select', source: 'enrollment' },
  { key: 'year', label: 'Year', ko: '학년', type: 'number', min: 1, max: 6 },
  { key: 'credits', label: 'Credits last semester', ko: '직전학기 이수학점', type: 'number', min: 0, max: 30 },
  { key: 'gpa', label: 'GPA', ko: '평점', type: 'number', step: 0.01, min: 0, max: 4.5 },
  { key: 'gpaScale', label: 'GPA scale', ko: '척도', type: 'select', source: 'gpaScale' },
  { key: 'income', label: 'Income bracket (1–10)', ko: '소득구간', type: 'income' },
  { key: 'birthYear', label: 'Birth year', ko: '출생연도', type: 'number', min: 1950, max: 2015 },
  { key: 'major', label: 'Major field', ko: '전공계열', type: 'select', source: 'major' },
  { key: 'special', label: 'Special status', ko: '특수상태', type: 'select', source: 'special' },
  { key: 'nationality', label: 'Nationality', ko: '국적', type: 'select', source: 'nationality' },
];

const state = {
  notices: [],
  profilesData: null,
  classifier: null,
  notice: null,
  customNotice: null,
  profile: { ...EMPTY_PROFILE },
  view: 'notice',
  filter: 'all',
  checks: {},
  base: null,      // { segments, classified, rules, deadlines, phones, emails }
  analysis: null,  // { evaluated, decided, checkItems, expiry, docs, amounts, warnings }
};

const NOW = () => new Date();

/* ------------------------------------------------------------------ helpers */
function announce(msg) {
  const lr = $('#live-region');
  if (!lr) return;
  lr.textContent = '';
  setTimeout(() => { lr.textContent = msg; }, 30);
}
function money(n) { return Number(n).toLocaleString('en-US'); }

function labelForSegment(segId, classified, rules) {
  const rule = rules.find((r) => r.segmentId === segId);
  if (rule) {
    const map = { REQUIRED: 'eligibility', UNPARSED: 'unparsed', EXCLUSION: 'exclusion', WARNING: 'exclusion', DEADLINE: 'deadline', DOCUMENT: 'document', AMOUNT: 'amount', PROCESS: 'process' };
    if (map[rule.type]) return map[rule.type];
  }
  const c = classified.find((x) => x.seg.id === segId);
  if (!c) return 'other';
  if (c.cls.labels[0] && c.cls.labels[0] !== 'other') return c.cls.labels[0];
  return c.cls.topProb >= 0.5 ? c.cls.top : 'other';
}

/* ------------------------------------------------------------------ pipeline */
function buildBase(notice) {
  const segments = buildSegments(notice.text);
  const { rules, deadlines, phones, emails, classified } = buildRules(segments, state.classifier);
  runChallenger(rules, classified);
  // Quote verification: a rule whose quote is not verbatim in the notice is voided
  for (const r of rules) { if (!r.quoteVerified) r.voided = true; }
  return { segments, classified, rules, deadlines, phones, emails };
}

function analyse() {
  if (!state.notice) { state.analysis = null; return; }
  if (!state.base) state.base = buildBase(state.notice);
  const { rules, deadlines, phones, emails } = state.base;
  const evaluated = evaluateRules(rules, state.profile).filter((e) => !e.rule.voided);
  const decided = decide(evaluated, rules, state.profile);
  const expiry = expiryInfo(deadlines, NOW());
  const checkItems = buildCheckItems(decided, state.notice, state.profile);
  const docs = [];
  for (const r of rules) {
    if (r.type === 'DOCUMENT' && r.docs) for (const d of r.docs) if (!docs.some((x) => x.name === d)) docs.push({ name: d, ruleId: r.id, segmentId: r.segmentId, validity: r.validity ? r.quote : null });
  }
  const amounts = rules.filter((r) => r.type === 'AMOUNT');
  const warnings = rules.filter((r) => r.type === 'WARNING');
  state.analysis = { evaluated, decided, checkItems, expiry, docs, amounts, warnings, phones, emails };
}

/* ------------------------------------------------------------------ notice view */
function renderNoticeList() {
  const ul = $('#notice-list');
  const count = state.notices.length + (state.customNotice ? 1 : 0);
  $('#notice-count').textContent = `(${count})`;
  const items = [];
  if (state.customNotice) {
    items.push(`<li><button type="button" class="notice-btn" data-notice="custom" aria-current="${state.notice && state.notice.id === 'custom'}">
      <span class="nb-inst">Pasted notice</span><span class="nb-title">Your own pasted text</span><span class="nb-meta">local only</span></button></li>`);
  }
  for (const n of state.notices) {
    const active = state.notice && state.notice.id === n.id;
    items.push(`<li><button type="button" class="notice-btn" data-notice="${esc(n.id)}" aria-current="${active}">
      <span class="nb-inst">${esc(n.institution)}</span>
      <span class="nb-title">${esc(n.title_en)}</span>
      <span class="nb-meta">${esc(n.lang)} · ${esc(n.date)} · ${n.id === 'sunykorea_spring2027' ? 'notice' : 'notice'}</span>
    </button></li>`);
  }
  ul.innerHTML = items.join('');
}

function renderNotice() {
  const n = state.notice;
  if (!n) return;
  $('#notice-institution').textContent = n.institution + (n.institution_ko ? ` · ${n.institution_ko}` : '');
  $('#notice-title-en').textContent = n.title_en;
  $('#notice-title-ko').textContent = n.title_ko || '';
  const expiry = state.analysis ? state.analysis.expiry : null;
  const badge = $('#notice-status');
  if (expiry) {
    if (expiry.closed) { badge.textContent = `CLOSED ${expiry.daysAgo}d AGO`; badge.className = 'status-badge status-closed'; }
    else { badge.textContent = `OPEN · ${expiry.daysLeft} DAYS LEFT`; badge.className = 'status-badge status-open'; }
  } else { badge.textContent = 'DEADLINE NOT PARSED'; badge.className = 'status-badge'; }
  const src = $('#notice-source-line');
  if (n.url) {
    src.innerHTML = `Collected ${esc(n.collected_at)} · <a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">source ↗</a>`;
  } else { src.textContent = 'Pasted by you — processed locally, nothing uploaded.'; }

  // body grouped by notice line
  const { classified, rules } = state.base;
  const byLine = new Map();
  for (const c of classified) {
    const line = c.seg.line;
    if (!byLine.has(line)) byLine.set(line, []);
    byLine.get(line).push(c);
  }
  const html = [];
  for (const [, items] of Array.from(byLine.entries()).sort((a, b) => a[0] - b[0])) {
    const spans = items.map((c) => {
      const lbl = labelForSegment(c.seg.id, classified, rules);
      const title = c.cls.labels.join(', ') + ' · ' + (c.cls.topProb * 100).toFixed(0) + '%';
      return `<span class="seg label-${lbl}" id="seg-${c.seg.id}" data-seg="${c.seg.id}" tabindex="0" role="button" title="${esc(title)}">${esc(c.seg.text)}</span>`;
    });
    html.push(`<p class="notice-line">${spans.join(' ')}</p>`);
  }
  $('#notice-body').innerHTML = html.join('');
  if (n.lang === 'en') $('#notice-body').setAttribute('lang', 'en'); else $('#notice-body').setAttribute('lang', 'ko');
}

function renderRules() {
  const list = $('#rule-list');
  const rules = state.base ? state.base.rules : [];
  const shown = state.filter === 'all' ? rules : rules.filter((r) => r.type === state.filter);
  $('#rule-count').textContent = `(${rules.length})`;
  if (!shown.length) { list.innerHTML = '<p class="empty-state">No rules of this type in this notice.</p>'; return; }
  list.innerHTML = shown.map((r) => {
    const bid = esc(r.id);
    return `<article class="rule-card type-${r.type}" id="rule-${bid}" data-rule="${bid}">
      <div class="rule-head">
        <span class="rule-id">${bid}</span><span class="type-badge">${r.type}</span>
        <span class="conf">conf ${(r.confidence || 0).toFixed(2)}</span>
        ${r.quoteVerified ? '' : '<span class="rule-bad">QUOTE NOT FOUND — VOID</span>'}
      </div>
      <p class="rule-summary">${esc(r.summary)}</p>
      <blockquote class="rule-quote" data-goto="${esc(r.segmentId)}" tabindex="0" role="button" aria-label="Jump to sentence ${esc(r.segmentId)}">${esc(r.quote)}</blockquote>
      <div class="rule-foot"><span>${esc(r.quote_sha256.slice(0, 12))}…</span><span>${r.quoteVerified ? 'quote verified' : 'void'}</span></div>
    </article>`;
  }).join('');
}

function renderGlossary() {
  $('#glossary-list').innerHTML = GLOSSARY.map(([k, v]) => `<dt lang="ko">${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
}

function gotoSegment(segId, opts = {}) {
  if (!segId) return;
  const segEl = document.getElementById(`seg-${segId}`);
  if (!segEl) return;
  if (state.view !== 'notice') switchView('notice', false);
  requestAnimationFrame(() => {
    segEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    $$('.seg.flash').forEach((el) => el.classList.remove('flash'));
    segEl.classList.add('flash');
    setTimeout(() => segEl.classList.remove('flash'), 2200);
  });
  announce(`Jumped to sentence ${segId}`);
}

function focusRule(segId) {
  const rule = state.base && state.base.rules.find((r) => r.segmentId === segId);
  $$('.seg.active-rule').forEach((el) => el.classList.remove('active-rule'));
  const segEl = document.getElementById(`seg-${segId}`);
  if (segEl) segEl.classList.add('active-rule');
  if (rule) {
    const card = document.getElementById(`rule-${rule.id}`);
    if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.style.outline = '2px solid var(--red)'; setTimeout(() => { card.style.outline = ''; }, 1500); }
    announce(`Rule ${rule.id}: ${rule.summary}`);
  } else if (segEl) {
    const c = state.base.classified.find((x) => x.seg.id === segId);
    const lbl = c ? c.cls.labels.join(', ') : 'other';
    announce(`No extracted rule for sentence ${segId} (classified as ${lbl}).`);
  }
}

/* ------------------------------------------------------------------ profile view */
function renderProfileForm() {
  const schema = state.profilesData.schema;
  const html = FIELDS.map((f) => {
    const val = state.profile[f.key];
    const isUnknown = val === UNKNOWN || val === undefined || val === null || val === '';
    let control = '';
    if (f.type === 'select') {
      const opts = schema[f.source].map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(val ?? UNKNOWN) ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
      control = `<select id="pf-${f.key}" data-field="${f.key}" aria-label="${esc(f.label)}">${opts}</select>`;
    } else if (f.type === 'income') {
      const opts = [];
      for (let i = 1; i <= 10; i++) opts.push(`<option value="${i}" ${Number(val) === i ? 'selected' : ''}>${i} (${bracketToBand(i)})</option>`);
      opts.push(`<option value="${UNKNOWN}" ${isUnknown ? 'selected' : ''}>I don’t know (모름)</option>`);
      control = `<select id="pf-income" data-field="income" aria-label="Income bracket">${opts.join('')}</select>`;
    } else {
      const v = isUnknown ? '' : esc(val);
      control = `<input id="pf-${f.key}" type="number" data-field="${f.key}" value="${v}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} ${f.step ? `step="${f.step}"` : ''} placeholder="—" aria-label="${esc(f.label)}" ${isUnknown ? 'disabled' : ''}>
        <label class="unknown-toggle"><input type="checkbox" data-unknown-for="${f.key}" ${isUnknown ? 'checked' : ''}> I don’t know</label>`;
    }
    let help = '';
    if (f.key === 'income' && !isUnknown) help = `2027 band: ${bracketToBand(Number(val))}`;
    if (f.key === 'birthYear' && !isUnknown) help = `Age in 2027 ≈ ${2027 - Number(val)}`;
    if (f.key === 'gpa' && !isUnknown) help = `Scale: ${state.profile.gpaScale}`;
    return `<div class="field">
      <label for="pf-${f.key}">${esc(f.label)} <span class="field-ko" lang="ko">${esc(f.ko)}</span></label>
      ${control}
      ${help ? `<span class="field-help">${esc(help)}</span>` : ''}
    </div>`;
  });
  $('#profile-fields').innerHTML = html.join('');
  updateProfileSummary();
}

function updateProfileSummary() {
  const line = profileSummaryLine(state.profile);
  $('#profile-summary-line').textContent = line ? `Profile: ${line}` : 'Profile is empty — every field is “I don’t know”.';
}

function renderPresets() {
  $('#preset-buttons').innerHTML = state.profilesData.presets.map((p) => `<button type="button" class="preset-btn" data-preset="${esc(p.id)}" title="${esc(p.note)}">${esc(p.name)}</button>`).join('');
}

function onProfileChange(e) {
  const t = e.target;
  if (t.matches('[data-unknown-for]')) {
    const key = t.getAttribute('data-unknown-for');
    state.profile[key] = t.checked ? UNKNOWN : (t.checked ? UNKNOWN : (state.profile[key] === UNKNOWN ? '' : state.profile[key]));
    if (!t.checked && state.profile[key] === '') state.profile[key] = '';
    store.saveProfile(state.profile);
    renderProfileForm();
    return;
  }
  if (t.matches('[data-field]')) {
    const key = t.getAttribute('data-field');
    const raw = t.value;
    if (t.tagName === 'SELECT') {
      state.profile[key] = raw === UNKNOWN ? UNKNOWN : raw;
    } else {
      state.profile[key] = raw === '' ? UNKNOWN : Number(raw);
    }
    store.saveProfile(state.profile);
    if (key === 'birthYear' || key === 'income' || key === 'gpa' || key === 'gpaScale') renderProfileForm();
    else updateProfileSummary();
  }
}
function onProfileBlur(e) {
  const t = e.target;
  if (t.matches('input[type="number"][data-field]')) {
    const key = t.getAttribute('data-field');
    const raw = t.value.trim();
    if (raw === '') { state.profile[key] = UNKNOWN; store.saveProfile(state.profile); renderProfileForm(); }
  }
}

function applyPreset(id) {
  const p = state.profilesData.presets.find((x) => x.id === id);
  if (!p) return;
  state.profile = { ...EMPTY_PROFILE, ...p.profile };
  store.saveProfile(state.profile);
  renderProfileForm();
  announce(`Loaded example profile: ${p.name}`);
  if (state.view === 'verdict') renderVerdict();
}

/* ------------------------------------------------------------------ verdict view */
function renderVerdict() {
  const root = $('#verdict-root');
  if (state.notice) analyse();
  if (!state.notice || !state.analysis) {
    root.innerHTML = '<p class="empty-state">Choose a notice first — then Hanjul will show its verdict here.</p>';
    return;
  }
  const { evaluated, decided, checkItems, expiry, docs, amounts, warnings, phones, emails } = state.analysis;
  const v = decided.verdict;
  const vClass = v === 'MEETS' ? 'stamp-meets' : v === 'CHECK' ? 'stamp-check' : 'stamp-fail';
  const vIcon = v === 'MEETS' ? '✓' : v === 'CHECK' ? '?' : '✗';
  const vTitle = v === 'MEETS' ? 'MEETS ALL PARSED RULES' : v === 'CHECK' ? `CHECK ${decided.count} ITEM${decided.count === 1 ? '' : 'S'}` : 'DOES NOT MEET';
  const nReq = evaluated.filter((e) => e.rule.type === 'REQUIRED' && e.status === 'PASS').length;
  const vSub = v === 'MEETS'
    ? `Every one of the ${nReq} parsed requirement${nReq === 1 ? '' : 's'} passes. Read the warnings and deadlines below before applying.`
    : v === 'CHECK'
      ? 'At least one required rule is unknown, unparsed, or has exception wording. Hanjul never shows green until every rule passes.'
      : `${decided.count} parsed rule${decided.count === 1 ? '' : 's'} fail for this profile — see the failed rows below.`;
  announce(`Verdict: ${vTitle.replace(/\s+/g, ' ')}.`);

  const parts = [];
  parts.push(`<div class="stamp ${vClass}" role="status">
      <div class="stamp-icon" aria-hidden="true">${vIcon}</div>
      <div><h2>${esc(vTitle)}</h2><p>${esc(vSub)}</p></div>
    </div>`);

  if (expiry) {
    if (expiry.closed) parts.push(`<div class="verdict-banner banner-closed"><strong>Application closed ${expiry.daysAgo} day${expiry.daysAgo === 1 ? '' : 's'} ago</strong> — deadline ${esc(expiry.deadline.date)}${expiry.deadline.time ? ' ' + esc(expiry.deadline.time) : ''} KST (rule ${esc(expiry.ruleId)}). The verdict below is for reference.</div>`);
    else parts.push(`<div class="verdict-banner banner-open"><strong>${expiry.daysLeft} day${expiry.daysLeft === 1 ? '' : 's'} left</strong> — deadline ${esc(expiry.deadline.date)}${expiry.deadline.time ? ' ' + esc(expiry.deadline.time) : ''} KST (rule ${esc(expiry.ruleId)}).</div>`);
  }
  parts.push('<p class="legal-note">Not legal advice — Hanjul only structures the notice’s own sentences. The scholarship office makes the final decision.</p>');

  // rule-by-rule
  const rows = evaluated.map((e) => {
    const r = e.rule;
    return `<div class="rule-row row-${e.status}">
      <div class="r-id">${esc(r.id)}<br><span class="type-badge" style="font-size:.62rem">${esc(r.type)}</span></div>
      <div><span class="status-chip ${e.status}">${e.status}</span></div>
      <div class="r-body">
        <p class="r-summary">${esc(r.summary)}</p>
        ${(e.calcs || []).map((c) => `<p class="r-calc">${esc(c)}</p>`).join('')}
        <p class="r-quote" data-goto="${esc(r.segmentId)}" tabindex="0" role="button">“${esc(r.quote)}”</p>
      </div>
    </div>`;
  }).join('');
  parts.push(`<section class="verdict-section" aria-labelledby="v-rules">
      <h3 id="v-rules">Rule-by-rule verdict <span class="ko">규칙별 판정</span></h3>
      <p class="hint">REQUIRED rules are AND-ed, EXCLUSION rules are NOT-ed, and anything unknown propagates to CHECK. Each calculation is shown in monospace.</p>
      <div class="rule-table">${rows || '<p class="empty-state">No eligibility rules were parsed from this notice.</p>'}</div>
    </section>`);

  // check items + phone scripts
  const primaryPhone = phones && phones.length ? phones[0] : null;
  const phonesList = phones && phones.length ? phones.join(' · ') : null;
  const emailList = emails && emails.length ? emails.join(' · ') : null;
  if (checkItems.length) {
    const cards = checkItems.map((c, idx) => {
      const sEn = `script-en-${idx}`, sKo = `script-ko-${idx}`;
      return `<article class="check-card check-${c.status}" data-check="${idx}">
        <h4><span class="status-chip ${c.status}">${c.status}</span> ${esc(c.ruleId)} · ${esc(c.summary)}</h4>
        ${(c.reasons || []).length ? `<p class="hint">${esc(c.reasons.join(' · '))}</p>` : ''}
        ${c.quote ? `<p class="quote" data-goto="${esc(c.segmentId || '')}" tabindex="0" role="button">“${esc(c.quote)}”</p>` : ''}
        <div class="script-box">
          <div class="script"><span class="script-lang">Call script · English</span><pre id="${sEn}">${esc(c.scriptEn)}</pre><button type="button" class="btn btn-small" data-copy="${sEn}">Copy English</button></div>
          <div class="script"><span class="script-lang">전화 스크립트 · 한국어</span><pre id="${sKo}" lang="ko">${esc(c.scriptKo)}</pre><button type="button" class="btn btn-small" data-copy="${sKo}">Copy 한국어</button></div>
        </div>
        <p class="contact-line">${primaryPhone ? `☎ <a href="tel:${esc(primaryPhone.replace(/[^0-9+]/g, ''))}">${esc(phonesList)}</a> — from the notice text` : 'No phone number parsed from the notice — check the notice footer or the school website.'}${emailList ? ` · ✉ ${esc(emailList)}` : ''}</p>
      </article>`;
    }).join('');
    parts.push(`<section class="verdict-section" aria-labelledby="v-check">
      <h3 id="v-check">Check these ${checkItems.length} item${checkItems.length === 1 ? '' : 's'} — one call each <span class="ko">확인 필요</span></h3>
      <p class="hint">Each script quotes the exact sentence and your situation. Copy it, call the number, and ask.</p>
      ${cards}
    </section>`);
  }

  // documents
  if (docs.length) {
    const validity = docs.find((d) => d.validity);
    const items = docs.map((d, i) => {
      const id = `doc-${state.notice.id}-${i}`;
      const checked = state.checks[id] ? 'checked' : '';
      return `<li><label class="doc-item"><input type="checkbox" data-check-id="${esc(id)}" ${checked}><span>${esc(d.name)} <span class="count">(${esc(d.ruleId)})</span></span></label></li>`;
    }).join('');
    parts.push(`<section class="verdict-section" aria-labelledby="v-docs">
      <h3 id="v-docs">Document checklist <span class="ko">제출서류</span> <span class="count">(${docs.length})</span></h3>
      <ul class="doc-list">${items}</ul>
      ${validity ? `<p class="doc-validity"><strong>Validity:</strong> “${esc(validity)}”</p>` : ''}
      <p class="hint">Tick marks are saved in this browser only.</p>
    </section>`);
  }

  // deadlines + exports
  const dls = state.base.deadlines;
  const dlItems = dls.map((d) => {
    const endIso = `${d.end.date}T${d.end.time || '23:59'}:00+09:00`;
    const diff = Math.ceil((new Date(endIso).getTime() - NOW().getTime()) / 86400000);
    const left = diff < 0 ? `closed ${-diff}d ago` : `in ${diff}d`;
    return `<li><span class="t-date">${esc(d.end.date)}${d.end.time ? ' ' + esc(d.end.time) : ' (time not stated)'}</span>
      <span>${esc(d.summary)}${d.start ? '' : ''}</span>
      <span class="t-left ${diff < 0 ? 'closed' : ''}">${esc(left)}</span></li>`;
  }).join('');
  parts.push(`<section class="verdict-section" aria-labelledby="v-deadline">
    <h3 id="v-deadline">Deadline timeline <span class="ko">마감</span></h3>
    ${dls.length ? `<ul class="timeline">${dlItems}</ul>` : '<p class="hint">No dated deadline was parsed from this notice — check the notice text.</p>'}
    <div class="actions-row">
      <button type="button" class="btn btn-ink" id="btn-ics" ${dls.length ? '' : 'disabled'}>Download .ics calendar</button>
      <button type="button" class="btn" id="btn-csv">Download summary CSV</button>
      <button type="button" class="btn" id="btn-print">Print / Save PDF</button>
    </div>
  </section>`);

  // amounts
  if (amounts.length) {
    parts.push(`<section class="verdict-section" aria-labelledby="v-amount">
      <h3 id="v-amount">Amount &amp; benefits <span class="ko">장학금액</span></h3>
      <ul class="amount-list">${amounts.slice(0, 12).map((r) => `<li><strong>${esc(r.id)}</strong> ${esc(r.summary)} <span class="hint" data-goto="${esc(r.segmentId)}" role="button" tabindex="0" style="cursor:pointer">— “${esc(r.quote.slice(0, 140))}${r.quote.length > 140 ? '…' : ''}”</span></li>`).join('')}</ul>
    </section>`);
  }

  // warnings
  if (warnings.length) {
    parts.push(`<section class="verdict-section" aria-labelledby="v-warn">
      <h3 id="v-warn">Warnings &amp; conditional notes <span class="ko">유의사항</span> <span class="count">(${warnings.length})</span></h3>
      <ul class="warning-list">${warnings.map((r) => `<li><span class="hint mono">${esc(r.id)}</span> ${esc(r.summary)}<span class="w-quote" data-goto="${esc(r.segmentId)}" role="button" tabindex="0" style="cursor:pointer">“${esc(r.quote)}”</span></li>`).join('')}</ul>
    </section>`);
  }

  // metadata footer
  parts.push(`<section class="verdict-section" aria-label="Receipt">
    <p class="hint mono">parser ${esc(PARSER_VERSION)} · model ${esc(state.classifier.model.version)} · notice ${esc(state.notice.id)} · ${state.base.rules.length} rules (${state.base.rules.filter((r) => r.quoteVerified).length} quote-verified) · profile fields unknown: ${Object.values(state.profile).filter((x) => x === UNKNOWN || x === '').length}/10</p>
  </section>`);

  root.innerHTML = parts.join('');
  if (evidencesNeeded()) { /* no-op hook for tests */ }
}

function evidencesNeeded() { return false; }

/* ------------------------------------------------------------------ export actions */
function downloadIcs() {
  if (!state.notice) return;
  const ics = buildIcs({ notice: state.notice, deadlines: state.base.deadlines, now: NOW() });
  downloadText(`hanjul-${state.notice.id}.ics`, ics, 'text/calendar;charset=utf-8');
  announce('Calendar file downloaded.');
}
function downloadCsv() {
  if (!state.notice || !state.analysis) return;
  const { evaluated, decided, checkItems, docs } = state.analysis;
  const csv = buildSummaryCsv({
    notice: state.notice, profileLine: profileSummaryLine(state.profile) || '(empty profile)',
    verdict: decided, evaluated, deadlines: state.base.deadlines, ads: docs.map((d) => d.name), checkItems,
  });
  downloadText(`hanjul-${state.notice.id}-summary.csv`, csv, 'text/csv;charset=utf-8');
  announce('Summary CSV downloaded.');
}
async function copyText(text, btn) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
    else {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    const old = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(() => { btn.textContent = old; }, 1400);
    announce('Copied to clipboard.');
  } catch {
    announce('Copy failed — select the text and copy manually.');
  }
}

/* ------------------------------------------------------------------ view switching */
function switchView(view, focusTab = true) {
  state.view = view;
  for (const v of ['notice', 'profile', 'verdict']) {
    const tab = document.getElementById(`tab-${v}`);
    const panel = document.getElementById(`panel-${v}`);
    const active = v === view;
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
  }
  if (view === 'verdict') renderVerdict();
  if (view === 'notice') renderNotice();
  if (view === 'profile') renderProfileForm();
  if (focusTab) document.getElementById(`tab-${view}`).focus();
  window.location.hash = view;
  const main = $('#main');
  if (main && focusTab) window.scrollTo({ top: 0, behavior: 'auto' });
}

function selectNotice(id) {
  if (id === 'custom' && state.customNotice) state.notice = state.customNotice;
  else state.notice = state.notices.find((n) => n.id === id) || state.notices[0];
  state.base = null;
  state.filter = 'all';
  store.saveNoticeId(state.notice.id);
  analyse();
  renderNoticeList();
  renderRules();
  renderNotice();
  if (state.view === 'verdict') renderVerdict();
  announce(`Loaded notice: ${state.notice.title_en}`);
}

/* ------------------------------------------------------------------ init */
async function init() {
  try {
    const [noticesRes, profilesRes] = await Promise.all([
      fetch('./data/notices.json'), fetch('./data/profiles.json'),
    ]);
    state.notices = await noticesRes.json();
    state.profilesData = await profilesRes.json();
    state.classifier = await loadModel('./data/model.json');

    const savedProfile = store.loadProfile();
    state.profile = savedProfile ? { ...EMPTY_PROFILE, ...savedProfile } : { ...EMPTY_PROFILE, ...state.profilesData.presets[0].profile };
    state.checks = store.loadChecks();
    const savedNotice = store.loadNoticeId();
    const savedCustom = store.loadCustomText();
    if (savedCustom && savedCustom.text) {
      state.customNotice = { id: 'custom', institution: 'Pasted notice', institution_ko: '붙여넣은 공고', title_en: 'Pasted notice', title_ko: '', date: '', url: '', lang: /[가-힣]/.test(savedCustom.text) ? 'ko' : 'en', collected_at: 'pasted', text: savedCustom.text };
    }
    $('#loading').hidden = true;
    renderGlossary();
    renderPresets();
    renderProfileForm();
    const initialId = savedNotice && (state.notices.some((n) => n.id === savedNotice) || (savedNotice === 'custom' && state.customNotice)) ? savedNotice : state.notices[0].id;
    selectNotice(initialId);
    const hash = (window.location.hash || '').replace('#', '');
    switchView(['notice', 'profile', 'verdict'].includes(hash) ? hash : 'notice', false);
    bindEvents();
  } catch (err) {
    console.error(err);
    $('#loading').textContent = 'Could not load Hanjul data. Open the site over http(s) (e.g. GitHub Pages) rather than a file URL.';
  }
}

function bindEvents() {
  // tabs
  $('.tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-view]');
    if (tab) switchView(tab.dataset.view);
  });
  $('.tabs').addEventListener('keydown', (e) => {
    const order = ['notice', 'profile', 'verdict'];
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.view : null;
    const cur = order.indexOf(focused || state.view);
    if (e.key === 'ArrowRight') { e.preventDefault(); switchView(order[(cur + 1) % 3]); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); switchView(order[(cur + 2) % 3]); }
    if (e.key === 'Home') { e.preventDefault(); switchView(order[0]); }
    if (e.key === 'End') { e.preventDefault(); switchView(order[2]); }
  });

  // notice source list
  $('#notice-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-notice]');
    if (b) selectNotice(b.dataset.notice);
  });
  $('#load-custom').addEventListener('click', () => {
    const text = $('#custom-text').value.trim();
    if (text.length < 30) { announce('Paste a longer notice (at least 30 characters).'); return; }
    state.customNotice = { id: 'custom', institution: 'Pasted notice', institution_ko: '붙여넣은 공고', title_en: 'Pasted notice', title_ko: '', date: '', url: '', lang: /[가-힣]/.test(text) ? 'ko' : 'en', collected_at: 'pasted', text };
    store.saveCustomText({ text });
    selectNotice('custom');
  });
  $('#custom-text').addEventListener('change', (e) => store.saveCustomText({ text: e.target.value }));

  // rule filter chips
  $$('.filter-chip').forEach((chip) => chip.addEventListener('click', () => {
    state.filter = chip.dataset.filter;
    $$('.filter-chip').forEach((c) => c.classList.toggle('active', c === chip));
    renderRules();
  }));

  // notice body <-> rule cards
  $('#notice-body').addEventListener('click', (e) => {
    const seg = e.target.closest('[data-seg]');
    if (seg) focusRule(seg.dataset.seg);
  });
  $('#notice-body').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { const seg = e.target.closest('[data-seg]'); if (seg) { e.preventDefault(); focusRule(seg.dataset.seg); } }
  });
  $('#rule-list').addEventListener('click', (e) => {
    const q = e.target.closest('[data-goto]');
    if (q) gotoSegment(q.dataset.goto);
  });
  $('#rule-list').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { const q = e.target.closest('[data-goto]'); if (q) { e.preventDefault(); gotoSegment(q.dataset.goto); } }
  });

  // profile form + presets
  $('#profile-form').addEventListener('change', onProfileChange);
  $('#profile-form').addEventListener('input', (e) => { if (!e.target.matches('[data-unknown-for]')) onProfileChange(e); });
  $('#profile-form').addEventListener('focusout', onProfileBlur);
  $('#preset-buttons').addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b) applyPreset(b.dataset.preset); });
  $('#clear-profile').addEventListener('click', () => { state.profile = { ...EMPTY_PROFILE }; store.saveProfile(state.profile); renderProfileForm(); announce('Profile cleared to unknown.'); });
  $('#go-verdict').addEventListener('click', () => switchView('verdict'));

  // verdict view delegated actions
  $('#verdict-root').addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) { gotoSegment(go.dataset.goto); return; }
    const copy = e.target.closest('[data-copy]');
    if (copy) { const el = document.getElementById(copy.dataset.copy); if (el) copyText(el.textContent, copy); return; }
    if (e.target.closest('#btn-ics')) { downloadIcs(); return; }
    if (e.target.closest('#btn-csv')) { downloadCsv(); return; }
    if (e.target.closest('#btn-print')) { window.print(); return; }
  });
  $('#verdict-root').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { const go = e.target.closest('[data-goto]'); if (go) { e.preventDefault(); gotoSegment(go.dataset.goto); } }
  });
  $('#verdict-root').addEventListener('change', (e) => {
    if (e.target.matches('[data-check-id]')) {
      state.checks[e.target.dataset.checkId] = e.target.checked;
      store.saveChecks(state.checks);
    }
  });

  // clear saved data
  $('#clear-data').addEventListener('click', () => {
    store.clearAll();
    state.profile = { ...EMPTY_PROFILE };
    state.checks = {};
    state.customNotice = null;
    $('#custom-text').value = '';
    renderProfileForm();
    selectNotice(state.notices[0].id);
    store.clearAll();
    announce('Saved data cleared from this browser.');
  });
}

init();
