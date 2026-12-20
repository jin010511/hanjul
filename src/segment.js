// Sentence / list-item segmentation for scholarship notices (Korean and English).
// Dates (2026. 12. 22.) and decimals (3.7) are protected before splitting so they
// never become sentence boundaries. Standalone list markers ("1.", "가.", "①") are
// glued to the following line so "1." and its sentence stay one unit.

export function normalizeNoticeText(text) {
  return String(text || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
}

const MARKER_RE = /^(?:\d{1,2}\.|[가-하]\.|\d{1,2}\)|[①-⑳]|[-–•])$/;

export function segmentText(text) {
  const out = [];
  let pending = '';
  for (const raw of normalizeNoticeText(text).split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    if (MARKER_RE.test(line)) {
      const protectedMarker = line.endsWith('.') ? line.slice(0, -1) + '\u0002' : line;
      pending = (pending + ' ' + protectedMarker).trim();
      continue;
    }
    if (pending) { line = pending + ' ' + line; pending = ''; }
    line = line.replace(/^(\d{1,2}|[가-하])\.\s/, (_, g) => g + '\u0002 ');
    let prot = line.replace(/\d{2,4}\.\s?\d{1,2}\.\s?\d{1,2}\.?/g, (m) => m.replace(/\./g, '\u0001'));
    prot = prot.replace(/\d+\.\d+/g, (m) => m.replace(/\./g, '\u0001'));
    const parts = prot.split(/(?<=[.!?])\s+(?=[^\d\s])/u);
    for (let p of parts) {
      p = p.replace(/\u0001/g, '.').replace(/\u0002/g, '.').trim();
      if (p.length >= 2) out.push(p);
    }
  }
  return out;
}

// Returns [{id, text, line}] where `line` groups segments that came from the same notice line.
export function buildSegments(text) {
  const segs = segmentText(text);
  const lines = normalizeNoticeText(text).split('\n');
  // Reconstruct line index by walking segments against lines (cheap and robust).
  let li = 0;
  const result = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    let found = -1;
    for (let j = li; j < lines.length; j++) {
      const norm = lines[j].replace(/\u00a0/g, ' ').trim();
      if (!norm) continue;
      const probe = s.slice(0, Math.min(8, s.length));
      if (norm.includes(probe)) { found = j; break; }
    }
    if (found >= 0) li = found;
    result.push({ id: `s${i + 1}`, index: i, text: s, line: found >= 0 ? found : li });
  }
  return result;
}
