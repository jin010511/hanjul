// Three-valued rule engine: PASS / FAIL / CHECK with unknown propagation.
// Verdict rules (enforced by unit tests):
//   - any FAIL -> DOES NOT MEET
//   - any REQUIRED/EXCLUSION/UNPARSED not PASS -> CHECK N ITEMS
//   - zero parsed REQUIRED rules -> CHECK (never green without at least one parsed rule)
//   - only PASS on every REQUIRED/EXCLUSION -> MEETS ALL PARSED RULES

import { bracketToBand } from './extract.js';
import { STATUS_EN, profileSummaryLine } from './predicate.js';

const isUnknown = (v) => v === null || v === undefined || v === '' || v === 'unknown' || (typeof v === 'number' && Number.isNaN(v));
const r2 = (x) => Math.round(x * 100) / 100;

export function evaluateCondition(c, profile) {
  switch (c.kind) {
    case 'enrollment_in': {
      if (isUnknown(profile.enrollment)) return { status: 'CHECK', calc: 'Academic status is unknown — select it in Profile', reason: 'academic status unknown' };
      if (c.allowed.includes('any')) return { status: 'PASS', calc: `Any academic status accepted (yours: ${STATUS_EN[profile.enrollment] || profile.enrollment})` };
      const names = c.allowed.map((s) => STATUS_EN[s] || s).join(', ');
      if (c.allowed.includes(profile.enrollment)) return { status: 'PASS', calc: `${STATUS_EN[profile.enrollment] || profile.enrollment} ∈ {${names}}` };
      if (profile.enrollment === 'returning' && c.allowed.includes('enrolled') && !c.allowed.includes('returning')) {
        return { status: 'CHECK', calc: `Notice lists ${names} — returning students need confirmation`, reason: 'notice says enrolled students; returning status needs confirmation' };
      }
      return { status: 'FAIL', calc: `${STATUS_EN[profile.enrollment] || profile.enrollment} ∉ {${names}}`, reason: `academic status not in the list` };
    }
    case 'nationality_in': {
      if (isUnknown(profile.nationality)) return { status: 'CHECK', calc: 'Nationality is unknown — select it in Profile', reason: 'nationality unknown' };
      const ok = c.allowed.includes(profile.nationality);
      return { status: ok ? 'PASS' : 'FAIL', calc: `${profile.nationality === 'kr' ? 'Korean national' : 'International student'} ${ok ? '∈' : '∉'} {${c.allowed.map((x) => x === 'kr' ? 'Korean national' : 'international student').join(', ')}}`, reason: ok ? undefined : 'nationality does not match' };
    }
    case 'gpa_min': {
      if (isUnknown(profile.gpa) || isUnknown(profile.gpaScale)) return { status: 'CHECK', calc: 'GPA or GPA scale is unknown — fill it in Profile', reason: 'GPA unknown' };
      const gpa = Number(profile.gpa), pScale = Number(profile.gpaScale);
      if (c.alternatives && c.alternatives.length > 1 && c.alternatives.some((a) => Number(a.scale) === pScale)) {
        const alt = c.alternatives.find((a) => Number(a.scale) === pScale);
        const ok = gpa >= alt.min;
        return { status: ok ? 'PASS' : 'FAIL', calc: `GPA ${gpa}/${pScale} ${ok ? '≥' : '<'} ${alt.min}/${alt.scale} ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `GPA below ${alt.min}/${alt.scale}` };
      }
      if (c.scale) {
        const converted = gpa * Number(c.scale) / pScale;
        const ok = converted >= c.min;
        const conv = pScale === Number(c.scale) ? `GPA ${gpa}/${pScale}` : `GPA ${gpa}/${pScale} → ${r2(converted)}/${c.scale} (×${c.scale}/${pScale})`;
        return { status: ok ? 'PASS' : 'FAIL', calc: `${conv} ${ok ? '≥' : '<'} ${c.min}/${c.scale} ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `GPA below ${c.min}/${c.scale}` };
      }
      // Scale not stated in the notice: the threshold could be on a 4.3 or a 4.5 scale.
      // easiest = threshold interpreted on 4.5 (in the profile's own scale), hardest = on 4.3.
      const easiest = c.min * pScale / 4.5;
      const hardest = c.min * pScale / 4.3;
      if (gpa >= hardest - 1e-9) return { status: 'PASS', calc: `GPA ${gpa}/${pScale} ≥ ${r2(hardest)}/${pScale} — passes even if ${c.min} is read on a 4.3 scale ✓` };
      if (gpa < easiest - 1e-9) return { status: 'FAIL', calc: `GPA ${gpa}/${pScale} < ${r2(easiest)}/${pScale} — below ${c.min} on either 4.3 or 4.5 scale ✗`, reason: `GPA below ${c.min}` };
      return { status: 'CHECK', calc: `GPA ${gpa}/${pScale} vs ${c.min} — notice does not state the GPA scale (threshold ${r2(easiest)}–${r2(hardest)}/${pScale})`, reason: 'GPA scale not stated in the notice' };
    }
    case 'credits_min': {
      if (isUnknown(profile.credits)) return { status: 'CHECK', calc: 'Last-semester credits are unknown — fill it in Profile', reason: 'credits unknown' };
      const credits = Number(profile.credits);
      if (credits >= c.min) return { status: 'PASS', calc: `Credits ${credits} ≥ ${c.min} ✓` };
      const exc = (c.exceptions || []).find((e) => !isUnknown(profile.year) && Number(profile.year) === e.year);
      if (exc) {
        if (credits >= exc.min) return { status: 'CHECK', calc: `Credits ${credits} < ${c.min}, but year ${exc.year} semester ${exc.semester} needs only ${exc.min} — semester not in profile`, reason: `year-${exc.year} semester-${exc.semester} exception` };
        return { status: 'FAIL', calc: `Credits ${credits} < ${exc.min} (exception minimum for year ${exc.year}) ✗`, reason: `credits below ${exc.min}` };
      }
      if (isUnknown(profile.year)) return { status: 'CHECK', calc: `Credits ${credits} < ${c.min}; year unknown (exceptions depend on year)`, reason: 'year unknown' };
      return { status: 'FAIL', calc: `Credits ${credits} < ${c.min} ✗`, reason: `credits below ${c.min}` };
    }
    case 'percentile_min':
      return { status: 'CHECK', calc: `Percentile score ${c.min}+ required — percentile is not a profile field`, reason: 'percentile score is not a profile field' };
    case 'income_max': {
      if (isUnknown(profile.income)) return { status: 'CHECK', calc: 'Income bracket is unknown — fill it in Profile', reason: 'income bracket unknown' };
      const inc = Number(profile.income);
      const ok = inc <= c.max;
      return { status: ok ? 'PASS' : 'FAIL', calc: `Bracket ${inc} (${bracketToBand(inc)}) ${ok ? '≤' : '>'} ${c.max} (${bracketToBand(c.max)}) ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `income bracket above ${c.max}` };
    }
    case 'income_range': {
      if (isUnknown(profile.income)) return { status: 'CHECK', calc: 'Income bracket is unknown — fill it in Profile', reason: 'income bracket unknown' };
      const inc = Number(profile.income);
      const ok = inc >= c.from && inc <= c.to;
      return { status: ok ? 'PASS' : 'FAIL', calc: `Bracket ${inc} (${bracketToBand(inc)}) ${ok ? '∈' : '∉'} ${c.bandFrom}–${c.bandTo} (${c.from}–${c.to}) ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `income bracket outside ${c.bandFrom}–${c.bandTo}` };
    }
    case 'age_max': {
      const checks = [];
      let anyCheck = false, anyFail = false;
      if (c.max != null) {
        if (isUnknown(profile.birthYear)) { checks.push(`Age < ${c.max}: birth year unknown`); anyCheck = true; }
        else {
          const by = Number(profile.birthYear);
          const ageLo = 2027 - by - 1, ageHi = 2027 - by;
          if (ageHi < c.max) checks.push(`Age in 2027 ≈ ${ageHi} < ${c.max} ✓`);
          else if (ageLo >= c.max) { checks.push(`Age in 2027 ≈ ${ageHi} ≥ ${c.max} ✗`); anyFail = true; }
          else { checks.push(`Age in 2027 ≈ ${ageLo}–${ageHi} vs < ${c.max} — birthday boundary`); anyCheck = true; }
        }
      }
      if (c.birthFrom) {
        if (isUnknown(profile.birthYear)) { checks.push(`Born on/after ${c.birthFrom}: birth year unknown`); anyCheck = true; }
        else {
          const by = Number(profile.birthYear);
          const fy = Number(c.birthFrom.slice(0, 4));
          if (by > fy) checks.push(`Born ${by} ≥ ${fy} ✓`);
          else if (by < fy) { checks.push(`Born ${by} < ${fy} ✗`); anyFail = true; }
          else { checks.push(`Born ${by} — check the exact birth date against ${c.birthFrom}`); anyCheck = true; }
        }
      }
      const status = anyFail ? 'FAIL' : anyCheck ? 'CHECK' : 'PASS';
      return { status, calc: checks.join('; '), reason: status === 'PASS' ? undefined : status === 'FAIL' ? 'age/birth-date requirement not met' : 'birth date or age unknown' };
    }
    case 'year_range': {
      if (isUnknown(profile.year)) return { status: 'CHECK', calc: 'Year is unknown — fill it in Profile', reason: 'year unknown' };
      const y = Number(profile.year);
      const ok = y >= c.min && y <= c.max;
      return { status: ok ? 'PASS' : 'FAIL', calc: `Year ${y} ${ok ? '∈' : '∉'} ${c.min}–${c.max} ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `year outside ${c.min}–${c.max}` };
    }
    case 'year_max': {
      if (isUnknown(profile.year)) return { status: 'CHECK', calc: 'Year is unknown — fill it in Profile', reason: 'year unknown' };
      const y = Number(profile.year);
      const ok = y <= c.max;
      return { status: ok ? 'PASS' : 'FAIL', calc: `Year ${y} ${ok ? '≤' : '>'} ${c.max} ${ok ? '✓' : '✗'}`, reason: ok ? undefined : `year above ${c.max}` };
    }
    case 'major_in': {
      if (isUnknown(profile.major)) return { status: 'CHECK', calc: 'Major field is unknown — fill it in Profile', reason: 'major field unknown' };
      const inList = c.fields.includes(profile.major);
      if (inList && c.restricted) return { status: 'CHECK', calc: `Major field matches (${profile.major}) but the notice lists specific departments only`, reason: 'specific department / major list' };
      return { status: inList ? 'PASS' : 'FAIL', calc: `Major field ${profile.major} ${inList ? '∈' : '∉'} {${c.fields.join(', ')}} ${inList ? '✓' : '✗'}`, reason: inList ? undefined : 'major field does not match' };
    }
    case 'no_leave_plan':
      return { status: 'CHECK', calc: (c.label || 'No leave of absence planned') + ' — not a profile field', reason: 'leave-of-absence plan is not a profile field' };
    case 'semesters_registered_max':
      return { status: 'CHECK', calc: `Regular semesters registered ≤ ${c.max} — not a profile field`, reason: 'semesters registered is not a profile field' };
    case 'tuition_payment_planned':
      return { status: 'CHECK', calc: 'Tuition payment planned — not a profile field', reason: 'tuition payment plan cannot be verified from the profile' };
    default:
      return { status: 'CHECK', calc: 'Unrecognised condition', reason: 'unrecognised condition' };
  }
}

export function evaluateExclusion(rule, profile) {
  const calcs = [];
  let anyFail = false, anyCheck = false;
  for (const t of rule.terms || []) {
    if (t.type === 'not_status') {
      if (isUnknown(profile.enrollment)) { calcs.push('Must be enrolled: your academic status is unknown'); anyCheck = true; }
      else if (profile.enrollment === t.status) calcs.push('Academic status is enrolled ✓');
      else { calcs.push(`Scholarship requires '${STATUS_EN[t.status]}' — your status (${STATUS_EN[profile.enrollment] || profile.enrollment}) is not enrolled ✗`); anyFail = true; }
    } else if (t.type === 'status') {
      if (isUnknown(profile.enrollment)) { calcs.push(`Excludes ${STATUS_EN[t.status] || t.status}: your academic status is unknown`); anyCheck = true; }
      else if (profile.enrollment === t.status) { calcs.push(`Your status (${STATUS_EN[t.status] || t.status}) is excluded ✗`); anyFail = true; }
      else calcs.push(`Not ${STATUS_EN[t.status] || t.status} ✓`);
    } else if (t.type === 'returning_registered_leave') {
      if (profile.enrollment === 'returning') { calcs.push('Returning after a registered leave (등록휴학 후 복학) is excluded — your leave history needs confirmation'); anyCheck = true; }
      else calcs.push('Applies only to students returning after a registered leave ✓');
    } else if (t.type === 'leave_cancel') {
      if (profile.enrollment === 'leave') { calcs.push('Taking a leave of absence cancels the scholarship ✗'); anyFail = true; }
      else calcs.push('Only if you take a leave of absence in 2027-1 ✓');
    } else if (t.type === 'major') {
      if (isUnknown(profile.major)) { calcs.push(`Excludes ${t.text}: major field unknown`); anyCheck = true; }
      else if (t.fields.includes(profile.major)) { calcs.push(`Excludes ${t.text} — confirm your programme`); anyCheck = true; }
      else calcs.push(`Not ${t.text} ✓`);
    } else {
      calcs.push(`Excludes: ${t.text} — confirm it does not apply to you`);
      anyCheck = true;
    }
  }
  if (!calcs.length) { calcs.push('Exclusion wording could not be evaluated'); anyCheck = true; }
  return { status: anyFail ? 'FAIL' : anyCheck ? 'CHECK' : 'PASS', calc: calcs.join('; '), reason: anyFail ? 'excluded by this notice' : anyCheck ? 'exclusion needs confirmation' : undefined };
}

export function evaluateRules(rules, profile) {
  const results = [];
  for (const rule of rules) {
    if (rule.type === 'REQUIRED' || rule.type === 'UNPARSED') {
      if (rule.type === 'UNPARSED') {
        results.push({ rule, status: 'CHECK', calcs: ['Requirement could not be normalised into a predicate'], reasons: ['unparsed requirement'] });
        continue;
      }
      const condResults = rule.conditions.map((c) => evaluateCondition(c, profile));
      let status = 'PASS';
      if (condResults.some((x) => x.status === 'FAIL')) status = 'FAIL';
      else if (condResults.some((x) => x.status === 'CHECK')) status = 'CHECK';
      let reasons = condResults.filter((x) => x.reason).map((x) => x.reason);
      let calcs = condResults.map((x) => x.calc);
      if (status === 'PASS' && rule.challenger && rule.challenger.unresolved) {
        status = 'CHECK';
        const note = rule.challenger.notes.find((n) => n.unresolved);
        const cue = note ? note.cue : 'exception';
        calcs = [...calcs, `CHALLENGER: nearby exception wording ("${cue}") is not resolved by a parsed rule`];
        reasons = [...reasons, `exception wording nearby ("${cue}") — confirm with the office`];
      }
      results.push({ rule, status, calcs, reasons, failedKinds: rule.conditions.filter((c, ci) => condResults[ci].status === 'FAIL').map((c) => c.kind) });
    } else if (rule.type === 'EXCLUSION') {
      const r = evaluateExclusion(rule, profile);
      let status = r.status;
      let calcs = [r.calc];
      let reasons = r.reason ? [r.reason] : [];
      if (status === 'PASS' && rule.challenger && rule.challenger.unresolved) {
        status = 'CHECK';
        const note = rule.challenger.notes.find((n) => n.unresolved);
        const cue = note ? note.cue : 'exception';
        calcs.push(`CHALLENGER: nearby exception wording ("${cue}") is not resolved by a parsed rule`);
        reasons.push(`exception wording nearby ("${cue}") — confirm with the office`);
      } else if (status === 'PASS' && rule.inlineException) {
        status = 'CHECK';
        calcs.push('The sentence contains its own exception ("단, …") — read it carefully');
        reasons.push('exception clause inside the exclusion sentence');
      }
      results.push({ rule, status, calcs, reasons });
    }
  }
  return results;
}

const STATUS_KEYWORDS = {
  freshman: /신입생|freshman/i, transfer: /편입생|편입|transfer/i, readmission: /재입학/i,
  exchange: /교환학생|exchange/i, extended: /초과학기|extended/i, leave: /휴학|leave/i,
  returning: /복학|returning/i, graduating: /졸업|graduat/i, enrolled: /재학생|enrolled/i, partial: /부분등록|partial enrollment/i,
};

export function decide(evaluated, rules, profile) {
  // Cross-rule conflict check: an enrollment FAIL is downgraded to CHECK when another
  // rule's quote mentions that same status (e.g. a table row that allows freshmen).
  if (profile && profile.enrollment && STATUS_KEYWORDS[profile.enrollment]) {
    const kw = STATUS_KEYWORDS[profile.enrollment];
    for (const ev of evaluated) {
      if (ev.status === 'FAIL' && ev.failedKinds && ev.failedKinds.length && ev.failedKinds.every((k) => k === 'enrollment_in')) {
        if (rules.some((r) => r !== ev.rule && kw.test(r.quote || ''))) {
          ev.status = 'CHECK';
          ev.calcs.push(`Notice also mentions this status elsewhere (${kw.source}) — confirm which row applies`);
          ev.reasons = [...(ev.reasons || []), 'status is mentioned in another part of the notice'];
        }
      }
    }
  }
  const required = evaluated.filter((e) => e.rule.type === 'REQUIRED' || e.rule.type === 'UNPARSED');
  const exclusions = evaluated.filter((e) => e.rule.type === 'EXCLUSION');
  const fails = evaluated.filter((e) => e.status === 'FAIL');
  const checks = [...required, ...exclusions].filter((e) => e.status === 'CHECK' || e.status === 'FAIL');
  if (fails.length) return { verdict: 'DOES_NOT_MEET', count: fails.length, checkItems: checks, fails };
  if (!required.length) {
    return {
      verdict: 'CHECK', count: 1, checkItems: checks,
      extraReason: 'No parseable requirement was found in this notice — everything would have to be read by hand.',
    };
  }
  if (checks.length) return { verdict: 'CHECK', count: checks.length, checkItems: checks };
  return { verdict: 'MEETS', count: 0, checkItems: [] };
}

export function buildCheckItems(decided, notice, profile) {
  const items = (decided.checkItems || []).map((e) => {
    const r = e.rule;
    const quote = r.quote;
    const pLine = profileSummaryLine(profile) || 'my profile';
    const scriptEn = `Hello, I am calling about the "${notice.title_en}" at ${notice.institution}. The notice says: "${quote}" My situation: ${pLine}. Does this condition apply to me, and what should I prepare?`;
    const scriptKo = `안녕하세요, ${notice.institution_ko || notice.institution} 장학금 문의드립니다. 공고에 "${quote}"라고 되어 있는데, 제 경우(${pLine})에 해당하는지 확인 부탁드립니다.`;
    return {
      ruleId: r.id, segmentId: r.segmentId, status: e.status, summary: r.summary, quote,
      reasons: e.reasons || [], calcs: e.calcs || [], scriptEn, scriptKo,
    };
  });
  if (decided.extraReason) {
    items.unshift({ ruleId: '—', segmentId: null, status: 'CHECK', summary: decided.extraReason, quote: '', reasons: [decided.extraReason], calcs: [], scriptEn: `Hello, I am calling about the "${notice.title_en}" at ${notice.institution}. Could you tell me which eligibility rules apply to me? My situation: ${profileSummaryLine(profile)}.`, scriptKo: `안녕하세요, ${notice.institution_ko || notice.institution} 장학금 자격 기준 문의드립니다. 제 경우(${profileSummaryLine(profile)}) 어떤 요건을 확인해야 하는지 부탁드립니다.` });
  }
  return items;
}

// Compare "now" (Date) against the latest application deadline.
export function expiryInfo(deadlines, now) {
  const apps = deadlines.filter((d) => d.kind === 'application' && d.end);
  const pool = apps.length ? apps : deadlines.filter((d) => d.end);
  if (!pool.length) return null;
  const items = pool.map((d) => {
    const isoStr = `${d.end.date}T${d.end.time || '23:59'}:00+09:00`;
    return { isoStr, rule: d, date: new Date(isoStr), ms: new Date(isoStr).getTime() - now.getTime() };
  });
  const future = items.filter((x) => x.ms >= 0).sort((a, b) => a.ms - b.ms);
  // the nearest upcoming deadline is the one a student must not miss; if all passed, the most recent one
  const pick = future.length ? future[0] : items.sort((a, b) => b.ms - a.ms)[0];
  const ms = pick.ms;
  const days = Math.ceil(ms / 86400000);
  const closed = ms < 0;
  return {
    deadline: pick.rule.end, iso: pick.isoStr, ruleId: pick.rule.id,
    closed, daysLeft: closed ? null : days, daysAgo: closed ? Math.floor(-ms / 86400000) : null,
  };
}
