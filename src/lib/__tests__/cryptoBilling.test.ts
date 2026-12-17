import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  buildNowPaymentsInvoicePayload,
  buildWalletPaymentUri,
  calculatePlanAmountUsd,
  isValidDirectWalletAddress,
  resolveCryptoBillingConfig,
  sortObjectKeysRecursively,
  validateCryptoTxHash,
  verifyNowPaymentsIpnSignature,
} from '../cryptoBilling.ts';

const SAMPLE_XMR_ADDR =
  '4' + 'A' + '1'.repeat(93); // Valid 95-char Monero standard mainnet address format

test('resolveCryptoBillingConfig detects NOWPayments and validates direct XMR/BTC/EVM/SOL wallets', () => {
  const unconfigured = resolveCryptoBillingConfig({});
  assert.equal(unconfigured.anyCryptoEnabled, false);
  assert.equal(unconfigured.primaryMode, 'unconfigured');

  const directOnly = resolveCryptoBillingConfig({
    CRYPTO_WALLET_XMR: SAMPLE_XMR_ADDR,
    CRYPTO_WALLET_ETH: '0x1111111111111111111111111111111111111111',
    CRYPTO_WALLET_BTC: 'not-a-valid-btc-address',
  });
  assert.equal(directOnly.anyCryptoEnabled, true);
  assert.equal(directOnly.primaryMode, 'direct-wallet');
  assert.equal(directOnly.directWallets.length, 2);
  assert.equal(directOnly.directWallets[0].code, 'xmr');

  const nowPaymentsHybrid = resolveCryptoBillingConfig({
    NOWPAYMENTS_API_KEY: 'NP_LIVE_KEY_123',
    NOWPAYMENTS_IPN_SECRET: 'np_ipn_secret_456',
    NOWPAYMENTS_SANDBOX: 'true',
    CRYPTO_WALLET_XMR: SAMPLE_XMR_ADDR,
  });
  assert.equal(nowPaymentsHybrid.primaryMode, 'nowpayments');
  assert.equal(nowPaymentsHybrid.nowPaymentsBaseUrl, 'https://api-sandbox.nowpayments.io/v1');
  assert.equal(nowPaymentsHybrid.directWalletConfigured, true);
});

test('buildNowPaymentsInvoicePayload sets Monero XMR pay_currency by default and omits pay_currency for any', () => {
  assert.equal(calculatePlanAmountUsd('starter', 'annual'), 228);
  assert.equal(calculatePlanAmountUsd('pro', 'monthly'), 59);

  const xmrPayload = buildNowPaymentsInvoicePayload(
    {
      plan: 'pro',
      billing: 'annual',
      email: 'founder@privacy.io',
      seats: 12,
      currency: 'xmr',
      rail: 'auto',
    },
    'wmc_xmr_100',
    'https://webmailclient.ai/'
  );
  assert.equal(xmrPayload.price_amount, 588);
  assert.equal(xmrPayload.price_currency, 'usd');
  assert.equal(xmrPayload.pay_currency, 'xmr');
  assert.equal(xmrPayload.order_id, 'wmc_xmr_100');
  assert.equal(xmrPayload.ipn_callback_url, 'https://webmailclient.ai/api/v1/billing/crypto/webhook');
  assert.match(String(xmrPayload.success_url), /checkout=crypto-success/);

  const anyPayload = buildNowPaymentsInvoicePayload(
    {
      plan: 'starter',
      billing: 'monthly',
      email: 'founder@privacy.io',
      seats: 3,
      currency: 'any',
      rail: 'auto',
    },
    'wmc_any_200',
    'https://webmailclient.ai'
  );
  assert.equal(anyPayload.price_amount, 24);
  assert.equal('pay_currency' in anyPayload, false);
});

test('verifyNowPaymentsIpnSignature verifies recursive sorted-key HMAC-SHA512 and rejects tampering', () => {
  const secret = 'super-secret-ipn-key-999';
  const payload = {
    payment_status: 'finished',
    order_id: 'wmc_xmr_100',
    payment_id: 987654321,
    fee: {
      serviceFee: 0.01,
      currency: 'xmr',
    },
    pay_currency: 'xmr',
  };

  const canonical = JSON.stringify(sortObjectKeysRecursively(payload));
  const validSig = crypto
    .createHmac('sha512', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  assert.equal(verifyNowPaymentsIpnSignature(payload, validSig, secret), true);
  assert.equal(verifyNowPaymentsIpnSignature(payload, validSig.toUpperCase(), secret), true);
  assert.equal(
    verifyNowPaymentsIpnSignature({ ...payload, payment_status: 'failed' }, validSig, secret),
    false
  );
  assert.equal(verifyNowPaymentsIpnSignature(payload, 'deadbeef', secret), false);
});

test('buildWalletPaymentUri and validateCryptoTxHash enforce Monero, BTC, EVM, and Solana formats', () => {
  assert.equal(isValidDirectWalletAddress('xmr', SAMPLE_XMR_ADDR), true);
  assert.equal(isValidDirectWalletAddress('xmr', 'bad-xmr-address'), false);

  const uri = buildWalletPaymentUri(
    {
      code: 'xmr',
      symbol: 'XMR',
      name: 'Monero',
      network: 'Monero Mainnet',
      address: SAMPLE_XMR_ADDR,
      uriScheme: 'monero',
    },
    'wmc_xmr_55',
    '1.420000'
  );
  assert.match(uri, /^monero:4A1+\?tx_amount=1\.420000&tx_description=webmailclient\.ai%20wmc_xmr_55$/);

  assert.equal(validateCryptoTxHash('xmr', 'a'.repeat(64)), true);
  assert.equal(validateCryptoTxHash('xmr', '0x' + 'a'.repeat(64)), false);
  assert.equal(validateCryptoTxHash('eth', '0x' + 'f'.repeat(64)), true);
  assert.equal(validateCryptoTxHash('usdcsol', '5'.repeat(88)), true);
  assert.equal(validateCryptoTxHash('btc', 'short'), false);
});
