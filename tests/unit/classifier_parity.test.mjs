import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SentenceClassifier, CLASS_KEYS, normalizeForModel } from '../../src/classifier.js';

const model = JSON.parse(fs.readFileSync(new URL('../../data/model.json', import.meta.url), 'utf8'));
const fixtures = JSON.parse(fs.readFileSync(new URL('../fixtures/parity_fixtures.json', import.meta.url), 'utf8'));
const clf = new SentenceClassifier(model);

test('model metadata', () => {
  assert.equal(model.version, '1.0.0');
  assert.deepEqual(model.classes, CLASS_KEYS);
  assert.equal(model.vectorizer.char.terms.length, model.vectorizer.char.idf.length);
  assert.equal(model.clf.coef.eligibility.length, model.vectorizer.char.terms.length + model.vectorizer.word.terms.length);
});

test('normalizeForModel lowercases and collapses digits', () => {
  assert.equal(normalizeForModel('GPA 3.7 / 2026-12-22'), 'gpa 0.0 / 0-0-0');
});

test('JS probabilities match Python fixtures (tolerance 1e-4)', () => {
  assert.ok(fixtures.fixtures.length >= 20);
  let maxDiff = 0;
  for (const f of fixtures.fixtures) {
    const probs = clf.predictProbs(f.text);
    for (const c of model.classes) {
      const d = Math.abs(probs[c] - f.probs[c]);
      maxDiff = Math.max(maxDiff, d);
      assert.ok(d < 1e-4, `${c} diff ${d} for ${JSON.stringify(f.text.slice(0, 30))}`);
    }
    assert.ok(probs.eligibility >= 0 && probs.eligibility <= 1);
  }
  assert.ok(maxDiff < 1e-4, `max diff ${maxDiff}`);
});

test('classify returns multi-label predictions at the model threshold', () => {
  const r = clf.classify('2026-1학기 평점 4.0이상, 12학점 이상 이수, 이공계열 3학년 이하의 만 27세 미만 재학생');
  assert.ok(r.labels.includes('eligibility'));
  const r2 = clf.classify('제출기간 내 미제출시 장학생 선발대상에서 제외');
  assert.ok(r2.labels.length >= 1);
  const r3 = clf.classify('');
  assert.deepEqual(r3.labels, ['other']);
});

test('same input gives deterministic probabilities', () => {
  const a = clf.predictProbs('GPA 3.7 or higher');
  const b = clf.predictProbs('GPA 3.7 or higher');
  for (const c of model.classes) assert.equal(a[c], b[c]);
});
