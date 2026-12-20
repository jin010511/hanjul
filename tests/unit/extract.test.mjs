import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSlots, extractDates, detectEnrollment, detectDocs, bracketToBand, bandToRange,
  INCOME_BANDS, BAND_RANGES,
} from '../../src/extract.js';

test('income band mapping 1~10 <-> 가~마 (2027 reform)', () => {
  assert.deepEqual([1,2,3,4,5,6,7,8,9,10].map(bracketToBand), ['가','가','가','나','나','나','다','다','라','마']);
  assert.deepEqual(bandToRange('가'), [1,3]);
  assert.deepEqual(bandToRange('나'), [4,6]);
  assert.deepEqual(bandToRange('다'), [7,8]);
  assert.deepEqual(bandToRange('라'), [9,9]);
  assert.deepEqual(bandToRange('마'), [10,10]);
  assert.equal(Object.keys(INCOME_BANDS).length, 10);
  assert.equal(Object.keys(BAND_RANGES).length, 5);
});

test('Korean and English date parsing', () => {
  const d1 = extractDates('온라인신청: 2026.12.1.(화) 10:00 ∼ 2026.12.28.(월) 17:00 (2차: 2027.3.2. 예정)');
  assert.deepEqual(d1.map((d) => d.iso), ['2026-12-01', '2026-12-28', '2027-03-02']);
  assert.equal(d1[0].time, '10:00');
  assert.equal(d1[1].time, '17:00');
  const d2 = extractDates("’26. 12. 11.(금) 09:00 ∼ 12. 16.(수) 16:00까지");
  assert.deepEqual(d2.map((d) => d.iso), ['2026-12-11', '2026-12-16']);
  assert.equal(d2[1].time, '16:00');
  const d3 = extractDates('By 2:00 PM January 8, 2027 (Deadline strictly enforced)');
  assert.equal(d3[0].iso, '2027-01-08');
  assert.equal(d3[0].time, '14:00');
  const d4 = extractDates('신청 기간: 2026. 11. 24.(화) 오전9시 ~ 2027. 01. 07.(목) 오후6시');
  assert.deepEqual(d4.map((d) => [d.iso, d.time]), [['2026-11-24', '09:00'], ['2027-01-07', '18:00']]);
  const d5 = extractDates('2027. 1. 7.(목) 18시');
  assert.equal(d5[0].time, '18:00');
  const d6 = extractDates('~ 12월 18일(금) 까지');
  assert.equal(d6[0].iso, '2026-12-18');
  const d7 = extractDates('만 27세 미만(2000년 1월1일 이후 출생자)');
  assert.equal(d7[0].iso, '2000-01-01');
});

test('GPA extraction with mixed scales', () => {
  const s = extractSlots('전체 학기 평균평점 3.0/4.3(3.3/4.5) 이상');
  assert.deepEqual(s.gpaScales, [{ min: 3.0, scale: '4.3' }, { min: 3.3, scale: '4.5' }]);
  const s2 = extractSlots('2) Minimum GPA of 3.7 or higher in the most recent regular semester');
  assert.deepEqual(s2.gpaMins, [3.7]);
  const s3 = extractSlots('2026-1학기 평점 4.0이상, 12학점 이상 이수');
  assert.deepEqual(s3.gpaMins, [4.0]);
  assert.deepEqual(s3.credits, [12]);
  const s4 = extractSlots('직전학기 6학점 이상 취득하고, 백분위 성적 80점 이상 취득');
  assert.deepEqual(s4.credits, [6]);
  assert.deepEqual(s4.percentiles, [80]);
  const s5 = extractSlots('직전학기 12학점 이상 이수 및 직전학기 성적 80점 이상');
  assert.deepEqual(s5.percentiles, [80]);
  const s6 = extractSlots('2027년 1학기가 4학년 8학기인 자는 직전학기 12학점 이상');
  assert.deepEqual(s6.creditExceptions, [{ year: 4, semester: 8, min: 12 }]);
});

test('income, age, year, major, nationality slots', () => {
  const s = extractSlots('한국장학재단 소득분위 9분위 이하(2026-2학기 소득분위 \'라구간\' 이하)');
  assert.deepEqual(s.incomeMax, [9]);
  assert.deepEqual(s.incomeBands, ['라']);
  const s2 = extractSlots('소득구간 ‘가’~‘라’ 구간에 해당');
  assert.deepEqual(s2.incomeRanges, [{ from: '가', to: '라' }]);
  const s3 = extractSlots('만 27세 미만(2000년 1월1일 이후 출생자) 재학생');
  assert.deepEqual(s3.ageMax, [27]);
  assert.deepEqual(s3.birthFrom, ['2000-01-01']);
  const s4 = extractSlots('이공계열 3학년 이하');
  assert.deepEqual(s4.yearMax, [3]);
  assert.deepEqual(s4.major, ['engineering', 'natural']);
  const s5 = extractSlots('2027-1학기 재학 예정인 대한민국 국적의 학부 재학생(복학생 포함)/재입학생');
  assert.ok(s5.enrollment.includes('enrolled'));
  assert.ok(s5.enrollment.includes('returning'));
  assert.ok(s5.enrollment.includes('readmission'));
  assert.deepEqual(s5.nationality, ['kr']);
  const s6 = extractSlots('This award is for international students currently enrolled in an undergraduate degree program');
  assert.ok(s6.enrollment.includes('enrolled'));
  assert.ok(s6.nationality.includes('foreign'));
});

test('enrollment detection covers every profile status', () => {
  assert.deepEqual(detectEnrollment('복학생, 전학, 휴학, 졸업, 해외 교환학생, 군입대 및 해외연수 예정자 등').sort(), ['exchange', 'graduating', 'leave', 'military', 'returning', 'transfer_other'].sort());
  assert.ok(detectEnrollment('전 등록휴학 후 복학생은 제외').includes('returning_after_registered_leave'));
  assert.ok(detectEnrollment('초과학기 등록예정자').includes('extended'));
  assert.ok(detectEnrollment('Students scheduled for partial enrollment').includes('partial'));
  assert.ok(detectEnrollment('재학생, 신입생, 편입생, 재입학생, 복학생 등 모든 학적 신청 가능').includes('any'));
});

test('documents, amounts, phones, emails', () => {
  const s = extractSlots('2) 재학증명서 1부 3) 전체학기 성적증명서 1부 5) 학자금지원구간(소득분위) 확인서 1부');
  assert.ok(s.docs.includes('재학증명서'));
  assert.ok(s.docs.includes('전체학기 성적증명서'));
  assert.ok(s.docs.some((d) => d.includes('소득분위')));
  const s2 = extractSlots('장학금액: 학기당 400만 원(연간 800만 원)');
  assert.deepEqual(s2.amounts.map((a) => a.krw), [4000000, 8000000]);
  const s3 = extractSlots('라 구간 500,000원 · 관련문의 : 한국장학재단 콜센타 1599-2000, 학생지원과 02-3408-4355');
  assert.ok(s3.amounts.some((a) => a.krw === 500000));
  assert.deepEqual(s3.phones, ['1599-2000', '02-3408-4355']);
  const s4 = extractSlots('Choonghwan Seo (Email: choonghwanseo99@inha.ac.kr)');
  assert.deepEqual(s4.emails, ['choonghwanseo99@inha.ac.kr']);
  assert.ok(detectDocs('Required Documents: Scholarship Application Form, Official Academic Transcript, Consent Form').length >= 2);
});
