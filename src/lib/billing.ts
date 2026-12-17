import crypto from 'node:crypto';

export type BillingPlanId = 'starter' | 'pro' | 'enterprise';
export type BillingCycle = 'monthly' | 'annual';

export interface PlanPricingSpec {
  id: BillingPlanId;
  name: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  annualTotalUsd: number;
  maxSeatsLabel: string;
  agentAccountsLabel: string;
  selfServeEligible: boolean;
}

export const PLAN_CATALOG: Record<BillingPlanId, PlanPricingSpec> = {
  starter: {
    id: 'starter',
    name: 'webmailclient.ai Starter',
    monthlyUsd: 24,
    annualMonthlyUsd: 19,
    annualTotalUsd: 19 * 12,
    maxSeatsLabel: 'Up to 3 team seats',
    agentAccountsLabel: '2 Nylas v3 Agent Accounts',
    selfServeEligible: true,
  },
  pro: {
    id: 'pro',
    name: 'webmailclient.ai Pro Team',
    monthlyUsd: 59,
    annualMonthlyUsd: 49,
    annualTotalUsd: 49 * 12,
    maxSeatsLabel: 'Up to 25 team seats',
    agentAccountsLabel: '15 Nylas v3 Agent Accounts',
    selfServeEligible: true,
  },
  enterprise: {
    id: 'enterprise',
    name: 'webmailclient.ai Dedicated Cloud',
    monthlyUsd: 179,
    annualMonthlyUsd: 149,
    annualTotalUsd: 149 * 12,
    maxSeatsLabel: 'Unlimited seats on isolated UpCloud node',
    agentAccountsLabel: 'Unlimited Nylas Agent Accounts',
    selfServeEligible: true,
  },
};

export interface StripeRuntimeConfig {
  configured: boolean;
  demoMode: boolean;
  secretKey: string;
  webhookSecret: string;
  priceIds: Partial<Record<`${BillingPlanId}_${BillingCycle}`, string>>;
}

export function resolveStripeRuntimeConfig(
  env: Record<string, string | undefined> = process.env
): StripeRuntimeConfig {
  const secretKey = (env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || '').trim();
  const explicitDemo = (env.STRIPE_DEMO_MODE || '').trim().toLowerCase() === 'true';
  const hasKey = Boolean(
    secretKey &&
      secretKey !== 'MY_STRIPE_SECRET_KEY' &&
      (secretKey.startsWith('sk_') || secretKey.startsWith('rk_'))
  );
  const demoMode = explicitDemo || !hasKey;
  const configured = hasKey && !explicitDemo;

  return {
    configured,
    demoMode,
    secretKey,
    webhookSecret,
    priceIds: {
      starter_monthly: (env.STRIPE_PRICE_STARTER_MONTHLY || '').trim() || undefined,
      starter_annual: (env.STRIPE_PRICE_STARTER_ANNUAL || '').trim() || undefined,
      pro_monthly: (env.STRIPE_PRICE_PRO_MONTHLY || '').trim() || undefined,
      pro_annual: (env.STRIPE_PRICE_PRO_ANNUAL || '').trim() || undefined,
      enterprise_monthly: (env.STRIPE_PRICE_ENTERPRISE_MONTHLY || '').trim() || undefined,
      enterprise_annual: (env.STRIPE_PRICE_ENTERPRISE_ANNUAL || '').trim() || undefined,
    },
  };
}

export interface CheckoutSessionInput {
  plan: BillingPlanId;
  billing: BillingCycle;
  email: string;
  company?: string;
  domain?: string;
  seats: number;
}

export function normalizeCheckoutInput(raw: Record<string, unknown>): {
  value?: CheckoutSessionInput;
  fieldErrors?: Record<string, string>;
} {
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const company = typeof raw.company === 'string' ? raw.company.trim().slice(0, 120) : undefined;
  const domain =
    typeof raw.domain === 'string' ? raw.domain.trim().toLowerCase().slice(0, 120) : undefined;
  const planRaw = typeof raw.plan === 'string' ? raw.plan.trim().toLowerCase() : 'pro';
  const plan: BillingPlanId =
    planRaw === 'starter' || planRaw === 'enterprise' ? planRaw : 'pro';
  const billing: BillingCycle = raw.billing === 'monthly' ? 'monthly' : 'annual';
  const seatsNum = Number(raw.seats ?? 5);
  const seats = Number.isFinite(seatsNum) ? Math.min(500, Math.max(1, Math.round(seatsNum))) : 5;

  const fieldErrors: Record<string, string> = {};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    fieldErrors.email = 'Enter a valid work email address.';
  }
  if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    fieldErrors.domain = 'Enter a valid domain name (for example, portal.company.com).';
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  return {
    value: {
      plan,
      billing,
      email,
      company: company || undefined,
      domain: domain || undefined,
      seats,
    },
  };
}

export function buildStripeCheckoutFormBody(
  input: CheckoutSessionInput,
  config: StripeRuntimeConfig,
  baseUrl: string
): URLSearchParams {
  const spec = PLAN_CATALOG[input.plan];
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const priceKey: `${BillingPlanId}_${BillingCycle}` = `${input.plan}_${input.billing}`;
  const configuredPriceId = config.priceIds[priceKey];

  const params = new URLSearchParams();
  params.set('mode', 'subscription');
  params.set('customer_email', input.email);
  params.set('allow_promotion_codes', 'true');
  params.set(
    'success_url',
    `${cleanBase}/?checkout=success&plan=${encodeURIComponent(input.plan)}&session_id={CHECKOUT_SESSION_ID}#start`
  );
  params.set(
    'cancel_url',
    `${cleanBase}/?checkout=canceled&plan=${encodeURIComponent(input.plan)}#pricing`
  );
  params.set('client_reference_id', `${input.plan}:${input.billing}:${input.seats}`);

  params.set('metadata[plan]', input.plan);
  params.set('metadata[billing]', input.billing);
  params.set('metadata[seats]', String(input.seats));
  if (input.company) params.set('metadata[company]', input.company);
  if (input.domain) params.set('metadata[domain]', input.domain);
  params.set('subscription_data[metadata][plan]', input.plan);
  params.set('subscription_data[metadata][seats]', String(input.seats));
  if (input.domain) params.set('subscription_data[metadata][domain]', input.domain);

  params.set('line_items[0][quantity]', '1');
  if (configuredPriceId) {
    params.set('line_items[0][price]', configuredPriceId);
  } else {
    const unitAmountCents =
      input.billing === 'annual' ? spec.annualTotalUsd * 100 : spec.monthlyUsd * 100;
    const interval = input.billing === 'annual' ? 'year' : 'month';
    params.set('line_items[0][price_data][currency]', 'usd');
    params.set('line_items[0][price_data][unit_amount]', String(unitAmountCents));
    params.set('line_items[0][price_data][recurring][interval]', interval);
    params.set('line_items[0][price_data][product_data][name]', spec.name);
    params.set(
      'line_items[0][price_data][product_data][description]',
      `${spec.maxSeatsLabel} · ${spec.agentAccountsLabel} · Client-side AES-256-GCM`
    );
  }

  return params;
}

/**
 * Verifies a Stripe Webhook `Stripe-Signature` header using HMAC-SHA256
 * with constant-time digest comparison and replay window protection (5 minutes).
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): boolean {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }

  const tsNum = Number(timestamp);
  if (!timestamp || !Number.isFinite(tsNum) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - tsNum) > 300) return false;

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const sig of signatures) {
    if (!/^[0-9a-f]+$/i.test(sig) || sig.length !== expectedHex.length) continue;
    const sigBuf = Buffer.from(sig, 'hex');
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}
