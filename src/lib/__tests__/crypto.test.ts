import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKeyFingerprint,
  decryptMessageBody,
  encryptMessageBody,
} from '../crypto';

test('AES-256-GCM encrypts and decrypts plaintext losslessly', async () => {
  const secret = 'team-vault-passphrase-2026';
  const plaintext = 'Confidential board memo: Q4 security audit passed with zero critical findings.';

  const envelope = await encryptMessageBody(plaintext, secret);
  assert.equal(envelope.algorithm, 'AES-256-GCM');
  assert.ok(envelope.ciphertext.length > 20);
  assert.ok(envelope.iv.length > 10);
  assert.notEqual(envelope.ciphertext, plaintext);

  const decrypted = await decryptMessageBody(envelope.ciphertext, envelope.iv, secret);
  assert.equal(decrypted, plaintext);
});

test('AES-256-GCM generates unique IVs for identical messages', async () => {
  const secret = 'same-passphrase';
  const a = await encryptMessageBody('Identical payload', secret);
  const b = await encryptMessageBody('Identical payload', secret);

  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ciphertext, b.ciphertext);
  assert.equal(a.keyFingerprint, b.keyFingerprint);
});

test('AES-256-GCM rejects decryption with wrong passphrase', async () => {
  const envelope = await encryptMessageBody('Top secret payload', 'correct-passphrase');
  await assert.rejects(
    () => decryptMessageBody(envelope.ciphertext, envelope.iv, 'wrong-passphrase')
  );
});

test('computeKeyFingerprint formats deterministic 20-hex segmented fingerprint', async () => {
  const fp1 = await computeKeyFingerprint('my-workspace-key');
  const fp2 = await computeKeyFingerprint('my-workspace-key');
  assert.equal(fp1, fp2);
  assert.match(fp1, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
});
