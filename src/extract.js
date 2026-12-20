// Deterministic slot extraction from a single sentence. Everything here is plain
// regex/rule based and runs in the browser. Predicates are then normalised from
// these slots (see predicate.js).

export const INCOME_BANDS = { 1: '가', 2: '가', 3: '가', 4: '나', 5: '나', 6: '나', 7: '다', 8: '다', 9: '라', 10: '마' };
export const BAND_RANGES = { '가': [1, 3], '나': [4, 6], '다': [7, 8], '라': [9, 9], '마': [10, 10] };
export const BAND_ORDER = ['가', '나', '다', '라', '마'];

export function bracketToBand(n) { return INCOME_BANDS[Number(n)] || null; }
export function bandToRange(b) { return BAND_RANGES[b] || null; }
// "라 구간 이하" -> numeric maximum bracket (라 = 9). Returns null for unknown band.
export function bandMaxBracket(b) { const r = BAND_RANGES[b]; return r ? r[1] : null; }

const MONTHS = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };

function iso(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function pad2(n) { return String(n).padStart(2, '0'); }

function parseTimeAt(text, start, end) {
  // look right after the date, then a little before it ("By 2:00 PM January 8, 2027")
  const after = text.slice(end, end + 28).replace(/^\s*[（(][^)）]{1,4}[)）]/, '');
  let m = after.match(/^\s*,?\s*(오전|오후)?\s*(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)?/);
  if (m) return normTime(m[2], m[3], m[1] || m[4]);
  m = after.match(/^\s*,?\s*(오전|오후)?\s*(\d{1,2})시/);
  if (m) return normTime(m[2], '0', m[1]);
  m = after.match(/^\s*,?\s*(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)/);
  if (m) return normTime(m[1], m[2], m[3]);
  const before = text.slice(Math.max(0, start - 16), start);
  m = before.match(/(\d{1,2}):(\d{2})\s*(AM|PM|am|pm)\s*$/);
  if (m) return normTime(m[1], m[2], m[3]);
  return null;
}

function normTime(hh, mm, ampm) {
  let h = Number(hh); const m = Number(mm);
  if (ampm === 'PM' || ampm === 'pm' || ampm === '오후') { if (h < 12) h += 12; }
  if (ampm === 'AM' || ampm === 'am' || ampm === '오전') { if (h === 12) h = 0; }
  if (h > 23 || m > 59) return null;
  return `${pad2(h)}:${pad2(m)}`;
}

export function extractDates(text) {
  const found = [];
  const push = (isoStr, start, end) => {
    if (!isoStr) return;
    const time = parseTimeAt(text, start, end);
    const key = isoStr + '|' + (time || '');
    if (!found.some((f) => f.key === key)) found.push({ key, iso: isoStr, time, start, end });
  };
  let m;
  const reFull = /(\d{4})\.\s?(\d{1,2})\.\s?(\d{1,2})\.?/g;
  while ((m = reFull.exec(text))) push(iso(m[1], m[2], m[3]), m.index, m.index + m[0].length);
  const reShort = /(?:['’](\d{2})|\b(\d{2}))\.\s?(\d{1,2})\.\s?(\d{1,2})\.?/g;
  while ((m = reShort.exec(text))) {
    const y = m[1] || m[2];
    if (m.index > 0 && /\d/.test(text[m.index - 1])) continue;
    push(iso(Number(y), m[3], m[4]), m.index, m.index + m[0].length);
  }
  const reKo = /(\d{4})년\s?(\d{1,2})월\s?(\d{1,2})일/g;
  while ((m = reKo.exec(text))) push(iso(m[1], m[2], m[3]), m.index, m.index + m[0].length);
  const reShortMD = /(\d{1,2})\.\s?(\d{1,2})\.\s?(?=[(（]?[월화수목금토일])/g;
  while ((m = reShortMD.exec(text))) {
    if (m.index > 0 && /[\d.]/.test(text[m.index - 1])) continue;
    const mo = Number(m[1]);
    if (!(mo >= 1 && mo <= 12)) continue;
    push(iso(mo >= 9 ? 2026 : 2027, mo, m[2]), m.index, m.index + m[0].length);
  }
  const reKoMd = /(\d{1,2})월\s?(\d{1,2})일/g;
  while ((m = reKoMd.exec(text))) {
    if (m.index >= 2 && text.slice(m.index - 2, m.index).match(/년\s?$/)) continue;
    const mo = Number(m[1]);
    const year = mo >= 9 ? 2026 : 2027;
    push(iso(year, mo, m[2]), m.index, m.index + m[0].length);
  }
  const reEn = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/gi;
  while ((m = reEn.exec(text))) push(iso(m[3], MONTHS[m[1].toLowerCase()], m[2]), m.index, m.index + m[0].length);
  found.sort((a, b) => a.start - b.start);
  return found.map(({ iso: i, time, start, end }) => ({ iso: i, time, start, end }));
}

const ENROLL_MAP = [
  [/등록휴학\s*후\s*복학/, null], // handled specially by the predicate layer
  [/복학\s*\(?예정\)?|복학예정자|복학생|returning/i, 'returning'],
  [/재입학생|재입학/, 'readmission'],
  [/신입생|예비신입생|incoming freshmen|freshmen\b/i, 'freshman'],
  [/편입생|편입(?!학)/, 'transfer'],
  [/교환학생|exchange student/i, 'exchange'],
  [/초과학기|extended semesters?/i, 'extended'],
  [/부분등록|partial enrollment/i, 'partial'],
  [/졸업\s*예정|졸업예정|졸업(?![가-힣])|graduating/i, 'graduating'],
  [/군입대|military/i, 'military'],
  [/휴학생|휴학(?![가-힣])/, 'leave'],
  [/전학(?![가-힣])/, 'transfer_other'],
  [/재학\s*예정|재학예정|학부\s*재학생|재학생|enrolled|currently enrolled/i, 'enrolled'],
];

export function detectEnrollment(text) {
  const out = [];
  if (/등록휴학\s*후\s*복학/.test(text)) out.push('returning_after_registered_leave');
  if (/모든\s*학적|all academic status/i.test(text)) out.push('any');
  for (const [re, status] of ENROLL_MAP) {
    if (status && re.test(text) && !out.includes(status)) out.push(status);
  }
  return out;
}

export function detectMajor(text) {
  const fields = new Set();
  if (/이공계|이공\s*계열|engineering/i.test(text)) { fields.add('engineering'); fields.add('natural'); }
  if (/이과대학|자연과학대학|natural science/i.test(text)) fields.add('natural');
  if (/공과대학|공학부|engineering/i.test(text)) fields.add('engineering');
  if (/인문|humanities/i.test(text)) fields.add('humanities');
  if (/예체능|예술|arts/i.test(text)) fields.add('arts');
  if (/의과|치과|간호|약학|의약|medical|nursing/i.test(text)) fields.add('medical');
  return Array.from(fields);
}

export function detectNationality(text) {
  const out = [];
  if (/대한민국\s*국적|한국\s*국적|Korean nationality/i.test(text)) out.push('kr');
  if (/국제\s*학생|외국인\s*유학생|international students?/i.test(text)) out.push('foreign');
  return out;
}

const DOC_TERMS = [
  '재학증명서', '재적증명서', '성적증명서', '전체학기 성적증명서', '학자금지원구간(소득분위) 확인서', '학자금 지원구간 통지서',
  '가족관계증명서', '주민등록등본', '지방세 세목별 과세(납세)증명서', '지방세 세목별 과세증명서', '건강, 장기요양보험료 납입 확인서',
  '장학금 수혜 확인서', 'KC미래장학재단 양식', '지도교수 추천서', '추천서', '자기소개서', '학업계획서', '개인정보 동의서',
  '개인정보 수집·이용·제공·조회 동의서', '서약서', '장학금 신청지원서', '장학금 신청서', 'TOPIK 성적표', '가구원 정보제공 동의',
  '가구원 동의', '성적증명서', '학업계획서', 'Scholarship Application Form', 'Personal Statement', 'Certificate of Enrollment',
  'Certificate of student registration', 'Official Academic Transcript', 'TOPIK Score Report', 'Consent Form',
  'Scholarship Guideline', 'Financial Aid Guideline',
];

export function detectDocs(text) {
  const matched = DOC_TERMS.filter((d) => text.includes(d));
  const docs = matched.filter((d) => !matched.some((o) => o !== d && o.includes(d) && o.length > d.length));
  if (/가구원.*동의|가구원\s*정보제공\s*동의|가구원\s*동의/.test(text) && !docs.some((d) => d.includes('가구원'))) docs.push('가구원 동의');
  return docs;
}

export function extractSlots(text) {
  const dates = extractDates(text);
  const slots = {
    dates,
    gpaScales: [],
    gpaMins: [],
    credits: [],
    creditExceptions: [],
    percentiles: [],
    incomeMax: [],
    incomeBands: [],
    incomeRanges: [],
    ageMax: [],
    birthFrom: [],
    yearRanges: [],
    yearMax: [],
    amounts: [],
    phones: [],
    emails: [],
    docs: detectDocs(text),
    enrollment: detectEnrollment(text),
    major: detectMajor(text),
    nationality: detectNationality(text),
  };
  let m;
  const reScale = /(\d\.\d{1,2})\s*\/\s*(4\.[35])/g;
  while ((m = reScale.exec(text))) slots.gpaScales.push({ min: Number(m[1]), scale: m[2] });
  if (!slots.gpaScales.length) {
    const reGpaKo = /(?:평점|평균평점|평량평균|학업성적|성적)[^0-9]{0,8}(\d\.\d{1,2})\s*(?:이상|$)/g;
    while ((m = reGpaKo.exec(text))) if (!/백분위|점\s*이상/.test(m[0])) slots.gpaMins.push(Number(m[1]));
    const reGpaEn = /(?:Minimum\s+)?GPA(?:\s+of)?\s*(\d\.\d{1,2})\s*(?:or\s+(?:higher|above))?/gi;
    while ((m = reGpaEn.exec(text))) slots.gpaMins.push(Number(m[1]));
  }
  const reCredKo = /(\d+)\s*학점\s*(?:이상|이수)/g;
  while ((m = reCredKo.exec(text))) {
    if (!/이하/.test(text.slice(m.index + m[0].length, m.index + m[0].length + 4))) slots.credits.push(Number(m[1]));
  }
  const reCredEn = /(?:at least|minimum of|complete[ds]? (?:at least )?)\s*(\d+)\s+credits|(\d+)\s+credits\s+or\s+more/gi;
  while ((m = reCredEn.exec(text))) slots.credits.push(Number(m[1] || m[2]));
  const reCredEx = /(\d)\s*학년\s*(\d)\s*학기[^.]*?(\d+)\s*학점\s*이상/;
  if ((m = text.match(reCredEx))) slots.creditExceptions.push({ year: Number(m[1]), semester: Number(m[2]), min: Number(m[3]) });
  if (/8th semester|10th semester/i.test(text)) {
    const mm = text.match(/(\d+)\s+credits/i);
    if (mm) slots.creditExceptions.push({ year: 4, semester: 8, min: Number(mm[1]), note: 'late-semester exception' });
  }
  const rePct = /(?:백분위(?:\s*성적)?|성적)\s*(\d+)\s*점\s*이상/g;
  while ((m = rePct.exec(text))) slots.percentiles.push(Number(m[1]));
  const reIncNum = /(\d+)\s*(?:분위|구간)\s*(?:이하|까지)/g;
  while ((m = reIncNum.exec(text))) slots.incomeMax.push(Number(m[1]));
  const reIncRange = /['‘’"]?([가나다라마])['‘’"]?\s*~\s*['‘’"]?([가나다라마])['‘’"]?\s*구간/g;
  while ((m = reIncRange.exec(text))) slots.incomeRanges.push({ from: m[1], to: m[2] });
  const reIncBand = /['‘’"]?([가나다라마])['‘’"]?\s*구간/g;
  while ((m = reIncBand.exec(text))) {
    if (!slots.incomeRanges.some((r) => r.from === m[1] || r.to === m[1])) slots.incomeBands.push(m[1]);
  }
  const reAge = /만\s*(\d+)\s*세\s*미만/g;
  while ((m = reAge.exec(text))) slots.ageMax.push(Number(m[1]));
  const reBirth = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*이후\s*출생/g;
  while ((m = reBirth.exec(text))) { const i = iso(m[1], m[2], m[3]); if (i) slots.birthFrom.push(i); }
  const reYearRange = /(\d)\s*~\s*(\d)\s*학년/g;
  while ((m = reYearRange.exec(text))) slots.yearRanges.push({ min: Number(m[1]), max: Number(m[2]) });
  const reYearKoMax = /(\d)학년\s*(?:이하|까지)/g;
  while ((m = reYearKoMax.exec(text))) slots.yearMax.push(Number(m[1]));
  const reYearEn = /Year\s+(\d)\s+to\s+Year\s+(\d)/i;
  if ((m = text.match(reYearEn))) slots.yearRanges.push({ min: Number(m[1]), max: Number(m[2]) });
  const reAmt = /(\d{1,3}(?:,\d{3})+|\d+)\s*원/g;
  while ((m = reAmt.exec(text))) slots.amounts.push({ krw: Number(m[1].replace(/,/g, '')), raw: m[0] });
  const reMan = /(\d+)\s*만\s*원/g;
  while ((m = reMan.exec(text))) slots.amounts.push({ krw: Number(m[1]) * 10000, raw: m[0] });
  const reKrw = /KRW\s*([\d,]+)/gi;
  while ((m = reKrw.exec(text))) slots.amounts.push({ krw: Number(m[1].replace(/,/g, '')), raw: m[0] });
  if (/%\s*tuition|tuition[^.]{0,20}\d+%|\d+%\s*(?:of\s+)?tuition/i.test(text)) {
    const pm = text.match(/(\d+)\s*%\s*(?:of\s+)?tuition/i) || text.match(/(\d+)%/);
    if (pm) slots.amounts.push({ percent: Number(pm[1]), raw: pm[0] });
  }
  if (/Full tuition|tuition fee waiver|등록금\s*전액|등록금전액/.test(text)) slots.amounts.push({ fullTuition: true, raw: 'full tuition' });
  const rePhone = /(?<!\d)(1[5-8]\d{2}-\d{4}|0\d{1,2}-\d{3,4}-\d{4})(?!\d)/g;
  while ((m = rePhone.exec(text))) slots.phones.push(m[1]);
  const reEmail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  while ((m = reEmail.exec(text))) slots.emails.push(m[0]);
  return slots;
}

export function hasSlots(slots) {
  return slots.dates.length || slots.gpaScales.length || slots.gpaMins.length || slots.credits.length ||
    slots.percentiles.length || slots.incomeMax.length || slots.incomeBands.length || slots.incomeRanges.length ||
    slots.ageMax.length || slots.birthFrom.length || slots.yearRanges.length || slots.yearMax.length ||
    slots.amounts.length || slots.phones.length || slots.emails.length || slots.docs.length;
}
