import crypto from 'node:crypto';
import {
  PLAN_CATALOG,
  type BillingCycle,
  type BillingPlanId,
  type CheckoutSessionInput,
} from './billing.ts';

export type CryptoCurrencyCode = 'xmr' | 'any' | 'btc' | 'usdcsol' | 'usdcbase' | 'eth';
export type CryptoCheckoutRail = 'auto' | 'nowpayments' | 'direct';

export interface CryptoCurrencyOption {
  code: CryptoCurrencyCode;
  symbol: string;
  label: string;
  network: string;
  badge?: string;
  coingeckoId?: string;
}

export const CRYPTO_CURRENCY_OPTIONS: CryptoCurrencyOption[] = [
  {
    code: 'xmr',
    symbol: 'XMR',
    label: 'Monero (XMR)',
    network: 'Monero Mainnet · Untraceable ring signatures',
    badge: 'Privacy-First Default',
    coingeckoId: 'monero',
  },
  {
    code: 'any',
    symbol: '300+ Coins',
    label: 'Any Coin (NOWPayments)',
    network: 'XMR, BTC, USDC, USDT, ETH, SOL, LTC & 300+ coins',
  },
  {
    code: 'btc',
    symbol: 'BTC',
    label: 'Bitcoin (BTC)',
    network: 'Bitcoin Mainnet',
    coingeckoId: 'bitcoin',
  },
  {
    code: 'usdcsol',
    symbol: 'USDC',
    label: 'USDC (Solana)',
    network: 'Solana SPL · Sub-cent fees',
    coingeckoId: 'usd-coin',
  },
  {
    code: 'usdcbase',
    symbol: 'USDC',
    label: 'USDC (Base)',
    network: 'Base L2 · ERC-20',
    coingeckoId: 'usd-coin',
  },
  {
    code: 'eth',
    symbol: 'ETH',
    label: 'Ethereum (ETH)',
    network: 'Ethereum Mainnet',
    coingeckoId: 'ethereum',
  },
];

export interface DirectCryptoWallet {
  code: Exclude<CryptoCurrencyCode, 'any'>;
  symbol: string;
  name: string;
  network: string;
  address: string;
  uriScheme: string;
}

export interface CryptoBillingRuntimeConfig {
  nowPaymentsConfigured: boolean;
  nowPaymentsApiKey: string;
  nowPaymentsIpnSecret: string;
  nowPaymentsSandbox: boolean;
  nowPaymentsBaseUrl: string;
  directWalletConfigured: boolean;
  directWallets: DirectCryptoWallet[];
  anyCryptoEnabled: boolean;
  primaryMode: 'nowpayments' | 'direct-wallet' | 'unconfigured';
}

export interface CryptoCheckoutInput extends CheckoutSessionInput {
  currency: CryptoCurrencyCode;
  rail: CryptoCheckoutRail;
}

export interface CryptoOrderRecord {
  orderId: string;
  inquiryId: string;
  email: string;
  company?: string;
  domain?: string;
  plan: BillingPlanId;
  billing: BillingCycle;
  seats: number;
  amountUsd: number;
  currency: CryptoCurrencyCode;
  rail: 'nowpayments' | 'direct-wallet' | 'crypto-request';
  status:
    | 'pending_payment'
    | 'awaiting_transfer'
    | 'awaiting_invoice'
    | 'tx_submitted'
    | 'waiting'
    | 'confirming'
    | 'confirmed'
    | 'sending'
    | 'partially_paid'
    | 'finished'
    | 'failed'
    | 'refunded'
    | 'expired';
  nowPaymentsInvoiceId?: string;
  nowPaymentsPaymentId?: string;
  checkoutUrl?: string;
  walletAddress?: string;
  walletNetwork?: string;
  paymentUri?: string;
  estimatedCryptoAmount?: string;
  spotRateUsd?: number;
  txHash?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

const PLACEHOLDER_RE = /^MY_[A-Z0-9_]+$/i;

function cleanSecret(raw?: string): string {
  const val = (raw || '').trim();
  if (!val || PLACEHOLDER_RE.test(val)) return '';
  return val;
}

export function isValidDirectWalletAddress(
  code: Exclude<CryptoCurrencyCode, 'any'>,
  address: string
): boolean {
  const trimmed = address.trim();
  if (!trimmed) return false;
  switch (code) {
    case 'xmr':
      // Standard Monero primary/subaddress (95 chars starting with 4 or 8) or integrated address (106 chars starting with 4)
      return (
        /^[48][0-9AB][1-9A-HJ-NP-Za-km-z]{93}$/.test(trimmed) ||
        /^4[0-9AB][1-9A-HJ-NP-Za-km-z]{104}$/.test(trimmed)
      );
    case 'btc':
      return /^(bc1[a-z0-9]{25,87}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(trimmed);
    case 'eth':
    case 'usdcbase':
      return /^0x[0-9a-fA-F]{40}$/.test(trimmed);
    case 'usdcsol':
      return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
  }
}

export function resolveCryptoBillingConfig(
  env: Record<string, string | undefined> = process.env
): CryptoBillingRuntimeConfig {
  const nowPaymentsApiKey = cleanSecret(env.NOWPAYMENTS_API_KEY);
  const nowPaymentsIpnSecret = cleanSecret(env.NOWPAYMENTS_IPN_SECRET);
  const nowPaymentsSandbox = (env.NOWPAYMENTS_SANDBOX || '').trim().toLowerCase() === 'true';
  const nowPaymentsConfigured = Boolean(nowPaymentsApiKey);
  const nowPaymentsBaseUrl = nowPaymentsSandbox
    ? 'https://api-sandbox.nowpayments.io/v1'
    : 'https://api.nowpayments.io/v1';

  const walletCandidates: Array<{
    code: Exclude<CryptoCurrencyCode, 'any'>;
    symbol: string;
    name: string;
    network: string;
    uriScheme: string;
    envKey: string;
  }> = [
    {
      code: 'xmr',
      symbol: 'XMR',
      name: 'Monero',
      network: 'Monero Mainnet (Privacy-First)',
      uriScheme: 'monero',
      envKey: 'CRYPTO_WALLET_XMR',
    },
    {
      code: 'btc',
      symbol: 'BTC',
      name: 'Bitcoin',
      network: 'Bitcoin Mainnet',
      uriScheme: 'bitcoin',
      envKey: 'CRYPTO_WALLET_BTC',
    },
    {
      code: 'usdcsol',
      symbol: 'USDC',
      name: 'USD Coin',
      network: 'Solana (SPL)',
      uriScheme: 'solana',
      envKey: 'CRYPTO_WALLET_USDC_SOL',
    },
    {
      code: 'usdcbase',
      symbol: 'USDC',
      name: 'USD Coin',
      network: 'Base (ERC-20)',
      uriScheme: 'ethereum',
      envKey: 'CRYPTO_WALLET_USDC_BASE',
    },
    {
      code: 'eth',
      symbol: 'ETH',
      name: 'Ethereum',
      network: 'Ethereum Mainnet',
      uriScheme: 'ethereum',
      envKey: 'CRYPTO_WALLET_ETH',
    },
  ];

  const directWallets: DirectCryptoWallet[] = [];
  for (const item of walletCandidates) {
    const address = cleanSecret(env[item.envKey]);
    if (address && isValidDirectWalletAddress(item.code, address)) {
      directWallets.push({
        code: item.code,
        symbol: item.symbol,
        name: item.name,
        network: item.network,
        address,
        uriScheme: item.uriScheme,
      });
    }
  }

  const directWalletConfigured = directWallets.length > 0;
  const anyCryptoEnabled = nowPaymentsConfigured || directWalletConfigured;
  const primaryMode = nowPaymentsConfigured
    ? 'nowpayments'
    : directWalletConfigured
      ? 'direct-wallet'
      : 'unconfigured';

  return {
    nowPaymentsConfigured,
    nowPaymentsApiKey,
    nowPaymentsIpnSecret,
    nowPaymentsSandbox,
    nowPaymentsBaseUrl,
    directWalletConfigured,
    directWallets,
    anyCryptoEnabled,
    primaryMode,
  };
}

export function normalizeCryptoCurrency(raw: unknown): CryptoCurrencyCode {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : 'xmr';
  if (
    val === 'xmr' ||
    val === 'any' ||
    val === 'btc' ||
    val === 'usdcsol' ||
    val === 'usdcbase' ||
    val === 'eth'
  ) {
    return val;
  }
  return 'xmr';
}

export function normalizeCryptoRail(raw: unknown): CryptoCheckoutRail {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : 'auto';
  if (val === 'nowpayments' || val === 'direct') return val;
  return 'auto';
}

export function calculatePlanAmountUsd(plan: BillingPlanId, billing: BillingCycle): number {
  const spec = PLAN_CATALOG[plan];
  return billing === 'annual' ? spec.annualTotalUsd : spec.monthlyUsd;
}

export function buildNowPaymentsInvoicePayload(
  input: CryptoCheckoutInput,
  orderId: string,
  baseUrl: string
): Record<string, unknown> {
  const spec = PLAN_CATALOG[input.plan];
  const amountUsd = calculatePlanAmountUsd(input.plan, input.billing);
  const cleanBase = baseUrl.replace(/\/+$/, '');

  const payload: Record<string, unknown> = {
    price_amount: amountUsd,
    price_currency: 'usd',
    order_id: orderId,
    order_description: `${spec.name} (${input.billing} · ${input.seats} seats · ${input.email})`,
    ipn_callback_url: `${cleanBase}/api/v1/billing/crypto/webhook`,
    success_url: `${cleanBase}/?checkout=crypto-success&plan=${encodeURIComponent(input.plan)}&order_id=${encodeURIComponent(orderId)}#start`,
    cancel_url: `${cleanBase}/?checkout=canceled&plan=${encodeURIComponent(input.plan)}#pricing`,
    is_fixed_rate: true,
    is_fee_paid_by_user: false,
  };

  if (input.currency !== 'any') {
    payload.pay_currency = input.currency;
  }

  return payload;
}

/**
 * Recursively sorts plain object keys alphabetically as required by
 * NOWPayments IPN HMAC-SHA512 signature verification.
 */
export function sortObjectKeysRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysRecursively(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortObjectKeysRecursively(record[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Verifies NOWPayments IPN `x-nowpayments-sig` header using HMAC-SHA512 over
 * the compact JSON serialization with recursively sorted keys.
 */
export function verifyNowPaymentsIpnSignature(
  payload: Record<string, unknown>,
  signatureHeader: string,
  ipnSecret: string
): boolean {
  const normalizedSig = (signatureHeader || '').trim().toLowerCase();
  if (!payload || !normalizedSig || !ipnSecret || !/^[0-9a-f]{128}$/.test(normalizedSig)) {
    return false;
  }

  const canonical = JSON.stringify(sortObjectKeysRecursively(payload));
  const expectedHex = crypto
    .createHmac('sha512', ipnSecret)
    .update(canonical, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(normalizedSig, 'hex');
  return expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function buildWalletPaymentUri(
  wallet: DirectCryptoWallet,
  orderId: string,
  estimatedCryptoAmount?: string
): string {
  const desc = encodeURIComponent(`webmailclient.ai ${orderId}`);
  if (wallet.code === 'xmr') {
    const amountPart = estimatedCryptoAmount ? `tx_amount=${encodeURIComponent(estimatedCryptoAmount)}&` : '';
    return `monero:${wallet.address}?${amountPart}tx_description=${desc}`;
  }
  if (wallet.code === 'btc') {
    const amountPart = estimatedCryptoAmount ? `amount=${encodeURIComponent(estimatedCryptoAmount)}&` : '';
    return `bitcoin:${wallet.address}?${amountPart}label=${desc}`;
  }
  return `${wallet.uriScheme}:${wallet.address}`;
}

export function validateCryptoTxHash(currency: CryptoCurrencyCode, txHash: string): boolean {
  const trimmed = (txHash || '').trim();
  if (!trimmed) return false;
  if (currency === 'xmr' || currency === 'btc') {
    return /^[0-9a-fA-F]{64}$/.test(trimmed);
  }
  if (currency === 'eth' || currency === 'usdcbase') {
    return /^0x[0-9a-fA-F]{64}$/.test(trimmed);
  }
  if (currency === 'usdcsol') {
    return /^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(trimmed);
  }
  return /^(0x)?[0-9a-fA-F]{64}$/.test(trimmed) || /^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(trimmed);
}

export function mapNowPaymentsStatus(raw: unknown): CryptoOrderRecord['status'] {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  switch (val) {
    case 'waiting':
    case 'confirming':
    case 'confirmed':
    case 'sending':
    case 'partially_paid':
    case 'finished':
    case 'failed':
    case 'refunded':
    case 'expired':
      return val;
    default:
      return 'pending_payment';
  }
}

export async function fetchBestEffortSpotRateUsd(
  currency: CryptoCurrencyCode
): Promise<number | null> {
  if (currency === 'usdcsol' || currency === 'usdcbase') return 1;
  const option = CRYPTO_CURRENCY_OPTIONS.find((item) => item.code === currency);
  if (!option?.coingeckoId) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(option.coingeckoId)}&vs_currencies=usd`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, { usd?: number }>;
    const rate = json?.[option.coingeckoId]?.usd;
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}
