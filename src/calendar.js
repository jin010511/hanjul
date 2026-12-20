// .ics calendar generation (RFC 5545) with an Asia/Seoul VTIMEZONE.

function icsEscape(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function kstParts(dateStr, timeStr) {
  const t = timeStr || '23:59';
  const d = new Date(`${dateStr}T${t}:00+09:00`);
  return {
    epoch: d.getTime(),
    stamp: (epoch) => {
      const k = new Date(epoch + 9 * 3600 * 1000);
      const p = (n) => String(n).padStart(2, '0');
      return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}T${p(k.getUTCHours())}${p(k.getUTCMinutes())}00`;
    },
    dateStr,
  };
}

export function buildIcs({ notice, deadlines, now = new Date() }) {
  const dtstamp = (() => {
    const k = new Date(now.getTime() + 9 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}T${p(k.getUTCHours())}${p(k.getUTCMinutes())}${p(k.getUTCSeconds())}Z`;
  })();
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hanjul//Scholarship Deadline Calendar//EN', 'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Hanjul — Scholarship deadlines',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Seoul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
  ];
  const seen = new Set();
  for (const d of deadlines) {
    if (!d.end || !d.end.date) continue;
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const start = kstParts(d.end.date, d.end.time);
    const end = kstParts(d.end.date, d.end.time);
    const label = d.kind === 'document' ? 'Document / consent deadline' : 'Application deadline';
    const summary = `[Hanjul] ${label} — ${notice.institution_ko || notice.institution}`;
    const timeNote = d.end.time ? '' : ' (time not stated in the notice — defaulted to 23:59 KST)';
    const desc = `${d.summary}${timeNote}\nQuote: ${d.quote}\nNotice: ${notice.title_en}\nSource: ${notice.url}\nHanjul is not legal advice — confirm with the scholarship office.`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:hanjul-${notice.id}-${d.id}@hanjul.local`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;TZID=Asia/Seoul:${start.stamp(start.epoch)}`,
      `DTEND;TZID=Asia/Seoul:${end.stamp(end.epoch + 30 * 60000)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      `URL:${notice.url}`,
      'BEGIN:VALARM', 'TRIGGER:-PT24H', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape('Tomorrow: ' + summary)}`, 'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function daysUntil(isoDateTime, now = new Date()) {
  const target = new Date(isoDateTime);
  return Math.ceil((target.getTime() - now.getTime()) / 86400000);
}
