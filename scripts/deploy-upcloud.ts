import 'dotenv/config';
import crypto from 'node:crypto';
import {
  buildUpCloudAuthHeader,
  buildUpCloudCloudInit,
  buildUpCloudCreateServerPayload,
  extractPublicIpv4,
  selectUbuntuTemplateUuid,
  UPCLOUD_API_BASE,
  validateUpCloudZone,
  type UpCloudServerResponse,
  type UpCloudStorageTemplate,
} from '../src/lib/upcloud.ts';

async function upcloudFetch<T>(
  path: string,
  authHeader: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${UPCLOUD_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : {}) as T & {
    error?: { error_code?: string; error_message?: string };
  };
  if (!res.ok) {
    const code = data.error?.error_code || `HTTP_${res.status}`;
    const msg = data.error?.error_message || text.slice(0, 240);
    throw new Error(`UpCloud API ${path} failed (${code}): ${msg}`);
  }
  return data;
}

async function resolveTemplateUuid(authHeader: string): Promise<string> {
  const explicit = (process.env.UPCLOUD_TEMPLATE_UUID || '').trim();
  if (explicit) return explicit;

  const data = await upcloudFetch<{
    storages?: { storage?: UpCloudStorageTemplate[] };
  }>('/storage/template', authHeader);
  const templates = data.storages?.storage || [];
  return selectUbuntuTemplateUuid(templates);
}

async function waitForServerStarted(
  uuid: string,
  authHeader: string,
  timeoutMs = 180_000
): Promise<UpCloudServerResponse> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const details = await upcloudFetch<UpCloudServerResponse>(`/server/${uuid}`, authHeader);
    const state = details.server?.state;
    if (state === 'started') return details;
    if (state === 'error') {
      throw new Error(`UpCloud server ${uuid} entered error state.`);
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error(`Timed out waiting for UpCloud server ${uuid} to start.`);
}

async function main() {
  const dryRun =
    process.argv.includes('--dry-run') || process.env.UPCLOUD_DRY_RUN === 'true';

  const zone = validateUpCloudZone(process.env.UPCLOUD_ZONE || 'fi-hel1');
  const plan = (process.env.UPCLOUD_PLAN || '1xCPU-2GB').trim();
  const title = (process.env.UPCLOUD_TITLE || 'webmailclient-ai').trim();
  const hostname = (process.env.UPCLOUD_HOSTNAME || 'webmailclient.upcloud.host').trim();
  const repoUrl = (
    process.env.UPCLOUD_REPO_URL || 'https://github.com/therealelyayo/webmail-app.git'
  ).trim();
  const branch = (process.env.UPCLOUD_REPO_BRANCH || 'main').trim();
  const sshPublicKey = (process.env.UPCLOUD_SSH_KEY || '').trim();
  const diskSizeGb = Number(process.env.UPCLOUD_DISK_SIZE_GB || 25);

  const userData = buildUpCloudCloudInit({
    repoUrl,
    branch,
    appUrl: process.env.APP_URL,
    nylasClientId: process.env.NYLAS_CLIENT_ID,
    nylasApiKey: process.env.NYLAS_API_KEY,
    nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
    jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
    portalAccessPassword: process.env.PORTAL_ACCESS_PASSWORD,
    geminiApiKey: process.env.GEMINI_API_KEY,
    nowPaymentsApiKey: process.env.NOWPAYMENTS_API_KEY,
    nowPaymentsIpnSecret: process.env.NOWPAYMENTS_IPN_SECRET,
    nowPaymentsSandbox: process.env.NOWPAYMENTS_SANDBOX,
    cryptoWalletXmr: process.env.CRYPTO_WALLET_XMR,
    cryptoWalletBtc: process.env.CRYPTO_WALLET_BTC,
    cryptoWalletUsdcSol: process.env.CRYPTO_WALLET_USDC_SOL,
    cryptoWalletUsdcBase: process.env.CRYPTO_WALLET_USDC_BASE,
    cryptoWalletEth: process.env.CRYPTO_WALLET_ETH,
    stripeDemoMode: process.env.STRIPE_DEMO_MODE || 'true',
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    stripePriceStarterMonthly: process.env.STRIPE_PRICE_STARTER_MONTHLY,
    stripePriceStarterAnnual: process.env.STRIPE_PRICE_STARTER_ANNUAL,
    stripePriceProMonthly: process.env.STRIPE_PRICE_PRO_MONTHLY,
    stripePriceProAnnual: process.env.STRIPE_PRICE_PRO_ANNUAL,
    stripePriceEnterpriseMonthly: process.env.STRIPE_PRICE_ENTERPRISE_MONTHLY,
    stripePriceEnterpriseAnnual: process.env.STRIPE_PRICE_ENTERPRISE_ANNUAL,
    hostPort: 80,
    containerPort: 8080,
  });

  if (dryRun) {
    const samplePayload = buildUpCloudCreateServerPayload({
      zone,
      title,
      hostname,
      plan,
      templateUuid:
        (process.env.UPCLOUD_TEMPLATE_UUID || '').trim() ||
        '01000000-0000-4000-8000-000030260200',
      diskSizeGb,
      sshPublicKey:
        sshPublicKey ||
        'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDryRunPlaceholderKeyForValidation user@upcloud',
      userData: '#cloud-config (redacted secrets in dry-run)',
    });
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          endpoint: `${UPCLOUD_API_BASE}/server`,
          payload: samplePayload,
        },
        null,
        2
      )
    );
    return;
  }

  const authHeader = buildUpCloudAuthHeader({
    token: process.env.UPCLOUD_TOKEN,
    username: process.env.UPCLOUD_USERNAME,
    password: process.env.UPCLOUD_PASSWORD,
  });

  console.log(`Resolving Ubuntu LTS template in UpCloud (${zone})...`);
  const templateUuid = await resolveTemplateUuid(authHeader);

  const payload = buildUpCloudCreateServerPayload({
    zone,
    title,
    hostname,
    plan,
    templateUuid,
    diskSizeGb,
    sshPublicKey,
    userData,
  });

  console.log(`Provisioning UpCloud server "${title}" (${plan} in ${zone})...`);
  const created = await upcloudFetch<UpCloudServerResponse>('/server', authHeader, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const uuid = created.server?.uuid;
  if (!uuid) {
    throw new Error('UpCloud API did not return a server UUID.');
  }

  console.log(`Server created (${uuid}). Waiting for started state...`);
  const ready = await waitForServerStarted(uuid, authHeader);
  const publicIp = extractPublicIpv4(ready);

  console.log('UpCloud deployment provisioned successfully:');
  console.log(`  Server UUID: ${uuid}`);
  console.log(`  Zone / Plan: ${zone} / ${plan}`);
  if (publicIp) {
    console.log(`  Public IPv4: ${publicIp}`);
    console.log(`  App URL:     http://${publicIp}`);
    console.log(`  Health URL:  http://${publicIp}/api/v1/health`);
    console.log(`  Nylas URI:   http://${publicIp}/api/v1/nylas/callback`);
  }
  console.log('Note: Docker image build via cloud-init takes ~2-3 minutes on first boot.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
