import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildStripeCheckoutFormBody,
  normalizeCheckoutInput,
  resolveStripeRuntimeConfig,
  verifyStripeWebhookSignature,
} from '../billing.ts';

test('resolveStripeRuntimeConfig detects valid secret/restricted keys and ignores placeholders', () => {
  assert.equal(resolveStripeRuntimeConfig({}).configured, false);
  assert.equal(
    resolveStripeRuntimeConfig({ STRIPE_SECRET_KEY: 'MY_STRIPE_SECRET_KEY' }).configured,
    false
  );
  assert.equal(
    resolveStripeRuntimeConfig({ STRIPE_SECRET_KEY: 'sk_test_1234567890' }).configured,
    true
  );
  assert.equal(
    resolveStripeRuntimeConfig({ STRIPE_SECRET_KEY: 'rk_live_1234567890' }).configured,
    true
  );
  const demoOverride = resolveStripeRuntimeConfig({
    STRIPE_SECRET_KEY: 'sk_live_1234567890',
    STRIPE_DEMO_MODE: 'true',
  });
  assert.equal(demoOverride.demoMode, true);
  assert.equal(demoOverride.configured, false);
});

test('normalizeCheckoutInput validates email and custom domain and clamps seats', () => {
  const invalid = normalizeCheckoutInput({ email: 'not-an-email', domain: 'bad host' });
  assert.ok(invalid.fieldErrors?.email);
  assert.ok(invalid.fieldErrors?.domain);

  const valid = normalizeCheckoutInput({
    email: 'Founder@Acme.IO ',
    company: 'Acme Privacy',
    domain: 'PORTAL.ACME.IO',
    plan: 'starter',
    billing: 'annual',
    seats: 3,
  });
  assert.equal(valid.fieldErrors, undefined);
  assert.equal(valid.value?.email, 'founder@acme.io');
  assert.equal(valid.value?.domain, 'portal.acme.io');
  assert.equal(valid.value?.plan, 'starter');
  assert.equal(valid.value?.seats, 3);
});

test('buildStripeCheckoutFormBody supports both configured Stripe Price IDs and dynamic price_data fallback', () => {
  const input = {
    plan: 'pro' as const,
    billing: 'annual' as const,
    email: 'cto@privacyco.dev',
    company: 'PrivacyCo',
    domain: 'portal.privacyco.dev',
    seats: 12,
  };

  const dynamicConfig = resolveStripeRuntimeConfig({ STRIPE_SECRET_KEY: 'sk_test_abc' });
  const dynamicParams = buildStripeCheckoutFormBody(input, dynamicConfig, 'https://webmailclient.ai');
  assert.equal(dynamicParams.get('mode'), 'subscription');
  assert.equal(dynamicParams.get('customer_email'), 'cto@privacyco.dev');
  assert.equal(dynamicParams.get('line_items[0][price_data][unit_amount]'), String(49 * 12 * 100));
  assert.equal(dynamicParams.get('line_items[0][price_data][recurring][interval]'), 'year');
  assert.equal(dynamicParams.get('metadata[plan]'), 'pro');

  const priceIdConfig = resolveStripeRuntimeConfig({
    STRIPE_SECRET_KEY: 'sk_test_abc',
    STRIPE_PRICE_PRO_ANNUAL: 'price_pro_annual_123',
  });
  const fixedParams = buildStripeCheckoutFormBody(input, priceIdConfig, 'https://webmailclient.ai');
  assert.equal(fixedParams.get('line_items[0][price]'), 'price_pro_annual_123');
  assert.equal(fixedParams.get('line_items[0][price_data][unit_amount]'), null);
});

test('verifyStripeWebhookSignature validates HMAC-SHA256 signatures and rejects stale timestamps', () => {
  const secret = 'whsec_test_secret_123';
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const now = 1766000000;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${now}.${payload}`, 'utf8')
    .digest('hex');

  assert.equal(
    verifyStripeWebhookSignature(payload, `t=${now},v1=${sig}`, secret, now + 10),
    true
  );
  assert.equal(
    verifyStripeWebhookSignature(payload, `t=${now - 400},v1=${sig}`, secret, now),
    false
  );
  assert.equal(
    verifyStripeWebhookSignature(`${payload} `, `t=${now},v1=${sig}`, secret, now + 10),
    false
  );
});
