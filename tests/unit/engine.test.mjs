import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, evaluateExclusion, evaluateRules, decide, expiryInfo, buildCheckItems } from '../../src/engine.js';
import { runChallenger } from '../../src/challenger.js';
import { quoteSha256 } from '../../src/hash.js';

const base = {
  enrollment: 'enrolled', year: 3, credits: 18, gpa: 3.4, gpaScale: '4.5',
  income: 4, birthYear: 2004, major: 'engineering', special: 'none', nationality: 'kr',
};
const P = (over = {}) => ({ ...base, ...over });

test('unknown profile field always yields CHECK, never PASS', () => {
  const r = evaluateCondition({ kind: 'gpa_min', min: 3.0, scale: '4.3' }, P({ gpa: 'unknown' }));
  assert.equal(r.status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['enrolled'] }, P({ enrollment: 'unknown' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'credits_min', min: 12 }, P({ credits: 'unknown' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'income_max', max: 9 }, P({ income: 'unknown' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'year_max', max: 3 }, P({ year: 'unknown' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'major_in', fields: ['engineering'] }, P({ major: 'unknown' })).status, 'CHECK');
});

test('GPA scale conversion 4.5 <-> 4.3 with explicit calculation', () => {
  // 3.4/4.5 against "3.0/4.3 (3.3/4.5)" picks the matching 4.5 alternative
  const c = { kind: 'gpa_min', min: 3.0, scale: '4.3', alternatives: [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }] };
  const r = evaluateCondition(c, P({ gpa: 3.4, gpaScale: '4.5' }));
  assert.equal(r.status, 'PASS');
  assert.match(r.calc, /3\.4\/4\.5 ≥ 3\.3\/4\.5/);
  // 3.2/4.5 fails the 4.5 alternative
  assert.equal(evaluateCondition(c, P({ gpa: 3.2, gpaScale: '4.5' })).status, 'FAIL');
  // conversion formula: 3.4/4.5 -> 3.25/4.3 >= 3.0
  const c43 = { kind: 'gpa_min', min: 3.0, scale: '4.3' };
  const r43 = evaluateCondition(c43, P({ gpa: 3.4, gpaScale: '4.5' }));
  assert.equal(r43.status, 'PASS');
  assert.match(r43.calc, /3\.25\/4\.3/);
  assert.match(r43.calc, /×4\.3\/4\.5|→ 3\.25\/4\.3/);
  assert.equal(evaluateCondition(c43, P({ gpa: 3.1, gpaScale: '4.5' })).status, 'FAIL'); // 2.96 < 3.0
  assert.equal(evaluateCondition(c43, P({ gpa: 3.0, gpaScale: '4.3' })).status, 'PASS');
  assert.equal(evaluateCondition(c43, P({ gpaScale: 'unknown' })).status, 'CHECK');
});

test('GPA threshold without a stated scale uses worst/best-case bounds', () => {
  const c = { kind: 'gpa_min', min: 4.0, scale: null };
  assert.equal(evaluateCondition(c, P({ gpa: 4.2, gpaScale: '4.5' })).status, 'PASS'); // 4.186 hardest -> pass
  assert.equal(evaluateCondition(c, P({ gpa: 3.9, gpaScale: '4.5' })).status, 'FAIL'); // below 4.0 even on easiest
  assert.equal(evaluateCondition(c, P({ gpa: 4.1, gpaScale: '4.5' })).status, 'CHECK'); // between bounds
  const c37 = { kind: 'gpa_min', min: 3.7, scale: null };
  assert.equal(evaluateCondition(c37, P({ gpa: 3.9, gpaScale: '4.5' })).status, 'PASS');
  assert.equal(evaluateCondition(c37, P({ gpa: 3.4, gpaScale: '4.5' })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'gpa_min', min: 2.5, scale: null }, P({ gpa: 3.4, gpaScale: '4.5' })).status, 'PASS');
});

test('credits threshold, below-threshold, and 8th-semester exception -> CHECK', () => {
  const c = { kind: 'credits_min', min: 15, exceptions: [{ year: 4, semester: 8, min: 12 }] };
  assert.equal(evaluateCondition(c, P({ credits: 18 })).status, 'PASS');
  assert.equal(evaluateCondition(c, P({ credits: 15 })).status, 'PASS');
  assert.equal(evaluateCondition(c, P({ credits: 14, year: 3 })).status, 'FAIL');
  assert.equal(evaluateCondition(c, P({ credits: 12, year: 4 })).status, 'CHECK'); // exception needs semester 8 confirmation
  assert.equal(evaluateCondition(c, P({ credits: 11, year: 4 })).status, 'FAIL');
  assert.equal(evaluateCondition(c, P({ credits: 12, year: 'unknown' })).status, 'CHECK');
});

test('income bracket mapping and thresholds (1~10 <-> 가~마)', () => {
  const c = { kind: 'income_max', max: 9 };
  assert.equal(evaluateCondition(c, P({ income: 9 })).status, 'PASS');
  assert.match(evaluateCondition(c, P({ income: 9 })).calc, /9 \(라\) ≤ 9 \(라\)/);
  assert.equal(evaluateCondition(c, P({ income: 10 })).status, 'FAIL');
  assert.equal(evaluateCondition(c, P({ income: 4 })).status, 'PASS');
  assert.equal(evaluateCondition(c, P({ income: 'unknown' })).status, 'CHECK');
  const cr = { kind: 'income_range', from: 1, to: 9, bandFrom: '가', bandTo: '라' };
  assert.equal(evaluateCondition(cr, P({ income: 1 })).status, 'PASS');
  assert.equal(evaluateCondition(cr, P({ income: 9 })).status, 'PASS');
  assert.equal(evaluateCondition(cr, P({ income: 10 })).status, 'FAIL');
});

test('age / birth-date requirement', () => {
  const c = { kind: 'age_max', max: 27, birthFrom: '2000-01-01' };
  assert.equal(evaluateCondition(c, P({ birthYear: 2001 })).status, 'PASS');
  assert.equal(evaluateCondition(c, P({ birthYear: 1999 })).status, 'FAIL');
  assert.equal(evaluateCondition(c, P({ birthYear: 2000 })).status, 'CHECK'); // birthday boundary
  assert.equal(evaluateCondition(c, P({ birthYear: 'unknown' })).status, 'CHECK');
});

test('year, major (restricted list), nationality, percentile', () => {
  assert.equal(evaluateCondition({ kind: 'year_range', min: 2, max: 3 }, P({ year: 3 })).status, 'PASS');
  assert.equal(evaluateCondition({ kind: 'year_range', min: 2, max: 3 }, P({ year: 4 })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'year_max', max: 3 }, P({ year: 3 })).status, 'PASS');
  assert.equal(evaluateCondition({ kind: 'year_max', max: 3 }, P({ year: 4 })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'major_in', fields: ['engineering', 'natural'], restricted: false }, P({ major: 'engineering' })).status, 'PASS');
  assert.equal(evaluateCondition({ kind: 'major_in', fields: ['engineering', 'natural'], restricted: true }, P({ major: 'engineering' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'major_in', fields: ['engineering'] }, P({ major: 'humanities' })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'nationality_in', allowed: ['kr'] }, P({ nationality: 'foreign' })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'nationality_in', allowed: ['foreign'] }, P({ nationality: 'foreign' })).status, 'PASS');
  assert.equal(evaluateCondition({ kind: 'percentile_min', min: 80 }, P()).status, 'CHECK');
});

test('enrollment lists and returning-student caution', () => {
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['enrolled', 'returning'] }, P({ enrollment: 'returning' })).status, 'PASS');
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['enrolled', 'returning'] }, P({ enrollment: 'freshman' })).status, 'FAIL');
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['any'] }, P({ enrollment: 'returning' })).status, 'PASS');
  // notice says 재학생 only: returning students get CHECK, not FAIL
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['enrolled'] }, P({ enrollment: 'returning' })).status, 'CHECK');
  assert.equal(evaluateCondition({ kind: 'enrollment_in', allowed: ['enrolled'] }, P({ enrollment: 'enrolled' })).status, 'PASS');
});

test('exclusions: status lists, registered-leave returning, leave cancellation, not-enrolled', () => {
  const ex = (terms, over) => evaluateExclusion({ terms }, P(over));
  assert.equal(ex([{ type: 'status', status: 'returning' }], { enrollment: 'returning' }).status, 'FAIL');
  assert.equal(ex([{ type: 'status', status: 'returning' }], { enrollment: 'enrolled' }).status, 'PASS');
  assert.equal(ex([{ type: 'returning_registered_leave' }], { enrollment: 'returning' }).status, 'CHECK');
  assert.equal(ex([{ type: 'returning_registered_leave' }], { enrollment: 'enrolled' }).status, 'PASS');
  assert.equal(ex([{ type: 'leave_cancel' }], { enrollment: 'leave' }).status, 'FAIL');
  assert.equal(ex([{ type: 'leave_cancel' }], { enrollment: 'returning' }).status, 'PASS');
  assert.equal(ex([{ type: 'not_status', status: 'enrolled' }], { enrollment: 'enrolled' }).status, 'PASS');
  assert.equal(ex([{ type: 'not_status', status: 'enrolled' }], { enrollment: 'returning' }).status, 'FAIL');
  assert.equal(ex([{ type: 'not_status', status: 'enrolled' }], { enrollment: 'unknown' }).status, 'CHECK');
  assert.equal(ex([{ type: 'unknown', text: 'partial enrollment' }], {}).status, 'CHECK');
  assert.equal(ex([{ type: 'status', status: 'returning' }, { type: 'unknown', text: 'military' }], { enrollment: 'returning' }).status, 'FAIL');
  assert.equal(ex([{ type: 'status', status: 'returning' }, { type: 'unknown', text: 'military' }], { enrollment: 'enrolled' }).status, 'CHECK');
});

const req = (id, conditions, quote = 'GPA 3.0/4.3 이상') => ({
  id, segmentId: 's1', type: 'REQUIRED', conditions, quote, quote_sha256: quoteSha256(quote), quoteVerified: true, summary: 'req',
});

test('three-valued verdict aggregation: FAIL > CHECK > MEETS; zero rules -> CHECK', () => {
  const pass = req('R01', [{ kind: 'gpa_min', min: 3.0, scale: '4.3', alternatives: [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }] }]);
  const chk = { id: 'R02', segmentId: 's2', type: 'UNPARSED', quote: 'x', quote_sha256: quoteSha256('x'), quoteVerified: true, summary: 'unparsed' };
  const fail = req('R03', [{ kind: 'credits_min', min: 30 }]);

  let ev = evaluateRules([pass], base); let d = decide(ev, [pass], base);
  assert.equal(d.verdict, 'MEETS'); assert.equal(d.count, 0);

  ev = evaluateRules([pass, chk], base); d = decide(ev, [pass, chk], base);
  assert.equal(d.verdict, 'CHECK'); assert.equal(d.count, 1);

  ev = evaluateRules([pass, chk, fail], base); d = decide(ev, [pass, chk, fail], base);
  assert.equal(d.verdict, 'DOES_NOT_MEET'); assert.equal(d.count, 1);

  ev = evaluateRules([], base); d = decide(ev, [], base);
  assert.equal(d.verdict, 'CHECK'); // no parsed required rule -> never green
  assert.match(d.extraReason, /No parseable requirement/);
});

test('CHALLENGER downgrades PASS to CHECK when an adjacent exception is not resolved by a rule', () => {
  const r = req('R01', [{ kind: 'gpa_min', min: 3.0, scale: '4.3', alternatives: [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }] }]);
  const classified = [{ seg: { id: 's1', text: 'GPA 3.0/4.3 이상' } }, { seg: { id: 's2', text: '단, 휴학생은 제외' } }];
  runChallenger([r], classified);
  assert.equal(r.challenger.unresolved, true);
  const ev = evaluateRules([r], base);
  assert.equal(ev[0].status, 'CHECK');
  assert.ok(ev[0].calcs.join(' ').includes('CHALLENGER'));
});

test('CHALLENGER leaves PASS when the neighboring exception became its own rule', () => {
  const r = req('R01', [{ kind: 'gpa_min', min: 3.0, scale: '4.3', alternatives: [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }] }]);
  const ex = { id: 'R02', segmentId: 's2', type: 'EXCLUSION', terms: [{ type: 'status', status: 'leave' }], quote: '단, 휴학생은 제외', quote_sha256: quoteSha256('단, 휴학생은 제외'), quoteVerified: true, summary: '' };
  const classified = [{ seg: { id: 's1', text: 'GPA 3.0/4.3 이상' } }, { seg: { id: 's2', text: '단, 휴학생은 제외' } }];
  runChallenger([r, ex], classified);
  assert.equal(r.challenger.unresolved, false);
  const ev = evaluateRules([r, ex], base);
  assert.equal(ev[0].status, 'PASS');
  assert.equal(ev[1].status, 'PASS'); // enrolled is not on leave
});

test('CHALLENGER flags inline exception wording inside the rule sentence', () => {
  const q = 'GPA 3.0/4.3 이상 (단, 재학생만 해당)';
  const r = req('R01', [{ kind: 'gpa_min', min: 3.0, scale: '4.3', alternatives: [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }] }], q);
  runChallenger([r], [{ seg: { id: 's1', text: q } }]);
  assert.equal(r.challenger.unresolved, true);
  assert.equal(evaluateRules([r], base)[0].status, 'CHECK');
});

test('expiryInfo picks the nearest upcoming application deadline, else most recent past', () => {
  const now = new Date('2026-12-21T02:10:00+09:00');
  const dls = [
    { id: 'R01', kind: 'application', end: { date: '2027-01-07', time: '18:00' }, quote: 'q' },
    { id: 'R02', kind: 'application', end: { date: '2026-12-28', time: '17:00' }, quote: 'q' },
    { id: 'R03', kind: 'document', end: { date: '2026-12-22', time: '16:00' }, quote: 'q' },
  ];
  const e = expiryInfo(dls, now);
  assert.equal(e.ruleId, 'R02'); assert.equal(e.closed, false); assert.equal(e.daysLeft, 8);
  const past = expiryInfo([{ id: 'R04', kind: 'application', end: { date: '2026-12-16', time: '16:00' }, quote: 'q' }], now);
  assert.equal(past.closed, true); assert.ok(past.daysAgo >= 4);
});

test('check items carry quoted phone scripts (EN + KO)', () => {
  const r = { id: 'R01', segmentId: 's1', type: 'UNPARSED', quote: '전 등록휴학 후 복학생은 제외', quote_sha256: quoteSha256('전 등록휴학 후 복학생은 제외'), quoteVerified: true, summary: 'unparsed' };
  const ev = evaluateRules([r], P({ enrollment: 'returning', year: 3 }));
  const d = decide(ev, [r], P({ enrollment: 'returning', year: 3 }));
  const items = buildCheckItems(d, { title_en: 'Scholarship', institution: 'Soongsil', institution_ko: '숭실대학교' }, P({ enrollment: 'returning', year: 3 }));
  assert.equal(items.length, 1);
  assert.ok(items[0].scriptEn.includes('전 등록휴학 후 복학생은 제외'));
  assert.ok(items[0].scriptKo.includes('숭실대학교'));
  assert.ok(items[0].scriptEn.includes('Returning after leave'));
});
