// CHALLENGER: re-checks every REQUIRED / EXCLUSION rule against exception cues in
// neighbouring sentences ("단, …", "제외", "불가", "않는", "아닌", "unless", "except").
// If a neighbouring exception wording did not itself become a rule, the rule's PASS
// is downgraded to CHECK — never left as a silent green.

const EXCEPTION_CUE = /(^|[\s(（])단[,\s]|다만|예외|제외|불가|않는|아닌|취소|한하여|한해|박탈|미선발|unless|however|except|excluding|not eligible/i;

export function runChallenger(rules, classified) {
  const idxBySeg = new Map();
  classified.forEach((c, i) => idxBySeg.set(c.seg.id, i));
  const ruleBySeg = new Map();
  for (const r of rules) ruleBySeg.set(r.segmentId, r);

  for (const rule of rules) {
    if (rule.type !== 'REQUIRED' && rule.type !== 'EXCLUSION' && rule.type !== 'UNPARSED') continue;
    rule.challenger = rule.challenger || { checked: true, notes: [], unresolved: false };

    // Inline exception wording inside the rule's own sentence
    const inlineMatch = rule.quote.match(EXCEPTION_CUE);
    if (rule.type === 'REQUIRED' && inlineMatch && /단,|다만|unless|however|except|한하여|한해/.test(rule.quote)) {
      rule.challenger.notes.push({ scope: 'inline', cue: inlineMatch[0].trim(), segmentId: rule.segmentId, unresolved: true });
      rule.challenger.unresolved = true;
    }

    const i = idxBySeg.get(rule.segmentId);
    if (i === undefined) continue;
    for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= classified.length) continue;
      const nb = classified[j];
      if (!nb || !nb.seg) continue;
      const text = nb.seg.text;
      const m = text.match(EXCEPTION_CUE);
      if (!m) continue;
      // Sentence is an exception only when it is attached to the rule's item
      // (parenthetical, "단,"/"다만", or a "not eligible/제외" form).
      const attaches = /^[(（]/.test(text.trim()) || /^(단|다만)[,\s]/.test(text.trim()) || /unless|however|except/i.test(text);
      if (!attaches) continue;
      const nbRule = ruleBySeg.get(nb.seg.id);
      const listIntro = /not eligible|following categories|제외합니다|제외함/i.test(text) && /:\s*$/.test(text);
      const handled = (nbRule && ['REQUIRED', 'EXCLUSION', 'UNPARSED', 'WARNING'].includes(nbRule.type)) || listIntro;
      if (!handled) {
        rule.challenger.notes.push({ scope: 'neighbor', cue: m[0].trim(), segmentId: nb.seg.id, neighborText: text, unresolved: true });
        rule.challenger.unresolved = true;
      } else if (nbRule && (nbRule.type === 'REQUIRED' || nbRule.type === 'EXCLUSION' || nbRule.type === 'UNPARSED')) {
        rule.challenger.notes.push({ scope: 'neighbor', cue: m[0].trim(), segmentId: nb.seg.id, neighborText: text, unresolved: false, resolvedByRule: nbRule.id });
      }
    }
  }
  return rules;
}
