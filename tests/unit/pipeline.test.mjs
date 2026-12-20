import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SentenceClassifier } from '../../src/classifier.js';
import { buildSegments } from '../../src/segment.js';
import { buildRules, PARSER_VERSION, summarizeCondition } from '../../src/predicate.js';
import { runChallenger } from '../../src/challenger.js';
import { evaluateRules, decide } from '../../src/engine.js';
import { verifyQuote } from '../../src/hash.js';

const model = JSON.parse(fs.readFileSync(new URL('../../data/model.json', import.meta.url), 'utf8'));
const notices = JSON.parse(fs.readFileSync(new URL('../../data/notices.json', import.meta.url), 'utf8'));
const presets = JSON.parse(fs.readFileSync(new URL('../../data/profiles.json', import.meta.url), 'utf8')).presets;
const clf = new SentenceClassifier(model);
const EMPTY = { enrollment: 'unknown', year: 'unknown', credits: 'unknown', gpa: 'unknown', gpaScale: 'unknown', income: 'unknown', birthYear: 'unknown', major: 'unknown', special: 'unknown', nationality: 'unknown' };

function pipeline(notice, profile) {
  const segs = buildSegments(notice.text);
  const base = buildRules(segs, clf);
  runChallenger(base.rules, base.classified);
  const evaluated = evaluateRules(base.rules, profile);
  const decided = decide(evaluated, base.rules, profile);
  return { base, evaluated, decided };
}

test('bundled dataset shape', () => {
  assert.equal(notices.length, 9);
  assert.ok(notices.filter((n) => n.lang === 'ko').length >= 6);
  assert.ok(notices.filter((n) => n.lang === 'en').length >= 2);
  for (const n of notices) {
    assert.ok(n.url.startsWith('https://'));
    assert.ok(n.collected_at === '2026-12-21');
    assert.ok(n.text.length > 500);
  }
  assert.equal(presets.length, 4);
  assert.equal(PARSER_VERSION, 'hanjul-parser-1.0.0');
});

test('every rule carries a verbatim quote, a quote_sha256, and verified flag', () => {
  let total = 0, verified = 0;
  for (const n of notices) {
    const segs = buildSegments(n.text);
    const { rules } = buildRules(segs, clf);
    assert.ok(rules.length >= 10, `${n.id} has ${rules.length} rules`);
    for (const r of rules) {
      total++;
      assert.equal(r.quote_sha256.length, 64);
      assert.ok(verifyQuote(r.quote, n.text), `${n.id} ${r.id} quote not found: ${r.quote.slice(0, 40)}`);
      assert.ok(r.quoteVerified, `${n.id} ${r.id}`);
      if (r.quoteVerified) verified++;
      assert.ok(r.id.startsWith('R'));
    }
  }
  assert.ok(total > 150, `total rules ${total}`);
  assert.equal(verified, total);
});

test('every parsed slot extraction test: summarizeCondition never throws for produced kinds', () => {
  const kinds = ['enrollment_in', 'nationality_in', 'gpa_min', 'credits_min', 'percentile_min', 'income_max', 'income_range', 'age_max', 'year_range', 'year_max', 'major_in', 'no_leave_plan', 'semesters_registered_max', 'tuition_payment_planned'];
  for (const k of kinds) {
    const c = { kind: k, allowed: ['enrolled'], min: 3, max: 3, scale: '4.3', from: 1, to: 9, bandFrom: '가', bandTo: '라', fields: ['engineering'] };
    assert.ok(typeof summarizeCondition(c) === 'string' && summarizeCondition(c).length > 3, k);
  }
});

test('SSU internal: returning student is CHECK (never green) because of 등록휴학 후 복학생 exclusion', () => {
  const notice = notices.find((n) => n.id === 'ssu_internal_2027_1');
  const profile = presets.find((p) => p.id === 'returning').profile;
  const { base, evaluated, decided } = pipeline(notice, profile);
  assert.equal(decided.verdict, 'CHECK');
  const ex = evaluated.find((e) => e.rule.type === 'EXCLUSION' && e.rule.quote.includes('등록휴학 후 복학생'));
  assert.ok(ex, 'registered-leave exclusion rule exists');
  assert.equal(ex.status, 'CHECK');
  assert.ok(ex.rule.quoteVerified);
  assert.ok(base.rules.some((r) => r.type === 'REQUIRED' && r.conditions.some((c) => c.kind === 'credits_min' && c.min === 15)));
});

test('SSU internal: freshman is DOES_NOT_MEET', () => {
  const notice = notices.find((n) => n.id === 'ssu_internal_2027_1');
  const profile = presets.find((p) => p.id === 'freshman').profile;
  const { decided } = pipeline(notice, profile);
  assert.equal(decided.verdict, 'DOES_NOT_MEET');
});

test('Hongik national: returning/enrolled/freshman MEETS; international with unknown income CHECK', () => {
  const notice = notices.find((n) => n.id === 'hongik_national_2027_1');
  for (const id of ['returning', 'enrolled', 'freshman']) {
    const profile = presets.find((p) => p.id === id).profile;
    const { evaluated, decided } = pipeline(notice, profile);
    assert.equal(decided.verdict, 'MEETS', id);
    assert.ok(evaluated.some((e) => e.rule.type === 'REQUIRED' && e.status === 'PASS'));
  }
  const intl = presets.find((p) => p.id === 'international').profile;
  assert.equal(pipeline(notice, intl).decided.verdict, 'CHECK');
});

test('Inha Ilwoo: international student MEETS; Korean enrolled is DOES_NOT_MEET', () => {
  const notice = notices.find((n) => n.id === 'inha_ilwoo_2027_1');
  assert.equal(pipeline(notice, presets.find((p) => p.id === 'international').profile).decided.verdict, 'MEETS');
  assert.equal(pipeline(notice, presets.find((p) => p.id === 'enrolled').profile).decided.verdict, 'DOES_NOT_MEET');
});

test('PKNU Unhae: returning student is DOES_NOT_MEET (excluded list)', () => {
  const notice = notices.find((n) => n.id === 'pknu_unhae_2027');
  const profile = presets.find((p) => p.id === 'returning').profile;
  const { evaluated, decided } = pipeline(notice, profile);
  assert.equal(decided.verdict, 'DOES_NOT_MEET');
  const ex = evaluated.find((e) => e.rule.type === 'EXCLUSION' && e.rule.quote.includes('복학생'));
  assert.equal(ex.status, 'FAIL');
});

test('no profile with any unknown field can ever be MEETS; all-unknown profile is CHECK for every notice', () => {
  for (const n of notices) {
    const { decided } = pipeline(n, EMPTY);
    assert.equal(decided.verdict, 'CHECK', `${n.id} with empty profile`);
  }
});

test('MEETS only when at least one REQUIRED rule parsed and every REQUIRED/EXCLUSION passed', () => {
  let meets = 0;
  for (const n of notices) {
    for (const p of presets) {
      const { evaluated, decided } = pipeline(n, p.profile);
      if (decided.verdict === 'MEETS') {
        meets++;
        const req = evaluated.filter((e) => e.rule.type === 'REQUIRED' || e.rule.type === 'UNPARSED');
        assert.ok(req.length >= 1, `${n.id}×${p.id} green with no required`);
        assert.ok(evaluated.every((e) => e.status === 'PASS'), `${n.id}×${p.id} green with non-pass`);
      }
      if (decided.verdict === 'DOES_NOT_MEET') {
        assert.ok(evaluated.some((e) => e.status === 'FAIL'));
      }
    }
  }
  assert.equal(meets, 4); // Hongik × 3 profiles + Inha × international (matches e2e_gold)
});

test('deadlines are parsed with KST times and deduplicated', () => {
  const ssu = notices.find((n) => n.id === 'ssu_internal_2027_1');
  const base = buildRules(buildSegments(ssu.text), clf);
  const app = base.deadlines.find((d) => d.end.date === '2026-12-28');
  assert.ok(app);
  assert.equal(app.end.time, '17:00');
  assert.equal(app.start.date, '2026-12-01');
  const pknu = notices.find((n) => n.id === 'pknu_unhae_2027');
  const pb = buildRules(buildSegments(pknu.text), clf);
  assert.ok(pb.deadlines.some((d) => d.kind === 'application' && d.end.date === '2026-12-16' && d.end.time === '16:00'));
  const inha = notices.find((n) => n.id === 'inha_ilwoo_2027_1');
  const ib = buildRules(buildSegments(inha.text), clf);
  assert.ok(ib.deadlines.some((d) => d.end.date === '2027-01-08' && d.end.time === '14:00'));
});
