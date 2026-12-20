// Predicate normalisation: turns classified notice sentences into typed rules
// (REQUIRED / EXCLUSION / UNPARSED / DEADLINE / DOCUMENT / AMOUNT / PROCESS / WARNING).
// Deterministic rule grammars over extract.js slots; the classifier contributes
// probabilities and highlights, and its labels are OR-ed with text cues so a weak
// classifier can never hide a requirement (everything unparsed becomes UNPARSED -> CHECK).

import { extractSlots, detectEnrollment, bandMaxBracket, bracketToBand, BAND_RANGES } from './extract.js';
import { normalizeQuote, quoteSha256, verifyQuote } from './hash.js';

export const PARSER_VERSION = 'hanjul-parser-1.0.0';

export const STATUS_EN = {
  enrolled: 'Enrolled',
  leave: 'On leave',
  returning: 'Returning after leave',
  graduating: 'Graduating',
  freshman: 'Incoming freshman',
  transfer: 'Transfer student',
  readmission: 'Re-admitted student',
  exchange: 'Exchange student',
  extended: 'Extended semester',
  partial: 'Partial enrollment',
  any: 'Any academic status',
  military: 'Military service',
  transfer_other: 'Transferred from another school',
};

const SUSPECT_ELIG = /대상|자격|요건|학점|평점|평균평점|평량평균|GPA|학년|분위|구간|재학생|복학|신입생|편입생|재입학|국적|TOPIK|TOEFL|IELTS|enrolled|eligible|credit|at least|or higher|must be/i;
const SUSPECT_EXCL = /제외|불가|불가능|취소|박탈|미선발|탈락|초과자|수혜할 수 없|신청할 수 없|지급이 불가|해당하지 않|not eligible|ineligible|excluded|excludes?|disqualified|not accepted|NOT be accepted|NOT be reviewed|not reviewed|not awarded|denial|revoked|loss of scholarship/i;
const SUSPECT_DEADLINE = /기간|까지|마감|deadline|by\s|due|접수|제출|submission/i;
const SUSPECT_DOC = /제출\s*서류|제출서류|서류|증명서|동의서|서신|신청서|양식|첨부|붙임|document|transcript|certificate|form|appendix|statement|guideline/i;
const SUSPECT_AMOUNT = /장학금액|등록금|감면|감액|tuition|KRW|장학금 종류|지원 금액|혜택|benefit|stipend|waiver|지급\s*금액|학기당|연간/i;
const SUSPECT_PROC = /방법|절차|문의|발표|홈페이지|로그인|제출처|연락처|이메일|심의|추천|선발\s*방식|우선순위|통보|수여식|process|contact|apply|application|submit|email|notification|location|link|office hours|deliberation|committee|results?/i;

const HEADER_RE = /^(?:\d+\.\s*)?(?:신청\s*대상|지원\s*대상|신청\s*자격|지원\s*자격|자격\s*요건|지급\s*대상|선발\s*대상|대상자|Eligibility(?: and Number of Awards)?(?: \(All conditions must be met\))?|Application Requirements(?: \(All conditions must be met\))?|Required Documents|제출\s*서류|제출서류|<제출서류>|Eligible Applicants)\s*:?\s*$/i;
const INTRO_RE = /아래\s*(?:요건|기준)을?\s*모두\s*충족|all conditions must be met|All conditions must be met|following (?:conditions|categories)/;

const ACTION_WARNING = /제출|서류|파일|기간|불참|수여식|등록금|납부|중복수혜|환수|반환|허위|미등록|학적변동|미제출|암호화|미비|이메일|첨부|double-sided|staple|falsified|refund|notified|late submission|incomplete|missing documents|email|시간|주말|공휴일|산정|인정|사후지급|사전감면|지급|수업료|중복\s*수혜|award ceremony|disqualification|false information|truthfully|출석/i;

function statusList(statuses) {
  return statuses.filter((s) => STATUS_EN[s] && s !== 'any').map((s) => STATUS_EN[s]).join(', ');
}

export function summarizeCondition(c) {
  switch (c.kind) {
    case 'enrollment_in':
      if (c.allowed.includes('any')) return 'Any academic status may apply';
      return `Academic status must be one of: ${statusList(c.allowed)}`;
    case 'nationality_in':
      return c.allowed.includes('kr') ? 'Korean nationality' : 'International student';
    case 'gpa_min': {
      const f = (x) => (Number.isInteger(Number(x)) ? Number(x).toFixed(1) : String(x));
      if (c.alternatives && c.alternatives.length) {
        if (c.alternatives.length > 1) return `GPA ≥ ${f(c.alternatives[0].min)} / ${c.alternatives[0].scale} (equiv. ${c.alternatives.slice(1).map((a) => `${f(a.min)} / ${a.scale}`).join(', ')})`;
        return `GPA ≥ ${f(c.alternatives[0].min)} / ${c.alternatives[0].scale}`;
      }
      return c.scale ? `GPA ≥ ${f(c.min)} / ${c.scale}` : `GPA ≥ ${f(c.min)} (scale not stated)`;
    }
    case 'credits_min': {
      let s = `Last-semester credits ≥ ${c.min}`;
      if (c.exceptions && c.exceptions.length) s += ` (exception: ${c.exceptions.map((e) => `${e.min} credits in year ${e.year}, semester ${e.semester}`).join('; ')})`;
      return s;
    }
    case 'percentile_min':
      return `Last-semester percentile score ≥ ${c.min} (percentile is not a profile field)`;
    case 'income_max': {
      const band = c.max != null ? bracketToBand(c.max) : null;
      return `Household income bracket ≤ ${c.max}${band ? ` (2027 band '${band}' or lower)` : ''}`;
    }
    case 'income_range':
      return `Household income bracket ${c.bandFrom}–${c.bandTo} (brackets ${c.from}–${c.to})`;
    case 'age_max':
      return `Age < ${c.max}${c.birthFrom ? ` (born on/after ${c.birthFrom})` : ''}`;
    case 'year_range':
      return `Year ${c.min}–${c.max}`;
    case 'year_max':
      return `Year ≤ ${c.max}`;
    case 'major_in':
      return `Major field: ${c.fields.map((f) => ({ engineering: 'Engineering', natural: 'Natural sciences', humanities: 'Humanities / Social', arts: 'Arts / Physical education', medical: 'Medical / Nursing', other: 'Other' }[f] || f)).join(' / ')}${c.restricted ? ' — specific departments only (see quote)' : ''}`;
    case 'no_leave_plan':
      return 'No plan to take a leave of absence in 2027 (not a profile field)';
    case 'tuition_payment_planned':
      return 'Tuition payment planned (not a profile field)';
    case 'semesters_registered_max':
      return `Regular semesters registered ≤ ${c.max} (not a profile field)`;
    default:
      return 'Unparsed condition — read the quote';
  }
}

export function summarizeRule(rule) {
  if (rule.type === 'REQUIRED' || rule.type === 'UNPARSED') {
    if (!rule.conditions || !rule.conditions.length) return 'Unparsed requirement — read the quoted line';
    return rule.conditions.map(summarizeCondition).join(' AND ');
  }
  if (rule.type === 'EXCLUSION') {
    if (!rule.terms || !rule.terms.length) return 'Disqualifying condition — read the quoted line';
    return 'Excluded if: ' + rule.terms.map((t) => {
      if (t.type === 'status') return STATUS_EN[t.status] || t.status;
      if (t.type === 'returning_registered_leave') return 'returned to study after a registered leave';
      if (t.type === 'leave_cancel') return 'taking a leave of absence in 2027-1';
      if (t.type === 'major') return `field: ${t.fields.join('/')} — ${t.text}`;
      return t.text || 'see quote';
    }).join(' OR ');
  }
  return rule.summary || '';
}

function makeConditionList(slots, text) {
  const conds = [];
  const hasTargetCue = /신청\s*대상|지원\s*대상|지급\s*대상|대상\s*[:：]|대상자|신청\s*자격|지원\s*자격|자격\s*요건|선발\s*대상|Eligible Applicants|eligible students|Must be enrolled|must be enrolled|enrolled for|학부\s*재학생|신청\s*가능|수혜\s*가능/i.test(text);
  const quant = slots.gpaScales.length || slots.gpaMins.length || slots.credits.length || slots.incomeMax.length ||
    slots.incomeBands.length || slots.incomeRanges.length || slots.ageMax.length || slots.birthFrom.length ||
    slots.yearRanges.length || slots.yearMax.length || slots.percentiles.length || slots.major.length;
  const statuses = slots.enrollment.filter((s) => s !== 'returning_after_registered_leave');
  const pureStatusList = /^[-•]\s*/.test(text) && statuses.length > 0 && text.replace(/[\s,·/()\-•신입생편입재입학복학예정자재학생휴학교환]/g, '').length < 12;
  // Enrollment set
  if (statuses.length && (hasTargetCue || quant || pureStatusList) && !/원칙|구제|2차/.test(text)) {
    conds.push({ kind: 'enrollment_in', allowed: statuses.includes('any') ? ['any'] : statuses.filter((s) => s !== 'any' && STATUS_EN[s]) });
  }
  if (slots.nationality.length) conds.push({ kind: 'nationality_in', allowed: slots.nationality });
  if (slots.gpaScales.length) {
    conds.push({ kind: 'gpa_min', min: slots.gpaScales[0].min, scale: slots.gpaScales[0].scale, alternatives: slots.gpaScales });
  } else if (slots.gpaMins.length) {
    conds.push({ kind: 'gpa_min', min: slots.gpaMins[0], scale: null });
  }
  if (slots.credits.length) {
    const c = { kind: 'credits_min', min: Math.max(...slots.credits) };
    if (slots.creditExceptions.length) c.exceptions = slots.creditExceptions;
    conds.push(c);
  }
  if (slots.percentiles.length) conds.push({ kind: 'percentile_min', min: Math.max(...slots.percentiles) });
  if (slots.incomeRanges.length) {
    const r = slots.incomeRanges[0];
    const a = BAND_RANGES[r.from], b = BAND_RANGES[r.to];
    if (a && b) conds.push({ kind: 'income_range', from: a[0], to: b[1], bandFrom: r.from, bandTo: r.to });
  } else if (slots.incomeBands.length && /이하|이내|해당|or lower|within/i.test(text)) {
    const max = Math.max(...slots.incomeBands.map((b) => bandMaxBracket(b) ?? 0));
    if (max) conds.push({ kind: 'income_max', max, band: slots.incomeBands[0] });
  } else if (slots.incomeMax.length) {
    const max = Math.max(...slots.incomeMax);
    conds.push({ kind: 'income_max', max, band: bracketToBand(max) });
  }
  if (slots.ageMax.length || slots.birthFrom.length) {
    conds.push({ kind: 'age_max', max: slots.ageMax[0] ?? null, birthFrom: slots.birthFrom[0] ?? null });
  }
  if (slots.yearRanges.length) conds.push({ kind: 'year_range', min: slots.yearRanges[0].min, max: slots.yearRanges[0].max });
  else if (slots.yearMax.length) conds.push({ kind: 'year_max', max: Math.max(...slots.yearMax) });
  if (slots.major.length) {
    const restricted = /학과\/전공|관련\s*학과|specific departments|반도체|첨단소재/i.test(text) && !/이공계(?:열)?\s*\d?학년|이공계열\s*3학년/i.test(text) || /학과\/전공/.test(text);
    conds.push({ kind: 'major_in', fields: slots.major, restricted: !!restricted });
  }
  // Special prose conditions that cannot be evaluated with the profile fields
  if (/휴학\s*계획이\s*없는|no plan to take a leave/i.test(text)) conds.push({ kind: 'no_leave_plan' });
  if (/정규등록\s*(\d+)\s*학기\s*이내/.test(text)) {
    const m = text.match(/정규등록\s*(\d+)\s*학기\s*이내/);
    conds.push({ kind: 'semesters_registered_max', max: Number(m[1]) });
  }
  if (/등록금\s*납부\s*예정/.test(text)) conds.push({ kind: 'tuition_payment_planned' });
  return conds;
}

function buildExclusionTerms(slots, text) {
  const terms = [];
  const special = /등록휴학\s*후\s*복학/.test(text);
  if (special) terms.push({ type: 'returning_registered_leave' });
  if (/휴학\s*시[^.]*장학금[^.]*취소|학기\s*시작\s*\d+일\s*이후\s*휴학|휴학\/자퇴[^.]*취소/i.test(text)) {
    if (!special) terms.push({ type: 'leave_cancel' });
  }
  // Statuses are taken from the clause around the exclusion cue only, so the
  // subject of the sentence ("재학예정인 학생 … 대학원생 제외") is not misread.
  const cue = text.search(/제외|불가|불가능|취소|박탈|미선발|탈락|not eligible|ineligible|excluded|disqualified|not accepted|not awarded/i);
  const window = cue >= 0 ? text.slice(Math.max(0, cue - 22), Math.min(text.length, cue + 12)) : text;
  const statuses = detectEnrollment(window).filter((s) => s !== 'returning_after_registered_leave' && s !== 'any');
  if (special) {
    for (const drop of ['returning', 'leave']) { const i = statuses.indexOf(drop); if (i >= 0) statuses.splice(i, 1); }
  }
  const notEnrolled = window.match(/not\s*[“"']?enrolled|재학이\s*아닌|재학\s*아닌/i);
  if (notEnrolled) {
    terms.push({ type: 'not_status', status: 'enrolled' });
    const idx = statuses.indexOf('enrolled'); if (idx >= 0) statuses.splice(idx, 1);
  }
  for (const s of statuses) terms.push({ type: 'status', status: s });
  if (/간호대학\s*진급자|nursing/i.test(text)) terms.push({ type: 'major', fields: ['medical'], text: 'nursing promotion' });
  if (/졸업예정자\s*복수전공|double major/i.test(text)) terms.push({ type: 'unknown', text: 'graduating double-major student' });
  if (!terms.length && /(not eligible|ineligible|excluded|disqualified|신청\s*불가|제외|수혜\s*불가|선발되지|취소|수혜할 수 없|해당하지 않)/i.test(text)) {
    if (!ACTION_WARNING.test(text)) terms.push({ type: 'unknown', text: 'see quote' });
  }
  return terms;
}

export function extractDeadlineInfo(text, dates) {
  if (!dates || !dates.length) return null;
  if (/발표|결과|수여식|면접|통보|notification|award ceremony|results|개강|지급|환불|납부기간|등록\s*기간/i.test(text) && !/신청|접수|제출|deadline|까지/i.test(text)) return null;
  // Planned later rounds ("(2차: 2027.3.2 ~ 2027.3.29 예정)") are not the current deadline
  const laterIdx = text.search(/\(?\s*2차\s*[:：]|추후\s*공고|2nd round/i);
  if (laterIdx >= 0) {
    dates = dates.filter((d) => d.start < laterIdx);
    if (!dates.length) return null;
  }
  const kind = /서류|가구원|documents?|consent|appeal|petition|제출\s*\/?\s*가구원/i.test(text) && !/Application\s+(?:Deadline|Period)|신청\s*기간|신청기간|온라인\s*신청/i.test(text)
    ? 'document'
    : /온라인\s*신청|신청\s*기간|신청기간|접수\s*일정|접수일정|Application\s+Deadline|Application\s+Period|신청접수|신청\s*마감|by\s+\d/i.test(text) ? 'application' : 'application';
  const first = dates[0];
  const last = dates[dates.length - 1];
  let start = null, end = null;
  if (dates.length >= 2 || /[~∼]|～|–\s*\d|to\s/i.test(text)) {
    start = { date: first.iso, time: first.time || null };
    end = { date: last.iso, time: last.time || null };
  } else {
    end = { date: last.iso, time: last.time || null };
  }
  return { kind, start, end };
}

export function buildRules(segments, classifier) {
  const rules = [];
  const deadlines = [];
  const phones = new Set();
  const emails = new Set();
  const classified = segments.map((s) => ({ seg: s, cls: classifier.classify(s.text), slots: extractSlots(s.text) }));
  let seq = 0;
  const nextId = () => `R${String(++seq).padStart(2, '0')}`;
  let inExclusionList = false;
  let exclusionListDepth = 0;

  for (let i = 0; i < classified.length; i++) {
    const cur = classified[i];
    const { seg, cls, slots } = cur;
    const text = seg.text;
    for (const p of slots.phones) phones.add(p);
    for (const e of slots.emails) emails.add(e);
    const prev = i > 0 ? classified[i - 1] : null;
    const probs = cls.probs;

    const elig = probs.eligibility >= 0.5 || SUSPECT_ELIG.test(text);
    const excl = probs.exclusion >= 0.5 || SUSPECT_EXCL.test(text);
    const deadCue = probs.deadline >= 0.5 || SUSPECT_DEADLINE.test(text);
    const docCue = probs.document >= 0.5 || SUSPECT_DOC.test(text);
    const amtCue = probs.amount >= 0.5 || SUSPECT_AMOUNT.test(text);
    const procCue = probs.process >= 0.5 || SUSPECT_PROC.test(text);

    // Track "the following categories are not eligible:" bullet lists
    let listIntro = false;
    if (excl && /not eligible|제외함|제외합니다|지급\s*대상에서\s*제외|following categories/i.test(text) && /:\s*$|다음/.test(text)) {
      inExclusionList = true; exclusionListDepth = 0; listIntro = true;
    } else if (inExclusionList && /^[•\-]/.test(text)) {
      exclusionListDepth++;
      if (exclusionListDepth > 8) inExclusionList = false;
    } else if (inExclusionList && !/^[•\-]/.test(text)) {
      inExclusionList = false;
    }
    if (listIntro) continue; // the "(not eligible:)" intro line itself is not a rule
    if (inExclusionList && /^[•\-]/.test(text) && !exclusionListDepth) { /* unreachable */ }

    // 1) Deadlines (sentence with date(s) + deadline cue)
    const deadlineDates = slots.dates.filter((d) => d.iso >= '2025-01-01');
    const strictDeadCue = /기간|까지|마감|deadline|접수|by\s|due|Application\s+(?:Deadline|Period)|submission/i.test(text);
    if (deadCue && strictDeadCue && deadlineDates.length && !/수여식|면접|발표|결과|개강|지급|등록\s*기간|납부기간|출생/i.test(text)) {
      const info = extractDeadlineInfo(text, deadlineDates);
      if (info) {
        const rule = {
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'DEADLINE', kind: info.kind, start: info.start, end: info.end,
          summary: deadlineSummary(info), confidence: round(probs.deadline), labels: cls.labels,
        };
        rules.push(rule); deadlines.push(rule);
        continue;
      }
    }

    // 2) Exclusion list bullets (adjacent to an exclusion cue) or explicit exclusions
    const prevExclusion = prev && (prev.cls.probs.exclusion >= 0.5 || SUSPECT_EXCL.test(prev.seg.text));
    if (inExclusionList && /^[•\-]/.test(text)) {
      const terms = buildExclusionTerms(slots, text);
      if (!terms.length) terms.push({ type: 'unknown', text: text.slice(0, 80) });
      rules.push({
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'EXCLUSION', terms, summary: '', confidence: round(probs.exclusion), labels: cls.labels,
      });
      continue;
    }
    if (excl) {
      // Document / deadline / action warnings are not eligibility exclusions
      const isActionWarning = ACTION_WARNING.test(text) || /발표|결과|통보|수여식|미선발 될 수 있는 경우|disqualification factors/i.test(text);
      const mayConditional = /may be (?:disqualified|awarded)|may not be awarded|may result in|될 수 있(?:음|다)|될수 있(?:음|다)|수 있음/i.test(text);
      if (mayConditional && !ACTION_WARNING.test(text)) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'WARNING', summary: 'Conditional warning ("may be disqualified") — read the quoted line.',
          confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      const terms = buildExclusionTerms(slots, text);
      const parenthetical = /^[(（].*[)）]$/.test(text.trim());
      const looksLikeStatusList = parenthetical && prevExclusion && slots.enrollment.length > 0;
      if (looksLikeStatusList) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'EXCLUSION', terms, summary: '', confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      if (/대학원|글로벌지식교육원|평생교육원/.test(text) && /제외/.test(text)) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'WARNING', summary: 'Note: graduate-school applicants are excluded — not part of an undergraduate profile.',
          confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      const inlineParenExcl = /\([^)]*제외[^)]*\)/.test(text) && !parenthetical && !prevExclusion && !isActionWarning;
      if (inlineParenExcl) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'WARNING', summary: 'Note: parenthetical exclusion — applies to a specific application category, read the quote.',
          confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      if (parenthetical && !prevExclusion && !isActionWarning) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'WARNING', summary: 'Conditional exclusion note — read the quoted line.',
          confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      if (parenthetical && !terms.length && !isActionWarning) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'WARNING', summary: 'Conditional exclusion note — read the quoted line.',
          confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
      if (terms.length && !isActionWarning) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'EXCLUSION', terms, summary: '', confidence: round(probs.exclusion), labels: cls.labels,
          ...( /단,|다만/.test(text) ? { inlineException: true } : {} ),
        });
        continue;
      }
      if (isActionWarning) {
        if (probs.exclusion < 0.3 && !SUSPECT_EXCL.test(text)) { /* fallthrough */ }
        else {
          rules.push({
            id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
            type: 'WARNING', summary: 'Condition that can cancel or block the scholarship — read the quoted line.',
            confidence: round(Math.max(probs.exclusion, probs.process, probs.document)), labels: cls.labels,
          });
          // still may be a document sentence
          if (slots.docs.length >= 1 && /제출서류|서류|documents?/i.test(text)) {
            // fallthrough to document block below via a small flag
          } else continue;
        }
      } else if (!terms.length) {
        // exclusion without discernible status (e.g. 수혜 횟수 초과자, 에델바이스Ⅱ 수혜불가)
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'UNPARSED', role: 'exclusion', conditions: [],
          summary: 'Unparsed exclusion — read the quoted line', confidence: round(probs.exclusion), labels: cls.labels,
        });
        continue;
      }
    }

    // 3) Headings / intros are not rules
    if (HEADER_RE.test(text.trim()) || (INTRO_RE.test(text) && !slots.dates.length && !anyQuant(slots))) {
      // still record as INFO for the rule list? keep the UI clean: skip
      continue;
    }

    // 3.5) Conditional notes (subgroup allowances, "ask your college" notes) — never verdict rules
    const conditionalNote = /학생은[^.]*(?:신청\s*가능|까지|만\s*신청)|전공\s*지원\s*예정|전공\s*미배정|교환학생으로\s*파견된\s*학생은|소속\s*대학|각\s*학과\s*홈페이지|문의하시기\s*바랍니다|consult your|may apply only|배정\s*예정인\s*학생/i.test(text);
    if (conditionalNote) {
      rules.push({
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'WARNING', summary: 'Conditional note — read the quoted line (applies to a specific group).',
        confidence: round(Math.max(probs.eligibility, probs.process, probs.exclusion)), labels: cls.labels,
      });
      continue;
    }
    // Quota / seat descriptions are not eligibility conditions
    if (/Number of Recipients|students? per (?:track|year)|students? in total|English Track \(|Korean Track \(|per academic year|선발\s*인원|모집\s*인원|선정\s*범위|Scope:\s*Enrolled/i.test(text) && !/GPA|credits|평점|학점|TOPIK|enrolled for|Must be enrolled/i.test(text)) {
      rules.push({
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'PROCESS', summary: 'Quota / scope note — see quote',
        confidence: round(Math.max(probs.process, probs.eligibility)), labels: cls.labels,
      });
      continue;
    }
    // A bare college / department name is a heading, not a requirement
    if (/^[가-힣\s]{2,14}(?:대학|학부|대학교|학과)$/.test(text.trim())) continue;
    // Credit exceptions ("4학년 8학기인 자는 12학점 이상") are attached to the credits rule, not new rules
    const creditExceptionSentence = /\d학년\s*\d학기\s*(?:인|에)\s*자[^.]*\d+학점\s*이상/.test(text) || /8th semester|10th semester/i.test(text);
    if (creditExceptionSentence) continue;
    // Architecture-major special cases are kept as UNPARSED so they are never silently green
    if (/건축학부|건축학전공|Architecture majors/i.test(text) && /학기|semester/i.test(text)) {
      rules.push({
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'UNPARSED', role: 'eligibility', conditions: [],
        summary: 'Special case for Architecture majors — confirm with the office', confidence: round(probs.eligibility), labels: cls.labels,
      });
      continue;
    }

    // 4) Eligibility / requirements
    const specialSentence = /휴학\s*계획이\s*없는|정규등록\s*\d+\s*학기\s*이내|학기인\s*자|건축학부\s*건축학전공|등록금\s*납부\s*예정|완료한\s*자|이수한\s*자|충족하는\s*자|해당하는\s*학생|\(All conditions must be met\)/i.test(text);
    const conditions = makeConditionList(slots, text);
    const hasQuantSlots = anyQuant(slots);

    if ((elig || hasQuantSlots || specialSentence) && !docCueOnly(text, slots) && !amtCueOnly(text, slots) && !(procCue && !hasQuantSlots && !specialSentence && !/대상|자격|요건|충족/.test(text))) {
      // pure header-like generic intro without quant/special
      if (conditions.length) {
        if (/한하여|한해|에 한해|경고제|C학점/.test(text)) {
          rules.push({
            id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
            type: 'UNPARSED', role: 'eligibility', conditions: [],
            summary: 'Conditional rule — read the quoted line', confidence: round(probs.eligibility), labels: cls.labels,
          });
        } else {
          rules.push({
            id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
            type: 'REQUIRED', conditions, summary: '', confidence: round(probs.eligibility), labels: cls.labels,
          });
        }
        continue;
      }
      if (specialSentence || (/이상|이하|미만|이내|필수|충족|해당/.test(text) && /자$|학생$|applicants?$|students?$/i.test(text.trim()) && !/안내|참조|확인\s*가능/.test(text))) {
        rules.push({
          id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
          type: 'UNPARSED', role: 'eligibility', conditions: [],
          summary: 'Unparsed requirement — read the quoted line', confidence: round(probs.eligibility), labels: cls.labels,
        });
        continue;
      }
    }

    // 5) Documents
    if (slots.docs.length || (docCue && /제출\s*서류|제출서류|Required Documents|서류\s*목록/i.test(text))) {
      const rule = {
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'DOCUMENT', docs: slots.docs, summary: slots.docs.length ? `Documents: ${slots.docs.join(', ')}` : 'Document requirement — see quote',
        confidence: round(probs.document), labels: cls.labels,
      };
      if (/발급|issue|이후|on or after/i.test(text)) rule.validity = true;
      rules.push(rule);
      continue;
    }

    // 6) Amounts
    if (slots.amounts.length || (amtCue && !/지원구간|구간\s*개편/.test(text))) {
      const amtText = slots.amounts.slice(0, 3).map((a) => a.raw).join(' · ');
      const rule = {
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'AMOUNT', amounts: slots.amounts, summary: amtText ? `Amount: ${amtText}` : 'Benefit / amount note — see quote',
        confidence: round(probs.amount), labels: cls.labels,
      };
      rules.push(rule);
      continue;
    }

    // 7) Process notes
    if (procCue && text.length > 4) {
      const extras = [];
      if (slots.phones.length) extras.push(slots.phones.join(', '));
      if (slots.emails.length) extras.push(slots.emails.join(', '));
      rules.push({
        id: nextId(), segmentId: seg.id, quote: text, quote_sha256: quoteSha256(text),
        type: 'PROCESS', summary: 'Procedure / office note' + (extras.length ? ` — contact: ${[...new Set(extras)].join(' · ')}` : ' — see quote'),
        confidence: round(probs.process), labels: cls.labels,
      });
      continue;
    }
    // Everything else: no rule (other).
  }

  // Attach credit exceptions found in later segments to the most recent REQUIRED credits_min rule
  for (const r of rules) {
    if (r.type === 'REQUIRED') {
      for (const c of r.conditions) {
        if (c.kind === 'credits_min' && !c.exceptions) c.exceptions = [];
      }
    }
  }
  for (const cl of classified) {
    if (cl.slots.creditExceptions.length) {
      const target = [...rules].reverse().find((r) => r.type === 'REQUIRED' && r.conditions.some((c) => c.kind === 'credits_min'));
      if (target) {
        const c = target.conditions.find((x) => x.kind === 'credits_min');
        c.exceptions = [...(c.exceptions || []), ...cl.slots.creditExceptions];
      }
    }
  }

  // Quote verification: every rule's quote must be a verbatim substring of the notice
  const fullText = segments.map((s) => s.text).join('\n');
  for (const r of rules) {
    r.quoteVerified = verifyQuote(r.quote, fullText) && quoteSha256(r.quote) === r.quote_sha256;
    r.summary = summarizeRule(r);
  }
  const dlSeen = new Set();
  const uniqueDeadlines = deadlines.filter((d) => {
    const k = `${d.kind}|${d.start ? d.start.date + d.start.time : '-'}|${d.end ? d.end.date + d.end.time : '-'}`;
    if (dlSeen.has(k)) return false; dlSeen.add(k); return true;
  });
  return { rules, deadlines: uniqueDeadlines, phones: Array.from(phones), emails: Array.from(emails), classified };
}

function anyQuant(slots) {
  return slots.gpaScales.length || slots.gpaMins.length || slots.credits.length || slots.percentiles.length ||
    slots.incomeMax.length || slots.incomeBands.length || slots.incomeRanges.length || slots.ageMax.length ||
    slots.birthFrom.length || slots.yearRanges.length || slots.yearMax.length || slots.major.length || slots.dates.length;
}

function docCueOnly(text, slots) {
  return !anyQuant(slots) && !slots.ageMax.length && /^[○ㅇ•\-\s]*[A-Za-z가-힣0-9(),.\s]+(?:증명서|동의서|서약서|자기소개서|학업계획서|추천서|신청서|통지서|등본|성적표|Report|Transcript|Form|Statement|Appendix)\s*\d*\s*(?:부)?\s*$/i.test(text.trim());
}

function amtCueOnly(text, slots) {
  return !slots.gpaScales.length && !slots.gpaMins.length && !slots.credits.length && !slots.ageMax.length && !slots.yearRanges.length &&
    /^[•\-\s]*(?:학업장려금|등록금\s*전액|장학금액|지원\s*내용|장학금\s*종류|Benefits)/.test(text.trim()) && !/대상|자격/.test(text);
}

function round(x) { return Math.round((x || 0) * 100) / 100; }

export function deadlineSummary(info) {
  const fmt = (p) => p ? `${p.date}${p.time ? ' ' + p.time : ''}` : '';
  const label = info.kind === 'document' ? 'Document / consent deadline' : 'Application deadline';
  if (info.start) return `${label}: ${fmt(info.start)} → ${fmt(info.end)} (KST)`;
  return `${label}: ${fmt(info.end)} (KST)`;
}

// A lightweight mapping for the phone-call script: turns profile into a short English sentence.
export function profileSummaryLine(profile) {
  const parts = [];
  if (profile.enrollment && profile.enrollment !== 'unknown') parts.push(STATUS_EN[profile.enrollment] || profile.enrollment);
  if (profile.year && profile.year !== 'unknown') parts.push(`year ${profile.year}`);
  if (profile.credits && profile.credits !== 'unknown') parts.push(`${profile.credits} credits last semester`);
  if (profile.gpa && profile.gpa !== 'unknown') parts.push(`GPA ${profile.gpa}/${profile.gpaScale || '?'}`);
  if (profile.income && profile.income !== 'unknown') parts.push(`income bracket ${profile.income} (${bracketToBand(profile.income)})`);
  if (profile.birthYear && profile.birthYear !== 'unknown') parts.push(`born ${profile.birthYear}`);
  if (profile.major && profile.major !== 'unknown') parts.push(`${profile.major} major`);
  if (profile.nationality === 'kr') parts.push('Korean national');
  else if (profile.nationality === 'foreign') parts.push('international student');
  return parts.join(', ');
}
