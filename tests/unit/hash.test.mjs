import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex, normalizeQuote, quoteSha256, verifyQuote } from '../../src/hash.js';

test('sha256 known vectors', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('한글 테스트'), sha256Hex('한글 테스트'));
  assert.equal(sha256Hex('a'.repeat(1000)).length, 64);
});

test('quote normalisation and substring verification', () => {
  assert.equal(normalizeQuote('  GPA   3.7\n이상  '), 'GPA 3.7 이상');
  const src = '1) 전 등록휴학 후\n복학생은 모든 장학금 선발에서 제외';
  assert.ok(verifyQuote('전 등록휴학 후 복학생은 모든 장학금 선발에서 제외', src));
  assert.ok(!verifyQuote('존재하지 않는 문장', src));
  assert.equal(quoteSha256(' GPa '.normalize('NFC')), quoteSha256('GPa'));
  assert.equal(quoteSha256('abc').length, 64);
});
