import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPortalRateLimiter,
  hashPortalPassword,
  signPortalSessionToken,
  validatePortalPasswordPolicy,
  verifyEnvPasscodeTimingSafe,
  verifyPortalPassword,
  verifyPortalSessionToken,
} from '../portalAuth.ts';

test('validatePortalPasswordPolicy enforces minimum and maximum length bounds', () => {
  assert.equal(validatePortalPasswordPolicy('').valid, false);
  assert.equal(validatePortalPasswordPolicy('short7!').valid, false);
  assert.equal(validatePortalPasswordPolicy('ValidPass2026!').valid, true);
  assert.equal(validatePortalPasswordPolicy('a'.repeat(129)).valid, false);
});

test('hashPortalPassword and verifyPortalPassword use salted scrypt hashes', () => {
  const hashA = hashPortalPassword('ZeroTrustPortal#2026');
  const hashB = hashPortalPassword('ZeroTrustPortal#2026');
  assert.notEqual(hashA, hashB, 'Identical passwords must produce distinct salts');
  assert.match(hashA, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(verifyPortalPassword('ZeroTrustPortal#2026', hashA), true);
  assert.equal(verifyPortalPassword('WrongPassword!2026', hashA), false);
  assert.equal(verifyPortalPassword('ZeroTrustPortal#2026', 'invalid-hash'), false);
});

test('verifyEnvPasscodeTimingSafe verifies exact match without leaking length', () => {
  assert.equal(verifyEnvPasscodeTimingSafe('portal-secret-99', 'portal-secret-99'), true);
  assert.equal(verifyEnvPasscodeTimingSafe('portal-secret-98', 'portal-secret-99'), false);
  assert.equal(verifyEnvPasscodeTimingSafe('short', 'portal-secret-99'), false);
  assert.equal(verifyEnvPasscodeTimingSafe('', 'portal-secret-99'), false);
});

test('signPortalSessionToken and verifyPortalSessionToken validate signatures and expiry', () => {
  const secret = 'test-portal-signing-secret-32-bytes';
  const signed = signPortalSessionToken(secret, { ttlSeconds: 3600, method: 'env' });
  const ok = verifyPortalSessionToken(signed.token, secret);
  assert.equal(ok.valid, true);
  assert.equal(ok.claims?.method, 'env');

  const wrongSecret = verifyPortalSessionToken(signed.token, 'different-secret');
  assert.equal(wrongSecret.valid, false);

  const tampered = `${signed.token.slice(0, -4)}xxxx`;
  assert.equal(verifyPortalSessionToken(tampered, secret).valid, false);
});

test('createPortalRateLimiter blocks after maxAttempts and resets after unlock or window', () => {
  const limiter = createPortalRateLimiter({ maxAttempts: 3, windowMs: 10_000 });
  const t0 = 1_000_000;
  assert.equal(limiter.check('10.0.0.1', t0).allowed, true);
  limiter.recordFailure('10.0.0.1', t0);
  limiter.recordFailure('10.0.0.1', t0 + 100);
  limiter.recordFailure('10.0.0.1', t0 + 200);
  const blocked = limiter.check('10.0.0.1', t0 + 500);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);

  // Allowed again after window expires
  assert.equal(limiter.check('10.0.0.1', t0 + 11_000).allowed, true);

  // Reset clears lockout immediately
  limiter.recordFailure('10.0.0.2', t0);
  limiter.recordFailure('10.0.0.2', t0);
  limiter.recordFailure('10.0.0.2', t0);
  assert.equal(limiter.check('10.0.0.2', t0 + 100).allowed, false);
  limiter.reset('10.0.0.2');
  assert.equal(limiter.check('10.0.0.2', t0 + 100).allowed, true);
});
