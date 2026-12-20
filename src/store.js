// localStorage persistence: profile, checklist ticks, selected notice.
// Everything stays on this device; nothing is sent anywhere.

const PREFIX = 'hanjul.v1.';
const KEYS = {
  profile: PREFIX + 'profile',
  notice: PREFIX + 'notice',
  checks: PREFIX + 'checks',
  custom: PREFIX + 'customText',
};

function safeGet(key) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function safeRemove(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

export function loadProfile() { return safeGet(KEYS.profile); }
export function saveProfile(p) { return safeSet(KEYS.profile, p); }
export function loadNoticeId() { return safeGet(KEYS.notice); }
export function saveNoticeId(id) { return safeSet(KEYS.notice, id); }
export function loadChecks() { return safeGet(KEYS.checks) || {}; }
export function saveChecks(c) { return safeSet(KEYS.checks, c); }
export function loadCustomText() { return safeGet(KEYS.custom); }
export function saveCustomText(t) { return safeSet(KEYS.custom, t); }

export function clearAll() {
  Object.values(KEYS).forEach(safeRemove);
  // remove any other hanjul.* keys
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('hanjul.')) localStorage.removeItem(k);
    }
  } catch { /* ignore */ }
}

export function hasSavedData() {
  try { return Object.values(KEYS).some((k) => localStorage.getItem(k) !== null); } catch { return false; }
}
