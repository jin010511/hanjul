import test from 'node:test';
import assert from 'node:assert/strict';
import { segmentText, buildSegments, normalizeNoticeText } from '../../src/segment.js';

test('dates and decimals are not split', () => {
  const s = segmentText('신청기간: 2026. 12. 22.(화) 10:00 ~ 2027. 1. 15.(금) 17:00. GPA 3.7 이상.');
  assert.equal(s.length, 2);
  assert.ok(s[0].includes('2027. 1. 15.(금) 17:00'));
  assert.ok(s[1].includes('3.7'));
});

test('list markers glue to the following sentence', () => {
  const s = segmentText('1. 국가장학금 신청기간\n가. 온라인 신청 및 서류제출기간: 2026.12.1. ~ 2026.12.28.');
  assert.equal(s.length, 2);
  assert.equal(s[0], '1. 국가장학금 신청기간');
  assert.ok(s[1].startsWith('가. 온라인 신청'));
});

test('sentence punctuation splits Korean and English sentences', () => {
  const s = segmentText('재학생은 1차 신청이 원칙입니다. 단, 부득이한 사유가 있으면 2차 신청이 가능합니다.');
  assert.equal(s.length, 2);
  const e = segmentText('Minimum GPA of 3.7 or higher. Completion of at least 15 credits. Deadline: Jan 8.');
  assert.equal(e.length, 3);
});

test('standalone marker lines merge with the next line', () => {
  const s = segmentText('5. 교내장학생 자격요건\n가.\n2027학년도 1학기 국가장학금을 신청하고 서류제출을 완료한 자');
  assert.equal(s.length, 2);
  assert.ok(s[1].startsWith('가. 2027학년도'));
});

test('buildSegments assigns stable ids and lines', () => {
  const segs = buildSegments('첫 줄입니다.\n둘째 줄입니다. 이어서 둘째 문장입니다.');
  assert.deepEqual(segs.map((x) => x.id), ['s1', 's2', 's3']);
  assert.equal(segs[1].line, 1);
  assert.equal(segs[2].line, 1);
  assert.equal(normalizeNoticeText('a\r\nb\u00a0c'), 'a\nb c');
});
