import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildNylasConfigCookieHeader,
  maskSecretValue,
  NYLAS_CONFIG_COOKIE_NAME,
  parseCookieValue,
  resolveEffectiveNylasConfig,
  sealNylasRuntimeConfig,
  unsealNylasRuntimeConfig,
  validateNylasCredentialsInput,
} from '../nylasConfig.ts';

const TEST_SECRET = 'unit-test-portal-session-secret-0123456789';

test('resolveEffectiveNylasConfig ignores server env vars by default and requests Nylas key in-app', () => {
  const cfg = resolveEffectiveNylasConfig({
    runtimeCredentials: null,
    sealingSecret: TEST_SECRET,
    env: {
      NYLAS_CLIENT_ID: 'old-client-id-123456',
      NYLAS_API_KEY: 'nyk_v0_old_leaked_key_1234567890',
    },
  });
  assert.equal(cfg.configured, false);
  assert.equal(cfg.requiresInAppKey, true);
  assert.equal(cfg.source, 'none');
  assert.equal(cfg.apiKey, '');
  assert.equal(cfg.apiKeyPreview, null);

  // Explicit opt-in still works only when not reset
  const optIn = resolveEffectiveNylasConfig({
    runtimeCredentials: null,
    sealingSecret: TEST_SECRET,
    keyReset: false,
    env: {
      NYLAS_USE_ENV_CREDENTIALS: 'true',
      NYLAS_CLIENT_ID: 'env-client-id-123456',
      NYLAS_API_KEY: 'nyk_v0_env_active_key_1234567890',
    },
  });
  assert.equal(optIn.configured, true);
  assert.equal(optIn.source, 'env');
  assert.equal(optIn.requiresInAppKey, false);

  // Reset overrides even NYLAS_USE_ENV_CREDENTIALS=true
  const afterReset = resolveEffectiveNylasConfig({
    runtimeCredentials: null,
    sealingSecret: TEST_SECRET,
    keyReset: true,
    env: {
      NYLAS_USE_ENV_CREDENTIALS: 'true',
      NYLAS_CLIENT_ID: 'env-client-id-123456',
      NYLAS_API_KEY: 'nyk_v0_env_active_key_1234567890',
    },
  });
  assert.equal(afterReset.configured, false);
  assert.equal(afterReset.requiresInAppKey, true);
});

test('sealNylasRuntimeConfig and unsealNylasRuntimeConfig round-trip with AES-256-GCM and reject tampering', () => {
  const creds = {
    clientId: '9f8c7b6a-1234-4567-89ab-0123456789ab',
    apiKey: 'nyk_v0_fresh_inapp_secret_9876543210',
    apiBase: 'https://api.eu.nylas.com',
    updatedAt: '2026-12-30T00:00:00.000Z',
  };
  const sealed = sealNylasRuntimeConfig(creds, TEST_SECRET);
  assert.equal(sealed.includes(creds.apiKey), false);

  const restored = unsealNylasRuntimeConfig(sealed, TEST_SECRET);
  assert.deepEqual(restored, creds);

  // Reject wrong key or tampered payload
  assert.equal(unsealNylasRuntimeConfig(sealed, 'wrong-secret'), null);
  assert.equal(unsealNylasRuntimeConfig(`${sealed}x`, TEST_SECRET), null);

  // Cookie header parsing + resolution
  const setCookie = buildNylasConfigCookieHeader(sealed, true);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Secure/);
  const cookiePair = setCookie.split(';')[0];
  const parsed = parseCookieValue(`other=1; ${cookiePair}`, NYLAS_CONFIG_COOKIE_NAME);
  assert.equal(parsed, sealed);

  const effective = resolveEffectiveNylasConfig({
    runtimeCredentials: null,
    sealedToken: parsed,
    sealingSecret: TEST_SECRET,
    keyReset: true,
    env: {},
  });
  assert.equal(effective.configured, true);
  assert.equal(effective.source, 'in-app');
  assert.equal(effective.apiBase, 'https://api.eu.nylas.com');
  assert.equal(effective.apiKeyPreview, maskSecretValue(creds.apiKey));
});

test('validateNylasCredentialsInput validates key/clientId bounds and rejects placeholders', () => {
  const bad = validateNylasCredentialsInput({
    apiKey: 'MY_NYLAS_API_KEY',
    clientId: 'bad id with spaces',
  });
  assert.ok(bad.fieldErrors?.apiKey);
  assert.ok(bad.fieldErrors?.clientId);

  const good = validateNylasCredentialsInput({
    apiKey: 'nyk_v0_valid_key_1234567890',
    clientId: 'client-uuid-1234-5678',
    apiUri: 'https://api.eu.nylas.com',
  });
  assert.equal(good.fieldErrors, undefined);
  assert.equal(good.value?.apiBase, 'https://api.eu.nylas.com');
});
