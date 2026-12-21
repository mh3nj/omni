import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSessionPassphrase,
  decryptData,
  encryptData,
  hasSessionPassphrase,
  setSessionPassphrase,
  sha256Hex,
} from './cryptoVault';

test('encryptData v3 produces unique salt & IV per call and round-trips', async () => {
  const secret = JSON.stringify({ glucose: [{ value: 98 }] });
  const c1 = await encryptData(secret, 'correct horse battery staple');
  const c2 = await encryptData(secret, 'correct horse battery staple');

  assert.ok(c1.startsWith('ENC:v3:'));
  assert.ok(c2.startsWith('ENC:v3:'));
  assert.notEqual(c1, c2, 'Each encryption must use a fresh random salt & IV');

  const d1 = await decryptData(c1, 'correct horse battery staple');
  assert.equal(d1, secret);
});

test('decryptData rejects wrong passphrase', async () => {
  const ct = await encryptData('sensitive-health-record', 'pass-one');
  await assert.rejects(() => decryptData(ct, 'wrong-pass'), /Failed to decrypt/);
});

test('session passphrase stays strictly in memory', () => {
  clearSessionPassphrase();
  assert.equal(hasSessionPassphrase(), false);
  setSessionPassphrase('temp-secret');
  assert.equal(hasSessionPassphrase(), true);
  clearSessionPassphrase();
  assert.equal(hasSessionPassphrase(), false);
});

test('sha256Hex produces deterministic 64-char digest', async () => {
  const h1 = await sha256Hex('omni-test');
  const h2 = await sha256Hex('omni-test');
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
});
