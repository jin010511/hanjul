import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage mock before importing the store module.
const map = new Map();
globalThis.localStorage = {
  get length() { return map.size; },
  key(i) { return Array.from(map.keys())[i] ?? null; },
  getItem(k) { return map.has(k) ? map.get(k) : null; },
  setItem(k, v) { map.set(k, String(v)); },
  removeItem(k) { map.delete(k); },
  clear() { map.clear(); },
};

const store = await import('../../src/store.js');

test('profile, notice, checks and custom text round-trip through localStorage', () => {
  map.clear();
  const p = { enrollment: 'returning', year: 3, income: 4 };
  assert.equal(store.loadProfile(), null);
  assert.ok(store.saveProfile(p));
  assert.deepEqual(store.loadProfile(), p);
  store.saveNoticeId('hanjul_test');
  assert.equal(store.loadNoticeId(), 'hanjul_test');
  store.saveChecks({ 'doc-1': true });
  assert.deepEqual(store.loadChecks(), { 'doc-1': true });
  store.saveCustomText({ text: 'abc' });
  assert.deepEqual(store.loadCustomText(), { text: 'abc' });
  assert.ok(store.hasSavedData());
});

test('clearAll removes every hanjul.* key only', () => {
  map.clear();
  localStorage.setItem('other.app', 'keep');
  store.saveProfile({ a: 1 });
  store.saveNoticeId('x');
  store.saveChecks({ b: 2 });
  store.saveCustomText({ text: 't' });
  store.clearAll();
  assert.equal(localStorage.getItem('other.app'), 'keep');
  assert.equal(Array.from(map.keys()).filter((k) => k.startsWith('hanjul.')).length, 0);
  assert.equal(store.loadProfile(), null);
  assert.equal(store.hasSavedData(), false);
});

test('corrupt localStorage values degrade to null/defaults', () => {
  map.clear();
  localStorage.setItem('hanjul.v1.profile', '{not json');
  assert.equal(store.loadProfile(), null);
  assert.deepEqual(store.loadChecks(), {});
});
