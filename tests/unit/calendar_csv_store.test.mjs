import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, daysUntil } from '../../src/calendar.js';
import { csvEscape, toCsv, buildSummaryCsv } from '../../src/csv.js';

const notice = {
  id: 'test_notice', institution: 'Soongsil University', institution_ko: '숭실대학교',
  title_en: 'Test Scholarship', title_ko: '', url: 'https://example.ac.kr/notice',
};
const deadlines = [
  { id: 'R03', kind: 'application', start: { date: '2026-12-01', time: '10:00' }, end: { date: '2026-12-28', time: '17:00' }, quote: '온라인신청 및 서류제출기간: 2026.12.1. ~ 2026.12.28.', summary: 'Application deadline: 2026-12-01 10:00 → 2026-12-28 17:00 (KST)' },
  { id: 'R04', kind: 'document', start: null, end: { date: '2027-01-14', time: null }, quote: '서류 제출: 2027. 1. 14.까지', summary: 'Document / consent deadline: 2027-01-14 (KST)' },
];

test('.ics contains VCALENDAR, VTIMEZONE Asia/Seoul, VEVENT and VALARM', () => {
  const ics = buildIcs({ notice, deadlines, now: new Date('2026-12-21T02:10:00+09:00') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('VERSION:2.0'));
  assert.ok(ics.includes('BEGIN:VTIMEZONE\r\nTZID:Asia/Seoul'));
  assert.ok(ics.includes('TZOFFSETTO:+0900'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(ics.includes('DTSTART;TZID=Asia/Seoul:20261228T170000'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Seoul:20261228T173000'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Seoul:20270114T235900'));
  assert.ok(ics.includes('BEGIN:VALARM\r\nTRIGGER:-PT24H'));
  assert.ok(ics.includes('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('UID:hanjul-test_notice-R03@hanjul.local'));
  assert.ok(ics.includes('\\n')); // description newlines escaped
  // CRLF line endings everywhere
  assert.ok(!/[^\r]\n/.test(ics));
});

test('.ics escapes commas and semicolons in text', () => {
  const ics = buildIcs({ notice: { ...notice, institution: 'A, B; C', institution_ko: '' }, deadlines: [deadlines[0]], now: new Date() });
  assert.ok(ics.includes('SUMMARY:[Hanjul] Application deadline — A\\, B\\; C'));
});

test('daysUntil computes whole days from now', () => {
  const now = new Date('2026-12-21T02:10:00+09:00');
  assert.equal(daysUntil('2026-12-28T17:00:00+09:00', now), 8);
  assert.ok(daysUntil('2026-12-16T16:00:00+09:00', now) < 0);
});

test('CSV escaping and summary rows', () => {
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  assert.equal(csvEscape('plain'), 'plain');
  const csv = toCsv([['a', 'b,c'], ['1', '2']]);
  assert.equal(csv, 'a,"b,c"\r\n1,2\r\n');
  const summary = buildSummaryCsv({
    notice, profileLine: 'Enrolled, year 3', verdict: { verdict: 'CHECK', count: 1 },
    evaluated: [{ rule: { id: 'R01', type: 'REQUIRED', summary: 'GPA ≥ 3.0', quote: 'GPA 3.0/4.3 이상' }, status: 'CHECK', calcs: ['GPA unknown'] }],
    deadlines, ads: ['재학증명서'], checkItems: [{ ruleId: 'R01', status: 'CHECK', summary: 'GPA ≥ 3.0', reasons: ['GPA unknown'], quote: 'GPA 3.0/4.3 이상' }],
  });
  assert.ok(summary.includes('section,id,type,status,summary,calculation,quote'));
  assert.ok(summary.includes('verdict,,,CHECK,1 item(s)'));
  assert.ok(summary.includes('rule,R01,REQUIRED,CHECK'));
  assert.ok(summary.includes('document,재학증명서,CHECKLIST'));
  assert.ok(summary.includes('check,R01,CHECK,CHECK'));
});
