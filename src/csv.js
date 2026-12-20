// CSV export for the summary sheet and print/checklist helpers.

export function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCsv(rows) {
  return rows.map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

export function buildSummaryCsv({ notice, profileLine, verdict, evaluated, deadlines, ads, checkItems }) {
  const rows = [];
  rows.push(['section', 'id', 'type', 'status', 'summary', 'calculation', 'quote']);
  rows.push(['notice', notice.id, '', '', notice.title_en, notice.institution, notice.url]);
  rows.push(['profile', '', '', '', profileLine, '', '']);
  rows.push(['verdict', '', '', verdict.verdict, `${verdict.count} item(s)`, '', '']);
  for (const e of evaluated) {
    rows.push(['rule', e.rule.id, e.rule.type, e.status, e.rule.summary, (e.calcs || []).join(' | '), e.rule.quote]);
  }
  for (const d of deadlines) {
    rows.push(['deadline', d.id, d.kind, d.summary.includes('→') ? 'RANGE' : 'DEADLINE', d.summary, d.end ? `${d.end.date} ${d.end.time || '(time not stated)'}` : '', d.quote]);
  }
  for (const a of ads) {
    rows.push(['document', a, 'CHECKLIST', '', a, '', '']);
  }
  for (const c of checkItems) {
    rows.push(['check', c.ruleId, 'CHECK', c.status, c.summary, c.reasons.join(' | '), c.quote]);
  }
  return toCsv(rows);
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
