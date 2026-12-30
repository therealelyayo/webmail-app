import 'dotenv/config';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fsPromises from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { WebSocketServer, WebSocket } from 'ws';
import {
  INITIAL_API_KEYS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHAT_MESSAGES,
  INITIAL_DOMAINS,
  INITIAL_EVENTS,
  INITIAL_MESSAGES,
  INITIAL_SHARED_DOCS,
  INITIAL_SMART_RULES,
  INITIAL_TASKS,
} from './src/data/seedWorkspace.ts';
import {
  ApiError,
  formatProblemDetails,
  NotFoundError,
  ValidationError,
} from './src/lib/apiErrors.ts';
import { extractBearerToken, signWorkspaceToken, verifyWorkspaceToken, type WorkspaceJwtPayload } from './src/lib/jwt.ts';
import {
  ALLOWED_NYLAS_PROVIDERS,
  buildDirectMailboxConnectUrl,
  buildNylasAgentAccountPayload,
  buildNylasAuthUrl,
  buildPortalAddMailboxUrl,
  extractEmailFromQuery,
  findNylasTrashFolderId,
  formatNylasSendPayload,
  getNylasCallbackUrl,
  normalizeNylasFolder,
  normalizeNylasGrant,
  normalizeNylasMessage,
  resolveNylasApiBase,
  type NylasRawFolder,
  type NylasRawGrant,
  type NylasRawMessage,
} from './src/lib/nylas.ts';
import {
  applySmartFiltersToMailbox,
  classifyMessage,
  computeFolderCounts,
  evaluateSmartFiltersForMessage,
  filterMessages,
} from './src/lib/smartFolders.ts';
import { formatAuditLogsCsv, generateComplianceReport } from './src/lib/reporting.ts';
import {
  createPortalRateLimiter,
  hashPortalPassword,
  signPortalSessionToken,
  validatePortalPasswordPolicy,
  verifyEnvPasscodeTimingSafe,
  verifyPortalPassword,
  verifyPortalSessionToken,
} from './src/lib/portalAuth.ts';
import {
  buildUpCloudAuthHeader,
  buildUpCloudBundleCloudInit,
  buildUpCloudCloudInit,
  buildUpCloudCreateServerPayload,
  extractPublicIpv4,
  selectUbuntuTemplateUuid,
  UPCLOUD_API_BASE,
  validateUpCloudZone,
  type UpCloudServerResponse,
  type UpCloudStorageTemplate,
} from './src/lib/upcloud.ts';
import {
  MAX_DOCUMENT_UPLOAD_BYTES,
  resolveDocumentMimeType,
  validateTargetLanguageCode,
  type ChatRolePresetId,
  type ChatSpeedMode,
} from './src/lib/aiCatalog.ts';
import fs from 'node:fs';
import {
  analyzeUploadedDocument,
  askGroundedDocumentQuestion,
  classifyGeminiError,
  connectLiveTranslatorSession,
  createGeminiChatStream,
} from './src/lib/geminiServer.ts';
import {
  buildStripeCheckoutFormBody,
  normalizeCheckoutInput,
  PLAN_CATALOG,
  resolveStripeRuntimeConfig,
  verifyStripeWebhookSignature,
} from './src/lib/billing.ts';
import {
  buildNowPaymentsInvoicePayload,
  buildWalletPaymentUri,
  calculatePlanAmountUsd,
  CRYPTO_CURRENCY_OPTIONS,
  fetchBestEffortSpotRateUsd,
  mapNowPaymentsStatus,
  normalizeCryptoCurrency,
  normalizeCryptoRail,
  resolveCryptoBillingConfig,
  validateCryptoTxHash,
  verifyNowPaymentsIpnSignature,
  type CryptoOrderRecord,
} from './src/lib/cryptoBilling.ts';
import {
  buildNylasConfigCookieHeader,
  NYLAS_CONFIG_COOKIE_NAME,
  NYLAS_CONFIG_HEADER_NAME,
  parseCookieValue,
  resolveEffectiveNylasConfig,
  sealNylasRuntimeConfig,
  validateNylasCredentialsInput,
  type NylasRuntimeCredentials,
} from './src/lib/nylasConfig.ts';
import { buildRobotsTxt, buildSitemapXml, injectSeoHead } from './src/lib/seo.ts';
import { OPENAPI_SPEC } from './src/server/openapi.ts';
import type {
  ApiKeyRecord,
  AuditLogEntry,
  CalendarEvent,
  ChatMessage,
  ConnectedMailbox,
  CustomDomainConfig,
  EmailMessage,
  MailFolder,
  NylasFolder,
  NylasProvider,
  PresenceUser,
  SharedDocument,
  SmartFilterMatchField,
  SmartFilterMatchMode,
  SmartFolderRule,
  SmartFolderType,
  TaskPriority,
  TaskStatus,
  WorkspaceTask,
} from './src/types/workspace.ts';

interface AuthenticatedRequest extends Request {
  requestId: string;
  authUser?: WorkspaceJwtPayload;
  rawBody?: string;
}

const cliPortIdx = process.argv.indexOf('--port');
const cliPort = cliPortIdx !== -1 ? Number(process.argv[cliPortIdx + 1]) : NaN;
const PORT = Number(process.env.PORT || (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 3000));
const IS_PROD = process.env.NODE_ENV === 'production';

const PORTAL_SESSION_SECRET =
  (process.env.JWT_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const portalRateLimiter = createPortalRateLimiter({ maxAttempts: 10, windowMs: 5 * 60 * 1000 });

interface ServiceInquiryRecord {
  id: string;
  email: string;
  company?: string;
  domain?: string;
  plan: 'starter' | 'pro' | 'enterprise';
  billing: 'monthly' | 'annual';
  seats: number;
  createdAt: string;
}

// Server-authoritative state (persisted in Firestore on client when signed in; backed by server state for REST & WebSockets)
const store = {
  messages: structuredClone(INITIAL_MESSAGES) as EmailMessage[],
  smartRules: structuredClone(INITIAL_SMART_RULES) as SmartFolderRule[],
  events: structuredClone(INITIAL_EVENTS) as CalendarEvent[],
  tasks: structuredClone(INITIAL_TASKS) as WorkspaceTask[],
  domains: structuredClone(INITIAL_DOMAINS) as CustomDomainConfig[],
  apiKeys: structuredClone(INITIAL_API_KEYS) as ApiKeyRecord[],
  auditLogs: structuredClone(INITIAL_AUDIT_LOGS) as AuditLogEntry[],
  chatMessages: structuredClone(INITIAL_CHAT_MESSAGES) as ChatMessage[],
  sharedDocs: structuredClone(INITIAL_SHARED_DOCS) as SharedDocument[],
  nylasMailboxes: [] as ConnectedMailbox[],
  nylasRuntimeConfig: null as NylasRuntimeCredentials | null,
  nylasKeyReset: false,
  // Pre-configured salted scrypt hash (overridden whenever PORTAL_ACCESS_PASSWORD env secret is set)
  claimedPortalPasswordHash:
    'scrypt$37b8f30a0cbb230ce00a6c859460161d$90504dfef75a1b3be8e993c6404543b5ab5825fd127e8975f129b5aa9401c1f7d4ab9af97bab16f5de70394e2c8abb376b51a2d5c97b33a2dce78ec936357bd9' as string,
  serviceInquiries: [] as ServiceInquiryRecord[],
  cryptoOrders: [] as CryptoOrderRecord[],
};

function getPortalPasswordConfig() {
  const envPassword = (process.env.PORTAL_ACCESS_PASSWORD || '').trim();
  const envManaged = Boolean(envPassword && envPassword !== 'MY_PORTAL_ACCESS_PASSWORD');
  const passwordConfigured = true;
  return { envPassword, envManaged, passwordConfigured };
}

function getRequestPortalToken(req: Request): string {
  const headerVal = req.headers['x-portal-token'];
  if (typeof headerVal === 'string' && headerVal.trim()) {
    return headerVal.trim();
  }
  return '';
}

// Short-lived one-time OAuth CSRF state tokens (10-minute TTL)
const pendingNylasStates = new Map<
  string,
  { redirectUri: string; provider: NylasProvider; createdAt: number }
>();

function pruneExpiredNylasStates() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [key, entry] of pendingNylasStates.entries()) {
    if (entry.createdAt < cutoff) {
      pendingNylasStates.delete(key);
    }
  }
}

function getNylasConfig(req?: Request) {
  let sealedToken: string | undefined;
  let requestOrigin: string | undefined;
  if (req) {
    const headerToken = req.headers[NYLAS_CONFIG_HEADER_NAME];
    if (typeof headerToken === 'string' && headerToken.trim()) {
      sealedToken = headerToken.trim();
    } else {
      sealedToken = parseCookieValue(req.headers.cookie, NYLAS_CONFIG_COOKIE_NAME);
    }
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host');
    const proto =
      (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
    if (host) {
      requestOrigin = `${proto}://${host}`;
    }
  }

  return resolveEffectiveNylasConfig({
    runtimeCredentials: store.nylasRuntimeConfig,
    sealedToken,
    sealingSecret: PORTAL_SESSION_SECRET,
    keyReset: store.nylasKeyReset,
    env: process.env,
    fallbackPort: PORT,
    requestOrigin,
  });
}

function renderOAuthPopupHtml(payload: Record<string, unknown>, messageText: string): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const safeText = messageText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isSuccess = payload.type === 'NYLAS_OAUTH_SUCCESS';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Nylas Authentication — webmailclient.ai</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; color: #0f172a; background: #f8fafc; }
    .card { max-width: 440px; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 28px; box-shadow: 0 10px 30px rgba(15,23,42,0.06); }
    h1 { margin: 0 0 8px; font-size: 18px; color: ${isSuccess ? '#047857' : '#b91c1c'}; }
    p { margin: 0 0 18px; font-size: 14px; line-height: 1.5; color: #334155; }
    a { display: inline-block; padding: 9px 14px; font-size: 13px; font-weight: 600; text-decoration: none; border-radius: 8px; background: #1d4ed8; color: #ffffff; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${isSuccess ? 'Mailbox Connected' : 'Connection Not Completed'}</h1>
    <p>${safeText}</p>
    <a href="/">Open webmailclient.ai Portal</a>
  </div>
  <script>
    (function() {
      var data = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(data, '*');
        window.close();
      }
    })();
  </script>
</body>
</html>`;
}

function hashIp(ip: string | undefined): string {
  const digest = crypto.createHash('sha256').update(ip || '127.0.0.1').digest('hex').slice(0, 8);
  return `sha256:${digest}`;
}

function recordAudit(params: {
  actorEmail: string;
  action: string;
  resource: string;
  method: string;
  status: 'success' | 'denied' | 'warning';
  ip?: string;
  requestId: string;
}) {
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorEmail: params.actorEmail,
    action: params.action,
    resource: params.resource,
    method: params.method,
    status: params.status,
    ipHash: hashIp(params.ip),
    requestId: params.requestId,
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function createApiApp(options?: { getWsClientCount?: () => number }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf.toString('utf8');
      },
    })
  );

  // Attach correlation request ID to every HTTP request
  app.use((req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    authReq.requestId = `req_${crypto.randomBytes(6).toString('hex')}`;
    res.setHeader('X-Request-Id', authReq.requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Search engine crawler directives (host-aware: allow webmailclient.ai, disallow private portal)
  app.get('/robots.txt', (req: Request, res: Response) => {
    const host = (req.headers['x-forwarded-host'] as string) || req.hostname || 'webmailclient.ai';
    res.type('text/plain; charset=utf-8').send(buildRobotsTxt(host));
  });

  app.get('/sitemap.xml', (_req: Request, res: Response) => {
    res.type('application/xml; charset=utf-8').send(buildSitemapXml());
  });

  // Public health probe (for Docker / Kubernetes / Cloud Run / Vercel liveness & readiness)
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'healthy',
      service: 'webmailclient.ai',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      websocketClients: options?.getWsClientCount ? options.getWsClientCount() : 0,
    });
  });

  // Public OpenAPI 3.1 JSON Spec & Swagger Explorer HTML
  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  app.get('/api/docs', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>webmailclient.ai — OpenAPI 3.1 / Swagger Documentation</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 960px; margin: 40px auto; padding: 0 24px; color: #0f172a; background: #fff; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    p { color: #475569; }
    pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; overflow: auto; font-size: 13px; }
    a { color: #1d4ed8; }
  </style>
</head>
<body>
  <h1>webmailclient.ai OpenAPI 3.1 Specification</h1>
  <p>Raw OpenAPI JSON: <a href="/api/v1/openapi.json">/api/v1/openapi.json</a> · Interactive API Explorer is available inside the <a href="/">webmailclient.ai API Portal</a>.</p>
  <pre>${JSON.stringify(OPENAPI_SPEC, null, 2).replace(/</g, '&lt;')}</pre>
</body>
</html>`);
  });

  // --- Portal Password Gate & Session Endpoints ---

  app.get('/api/v1/portal-auth/status', (req: Request, res: Response) => {
    const cfg = getPortalPasswordConfig();
    const token = getRequestPortalToken(req);
    const verified = verifyPortalSessionToken(token, PORTAL_SESSION_SECRET);
    res.json({
      passwordConfigured: cfg.passwordConfigured,
      envManaged: cfg.envManaged,
      unlocked: cfg.passwordConfigured && verified.valid,
      expiresAt: verified.valid && verified.claims ? new Date(verified.claims.exp * 1000).toISOString() : null,
    });
  });

  app.post('/api/v1/portal-auth/setup', (_req: Request, _res: Response, next: NextFunction) => {
    next(
      new ApiError({
        status: 409,
        code: 'PORTAL_PASSWORD_ALREADY_SET',
        title: 'Portal Password Already Configured',
        detail: 'A portal password is enforced for this workspace. Sign in with the portal password.',
      })
    );
  });

  app.post('/api/v1/portal-auth/unlock', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const clientIp = req.ip || 'unknown';
      const limit = portalRateLimiter.check(clientIp);
      if (!limit.allowed) {
        throw new ApiError({
          status: 429,
          code: 'PORTAL_RATE_LIMITED',
          title: 'Too Many Unlock Attempts',
          detail: `Wait ${limit.retryAfterSec} seconds before attempting to unlock the portal again.`,
        });
      }

      const cfg = getPortalPasswordConfig();
      if (!cfg.passwordConfigured) {
        throw new ApiError({
          status: 409,
          code: 'PORTAL_PASSWORD_NOT_SET',
          title: 'Portal Password Not Configured Yet',
          detail: 'Set an initial portal password first.',
        });
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const valid = cfg.envManaged
        ? verifyEnvPasscodeTimingSafe(password, cfg.envPassword)
        : verifyPortalPassword(password, store.claimedPortalPasswordHash || '');

      if (!valid) {
        portalRateLimiter.recordFailure(clientIp);
        recordAudit({
          actorEmail: 'unauthenticated',
          action: 'PORTAL_UNLOCK_FAILED',
          resource: '/api/v1/portal-auth/unlock',
          method: 'POST',
          status: 'denied',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        throw new ApiError({
          status: 401,
          code: 'INVALID_PORTAL_PASSWORD',
          title: 'Invalid Portal Password',
          detail: 'The password entered does not match this portal.',
        });
      }

      portalRateLimiter.reset(clientIp);
      const session = signPortalSessionToken(PORTAL_SESSION_SECRET, {
        method: cfg.envManaged ? 'env' : 'claimed',
      });

      recordAudit({
        actorEmail: 'portal-session',
        action: 'PORTAL_UNLOCKED',
        resource: '/api/v1/portal-auth/unlock',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        unlocked: true,
        passwordConfigured: true,
        envManaged: cfg.envManaged,
        portalToken: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/portal-auth/change-password', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const token = getRequestPortalToken(req);
      const verified = verifyPortalSessionToken(token, PORTAL_SESSION_SECRET);
      if (!verified.valid) {
        throw new ApiError({
          status: 401,
          code: 'PORTAL_LOCKED',
          title: 'Portal Session Required',
          detail: 'Unlock the portal before changing the portal password.',
        });
      }

      const cfg = getPortalPasswordConfig();
      if (cfg.envManaged) {
        throw new ApiError({
          status: 403,
          code: 'PORTAL_PASSWORD_ENV_MANAGED',
          title: 'Managed by Environment Secret',
          detail: 'This portal password is set via PORTAL_ACCESS_PASSWORD. Update the secret in Settings -> Secrets.',
        });
      }

      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

      if (!verifyPortalPassword(currentPassword, store.claimedPortalPasswordHash || '')) {
        throw new ApiError({
          status: 401,
          code: 'INVALID_CURRENT_PASSWORD',
          title: 'Current Password Incorrect',
          detail: 'Your current portal password did not match.',
        });
      }

      const policy = validatePortalPasswordPolicy(newPassword);
      if (!policy.valid) {
        throw new ValidationError(policy.reason || 'Invalid new password.', {
          newPassword: policy.reason || 'Invalid',
        });
      }
      if (newPassword !== confirmPassword) {
        throw new ValidationError('New password confirmation does not match.', {
          confirmPassword: 'Passwords must match.',
        });
      }

      store.claimedPortalPasswordHash = hashPortalPassword(newPassword);
      const session = signPortalSessionToken(PORTAL_SESSION_SECRET, { method: 'claimed' });

      recordAudit({
        actorEmail: 'portal-admin',
        action: 'PORTAL_PASSWORD_CHANGED',
        resource: '/api/v1/portal-auth/change-password',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        updated: true,
        portalToken: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/portal-auth/lock', (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    recordAudit({
      actorEmail: 'portal-session',
      action: 'PORTAL_LOCKED',
      resource: '/api/v1/portal-auth/lock',
      method: 'POST',
      status: 'success',
      ip: req.ip,
      requestId: authReq.requestId,
    });
    res.json({ locked: true });
  });

  // Public service website provisioning / onboarding inquiry endpoint (webmailclient.ai)
  app.post('/api/v1/service-inquiries', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const email = sanitizeString(req.body?.email, 254).toLowerCase();
      const company = sanitizeString(req.body?.company, 120) || undefined;
      const domain = sanitizeString(req.body?.domain, 120).toLowerCase() || undefined;
      const rawPlan = sanitizeString(req.body?.plan, 32).toLowerCase();
      const plan: ServiceInquiryRecord['plan'] =
        rawPlan === 'starter' || rawPlan === 'enterprise' ? rawPlan : 'pro';
      const billing: ServiceInquiryRecord['billing'] =
        req.body?.billing === 'monthly' ? 'monthly' : 'annual';
      const seatsRaw = Number(req.body?.seats ?? 5);
      const seats = Number.isFinite(seatsRaw) ? Math.min(500, Math.max(1, Math.round(seatsRaw))) : 5;

      const fieldErrors: Record<string, string> = {};
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        fieldErrors.email = 'Enter a valid work email address.';
      }
      if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
        fieldErrors.domain = 'Enter a valid domain name (for example, company.com).';
      }
      if (Object.keys(fieldErrors).length > 0) {
        throw new ValidationError('Service inquiry validation failed.', fieldErrors);
      }

      const inquiry: ServiceInquiryRecord = {
        id: `inq-${Date.now()}`,
        email,
        company,
        domain,
        plan,
        billing,
        seats,
        createdAt: new Date().toISOString(),
      };
      store.serviceInquiries.unshift(inquiry);
      if (store.serviceInquiries.length > 200) store.serviceInquiries.pop();

      recordAudit({
        actorEmail: email,
        action: 'SERVICE_INQUIRY_SUBMITTED',
        resource: `/api/v1/service-inquiries/${inquiry.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({ data: inquiry });
    } catch (err) {
      next(err);
    }
  });

  // Self-serve Crypto (NOWPayments + Direct Wallet) & Stripe Billing Config
  app.get('/api/v1/billing/config', (_req: Request, res: Response) => {
    const stripeConfig = resolveStripeRuntimeConfig(process.env);
    const cryptoConfig = resolveCryptoBillingConfig(process.env);
    res.json({
      data: {
        primaryMethod: 'crypto',
        stripeEnabled: stripeConfig.configured,
        stripeDemoMode: stripeConfig.demoMode,
        crypto: {
          enabled: cryptoConfig.anyCryptoEnabled,
          primaryMode: cryptoConfig.primaryMode,
          nowPaymentsEnabled: cryptoConfig.nowPaymentsConfigured,
          nowPaymentsSandbox: cryptoConfig.nowPaymentsSandbox,
          directWalletEnabled: cryptoConfig.directWalletConfigured,
          defaultCurrency: 'xmr',
          supportedCurrencies: CRYPTO_CURRENCY_OPTIONS,
          directWallets: cryptoConfig.directWallets,
        },
        plans: PLAN_CATALOG,
      },
    });
  });

  app.post('/api/v1/billing/crypto/checkout', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const body = (req.body ?? {}) as Record<string, unknown>;
      const normalized = normalizeCheckoutInput(body);
      if (normalized.fieldErrors || !normalized.value) {
        throw new ValidationError('Crypto checkout validation failed.', normalized.fieldErrors);
      }

      const baseInput = normalized.value;
      const currency = normalizeCryptoCurrency(body.currency);
      const rail = normalizeCryptoRail(body.rail);
      const cryptoConfig = resolveCryptoBillingConfig(process.env);
      const amountUsd = calculatePlanAmountUsd(baseInput.plan, baseInput.billing);
      const nowIso = new Date().toISOString();

      const inquiry: ServiceInquiryRecord = {
        id: `chk-${Date.now()}`,
        email: baseInput.email,
        company: baseInput.company,
        domain: baseInput.domain,
        plan: baseInput.plan,
        billing: baseInput.billing,
        seats: baseInput.seats,
        createdAt: nowIso,
      };
      store.serviceInquiries.unshift(inquiry);
      if (store.serviceInquiries.length > 200) store.serviceInquiries.pop();

      const orderId = `wmc_${currency}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const proto =
        (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
      const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'webmailclient.ai';
      const baseUrl = (process.env.APP_URL || '').trim() || `${proto}://${host}`;

      const directWallet =
        cryptoConfig.directWallets.find((w) => w.code === currency) ||
        cryptoConfig.directWallets.find((w) => w.code === 'xmr') ||
        cryptoConfig.directWallets[0];

      // 1. Primary Rail: NOWPayments Hosted Invoice (300+ coins, Monero XMR default)
      let nowPaymentsError: string | null = null;
      if (cryptoConfig.nowPaymentsConfigured && rail !== 'direct') {
        const invoicePayload = buildNowPaymentsInvoicePayload(
          { ...baseInput, currency, rail },
          orderId,
          baseUrl
        );
        try {
          const npRes = await fetch(`${cryptoConfig.nowPaymentsBaseUrl}/invoice`, {
            method: 'POST',
            headers: {
              'x-api-key': cryptoConfig.nowPaymentsApiKey,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(invoicePayload),
          });
          const npJson = (await npRes.json().catch(() => ({}))) as {
            id?: string | number;
            invoice_url?: string;
            message?: string;
          };

          if (npRes.ok && npJson.invoice_url) {
            const order: CryptoOrderRecord = {
              orderId,
              inquiryId: inquiry.id,
              email: baseInput.email,
              company: baseInput.company,
              domain: baseInput.domain,
              plan: baseInput.plan,
              billing: baseInput.billing,
              seats: baseInput.seats,
              amountUsd,
              currency,
              rail: 'nowpayments',
              status: 'pending_payment',
              nowPaymentsInvoiceId: npJson.id !== undefined ? String(npJson.id) : undefined,
              checkoutUrl: npJson.invoice_url,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            store.cryptoOrders.unshift(order);
            if (store.cryptoOrders.length > 500) store.cryptoOrders.pop();

            recordAudit({
              actorEmail: baseInput.email,
              action: 'CRYPTO_NOWPAYMENTS_INVOICE_CREATED',
              resource: `/api/v1/billing/crypto/orders/${orderId}`,
              method: 'POST',
              status: 'success',
              ip: req.ip,
              requestId: authReq.requestId,
            });

            res.status(201).json({
              data: {
                mode: 'nowpayments',
                checkoutUrl: npJson.invoice_url,
                order,
                inquiry,
              },
            });
            return;
          }

          nowPaymentsError =
            npJson.message || `NOWPayments API returned HTTP ${npRes.status}.`;
        } catch (fetchErr) {
          nowPaymentsError =
            fetchErr instanceof Error ? fetchErr.message : 'NOWPayments network error.';
        }

        // If no direct wallet fallback exists, surface the gateway error cleanly
        if (!directWallet) {
          throw new ApiError({
            status: 502,
            code: 'NOWPAYMENTS_INVOICE_ERROR',
            title: 'Crypto Invoice Unavailable',
            detail: nowPaymentsError || 'Could not initialize NOWPayments crypto invoice.',
          });
        }
      }

      // 2. Fallback or Explicit Rail: Direct Non-Custodial Wallet (XMR / BTC / USDC / ETH)
      if (directWallet) {
        const spotRateUsd = await fetchBestEffortSpotRateUsd(directWallet.code);
        const decimals = directWallet.code === 'usdcsol' || directWallet.code === 'usdcbase' ? 2 : 6;
        const estimatedCryptoAmount = spotRateUsd
          ? (amountUsd / spotRateUsd).toFixed(decimals)
          : undefined;
        const paymentUri = buildWalletPaymentUri(directWallet, orderId, estimatedCryptoAmount);

        const order: CryptoOrderRecord = {
          orderId,
          inquiryId: inquiry.id,
          email: baseInput.email,
          company: baseInput.company,
          domain: baseInput.domain,
          plan: baseInput.plan,
          billing: baseInput.billing,
          seats: baseInput.seats,
          amountUsd,
          currency: directWallet.code,
          rail: 'direct-wallet',
          status: 'awaiting_transfer',
          walletAddress: directWallet.address,
          walletNetwork: directWallet.network,
          paymentUri,
          estimatedCryptoAmount,
          spotRateUsd: spotRateUsd ?? undefined,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.cryptoOrders.unshift(order);
        if (store.cryptoOrders.length > 500) store.cryptoOrders.pop();

        recordAudit({
          actorEmail: baseInput.email,
          action: 'CRYPTO_DIRECT_ORDER_CREATED',
          resource: `/api/v1/billing/crypto/orders/${orderId}`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });

        res.status(201).json({
          data: {
            mode: 'direct-wallet',
            order,
            wallet: directWallet,
            paymentUri,
            estimatedCryptoAmount,
            spotRateUsd,
            fallbackReason: nowPaymentsError || undefined,
            inquiry,
          },
        });
        return;
      }

      // 3. Unconfigured Safety Fallback: Queue crypto order intent cleanly so zero buyers are lost
      const queuedOrder: CryptoOrderRecord = {
        orderId,
        inquiryId: inquiry.id,
        email: baseInput.email,
        company: baseInput.company,
        domain: baseInput.domain,
        plan: baseInput.plan,
        billing: baseInput.billing,
        seats: baseInput.seats,
        amountUsd,
        currency,
        rail: 'crypto-request',
        status: 'awaiting_invoice',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.cryptoOrders.unshift(queuedOrder);
      if (store.cryptoOrders.length > 500) store.cryptoOrders.pop();

      recordAudit({
        actorEmail: baseInput.email,
        action: 'CRYPTO_ORDER_QUEUED',
        resource: `/api/v1/billing/crypto/orders/${orderId}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        data: {
          mode: 'crypto-request',
          order: queuedOrder,
          inquiry,
          message:
            'Crypto payment order recorded. Configure NOWPAYMENTS_API_KEY or CRYPTO_WALLET_XMR on the server for instant hosted checkout or direct wallet settlement.',
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/v1/billing/crypto/orders/:orderId/submit-tx',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const authReq = req as AuthenticatedRequest;
        const orderId = sanitizeString(req.params.orderId, 96);
        const txHash = sanitizeString(req.body?.txHash, 140);
        const order = store.cryptoOrders.find((o) => o.orderId === orderId);
        if (!order) {
          throw new NotFoundError('Crypto payment order not found.');
        }
        if (!validateCryptoTxHash(order.currency, txHash)) {
          throw new ValidationError('Invalid on-chain transaction hash.', {
            txHash:
              order.currency === 'xmr' || order.currency === 'btc'
                ? 'Enter a valid 64-character hexadecimal transaction ID.'
                : 'Enter a valid on-chain transaction hash.',
          });
        }

        order.txHash = txHash;
        order.status = 'tx_submitted';
        order.updatedAt = new Date().toISOString();

        recordAudit({
          actorEmail: order.email,
          action: 'CRYPTO_DIRECT_TX_SUBMITTED',
          resource: `/api/v1/billing/crypto/orders/${order.orderId}`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });

        res.json({
          data: {
            orderId: order.orderId,
            status: order.status,
            currency: order.currency,
            amountUsd: order.amountUsd,
            txHash: order.txHash,
            updatedAt: order.updatedAt,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/v1/billing/crypto/orders/:orderId', (req: Request, res: Response, next: NextFunction) => {
    try {
      const orderId = sanitizeString(req.params.orderId, 96);
      const order = store.cryptoOrders.find((o) => o.orderId === orderId);
      if (!order) {
        throw new NotFoundError('Crypto payment order not found.');
      }
      res.json({
        data: {
          orderId: order.orderId,
          plan: order.plan,
          billing: order.billing,
          seats: order.seats,
          amountUsd: order.amountUsd,
          currency: order.currency,
          rail: order.rail,
          status: order.status,
          walletAddress: order.walletAddress,
          walletNetwork: order.walletNetwork,
          paymentUri: order.paymentUri,
          estimatedCryptoAmount: order.estimatedCryptoAmount,
          txHash: order.txHash,
          paidAt: order.paidAt,
          createdAt: order.createdAt,
          updatedAt: order.updatedAt,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/billing/crypto/webhook', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cryptoConfig = resolveCryptoBillingConfig(process.env);
      const sigHeader = String(req.headers['x-nowpayments-sig'] || '');
      const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;

      if (cryptoConfig.nowPaymentsIpnSecret) {
        const valid = verifyNowPaymentsIpnSignature(
          payload,
          sigHeader,
          cryptoConfig.nowPaymentsIpnSecret
        );
        if (!valid) {
          throw new ApiError({
            status: 400,
            code: 'INVALID_NOWPAYMENTS_SIGNATURE',
            title: 'Invalid NOWPayments IPN Signature',
            detail: 'NOWPayments x-nowpayments-sig HMAC-SHA512 verification failed.',
          });
        }
      }

      const orderId = sanitizeString(payload.order_id, 96);
      const paymentId = payload.payment_id !== undefined ? sanitizeString(String(payload.payment_id), 96) : '';
      const mappedStatus = mapNowPaymentsStatus(payload.payment_status);
      const order = orderId ? store.cryptoOrders.find((o) => o.orderId === orderId) : undefined;

      if (order) {
        order.status = mappedStatus;
        if (paymentId) order.nowPaymentsPaymentId = paymentId;
        if (mappedStatus === 'finished' && !order.paidAt) {
          order.paidAt = new Date().toISOString();
        }
        order.updatedAt = new Date().toISOString();
      }

      recordAudit({
        actorEmail: order?.email || 'nowpayments-ipn',
        action: `CRYPTO_NOWPAYMENTS_IPN_${mappedStatus.toUpperCase()}`,
        resource: orderId ? `/api/v1/billing/crypto/orders/${orderId}` : '/api/v1/billing/crypto/webhook',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        received: true,
        orderId: orderId || null,
        paymentStatus: mappedStatus,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/billing/checkout-session', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const normalized = normalizeCheckoutInput((req.body ?? {}) as Record<string, unknown>);
      if (normalized.fieldErrors || !normalized.value) {
        throw new ValidationError('Checkout validation failed.', normalized.fieldErrors);
      }

      const input = normalized.value;
      const stripeConfig = resolveStripeRuntimeConfig(process.env);

      // Always record the provisioning lead cleanly so no buyer intent is lost
      const inquiry: ServiceInquiryRecord = {
        id: `chk-${Date.now()}`,
        email: input.email,
        company: input.company,
        domain: input.domain,
        plan: input.plan,
        billing: input.billing,
        seats: input.seats,
        createdAt: new Date().toISOString(),
      };
      store.serviceInquiries.unshift(inquiry);
      if (store.serviceInquiries.length > 200) store.serviceInquiries.pop();

      if (stripeConfig.demoMode || !stripeConfig.configured) {
        const demoSessionId = `cs_demo_${crypto.randomBytes(6).toString('hex')}`;
        recordAudit({
          actorEmail: input.email,
          action: 'STRIPE_DEMO_CHECKOUT_PREVIEW',
          resource: `/api/v1/billing/checkout-session/${demoSessionId}`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        res.status(201).json({
          data: {
            mode: 'stripe-demo',
            demoSessionId,
            inquiry,
            message:
              'Stripe card checkout is currently in Demo Preview mode (no card charged). Switch to Pay with Crypto (Monero XMR & 300+ coins) for instant live activation.',
          },
        });
        return;
      }

      const proto =
        (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'https';
      const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'webmailclient.ai';
      const baseUrl = (process.env.APP_URL || '').trim() || `${proto}://${host}`;

      const formBody = buildStripeCheckoutFormBody(input, stripeConfig, baseUrl);
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeConfig.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formBody.toString(),
      });

      const stripeJson = (await stripeRes.json().catch(() => ({}))) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };

      if (!stripeRes.ok || !stripeJson.url) {
        throw new ApiError({
          status: 502,
          code: 'STRIPE_CHECKOUT_ERROR',
          title: 'Stripe Checkout Unavailable',
          detail: stripeJson.error?.message || 'Could not initialize Stripe Checkout session.',
        });
      }

      recordAudit({
        actorEmail: input.email,
        action: 'STRIPE_CHECKOUT_SESSION_CREATED',
        resource: `/api/v1/billing/checkout-session/${stripeJson.id || inquiry.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        data: {
          mode: 'stripe',
          sessionId: stripeJson.id,
          checkoutUrl: stripeJson.url,
          inquiry,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/billing/webhook', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const stripeConfig = resolveStripeRuntimeConfig(process.env);
      const sigHeader = String(req.headers['stripe-signature'] || '');

      if (stripeConfig.webhookSecret) {
        const valid = verifyStripeWebhookSignature(
          authReq.rawBody || '',
          sigHeader,
          stripeConfig.webhookSecret
        );
        if (!valid) {
          throw new ApiError({
            status: 400,
            code: 'INVALID_STRIPE_SIGNATURE',
            title: 'Invalid Stripe Webhook Signature',
            detail: 'Stripe webhook signature verification failed.',
          });
        }
      }

      const eventType = sanitizeString(req.body?.type, 80) || 'unknown';
      const customerEmail =
        sanitizeString(req.body?.data?.object?.customer_details?.email, 254) ||
        sanitizeString(req.body?.data?.object?.customer_email, 254) ||
        'stripe-webhook';

      recordAudit({
        actorEmail: customerEmail,
        action: `STRIPE_WEBHOOK_${eventType.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}`,
        resource: '/api/v1/billing/webhook',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({ received: true, eventType });
    } catch (err) {
      next(err);
    }
  });

  // Issue scoped HS256 JWT Bearer token (requires verified portal unlock session)
  app.post('/api/v1/auth/token', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const portalToken = getRequestPortalToken(req);
      const portalVerified = verifyPortalSessionToken(portalToken, PORTAL_SESSION_SECRET);
      if (!portalVerified.valid) {
        recordAudit({
          actorEmail: 'unauthenticated',
          action: 'JWT_TOKEN_DENIED_PORTAL_LOCKED',
          resource: '/api/v1/auth/token',
          method: 'POST',
          status: 'denied',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        throw new ApiError({
          status: 401,
          code: 'PORTAL_LOCKED',
          title: 'Portal Unlock Required',
          detail: 'Unlock the portal with the portal password before requesting a workspace token.',
        });
      }

      const email = sanitizeString(req.body?.email, 254) || 'michaelts259@gmail.com';
      const name = sanitizeString(req.body?.name, 120) || 'Workspace Member';
      if (!email.includes('@')) {
        throw new ValidationError('A valid email address is required.', { email: 'Invalid email format' });
      }
      const allowedScopes = ['mail:read', 'mail:write', 'calendar:sync', 'tasks:write', 'domains:write', 'audit:read', 'reports:read'];
      const requestedScopes = Array.isArray(req.body?.scopes)
        ? req.body.scopes.filter((s: unknown) => typeof s === 'string' && allowedScopes.includes(s))
        : allowedScopes;
      const scopes = requestedScopes.length > 0 ? requestedScopes : allowedScopes;
      const domain = email.split('@')[1] || 'webmailclient.ai';
      const role = email.toLowerCase() === 'michaelts259@gmail.com' ? 'admin' : 'member';

      const token = signWorkspaceToken({
        sub: sanitizeString(req.body?.uid, 128) || `usr_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 12)}`,
        email,
        name,
        role,
        scopes,
        domain,
      });

      recordAudit({
        actorEmail: email,
        action: 'JWT_TOKEN_ISSUED',
        resource: '/api/v1/auth/token',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        tokenType: 'Bearer',
        accessToken: token,
        expiresIn: 3600,
        scopes,
        user: { email, name, role, domain },
      });
    } catch (err) {
      next(err);
    }
  });

  // JWT Auth Middleware protecting all remaining /api/v1/* endpoints
  const requireJwt = (req: Request, _res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    try {
      const token = extractBearerToken(req.headers.authorization);
      const claims = verifyWorkspaceToken(token);
      authReq.authUser = claims;
      next();
    } catch (err) {
      recordAudit({
        actorEmail: 'unauthenticated',
        action: 'JWT_VERIFICATION_FAILED',
        resource: req.originalUrl,
        method: req.method,
        status: 'denied',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      next(err);
    }
  };

  // --- Protected RESTful /api/v1/* Endpoints ---

  app.get('/api/v1/messages', requireJwt, (req: Request, res: Response) => {
    const folder = typeof req.query.folder === 'string' ? (req.query.folder as MailFolder | 'all') : 'all';
    const smartFolder = typeof req.query.smartFolder === 'string' ? (req.query.smartFolder as SmartFolderType | 'all') : 'all';
    const searchQuery = typeof req.query.q === 'string' ? req.query.q : '';
    const onlyUnread = req.query.unread === 'true';
    const onlyEncrypted = req.query.encrypted === 'true';

    const items = filterMessages(store.messages, {
      folder,
      smartFolder,
      searchQuery,
      onlyUnread,
      onlyEncrypted,
    });

    res.json({
      data: items,
      total: items.length,
      counts: computeFolderCounts(store.messages),
    });
  });

  app.post('/api/v1/messages', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const actor = authReq.authUser!;
      const recipientEmail = sanitizeString(req.body?.recipientEmail, 254);
      const subject = sanitizeString(req.body?.subject, 240);
      const body = sanitizeString(req.body?.body, 12000);
      const requestedGrantId = sanitizeString(req.body?.grantId, 128);
      const customSenderName = sanitizeString(req.body?.senderName, 120).replace(/[\r\n]+/g, ' ').trim();
      const rawCustomSenderEmail = sanitizeString(req.body?.senderEmail, 254).replace(/[\r\n]+/g, '').trim().toLowerCase();
      const customSenderEmail = /^[^\s@,;<>"]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(rawCustomSenderEmail)
        ? rawCustomSenderEmail
        : '';

      const sanitizeEmailList = (raw: unknown, maxCount = 100): string[] => {
        if (!Array.isArray(raw)) return [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of raw) {
          const email = sanitizeString(item, 254).toLowerCase();
          if (email && /^[^\s@,;<>"]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email) && !seen.has(email)) {
            seen.add(email);
            out.push(email);
            if (out.length >= maxCount) break;
          }
        }
        return out;
      };

      const ccRecipients = sanitizeEmailList(req.body?.ccRecipients, 100);
      const bccRecipients = sanitizeEmailList(req.body?.bccRecipients, 100);
      const isMailMergeBcc = Boolean(req.body?.isMailMergeBcc && bccRecipients.length > 0);

      const fieldErrors: Record<string, string> = {};
      if (!recipientEmail || !recipientEmail.includes('@')) fieldErrors.recipientEmail = 'Valid recipient email is required.';
      if (!subject) fieldErrors.subject = 'Subject is required.';
      if (!body) fieldErrors.body = 'Message body is required.';
      if (Object.keys(fieldErrors).length > 0) {
        throw new ValidationError('Message validation failed.', fieldErrors);
      }

      const isEncrypted = req.body?.isEncrypted !== false;
      const folder: MailFolder =
        req.body?.folder === 'drafts' || req.body?.folder === 'inbox' ? req.body.folder : 'sent';

      let deliveredViaNylas = false;
      let senderEmail = customSenderEmail || actor.email;
      let senderName = customSenderName || actor.name;
      let resolvedGrantId: string | undefined;
      let resolvedMailboxEmail: string | undefined;

      if (requestedGrantId && folder !== 'drafts') {
        const mailbox = store.nylasMailboxes.find((m) => m.grantId === requestedGrantId);
        const nylasCfg = getNylasConfig(req);
        if (mailbox && nylasCfg.configured) {
          const effectiveFromEmail = customSenderEmail || mailbox.email;
          const effectiveFromName = customSenderName || mailbox.name || actor.name;
          const sendPayload = formatNylasSendPayload({
            recipientEmail,
            fromEmail: effectiveFromEmail,
            fromName: effectiveFromName,
            cc: ccRecipients.map((email) => ({ email })),
            bcc: bccRecipients.map((email) => ({ email })),
            subject,
            body,
            replyToEmail: effectiveFromEmail,
            replyToName: effectiveFromName,
          });
          const nylasRes = await fetch(
            `${nylasCfg.apiBase}/v3/grants/${encodeURIComponent(mailbox.grantId)}/messages/send`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${nylasCfg.apiKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(sendPayload),
            }
          );
          if (!nylasRes.ok) {
            const errBody = await nylasRes.text().catch(() => '');
            throw new ApiError({
              status: 502,
              code: 'NYLAS_SEND_FAILED',
              title: 'Nylas Delivery Failed',
              detail: `Nylas rejected the outgoing message (${nylasRes.status}). ${errBody.slice(0, 180)}`,
            });
          }
          deliveredViaNylas = true;
          senderEmail = effectiveFromEmail;
          senderName = effectiveFromName;
          resolvedGrantId = mailbox.grantId;
          resolvedMailboxEmail = mailbox.email;
        }
      }

      const classification = classifyMessage({
        subject,
        body,
        senderEmail,
        isEncrypted,
      });

      const nowIso = new Date().toISOString();
      const message: EmailMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: actor.sub,
        senderName,
        senderEmail,
        recipientEmail,
        ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
        ...(bccRecipients.length > 0 ? { bccRecipients } : {}),
        ...(isMailMergeBcc ? { isMailMergeBcc: true } : {}),
        ...(resolvedGrantId ? { grantId: resolvedGrantId, mailboxEmail: resolvedMailboxEmail } : {}),
        subject,
        preview: body.replace(/\s+/g, ' ').slice(0, 140),
        body,
        encryptedPayload: sanitizeString(req.body?.encryptedPayload, 18000),
        iv: sanitizeString(req.body?.iv, 64),
        keyFingerprint: sanitizeString(req.body?.keyFingerprint, 96) || 'A4F8-92C1-7B03-E64D-19A2',
        folder,
        smartFolder: classification.smartFolder,
        isEncrypted,
        isRead: true,
        isStarred: false,
        priority: classification.priority,
        domain: recipientEmail.split('@')[1] || actor.domain,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      let matchedRuleName: string | null = null;
      if (folder !== 'drafts') {
        const evaluated = evaluateSmartFiltersForMessage(message, store.smartRules);
        if (evaluated.matchedRule) {
          message.folder = evaluated.folder;
          matchedRuleName = evaluated.matchedRule.name;
        }
      }

      store.messages.unshift(message);
      recordAudit({
        actorEmail: senderEmail,
        action: isMailMergeBcc
          ? 'MAIL_MERGE_BCC_SENT'
          : deliveredViaNylas
          ? 'NYLAS_MESSAGE_SENT'
          : matchedRuleName
          ? 'MESSAGE_SMART_FILTER_ROUTED'
          : isEncrypted
          ? 'MESSAGE_ENCRYPTED_SENT'
          : 'MESSAGE_SENT',
        resource: `/api/v1/messages/${message.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({ data: message, matchedRule: matchedRuleName, deliveredViaNylas });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/v1/messages/:id', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const msg = store.messages.find((m) => m.id === req.params.id);
      if (!msg) throw new NotFoundError('Message', req.params.id);

      if (typeof req.body?.isRead === 'boolean') msg.isRead = req.body.isRead;
      if (typeof req.body?.isStarred === 'boolean') msg.isStarred = req.body.isStarred;
      if (['inbox', 'sent', 'drafts', 'archive', 'snoozed', 'trash'].includes(req.body?.folder)) {
        const nextFolder = req.body.folder as MailFolder;
        if (nextFolder === 'trash' && msg.folder !== 'trash') {
          msg.trashedFromFolder = msg.folder;
          // Best-effort sync Trash folder move back to Nylas grant mailbox
          const cfg = getNylasConfig(req);
          if (cfg.configured && msg.grantId && msg.nylasMessageId) {
            const mb = store.nylasMailboxes.find((m) => m.grantId === msg.grantId);
            const trashFolderId = findNylasTrashFolderId(mb?.folders);
            if (trashFolderId) {
              void fetch(
                `${cfg.apiBase}/v3/grants/${encodeURIComponent(msg.grantId)}/messages/${encodeURIComponent(msg.nylasMessageId)}`,
                {
                  method: 'PUT',
                  headers: {
                    Authorization: `Bearer ${cfg.apiKey}`,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                  },
                  body: JSON.stringify({ folders: [trashFolderId] }),
                }
              ).catch(() => undefined);
            }
          }
        } else if (nextFolder !== 'trash') {
          msg.trashedFromFolder = undefined;
        }
        msg.folder = nextFolder;
      }
      msg.updatedAt = new Date().toISOString();

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: msg.folder === 'trash' ? 'MESSAGE_TRASHED' : 'MESSAGE_UPDATED',
        resource: `/api/v1/messages/${msg.id}`,
        method: 'PATCH',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({ data: msg });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/messages/trash/empty', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const before = store.messages.length;
      store.messages = store.messages.filter((m) => m.folder !== 'trash');
      const deletedCount = before - store.messages.length;

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'TRASH_EMPTIED',
        resource: '/api/v1/messages/trash/empty',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        deletedCount,
        counts: computeFolderCounts(store.messages),
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/v1/messages/:id', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const idx = store.messages.findIndex((m) => m.id === req.params.id);
      if (idx === -1) throw new NotFoundError('Message', req.params.id);

      const target = store.messages[idx];
      const permanent = req.query.permanent === 'true' || target.folder === 'trash';

      if (!permanent) {
        target.trashedFromFolder = target.folder;
        target.folder = 'trash';
        target.updatedAt = new Date().toISOString();

        const cfg = getNylasConfig(req);
        if (cfg.configured && target.grantId && target.nylasMessageId) {
          const mb = store.nylasMailboxes.find((m) => m.grantId === target.grantId);
          const trashFolderId = findNylasTrashFolderId(mb?.folders);
          if (trashFolderId) {
            void fetch(
              `${cfg.apiBase}/v3/grants/${encodeURIComponent(target.grantId)}/messages/${encodeURIComponent(target.nylasMessageId)}`,
              {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${cfg.apiKey}`,
                  'Content-Type': 'application/json',
                  Accept: 'application/json',
                },
                body: JSON.stringify({ folders: [trashFolderId] }),
              }
            ).catch(() => undefined);
          }
        }

        recordAudit({
          actorEmail: authReq.authUser!.email,
          action: 'MESSAGE_TRASHED',
          resource: `/api/v1/messages/${target.id}`,
          method: 'DELETE',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });

        res.json({ trashed: true, data: target, counts: computeFolderCounts(store.messages) });
        return;
      }

      const [removed] = store.messages.splice(idx, 1);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'MESSAGE_DELETED_PERMANENT',
        resource: `/api/v1/messages/${removed.id}`,
        method: 'DELETE',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  const VALID_MATCH_FIELDS: SmartFilterMatchField[] = ['keyword', 'sender', 'subject', 'domain', 'encryption'];
  const VALID_MATCH_MODES: SmartFilterMatchMode[] = ['contains', 'exact', 'wildcard'];
  const VALID_FOLDERS: MailFolder[] = ['inbox', 'sent', 'drafts', 'archive', 'snoozed', 'trash'];

  app.get('/api/v1/smart-folders', requireJwt, (_req, res) => {
    res.json({ data: store.smartRules });
  });

  app.post('/api/v1/smart-folders', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const name = sanitizeString(req.body?.name, 64);
      const matchField = req.body?.matchField;
      const matchMode: SmartFilterMatchMode = VALID_MATCH_MODES.includes(req.body?.matchMode)
        ? req.body.matchMode
        : 'contains';
      const matchValue = sanitizeString(req.body?.matchValue, 120);
      const targetFolder: MailFolder = VALID_FOLDERS.includes(req.body?.targetFolder)
        ? req.body.targetFolder
        : 'archive';
      const enabled = req.body?.enabled !== false;
      const applyImmediately = req.body?.applyImmediately === true;

      const fieldErrors: Record<string, string> = {};
      if (!name) fieldErrors.name = 'Rule name is required.';
      if (!matchValue) fieldErrors.matchValue = 'Pattern value is required.';
      if (!VALID_MATCH_FIELDS.includes(matchField)) {
        fieldErrors.matchField = 'Match field must be keyword, sender, subject, domain, or encryption.';
      }
      if (Object.keys(fieldErrors).length > 0) {
        throw new ValidationError('Smart filter rule validation failed.', fieldErrors);
      }

      const rule: SmartFolderRule = {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name,
        matchField,
        matchMode,
        matchValue,
        targetFolder,
        enabled,
        createdAt: new Date().toISOString(),
      };
      store.smartRules.push(rule);

      let movedCount = 0;
      let movedIds: string[] = [];
      if (applyImmediately && rule.enabled) {
        const applied = applySmartFiltersToMailbox(store.messages, [rule]);
        store.messages = applied.messages;
        movedCount = applied.movedCount;
        movedIds = applied.movedIds;
      }

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: applyImmediately ? 'SMART_FILTER_CREATED_AND_APPLIED' : 'SMART_FOLDER_CREATED',
        resource: `/api/v1/smart-folders/${rule.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        data: rule,
        movedCount,
        movedIds,
        messages: applyImmediately ? store.messages : undefined,
        counts: applyImmediately ? computeFolderCounts(store.messages) : undefined,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/smart-folders/apply', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const ruleId = typeof req.body?.ruleId === 'string' ? req.body.ruleId.trim() : '';

      let rulesToRun = store.smartRules;
      if (ruleId) {
        const target = store.smartRules.find((r) => r.id === ruleId);
        if (!target) throw new NotFoundError('Smart filter rule', ruleId);
        rulesToRun = [{ ...target, enabled: true }];
      }

      const applied = applySmartFiltersToMailbox(store.messages, rulesToRun);
      store.messages = applied.messages;

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'SMART_FILTERS_APPLIED',
        resource: ruleId ? `/api/v1/smart-folders/${ruleId}/apply` : '/api/v1/smart-folders/apply',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        movedCount: applied.movedCount,
        movedIds: applied.movedIds,
        ruleMatches: applied.ruleMatches,
        messages: store.messages,
        counts: computeFolderCounts(store.messages),
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/v1/smart-folders/:id', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const rule = store.smartRules.find((r) => r.id === req.params.id);
      if (!rule) throw new NotFoundError('Smart filter rule', req.params.id);

      if (typeof req.body?.name === 'string' && sanitizeString(req.body.name, 64)) {
        rule.name = sanitizeString(req.body.name, 64);
      }
      if (VALID_MATCH_FIELDS.includes(req.body?.matchField)) {
        rule.matchField = req.body.matchField;
      }
      if (VALID_MATCH_MODES.includes(req.body?.matchMode)) {
        rule.matchMode = req.body.matchMode;
      }
      if (typeof req.body?.matchValue === 'string' && sanitizeString(req.body.matchValue, 120)) {
        rule.matchValue = sanitizeString(req.body.matchValue, 120);
      }
      if (VALID_FOLDERS.includes(req.body?.targetFolder)) {
        rule.targetFolder = req.body.targetFolder;
      }
      if (typeof req.body?.enabled === 'boolean') {
        rule.enabled = req.body.enabled;
      }

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'SMART_FOLDER_UPDATED',
        resource: `/api/v1/smart-folders/${rule.id}`,
        method: 'PATCH',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({ data: rule });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/v1/smart-folders/:id', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const idx = store.smartRules.findIndex((r) => r.id === req.params.id);
      if (idx === -1) throw new NotFoundError('Smart filter rule', req.params.id);

      const [removed] = store.smartRules.splice(idx, 1);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'SMART_FOLDER_DELETED',
        resource: `/api/v1/smart-folders/${removed.id}`,
        method: 'DELETE',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/calendar/events', requireJwt, (_req, res) => {
    res.json({ data: store.events });
  });

  app.post('/api/v1/calendar/events', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const title = sanitizeString(req.body?.title, 160);
      const startIso = sanitizeString(req.body?.startIso, 40);
      const endIso = sanitizeString(req.body?.endIso, 40);
      if (!title || !startIso || !endIso) {
        throw new ValidationError('Event title, startIso, and endIso are required.');
      }
      const evt: CalendarEvent = {
        id: `evt-${Date.now()}`,
        title,
        startIso,
        endIso,
        timezone: sanitizeString(req.body?.timezone, 64) || 'UTC',
        location: sanitizeString(req.body?.location, 160) || 'Encrypted Room',
        attendees: Array.isArray(req.body?.attendees)
          ? req.body.attendees.filter((a: unknown) => typeof a === 'string').slice(0, 20)
          : [authReq.authUser!.email],
        linkedMessageId: typeof req.body?.linkedMessageId === 'string' ? req.body.linkedMessageId : undefined,
        isEncrypted: req.body?.isEncrypted !== false,
      };
      store.events.push(evt);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'CALENDAR_EVENT_CREATED',
        resource: `/api/v1/calendar/events/${evt.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res.status(201).json({ data: evt });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/tasks', requireJwt, (_req, res) => {
    res.json({ data: store.tasks });
  });

  app.post('/api/v1/tasks', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const title = sanitizeString(req.body?.title, 160);
      if (!title) throw new ValidationError('Task title is required.', { title: 'Cannot be empty' });
      const priority: TaskPriority = ['high', 'medium', 'low'].includes(req.body?.priority)
        ? req.body.priority
        : 'medium';
      const task: WorkspaceTask = {
        id: `tsk-${Date.now()}`,
        title,
        status: 'todo',
        priority,
        dueDate: sanitizeString(req.body?.dueDate, 32) || new Date().toISOString().slice(0, 10),
        assignee: sanitizeString(req.body?.assignee, 120) || authReq.authUser!.name,
        linkedMessageId: typeof req.body?.linkedMessageId === 'string' ? req.body.linkedMessageId : undefined,
        createdAt: new Date().toISOString(),
      };
      store.tasks.unshift(task);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'TASK_CREATED',
        resource: `/api/v1/tasks/${task.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res.status(201).json({ data: task });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/v1/tasks/:id', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const task = store.tasks.find((t) => t.id === req.params.id);
      if (!task) throw new NotFoundError('Task', req.params.id);
      if (['todo', 'in_progress', 'done', 'archived'].includes(req.body?.status)) {
        task.status = req.body.status as TaskStatus;
      }
      if (['high', 'medium', 'low'].includes(req.body?.priority)) {
        task.priority = req.body.priority as TaskPriority;
      }
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'TASK_UPDATED',
        resource: `/api/v1/tasks/${task.id}`,
        method: 'PATCH',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res.json({ data: task });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/domains', requireJwt, (_req, res) => {
    res.json({ data: store.domains });
  });

  app.post('/api/v1/domains', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const domain = sanitizeString(req.body?.domain, 120).toLowerCase();
      if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
        throw new ValidationError('Provide a valid domain name (e.g., team.company.io).', { domain: 'Invalid hostname' });
      }
      const record: CustomDomainConfig = {
        id: `dom-${Date.now()}`,
        domain,
        verified: false,
        spfStatus: 'pending',
        dkimStatus: 'pending',
        dmarcStatus: 'pending',
        e2eePolicy: req.body?.e2eePolicy === 'optional' ? 'optional' : 'enforce',
        addedAt: new Date().toISOString(),
      };
      store.domains.push(record);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'CUSTOM_DOMAIN_ADDED',
        resource: `/api/v1/domains/${record.domain}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res.status(201).json({ data: record });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/api-keys', requireJwt, (_req, res) => {
    res.json({ data: store.apiKeys });
  });

  app.post('/api/v1/api-keys', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const name = sanitizeString(req.body?.name, 80);
      if (!name) throw new ValidationError('API key name is required.');
      const rawSecret = `wmc_live_${crypto.randomBytes(18).toString('hex')}`;
      const record: ApiKeyRecord = {
        id: `key-${Date.now()}`,
        name,
        prefix: rawSecret.slice(0, 13),
        scopes: Array.isArray(req.body?.scopes) ? req.body.scopes.slice(0, 8) : ['mail:read', 'audit:read'],
        createdAt: new Date().toISOString(),
        lastUsedAt: 'Just created',
      };
      store.apiKeys.unshift(record);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'API_KEY_PROVISIONED',
        resource: `/api/v1/api-keys/${record.id}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res.status(201).json({ data: record, secretOnce: rawSecret });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/reports/compliance', requireJwt, (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const summary = generateComplianceReport({
      messages: store.messages,
      tasks: store.tasks,
      events: store.events,
      auditLogs: store.auditLogs,
    });
    recordAudit({
      actorEmail: authReq.authUser!.email,
      action: 'COMPLIANCE_REPORT_GENERATED',
      resource: '/api/v1/reports/compliance',
      method: 'GET',
      status: 'success',
      ip: req.ip,
      requestId: authReq.requestId,
    });
    res.json({ data: summary });
  });

  // --- Nylas v3 Hosted OAuth, In-App Key Config & Mailbox Integration Endpoints ---

  const assertPortalOrJwt = (req: Request, actionDescription: string) => {
    const portalToken = getRequestPortalToken(req);
    const portalOk = verifyPortalSessionToken(portalToken, PORTAL_SESSION_SECRET).valid;
    let jwtOk = false;
    if (!portalOk && req.headers.authorization) {
      try {
        verifyWorkspaceToken(extractBearerToken(req.headers.authorization));
        jwtOk = true;
      } catch {
        jwtOk = false;
      }
    }
    if (!portalOk && !jwtOk) {
      throw new ApiError({
        status: 401,
        code: 'PORTAL_LOCKED',
        title: 'Portal Unlock Required',
        detail: `Unlock the portal before ${actionDescription}.`,
      });
    }
  };

  app.get('/api/v1/nylas/status', (req: Request, res: Response) => {
    const cfg = getNylasConfig(req);
    res.json({
      configured: cfg.configured,
      requiresInAppKey: cfg.requiresInAppKey,
      source: cfg.source,
      apiBase: cfg.apiBase,
      callbackUrl: cfg.callbackUrl,
      apiKeyPreview: cfg.apiKeyPreview,
      clientIdPreview: cfg.clientIdPreview,
      mailboxes: store.nylasMailboxes,
    });
  });

  // Configure or rotate Nylas v3 API Key & Client ID directly from inside the app
  app.post('/api/v1/nylas/config', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      assertPortalOrJwt(req, 'configuring the Nylas API key');

      const body = (req.body ?? {}) as Record<string, unknown>;
      const validated = validateNylasCredentialsInput(body);
      if (validated.fieldErrors || !validated.value) {
        throw new ValidationError('Invalid Nylas credentials.', validated.fieldErrors);
      }

      const creds = validated.value;
      const skipVerify = body.skipVerify === true;

      if (!skipVerify) {
        const probeRes = await fetch(`${creds.apiBase}/v3/grants?limit=1`, {
          headers: {
            Authorization: `Bearer ${creds.apiKey}`,
            Accept: 'application/json',
          },
        }).catch(() => null);

        if (!probeRes) {
          throw new ApiError({
            status: 502,
            code: 'NYLAS_UNREACHABLE',
            title: 'Could Not Reach Nylas API',
            detail: `Unable to reach ${creds.apiBase}. Check your region (US vs EU) and try again.`,
          });
        }
        if (probeRes.status === 401 || probeRes.status === 403) {
          throw new ApiError({
            status: 400,
            code: 'NYLAS_KEY_INVALID',
            title: 'Invalid Nylas API Key',
            detail:
              'Nylas rejected this API key (HTTP 401/403). Verify your Nylas v3 API Key and region (US/EU) in the Nylas Dashboard.',
          });
        }
      }

      store.nylasRuntimeConfig = creds;
      store.nylasKeyReset = false;

      const sealedToken = sealNylasRuntimeConfig(creds, PORTAL_SESSION_SECRET);
      res.setHeader('Set-Cookie', buildNylasConfigCookieHeader(sealedToken, IS_PROD));

      const cfg = getNylasConfig(req);
      recordAudit({
        actorEmail: authReq.authUser?.email || 'portal-admin',
        action: 'NYLAS_API_KEY_CONFIGURED',
        resource: '/api/v1/nylas/config',
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(200).json({
        configured: true,
        requiresInAppKey: false,
        source: 'in-app',
        apiBase: creds.apiBase,
        callbackUrl: cfg.callbackUrl,
        apiKeyPreview: cfg.apiKeyPreview,
        clientIdPreview: cfg.clientIdPreview,
        configToken: sealedToken,
      });
    } catch (err) {
      next(err);
    }
  });

  // Reset / wipe the active Nylas API Key and return the app to in-app key request mode
  app.delete('/api/v1/nylas/config', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      assertPortalOrJwt(req, 'resetting the Nylas API key');

      store.nylasRuntimeConfig = null;
      store.nylasKeyReset = true;
      pendingNylasStates.clear();
      store.nylasMailboxes = [];

      res.setHeader('Set-Cookie', buildNylasConfigCookieHeader(null, IS_PROD));
      const cfg = getNylasConfig();

      recordAudit({
        actorEmail: authReq.authUser?.email || 'portal-admin',
        action: 'NYLAS_API_KEY_RESET',
        resource: '/api/v1/nylas/config',
        method: 'DELETE',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(200).json({
        configured: false,
        requiresInAppKey: true,
        source: 'none',
        reset: true,
        apiBase: cfg.apiBase,
        callbackUrl: cfg.callbackUrl,
        apiKeyPreview: null,
        clientIdPreview: null,
        mailboxes: [],
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/nylas/auth-url', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cfg = getNylasConfig(req);
      const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'auto';
      const provider: NylasProvider = (ALLOWED_NYLAS_PROVIDERS as readonly string[]).includes(rawProvider)
        ? (rawProvider as NylasProvider)
        : 'auto';
      const loginHint = extractEmailFromQuery({
        email: req.query.email,
        login_hint: req.query.login_hint,
        loginHint: req.query.loginHint,
      });
      const origin = new URL(cfg.callbackUrl).origin;
      const connectUrl = buildDirectMailboxConnectUrl({
        origin,
        email: loginHint,
        provider,
        usePlaceholderWhenEmpty: true,
      });
      const portalUrl = buildPortalAddMailboxUrl({
        origin,
        email: loginHint,
        provider,
        usePlaceholderWhenEmpty: true,
      });

      if (!cfg.configured) {
        res.status(200).json({
          configured: false,
          requiresInAppKey: true,
          url: null,
          connectUrl,
          portalUrl,
          callbackUrl: cfg.callbackUrl,
          provider,
          email: loginHint || null,
          detail: `Enter your Nylas v3 API Key and Client ID in the app below, and register ${cfg.callbackUrl} as an Authorized Redirect URI in the Nylas Dashboard.`,
        });
        return;
      }

      pruneExpiredNylasStates();
      const state = crypto.randomBytes(24).toString('hex');
      pendingNylasStates.set(state, {
        redirectUri: cfg.callbackUrl,
        provider,
        createdAt: Date.now(),
      });

      const url = buildNylasAuthUrl({
        apiBase: cfg.apiBase,
        clientId: cfg.clientId,
        redirectUri: cfg.callbackUrl,
        state,
        provider,
        loginHint,
      });

      recordAudit({
        actorEmail: loginHint || 'anonymous',
        action: 'NYLAS_AUTH_INITIATED',
        resource: '/api/v1/nylas/auth-url',
        method: 'GET',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        configured: true,
        requiresInAppKey: false,
        url,
        connectUrl,
        portalUrl,
        state,
        callbackUrl: cfg.callbackUrl,
        provider,
        email: loginHint || null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Direct shareable connect endpoint: pass ?email=user@domain.com&provider=google to redirect straight to Nylas Grant page (no portal password required)
  const handleNylasDirectConnect = (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cfg = getNylasConfig(req);
      const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'auto';
      const provider: NylasProvider = (ALLOWED_NYLAS_PROVIDERS as readonly string[]).includes(rawProvider)
        ? (rawProvider as NylasProvider)
        : 'auto';
      const email = extractEmailFromQuery({
        email: req.query.email,
        login_hint: req.query.login_hint,
        loginHint: req.query.loginHint,
      });
      const wantsJson = typeof req.query.mode === 'string' && req.query.mode.trim().toLowerCase() === 'json';

      if (!cfg.configured) {
        if (wantsJson) {
          res.status(503).json({
            configured: false,
            requiresInAppKey: true,
            url: null,
            provider,
            email: email || null,
            detail: 'Nylas API key is not configured yet. Sign in to the portal and enter your Nylas v3 API Key and Client ID in-app.',
          });
          return;
        }
        res
          .status(503)
          .type('html')
          .send(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>Nylas Setup Required</title></head><body style="font-family:system-ui,sans-serif;max-width:520px;margin:48px auto;padding:0 20px;color:#0f172a"><h2>Nylas API Key Required</h2><p>Nylas credentials have been reset. Sign in to the portal and enter your Nylas v3 API Key and Client ID inside the app before connecting mailboxes.</p><p><a href="/" style="display:inline-block;padding:10px 14px;border-radius:8px;background:#1d4ed8;color:#fff;text-decoration:none;font-size:13px;font-weight:600">Open Portal Setup</a></p></body></html>`
          );
        return;
      }

      pruneExpiredNylasStates();
      const state = crypto.randomBytes(24).toString('hex');
      pendingNylasStates.set(state, {
        redirectUri: cfg.callbackUrl,
        provider,
        createdAt: Date.now(),
      });

      const url = buildNylasAuthUrl({
        apiBase: cfg.apiBase,
        clientId: cfg.clientId,
        redirectUri: cfg.callbackUrl,
        state,
        provider,
        loginHint: email,
      });

      recordAudit({
        actorEmail: email || 'anonymous',
        action: 'NYLAS_DIRECT_CONNECT_REDIRECT',
        resource: req.path || '/api/v1/nylas/connect',
        method: 'GET',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      if (wantsJson) {
        res.json({ configured: true, url, state, provider, email: email || null, callbackUrl: cfg.callbackUrl });
        return;
      }
      res.redirect(302, url);
    } catch (err) {
      next(err);
    }
  };

  app.get('/api/v1/nylas/connect', handleNylasDirectConnect);
  app.get('/add-mailbox', handleNylasDirectConnect);
  app.get('/connect', handleNylasDirectConnect);

  const handleNylasCallback = async (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const cfg = getNylasConfig(req);
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const errorDesc = typeof req.query.error_description === 'string' ? req.query.error_description : '';
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';

    if (errorParam) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthPopupHtml(
            { type: 'NYLAS_OAUTH_ERROR', error: errorDesc || errorParam },
            'Nylas sign-in was cancelled or denied. You may close this window.'
          )
        );
      return;
    }

    pruneExpiredNylasStates();
    const savedState = state ? pendingNylasStates.get(state) : undefined;
    if (!code || !savedState) {
      recordAudit({
        actorEmail: 'unauthenticated',
        action: 'NYLAS_CALLBACK_STATE_INVALID',
        resource: '/api/v1/nylas/callback',
        method: 'GET',
        status: 'denied',
        ip: req.ip,
        requestId: authReq.requestId,
      });
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthPopupHtml(
            { type: 'NYLAS_OAUTH_ERROR', error: 'Invalid or expired OAuth state parameter.' },
            'Authentication session expired. Please close this window and try again.'
          )
        );
      return;
    }
    pendingNylasStates.delete(state);

    if (!cfg.configured) {
      res
        .status(503)
        .type('html')
        .send(
          renderOAuthPopupHtml(
            { type: 'NYLAS_OAUTH_ERROR', error: 'Nylas credentials are not configured on the server.' },
            'Server Nylas configuration is incomplete.'
          )
        );
      return;
    }

    try {
      const tokenRes = await fetch(`${cfg.apiBase}/v3/connect/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          client_id: cfg.clientId,
          client_secret: cfg.apiKey,
          grant_type: 'authorization_code',
          code,
          redirect_uri: savedState.redirectUri,
        }),
      });

      const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
        grant_id?: string;
        email?: string;
        provider?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenRes.ok || !tokenJson.grant_id) {
        const msg = tokenJson.error_description || tokenJson.error || `Token exchange failed (${tokenRes.status})`;
        recordAudit({
          actorEmail: 'unauthenticated',
          action: 'NYLAS_TOKEN_EXCHANGE_FAILED',
          resource: '/api/v1/nylas/callback',
          method: 'GET',
          status: 'denied',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        res
          .status(400)
          .type('html')
          .send(
            renderOAuthPopupHtml(
              { type: 'NYLAS_OAUTH_ERROR', error: msg },
              'Unable to complete Nylas sign-in. You may close this window.'
            )
          );
        return;
      }

      const grantId = sanitizeString(tokenJson.grant_id, 128);
      const email = sanitizeString(tokenJson.email, 254) || `grant-${grantId.slice(0, 6)}@nylas.connected`;
      const provider = sanitizeString(tokenJson.provider, 40) || savedState.provider || 'nylas';
      const displayName = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

      const mailbox: ConnectedMailbox = {
        grantId,
        email,
        provider,
        name: displayName,
        status: 'connected',
        connectedAt: new Date().toISOString(),
      };

      const existingIdx = store.nylasMailboxes.findIndex((m) => m.grantId === grantId || m.email.toLowerCase() === email.toLowerCase());
      if (existingIdx >= 0) {
        store.nylasMailboxes[existingIdx] = mailbox;
      } else {
        store.nylasMailboxes.unshift(mailbox);
      }

      const domain = email.includes('@') ? email.split('@')[1] : 'webmailclient.ai';
      const role = email.toLowerCase() === 'michaelts259@gmail.com' ? 'admin' : 'member';
      const accessToken = signWorkspaceToken({
        sub: `nylas_${grantId}`,
        email,
        name: displayName,
        role,
        scopes: ['mail:read', 'mail:write', 'calendar:sync', 'tasks:write', 'domains:write', 'audit:read', 'reports:read'],
        domain,
      });

      recordAudit({
        actorEmail: email,
        action: 'NYLAS_MAILBOX_CONNECTED',
        resource: `/api/v1/nylas/mailboxes/${grantId}`,
        method: 'GET',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthPopupHtml(
            {
              type: 'NYLAS_OAUTH_SUCCESS',
              mailbox,
              accessToken,
              user: { email, name: displayName, role, domain },
            },
            `Connected ${email} via Nylas. This window will close automatically.`
          )
        );
    } catch {
      res
        .status(502)
        .type('html')
        .send(
          renderOAuthPopupHtml(
            { type: 'NYLAS_OAUTH_ERROR', error: 'Network error communicating with Nylas.' },
            'Network error while completing Nylas sign-in.'
          )
        );
    }
  };

  // Register both with and without trailing slash per OAuth proxy rules
  app.get(['/api/v1/nylas/callback', '/api/v1/nylas/callback/'], handleNylasCallback);

  // Helper: fetch all folders + messages across all folders for a single Nylas grant mailbox
  async function syncSingleNylasGrant(
    mailbox: ConnectedMailbox,
    cfg: ReturnType<typeof getNylasConfig>,
    ownerSub: string
  ): Promise<{ syncedCount: number; movedByRules: number; folders: NylasFolder[] }> {
    const grantId = mailbox.grantId;
    const headers = {
      Authorization: `Bearer ${cfg.apiKey}`,
      Accept: 'application/json',
    };

    // 1. Fetch all folders for this grant
    let folders: NylasFolder[] = mailbox.folders || [];
    try {
      const foldersRes = await fetch(
        `${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}/folders?limit=100`,
        { headers }
      );
      if (foldersRes.ok) {
        const foldersJson = (await foldersRes.json().catch(() => ({}))) as { data?: NylasRawFolder[] };
        if (Array.isArray(foldersJson.data)) {
          folders = foldersJson.data
            .filter((f) => f && f.id)
            .map((raw) => normalizeNylasFolder(raw, grantId));
          mailbox.folders = folders;
        }
      }
    } catch {
      // keep previously cached folders if folder fetch transiently fails
    }

    const folderLookup = new Map<string, NylasFolder>(folders.map((f) => [f.id, f]));

    // 2. Fetch recent messages globally plus per-folder messages across all grant folders
    const rawMap = new Map<string, NylasRawMessage>();
    const mainRes = await fetch(
      `${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}/messages?limit=40`,
      { headers }
    );
    if (!mainRes.ok) {
      mailbox.status = 'error';
      throw new ApiError({
        status: 502,
        code: 'NYLAS_SYNC_FAILED',
        title: 'Nylas Mailbox Sync Failed',
        detail: `Nylas returned HTTP ${mainRes.status} while fetching messages for ${mailbox.email}.`,
      });
    }
    const mainPayload = (await mainRes.json().catch(() => ({}))) as { data?: NylasRawMessage[] };
    for (const raw of Array.isArray(mainPayload.data) ? mainPayload.data : []) {
      if (raw?.id) rawMap.set(raw.id, raw);
    }

    // Fetch messages inside each folder (batched to avoid API throttling while covering all folders)
    const foldersToPoll = folders.slice(0, 12);
    for (let i = 0; i < foldersToPoll.length; i += 4) {
      const batch = foldersToPoll.slice(i, i + 4);
      await Promise.all(
        batch.map(async (fld) => {
          try {
            const fldRes = await fetch(
              `${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}/messages?in=${encodeURIComponent(fld.id)}&limit=15`,
              { headers }
            );
            if (!fldRes.ok) return;
            const fldJson = (await fldRes.json().catch(() => ({}))) as { data?: NylasRawMessage[] };
            for (const raw of Array.isArray(fldJson.data) ? fldJson.data : []) {
              if (!raw?.id) continue;
              const existing = rawMap.get(raw.id);
              if (existing) {
                const mergedFolders = new Set([...(existing.folders || []), ...(raw.folders || []), fld.id]);
                existing.folders = Array.from(mergedFolders);
              } else {
                const nextFolders = Array.isArray(raw.folders) && raw.folders.length > 0 ? raw.folders : [fld.id];
                rawMap.set(raw.id, { ...raw, folders: nextFolders });
              }
            }
          } catch {
            // ignore individual folder transient failure
          }
        })
      );
    }

    const normalized = Array.from(rawMap.values()).map((raw) =>
      normalizeNylasMessage(raw, grantId, mailbox.email, ownerSub, folderLookup)
    );

    // Preserve local user Trash decisions so 5-second sync does not bounce trashed mail back to Inbox
    const existingById = new Map(store.messages.map((m) => [m.id, m]));
    const mergedIncoming = normalized.map((msg) => {
      const prev = existingById.get(msg.id);
      if (prev && prev.folder === 'trash') {
        return {
          ...msg,
          folder: 'trash' as MailFolder,
          trashedFromFolder: prev.trashedFromFolder ?? msg.folder,
        };
      }
      return msg;
    });

    // Run active Smart Filter rules automatically over newly synced non-trash messages
    const nonTrashIncoming = mergedIncoming.filter((m) => m.folder !== 'trash');
    const trashIncoming = mergedIncoming.filter((m) => m.folder === 'trash');
    const filtered = applySmartFiltersToMailbox(nonTrashIncoming, store.smartRules);
    const finalIncoming = [...filtered.messages, ...trashIncoming];

    // Merge into workspace messages (deduplicated by message ID)
    const incomingIds = new Set(finalIncoming.map((m) => m.id));
    store.messages = [
      ...finalIncoming,
      ...store.messages.filter((m) => !incomingIds.has(m.id)),
    ];

    mailbox.status = 'connected';
    mailbox.lastSyncedAt = new Date().toISOString();
    mailbox.messageCount = finalIncoming.length;

    return {
      syncedCount: finalIncoming.length,
      movedByRules: filtered.movedCount,
      folders,
    };
  }

  app.get('/api/v1/nylas/mailboxes/:grantId/folders', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const grantId = sanitizeString(req.params.grantId, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(grantId)) {
        throw new ValidationError('Invalid Nylas grant identifier.');
      }
      const cfg = getNylasConfig(req);
      if (!cfg.configured) {
        res.json({ configured: false, grantId, folders: [] });
        return;
      }
      const foldersRes = await fetch(
        `${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}/folders?limit=100`,
        {
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            Accept: 'application/json',
          },
        }
      );
      if (!foldersRes.ok) {
        throw new ApiError({
          status: 502,
          code: 'NYLAS_FOLDERS_FAILED',
          title: 'Failed to Fetch Nylas Folders',
          detail: `Nylas returned HTTP ${foldersRes.status} while listing folders for grant ${grantId}.`,
        });
      }
      const foldersJson = (await foldersRes.json().catch(() => ({}))) as { data?: NylasRawFolder[] };
      const folders = (Array.isArray(foldersJson.data) ? foldersJson.data : [])
        .filter((f) => f && f.id)
        .map((raw) => normalizeNylasFolder(raw, grantId));

      const mb = store.nylasMailboxes.find((m) => m.grantId === grantId);
      if (mb) mb.folders = folders;

      res.json({ configured: true, grantId, folders });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/nylas/mailboxes/:grantId/sync', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const grantId = sanitizeString(req.params.grantId, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(grantId)) {
        throw new ValidationError('Invalid Nylas grant identifier.');
      }

      const mailbox = store.nylasMailboxes.find((m) => m.grantId === grantId);
      if (!mailbox) {
        throw new NotFoundError('Connected Nylas mailbox', grantId);
      }

      const cfg = getNylasConfig(req);
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas API Key Required',
          detail: 'Enter your Nylas v3 API Key and Client ID in the app before syncing mailboxes.',
        });
      }

      const result = await syncSingleNylasGrant(mailbox, cfg, authReq.authUser!.sub);

      if (req.query.silent !== '1') {
        recordAudit({
          actorEmail: mailbox.email,
          action: 'NYLAS_MAILBOX_SYNCED',
          resource: `/api/v1/nylas/mailboxes/${grantId}/sync`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });
      }

      res.json({
        syncedCount: result.syncedCount,
        movedByRules: result.movedByRules,
        folders: result.folders,
        mailbox,
        messages: store.messages,
        counts: computeFolderCounts(store.messages),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/nylas/sync-all', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cfg = getNylasConfig(req);
      if (!cfg.configured || store.nylasMailboxes.length === 0) {
        res.json({
          configured: cfg.configured,
          syncedTotal: 0,
          mailboxes: store.nylasMailboxes,
          messages: store.messages,
          counts: computeFolderCounts(store.messages),
          syncedAt: new Date().toISOString(),
        });
        return;
      }

      let syncedTotal = 0;
      const errors: { grantId: string; error: string }[] = [];

      await Promise.all(
        store.nylasMailboxes.map(async (mb) => {
          try {
            const result = await syncSingleNylasGrant(mb, cfg, authReq.authUser!.sub);
            syncedTotal += result.syncedCount;
          } catch (err) {
            errors.push({
              grantId: mb.grantId,
              error: err instanceof Error ? err.message : 'Sync failed',
            });
          }
        })
      );

      res.json({
        configured: true,
        syncedTotal,
        errors,
        mailboxes: store.nylasMailboxes,
        messages: store.messages,
        counts: computeFolderCounts(store.messages),
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/nylas/search', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const queryText = sanitizeString(req.query.q, 200);
      const rawScope = sanitizeString(req.query.scope, 24);
      const scope = ['all', 'subject', 'sender', 'content'].includes(rawScope)
        ? (rawScope as 'all' | 'subject' | 'sender' | 'content')
        : 'all';

      if (!queryText) {
        res.json({
          query: '',
          grantsSearched: store.nylasMailboxes.length,
          matchedGrants: [],
          results: [],
        });
        return;
      }

      const cfg = getNylasConfig(req);
      const discovered: EmailMessage[] = [];
      const matchedGrantEmails = new Set<string>();

      if (cfg.configured && store.nylasMailboxes.length > 0) {
        await Promise.allSettled(
          store.nylasMailboxes.map(async (mb) => {
            const folderLookup = new Map((mb.folders || []).map((f) => [f.id, f]));
            const params = new URLSearchParams({ limit: '15' });
            if (scope === 'subject') {
              params.set('subject', queryText);
            } else if (scope === 'sender' && queryText.includes('@')) {
              params.set('from', queryText);
            } else {
              params.set('search_query_native', queryText);
            }

            const fetchSearch = async (qs: URLSearchParams) =>
              fetch(
                `${cfg.apiBase}/v3/grants/${encodeURIComponent(mb.grantId)}/messages?${qs.toString()}`,
                {
                  headers: {
                    Authorization: `Bearer ${cfg.apiKey}`,
                    Accept: 'application/json',
                  },
                }
              );

            let nylasRes = await fetchSearch(params);
            // Fallback for providers (e.g. IMAP) that do not support search_query_native
            if (!nylasRes.ok && params.has('search_query_native')) {
              const fallbackQs = new URLSearchParams({ limit: '15', subject: queryText });
              nylasRes = await fetchSearch(fallbackQs);
            }
            if (!nylasRes.ok) return;

            const payload = (await nylasRes.json().catch(() => ({}))) as { data?: NylasRawMessage[] };
            const rows = Array.isArray(payload.data) ? payload.data : [];
            for (const raw of rows) {
              if (!raw?.id) continue;
              const normalized = normalizeNylasMessage(
                raw,
                mb.grantId,
                mb.email,
                authReq.authUser!.sub,
                folderLookup
              );
              discovered.push(normalized);
              matchedGrantEmails.add(mb.email);
            }
          })
        );

        // Merge newly discovered historical matches into store.messages without duplicating
        if (discovered.length > 0) {
          const existingIds = new Set(store.messages.map((m) => m.id));
          const fresh = discovered.filter((m) => !existingIds.has(m.id));
          if (fresh.length > 0) {
            store.messages = [...fresh, ...store.messages].slice(0, 400);
          }
        }
      }

      // Return combined matches across all grants + local store filtered by query & scope
      const combined = filterMessages(store.messages, {
        searchQuery: queryText,
        searchScope: scope,
        searchAllGrants: true,
        searchAllFolders: true,
      });

      for (const m of combined) {
        if (m.mailboxEmail) matchedGrantEmails.add(m.mailboxEmail);
      }

      res.json({
        query: queryText,
        grantsSearched: store.nylasMailboxes.length,
        matchedGrants: Array.from(matchedGrantEmails),
        results: combined,
      });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/v1/nylas/mailboxes/:grantId', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const grantId = sanitizeString(req.params.grantId, 128);
      const idx = store.nylasMailboxes.findIndex((m) => m.grantId === grantId);
      if (idx === -1) {
        throw new NotFoundError('Connected Nylas mailbox', grantId);
      }

      const [removed] = store.nylasMailboxes.splice(idx, 1);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'NYLAS_MAILBOX_DISCONNECTED',
        resource: `/api/v1/nylas/mailboxes/${removed.grantId}`,
        method: 'DELETE',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- Nylas v3 Agent Accounts & Grants Management Endpoints ---

  app.get('/api/v1/nylas/agents', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const portalToken = getRequestPortalToken(req);
      const portalOk = verifyPortalSessionToken(portalToken, PORTAL_SESSION_SECRET).valid;
      let jwtOk = false;
      if (!portalOk && req.headers.authorization) {
        try {
          verifyWorkspaceToken(extractBearerToken(req.headers.authorization));
          jwtOk = true;
        } catch {
          jwtOk = false;
        }
      }
      if (!portalOk && !jwtOk) {
        throw new ApiError({
          status: 401,
          code: 'PORTAL_LOCKED',
          title: 'Portal Unlock Required',
          detail: 'Unlock the portal before viewing Nylas Agent Accounts.',
        });
      }

      const cfg = getNylasConfig(req);
      if (!cfg.configured) {
        res.status(200).json({
          configured: false,
          requiresInAppKey: true,
          source: cfg.source,
          apiBase: cfg.apiBase,
          apiKeyPreview: null,
          clientIdPreview: null,
          accounts: [],
          mailboxes: store.nylasMailboxes,
          summary: {
            totalGrants: 0,
            agentAccounts: 0,
            oauthGrants: 0,
            syncedMessages: store.messages.filter((m) => m.id.startsWith('nylas-')).length,
          },
          detail: 'Enter your Nylas v3 API Key and Client ID in the app below to manage Nylas Agent Accounts.',
        });
        return;
      }

      const grantsRes = await fetch(`${cfg.apiBase}/v3/grants?limit=50`, {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
      });
      const grantsJson = (await grantsRes.json().catch(() => ({}))) as {
        data?: NylasRawGrant[];
        error?: { message?: string; type?: string };
      };

      if (!grantsRes.ok) {
        throw new ApiError({
          status: 502,
          code: 'NYLAS_GRANTS_LIST_FAILED',
          title: 'Unable to Load Nylas Agent Accounts',
          detail: grantsJson.error?.message || `Nylas /v3/grants returned HTTP ${grantsRes.status}.`,
        });
      }

      const rawGrants = Array.isArray(grantsJson.data) ? grantsJson.data : [];
      const accounts = rawGrants.map((g) => {
        const normalized = normalizeNylasGrant(g);
        const existingMb = store.nylasMailboxes.find((m) => m.grantId === normalized.grantId);
        if (existingMb) {
          normalized.lastSyncedAt = existingMb.lastSyncedAt;
          normalized.messageCount = existingMb.messageCount;
        } else {
          store.nylasMailboxes.push({
            grantId: normalized.grantId,
            email: normalized.email,
            provider: normalized.provider,
            name: normalized.name,
            status: normalized.grantStatus === 'invalid' ? 'error' : 'connected',
            connectedAt: normalized.createdAt,
          });
        }
        return normalized;
      });

      const agentAccountsCount = accounts.filter((a) => a.isAgentAccount).length;
      res.json({
        configured: true,
        requiresInAppKey: false,
        source: cfg.source,
        apiBase: cfg.apiBase,
        apiKeyPreview: cfg.apiKeyPreview,
        clientIdPreview: cfg.clientIdPreview,
        accounts,
        mailboxes: store.nylasMailboxes,
        summary: {
          totalGrants: accounts.length,
          agentAccounts: agentAccountsCount,
          oauthGrants: accounts.length - agentAccountsCount,
          syncedMessages: store.messages.filter((m) => m.id.startsWith('nylas-')).length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/nylas/agents', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cfg = getNylasConfig(req);
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas API Key Required',
          detail: 'Enter your Nylas v3 API Key and Client ID in the app before creating Agent Accounts.',
        });
      }

      const email = sanitizeString(req.body?.email, 254);
      const name = sanitizeString(req.body?.name, 120);
      let payload;
      try {
        payload = buildNylasAgentAccountPayload({ email, name });
      } catch (e) {
        throw new ValidationError(e instanceof Error ? e.message : 'Invalid agent account input.', {
          email: 'Provide a valid email on a verified Nylas domain',
        });
      }

      const createRes = await fetch(`${cfg.apiBase}/v3/connect/custom`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const createJson = (await createRes.json().catch(() => ({}))) as {
        data?: NylasRawGrant;
        error?: { message?: string; type?: string };
      };

      if (!createRes.ok || !createJson.data?.id) {
        throw new ApiError({
          status: createRes.status >= 400 && createRes.status < 500 ? createRes.status : 502,
          code: createJson.error?.type || 'NYLAS_AGENT_CREATE_FAILED',
          title: 'Could Not Create Agent Account',
          detail:
            createJson.error?.message ||
            `Nylas /v3/connect/custom returned HTTP ${createRes.status}. Ensure the domain is verified in your Nylas Dashboard.`,
        });
      }

      const account = normalizeNylasGrant({
        ...createJson.data,
        email: createJson.data.email || payload.settings.email,
        name: createJson.data.name || payload.name,
        provider: createJson.data.provider || 'nylas',
      });

      const mailbox: ConnectedMailbox = {
        grantId: account.grantId,
        email: account.email,
        provider: account.provider,
        name: account.name,
        status: 'connected',
        connectedAt: account.createdAt,
      };
      const existingIdx = store.nylasMailboxes.findIndex((m) => m.grantId === mailbox.grantId);
      if (existingIdx >= 0) {
        store.nylasMailboxes[existingIdx] = mailbox;
      } else {
        store.nylasMailboxes.unshift(mailbox);
      }

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'NYLAS_AGENT_ACCOUNT_CREATED',
        resource: `/api/v1/nylas/agents/${account.grantId}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({ data: account, mailbox });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/v1/nylas/agents/:grantId', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const grantId = sanitizeString(req.params.grantId, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(grantId)) {
        throw new ValidationError('Invalid Nylas grant identifier.');
      }

      const cfg = getNylasConfig(req);
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas API Key Required',
          detail: 'Enter your Nylas v3 API Key and Client ID in the app first.',
        });
      }

      const delRes = await fetch(`${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
      });

      if (!delRes.ok && delRes.status !== 404) {
        const errJson = (await delRes.json().catch(() => ({}))) as { error?: { message?: string } };
        throw new ApiError({
          status: 502,
          code: 'NYLAS_AGENT_DELETE_FAILED',
          title: 'Could Not Delete Agent Account',
          detail: errJson.error?.message || `Nylas DELETE /v3/grants/${grantId} returned HTTP ${delRes.status}.`,
        });
      }

      store.nylasMailboxes = store.nylasMailboxes.filter((m) => m.grantId !== grantId);

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'NYLAS_AGENT_ACCOUNT_DELETED',
        resource: `/api/v1/nylas/agents/${grantId}`,
        method: 'DELETE',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/deploy/upcloud/status', (_req: Request, res: Response) => {
    const token = (process.env.UPCLOUD_TOKEN || '').trim();
    const username = (process.env.UPCLOUD_USERNAME || '').trim();
    const password = (process.env.UPCLOUD_PASSWORD || '').trim();
    const sshKey = (process.env.UPCLOUD_SSH_KEY || '').trim();
    const hasAuth = Boolean((token && token !== 'MY_UPCLOUD_TOKEN') || (username && password));
    const hasSshKey = Boolean(sshKey);
    res.json({
      configured: hasAuth,
      hasAuth,
      hasSshKey,
      zone: (process.env.UPCLOUD_ZONE || 'fi-hel1').trim(),
      plan: (process.env.UPCLOUD_PLAN || '1xCPU-2GB').trim(),
      repoUrl: (process.env.UPCLOUD_REPO_URL || 'https://github.com/therealelyayo/webmail-app.git').trim(),
    });
  });

  app.post('/api/v1/deploy/upcloud', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may provision UpCloud servers.',
        });
      }

      const token = (process.env.UPCLOUD_TOKEN || '').trim();
      const username = (process.env.UPCLOUD_USERNAME || '').trim();
      const password = (process.env.UPCLOUD_PASSWORD || '').trim();
      const sshPublicKey = (process.env.UPCLOUD_SSH_KEY || '').trim() || undefined;
      const hasAuth = Boolean((token && token !== 'MY_UPCLOUD_TOKEN') || (username && password));
      if (!hasAuth) {
        res.status(200).json({
          configured: false,
          hasAuth,
          hasSshKey: Boolean(sshPublicKey),
          detail:
            'Set UPCLOUD_TOKEN (or UPCLOUD_USERNAME + UPCLOUD_PASSWORD) in AI Studio Secrets before provisioning an UpCloud server.',
        });
        return;
      }

      const authHeader = buildUpCloudAuthHeader({ token, username, password });
      const zone = validateUpCloudZone(
        typeof req.body?.zone === 'string' ? req.body.zone : process.env.UPCLOUD_ZONE || 'fi-hel1'
      );
      const plan = sanitizeString(req.body?.plan || process.env.UPCLOUD_PLAN || '1xCPU-2GB', 40);
      const title = sanitizeString(req.body?.title || process.env.UPCLOUD_TITLE || 'webmailclient-ai', 64);
      const hostname = sanitizeString(
        req.body?.hostname || process.env.UPCLOUD_HOSTNAME || 'webmailclient.upcloud.host',
        64
      );
      const repoUrl = sanitizeString(
        req.body?.repoUrl || process.env.UPCLOUD_REPO_URL || 'https://github.com/therealelyayo/webmail-app.git',
        240
      );
      const branch = sanitizeString(req.body?.branch || process.env.UPCLOUD_REPO_BRANCH || 'main', 80);
      const forceNew = Boolean(req.body?.forceNew);

      // Idempotency guard: check if a server with the same title already exists
      if (!forceNew) {
        const listRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (listRes.ok) {
          const listJson = (await listRes.json()) as {
            servers?: { server?: Array<{ uuid?: string; title?: string; state?: string; zone?: string }> };
          };
          const existing = (listJson.servers?.server || []).find(
            (s) => s.title === title && s.uuid
          );
          if (existing?.uuid) {
            const detailRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(existing.uuid)}`, {
              headers: { Authorization: authHeader, Accept: 'application/json' },
            });
            const details = detailRes.ok
              ? ((await detailRes.json()) as UpCloudServerResponse)
              : { server: existing };
            const publicIp = extractPublicIpv4(details);
            res.status(200).json({
              configured: true,
              reusedExisting: true,
              uuid: existing.uuid,
              title: details.server?.title || title,
              zone: details.server?.zone || zone,
              plan,
              state: details.server?.state || existing.state || 'unknown',
              publicIp,
              appUrl: publicIp ? `http://${publicIp}` : null,
              healthUrl: publicIp ? `http://${publicIp}/api/v1/health` : null,
              nylasCallbackUrl: publicIp ? `http://${publicIp}/api/v1/nylas/callback` : null,
            });
            return;
          }
        }
      }

      let templateUuid = (process.env.UPCLOUD_TEMPLATE_UUID || '').trim();
      if (!templateUuid) {
        const tplRes = await fetch(`${UPCLOUD_API_BASE}/storage/template`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (!tplRes.ok) {
          throw new ApiError({
            status: 502,
            code: 'UPCLOUD_TEMPLATE_LOOKUP_FAILED',
            title: 'UpCloud API Request Failed',
            detail: `UpCloud /1.3/storage/template returned HTTP ${tplRes.status}. Verify your UpCloud API token permissions.`,
          });
        }
        const tplJson = (await tplRes.json()) as {
          storages?: { storage?: UpCloudStorageTemplate[] };
        };
        templateUuid = selectUbuntuTemplateUuid(tplJson.storages?.storage || []);
      }

      // Do not inherit AI Studio's preview APP_URL; let UpCloud auto-detect its own public IP unless custom UPCLOUD_APP_URL is provided
      const customAppUrl = (process.env.UPCLOUD_APP_URL || '').trim() || undefined;
      const userData = buildUpCloudCloudInit({
        repoUrl,
        branch,
        appUrl: customAppUrl,
        nylasClientId: '',
        nylasApiKey: '',
        nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
        jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
        portalAccessPassword: process.env.PORTAL_ACCESS_PASSWORD,
        geminiApiKey: process.env.GEMINI_API_KEY,
        hostPort: 80,
        containerPort: 8080,
      });

      const payload = buildUpCloudCreateServerPayload({
        zone,
        title,
        hostname,
        plan,
        templateUuid,
        sshPublicKey,
        userData,
      });

      const createRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const created = (await createRes.json().catch(() => ({}))) as UpCloudServerResponse;
      if (!createRes.ok || !created.server?.uuid) {
        throw new ApiError({
          status: 502,
          code: created.error?.error_code || 'UPCLOUD_PROVISION_FAILED',
          title: 'UpCloud Server Provisioning Failed',
          detail: created.error?.error_message || `UpCloud /1.3/server returned HTTP ${createRes.status}.`,
        });
      }

      const uuid = created.server.uuid;
      let latest = created;
      const startedAt = Date.now();
      while (latest.server?.state !== 'started' && Date.now() - startedAt < 120_000) {
        await new Promise((r) => setTimeout(r, 4000));
        const pollRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(uuid)}`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (pollRes.ok) {
          latest = (await pollRes.json()) as UpCloudServerResponse;
        }
      }

      const publicIp = extractPublicIpv4(latest);
      recordAudit({
        actorEmail: authReq.authUser.email,
        action: 'UPCLOUD_SERVER_PROVISIONED',
        resource: `/api/v1/deploy/upcloud/${uuid}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        configured: true,
        reusedExisting: false,
        uuid,
        title: latest.server?.title || title,
        zone: latest.server?.zone || zone,
        plan,
        state: latest.server?.state || 'maintenance',
        publicIp,
        appUrl: 'https://portal.webmailclient.ai',
        websiteUrl: 'https://webmailclient.ai',
        healthUrl: publicIp ? `http://${publicIp}:8080/api/v1/health` : null,
        nylasCallbackUrl: 'https://portal.webmailclient.ai/api/v1/nylas/callback',
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/deploy/upcloud/redeploy', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may redeploy UpCloud servers.',
        });
      }

      const token = (process.env.UPCLOUD_TOKEN || '').trim();
      const username = (process.env.UPCLOUD_USERNAME || '').trim();
      const password = (process.env.UPCLOUD_PASSWORD || '').trim();
      const sshPublicKey = (process.env.UPCLOUD_SSH_KEY || '').trim() || undefined;
      const hasAuth = Boolean((token && token !== 'MY_UPCLOUD_TOKEN') || (username && password));
      if (!hasAuth) {
        res.status(200).json({
          configured: false,
          detail:
            'Set UPCLOUD_TOKEN (or UPCLOUD_USERNAME + UPCLOUD_PASSWORD) in AI Studio Secrets before redeploying.',
        });
        return;
      }

      const authHeader = buildUpCloudAuthHeader({ token, username, password });
      const requestedUuid = sanitizeString(req.body?.uuid, 64);
      const zone = validateUpCloudZone(
        typeof req.body?.zone === 'string' ? req.body.zone : process.env.UPCLOUD_ZONE || 'uk-lon1'
      );
      const requestedPlan = sanitizeString(req.body?.plan || process.env.UPCLOUD_PLAN || '2xCPU-4GB', 40);
      const title = sanitizeString(req.body?.title || process.env.UPCLOUD_TITLE || 'webmailclient-ai', 64);
      const hostname = sanitizeString(
        req.body?.hostname || process.env.UPCLOUD_HOSTNAME || 'portal.webmailclient.ai',
        64
      );
      const repoUrl = sanitizeString(
        req.body?.repoUrl || process.env.UPCLOUD_REPO_URL || 'https://github.com/therealelyayo/webmail-app.git',
        240
      );
      const branch = sanitizeString(req.body?.branch || process.env.UPCLOUD_REPO_BRANCH || 'main', 80);

      // 1. Locate existing server to replace
      let targetUuid = requestedUuid;
      let previousIp: string | null = null;
      let targetZone = zone;

      const listRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
        headers: { Authorization: authHeader, Accept: 'application/json' },
      });
      if (listRes.ok) {
        const listJson = (await listRes.json()) as {
          servers?: { server?: Array<{ uuid?: string; title?: string; state?: string; zone?: string }> };
        };
        const servers = listJson.servers?.server || [];
        const match =
          (targetUuid ? servers.find((s) => s.uuid === targetUuid) : undefined) ||
          servers.find((s) => s.title === title && s.uuid) ||
          (servers.length === 1 ? servers[0] : undefined);
        if (match?.uuid) {
          targetUuid = match.uuid;
          if (match.zone) {
            targetZone = validateUpCloudZone(match.zone);
          }
        }
      }

      // 2. Stop and remove old server (+ its storage) so trial quota is freed cleanly
      if (targetUuid) {
        const detailRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(targetUuid)}`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (detailRes.ok) {
          const details = (await detailRes.json()) as UpCloudServerResponse;
          previousIp = extractPublicIpv4(details);
          if (details.server?.state && details.server.state !== 'stopped') {
            await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(targetUuid)}/stop`, {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ stop_server: { stop_type: 'soft', timeout: '30' } }),
            });

            const stopStart = Date.now();
            while (Date.now() - stopStart < 90_000) {
              await new Promise((r) => setTimeout(r, 3000));
              const pollRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(targetUuid)}`, {
                headers: { Authorization: authHeader, Accept: 'application/json' },
              });
              if (pollRes.ok) {
                const pollJson = (await pollRes.json()) as UpCloudServerResponse;
                if (pollJson.server?.state === 'stopped') break;
              }
            }
          }

          const delRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(targetUuid)}?storages=1`, {
            method: 'DELETE',
            headers: { Authorization: authHeader, Accept: 'application/json' },
          });
          if (!delRes.ok && delRes.status !== 404) {
            const delErr = (await delRes.json().catch(() => ({}))) as UpCloudServerResponse;
            throw new ApiError({
              status: 502,
              code: delErr.error?.error_code || 'UPCLOUD_DELETE_FAILED',
              title: 'Could Not Remove Previous UpCloud Server',
              detail: delErr.error?.error_message || `DELETE /1.3/server/${targetUuid} returned HTTP ${delRes.status}.`,
            });
          }
          await new Promise((r) => setTimeout(r, 3000));
        }
      }

      // 3. Look up Ubuntu 24.04 LTS template
      let templateUuid = (process.env.UPCLOUD_TEMPLATE_UUID || '').trim();
      if (!templateUuid) {
        const tplRes = await fetch(`${UPCLOUD_API_BASE}/storage/template`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (!tplRes.ok) {
          throw new ApiError({
            status: 502,
            code: 'UPCLOUD_TEMPLATE_LOOKUP_FAILED',
            title: 'UpCloud API Request Failed',
            detail: `UpCloud /1.3/storage/template returned HTTP ${tplRes.status}.`,
          });
        }
        const tplJson = (await tplRes.json()) as {
          storages?: { storage?: UpCloudStorageTemplate[] };
        };
        templateUuid = selectUbuntuTemplateUuid(tplJson.storages?.storage || []);
      }

      // 4. Build hardened bash + Caddy SSL bootstrap script
      const userData = buildUpCloudCloudInit({
        repoUrl,
        branch,
        appUrl: (process.env.UPCLOUD_APP_URL || '').trim() || 'https://portal.webmailclient.ai',
        nylasClientId: '',
        nylasApiKey: '',
        nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
        jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
        portalAccessPassword: process.env.PORTAL_ACCESS_PASSWORD,
        geminiApiKey: process.env.GEMINI_API_KEY,
        hostPort: 80,
        containerPort: 8080,
      });

      // 5. Provision fresh server (try requestedPlan, fallback to 1xCPU-2GB if trial rejects larger plan)
      const candidatePlans = requestedPlan === '1xCPU-2GB' ? ['1xCPU-2GB'] : [requestedPlan, '1xCPU-2GB'];
      let created: UpCloudServerResponse = {};
      let usedPlan = requestedPlan;
      let createOk = false;
      let lastStatus = 502;

      for (const planTry of candidatePlans) {
        const payload = buildUpCloudCreateServerPayload({
          zone: targetZone,
          title,
          hostname,
          plan: planTry,
          templateUuid,
          sshPublicKey,
          userData,
        });
        const createRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        lastStatus = createRes.status;
        created = (await createRes.json().catch(() => ({}))) as UpCloudServerResponse;
        if (createRes.ok && created.server?.uuid) {
          usedPlan = planTry;
          createOk = true;
          break;
        }
      }

      if (!createOk || !created.server?.uuid) {
        throw new ApiError({
          status: 502,
          code: created.error?.error_code || 'UPCLOUD_REDEPLOY_FAILED',
          title: 'UpCloud Redeploy Failed',
          detail: created.error?.error_message || `UpCloud /1.3/server returned HTTP ${lastStatus}.`,
        });
      }

      const uuid = created.server.uuid;
      let latest = created;
      const startedAt = Date.now();
      while (latest.server?.state !== 'started' && Date.now() - startedAt < 120_000) {
        await new Promise((r) => setTimeout(r, 4000));
        const pollRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(uuid)}`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (pollRes.ok) {
          latest = (await pollRes.json()) as UpCloudServerResponse;
        }
      }

      const publicIp = extractPublicIpv4(latest);
      recordAudit({
        actorEmail: authReq.authUser.email,
        action: 'UPCLOUD_SERVER_REDEPLOYED',
        resource: `/api/v1/deploy/upcloud/${uuid}`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        configured: true,
        redeployed: true,
        replacedUuid: targetUuid || null,
        previousIp,
        uuid,
        title: latest.server?.title || title,
        zone: latest.server?.zone || targetZone,
        plan: usedPlan,
        state: latest.server?.state || 'maintenance',
        publicIp,
        portalUrl: 'https://portal.webmailclient.ai',
        websiteUrl: 'https://webmailclient.ai',
        healthUrl: publicIp ? `http://${publicIp}:8080/api/v1/health` : null,
        nylasCallbackUrl: 'https://portal.webmailclient.ai/api/v1/nylas/callback',
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/deploy/upcloud/bundle', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    const execFileAsync = promisify(execFile);
    const tmpArchivePath = path.join(os.tmpdir(), `webmailclient-deploy-${crypto.randomBytes(8).toString('hex')}.tar.gz`);
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may deploy bundles to UpCloud.',
        });
      }

      const token = (process.env.UPCLOUD_TOKEN || '').trim();
      const username = (process.env.UPCLOUD_USERNAME || '').trim();
      const password = (process.env.UPCLOUD_PASSWORD || '').trim();
      const sshPublicKey = (process.env.UPCLOUD_SSH_KEY || '').trim() || undefined;
      const hasAuth = Boolean((token && token !== 'MY_UPCLOUD_TOKEN') || (username && password));
      if (!hasAuth) {
        res.status(200).json({
          configured: false,
          detail: 'Set UPCLOUD_TOKEN (or UPCLOUD_USERNAME + UPCLOUD_PASSWORD) in AI Studio Secrets before deploying.',
        });
        return;
      }

      const authHeader = buildUpCloudAuthHeader({ token, username, password });
      const zone = validateUpCloudZone(
        typeof req.body?.zone === 'string' ? req.body.zone : process.env.UPCLOUD_ZONE || 'uk-lon1'
      );
      const requestedPlan = sanitizeString(req.body?.plan || process.env.UPCLOUD_PLAN || '2xCPU-4GB', 40);
      const title = sanitizeString(req.body?.title || 'webmailclient-ai-live', 64);
      const hostname = sanitizeString(
        req.body?.hostname || process.env.UPCLOUD_HOSTNAME || 'portal.webmailclient.ai',
        64
      );

      // 1. Package current workspace cleanly (excluding secrets, build artifacts, and node_modules)
      await execFileAsync(
        'tar',
        [
          '--exclude=./node_modules',
          '--exclude=./dist',
          '--exclude=./.git',
          '--exclude=./.aistudio',
          '--exclude=./.playwright-cli',
          '--exclude=./.env',
          '--exclude=./.env.local',
          '--exclude=./.env.production',
          '--exclude=*.log',
          '-czf',
          tmpArchivePath,
          '-C',
          process.cwd(),
          '.',
        ],
        { maxBuffer: 10 * 1024 * 1024 }
      );

      const bundleBuffer = await fsPromises.readFile(tmpArchivePath);
      const expectedSha256 = crypto.createHash('sha256').update(bundleBuffer).digest('hex');
      const uploadToken = crypto.randomBytes(32).toString('hex');

      // 2. Look up Ubuntu 24.04 LTS template
      let templateUuid = (process.env.UPCLOUD_TEMPLATE_UUID || '').trim();
      if (!templateUuid) {
        const tplRes = await fetch(`${UPCLOUD_API_BASE}/storage/template`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (!tplRes.ok) {
          throw new ApiError({
            status: 502,
            code: 'UPCLOUD_TEMPLATE_LOOKUP_FAILED',
            title: 'UpCloud API Request Failed',
            detail: `UpCloud /1.3/storage/template returned HTTP ${tplRes.status}.`,
          });
        }
        const tplJson = (await tplRes.json()) as {
          storages?: { storage?: UpCloudStorageTemplate[] };
        };
        templateUuid = selectUbuntuTemplateUuid(tplJson.storages?.storage || []);
      }

      // 3. Build hardened one-shot verified bundle receiver cloud-init script
      const userData = buildUpCloudBundleCloudInit({
        uploadToken,
        expectedSha256,
        appUrl: (process.env.UPCLOUD_APP_URL || '').trim() || 'https://portal.webmailclient.ai',
        nylasClientId: '',
        nylasApiKey: '',
        nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
        jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
        portalAccessPassword: process.env.PORTAL_ACCESS_PASSWORD,
        geminiApiKey: process.env.GEMINI_API_KEY,
        hostPort: 80,
        containerPort: 8080,
      });

      // 3b. Optionally stop and remove previous webmailclient-ai server AFTER bundle & template are ready
      const replaceExisting = Boolean(req.body?.replaceExisting);
      let replaceUuid = sanitizeString(req.body?.replaceUuid, 64);
      let previousIp: string | null = null;
      if (replaceExisting || replaceUuid) {
        const listRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (listRes.ok) {
          const listJson = (await listRes.json()) as {
            servers?: { server?: Array<{ uuid?: string; title?: string; state?: string; zone?: string }> };
          };
          const servers = listJson.servers?.server || [];
          const match = replaceUuid
            ? servers.find((s) => s.uuid === replaceUuid)
            : servers.find((s) => s.title === title && s.uuid);
          if (match?.uuid) {
            replaceUuid = match.uuid;
            const dRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(replaceUuid)}`, {
              headers: { Authorization: authHeader, Accept: 'application/json' },
            });
            if (dRes.ok) {
              const details = (await dRes.json()) as UpCloudServerResponse;
              previousIp = extractPublicIpv4(details);
              if (details.server?.state && details.server.state !== 'stopped') {
                await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(replaceUuid)}/stop`, {
                  method: 'POST',
                  headers: {
                    Authorization: authHeader,
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({ stop_server: { stop_type: 'soft', timeout: '30' } }),
                });
                const stopStart = Date.now();
                while (Date.now() - stopStart < 90_000) {
                  await new Promise((r) => setTimeout(r, 3000));
                  const pollRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(replaceUuid)}`, {
                    headers: { Authorization: authHeader, Accept: 'application/json' },
                  });
                  if (pollRes.ok) {
                    const pollJson = (await pollRes.json()) as UpCloudServerResponse;
                    if (pollJson.server?.state === 'stopped') break;
                  }
                }
              }
              const delRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(replaceUuid)}?storages=1`, {
                method: 'DELETE',
                headers: { Authorization: authHeader, Accept: 'application/json' },
              });
              if (!delRes.ok && delRes.status !== 404) {
                const delErr = (await delRes.json().catch(() => ({}))) as UpCloudServerResponse;
                throw new ApiError({
                  status: 502,
                  code: delErr.error?.error_code || 'UPCLOUD_DELETE_FAILED',
                  title: 'Could Not Remove Previous UpCloud Server',
                  detail:
                    delErr.error?.error_message ||
                    `DELETE /1.3/server/${replaceUuid} returned HTTP ${delRes.status}.`,
                });
              }
              await new Promise((r) => setTimeout(r, 3000));
            }
          }
        }
      }

      // 4. Provision fresh UpCloud server
      const candidatePlans = requestedPlan === '1xCPU-2GB' ? ['1xCPU-2GB'] : [requestedPlan, '1xCPU-2GB'];
      let created: UpCloudServerResponse = {};
      let usedPlan = requestedPlan;
      let createOk = false;
      let lastStatus = 502;

      for (const planTry of candidatePlans) {
        const payload = buildUpCloudCreateServerPayload({
          zone,
          title,
          hostname,
          plan: planTry,
          templateUuid,
          sshPublicKey,
          userData,
        });
        const createRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        lastStatus = createRes.status;
        created = (await createRes.json().catch(() => ({}))) as UpCloudServerResponse;
        if (createRes.ok && created.server?.uuid) {
          usedPlan = planTry;
          createOk = true;
          break;
        }
      }

      if (!createOk || !created.server?.uuid) {
        throw new ApiError({
          status: 502,
          code: created.error?.error_code || 'UPCLOUD_PROVISION_FAILED',
          title: 'UpCloud Provisioning Failed',
          detail: created.error?.error_message || `UpCloud /1.3/server returned HTTP ${lastStatus}.`,
        });
      }

      const uuid = created.server.uuid;
      let latest = created;
      const bootStart = Date.now();
      while (latest.server?.state !== 'started' && Date.now() - bootStart < 120_000) {
        await new Promise((r) => setTimeout(r, 4000));
        const pollRes = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(uuid)}`, {
          headers: { Authorization: authHeader, Accept: 'application/json' },
        });
        if (pollRes.ok) {
          latest = (await pollRes.json()) as UpCloudServerResponse;
        }
      }

      const publicIp = extractPublicIpv4(latest);
      const isPublicIpv4 =
        typeof publicIp === 'string' &&
        /^\d{1,3}(\.\d{1,3}){3}$/.test(publicIp) &&
        !publicIp.startsWith('10.') &&
        !publicIp.startsWith('127.') &&
        !publicIp.startsWith('169.254.') &&
        !publicIp.startsWith('192.168.') &&
        !/^172\.(1[6-9]|2\d|3[01])\./.test(publicIp);

      if (!publicIp || !isPublicIpv4) {
        throw new ApiError({
          status: 502,
          code: 'UPCLOUD_INVALID_PUBLIC_IP',
          title: 'UpCloud Public IP Unavailable',
          detail: `Server ${uuid} did not report a valid public IPv4 address.`,
        });
      }

      // 5. Wait for one-shot authenticated bundle receiver on port 8880 (allowed by UpCloud default firewall)
      const directPort = 8880;
      let receiverReady = false;
      const readyStart = Date.now();
      while (Date.now() - readyStart < 240_000) {
        try {
          const r = await fetch(`http://${publicIp}:${directPort}/ready`, {
            headers: { 'X-Deploy-Token': uploadToken },
            signal: AbortSignal.timeout(4000),
          });
          if (r.ok) {
            receiverReady = true;
            break;
          }
        } catch {
          // VM still booting / installing Docker
        }
        await new Promise((r) => setTimeout(r, 4000));
      }

      if (!receiverReady) {
        throw new ApiError({
          status: 504,
          code: 'UPCLOUD_RECEIVER_TIMEOUT',
          title: 'Bootstrap Receiver Timeout',
          detail: `UpCloud server ${uuid} (${publicIp}) did not start the bootstrap receiver within 4 minutes.`,
        });
      }

      // 6. Upload SHA-256 verified bundle
      const uploadRes = await fetch(`http://${publicIp}:${directPort}/upload`, {
        method: 'POST',
        headers: {
          'X-Deploy-Token': uploadToken,
          'Content-Type': 'application/gzip',
        },
        body: bundleBuffer,
        signal: AbortSignal.timeout(60_000),
      });
      if (!uploadRes.ok) {
        const errText = await uploadRes.text().catch(() => '');
        throw new ApiError({
          status: 502,
          code: 'UPCLOUD_BUNDLE_UPLOAD_FAILED',
          title: 'Bundle Upload Failed',
          detail: `Upload to ${publicIp}:${directPort} returned HTTP ${uploadRes.status}: ${errText.slice(0, 200)}`,
        });
      }

      // 7. Wait for Docker build + production container health check
      let healthy = false;
      let healthPayload: Record<string, unknown> | null = null;
      const healthStart = Date.now();
      while (Date.now() - healthStart < 300_000) {
        await new Promise((r) => setTimeout(r, 5000));
        try {
          const hRes = await fetch(`http://${publicIp}:${directPort}/api/v1/health`, {
            signal: AbortSignal.timeout(4000),
          });
          if (hRes.ok) {
            const hJson = (await hRes.json().catch(() => ({}))) as Record<string, unknown>;
            if (hJson.status === 'healthy') {
              healthy = true;
              healthPayload = hJson;
              break;
            }
          }
        } catch {
          // Docker still building image
        }
      }

      recordAudit({
        actorEmail: authReq.authUser.email,
        action: 'UPCLOUD_BUNDLE_DEPLOYED',
        resource: `/api/v1/deploy/upcloud/${uuid}`,
        method: 'POST',
        status: healthy ? 'success' : 'denied',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.status(201).json({
        configured: true,
        deployed: true,
        healthy,
        replacedUuid: replaceUuid || null,
        previousIp,
        uuid,
        title: latest.server?.title || title,
        zone: latest.server?.zone || zone,
        plan: usedPlan,
        state: latest.server?.state || 'started',
        publicIp,
        bundleBytes: bundleBuffer.length,
        bundleSha256: expectedSha256,
        directUrl: `http://${publicIp}:${directPort}`,
        healthUrl: `http://${publicIp}:${directPort}/api/v1/health`,
        health: healthPayload,
        portalUrl: 'https://portal.webmailclient.ai',
        websiteUrl: 'https://webmailclient.ai',
        nylasCallbackUrl: 'https://portal.webmailclient.ai/api/v1/nylas/callback',
      });
    } catch (err) {
      next(err);
    } finally {
      await fsPromises.unlink(tmpArchivePath).catch(() => {});
    }
  });

  app.get('/api/v1/deploy/upcloud/inspect', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may inspect UpCloud servers.',
        });
      }
      const authHeader = buildUpCloudAuthHeader({
        token: process.env.UPCLOUD_TOKEN,
        username: process.env.UPCLOUD_USERNAME,
        password: process.env.UPCLOUD_PASSWORD,
      });

      const listRes = await fetch(`${UPCLOUD_API_BASE}/server`, {
        headers: { Authorization: authHeader, Accept: 'application/json' },
      });
      const listJson = (await listRes.json().catch(() => ({}))) as {
        servers?: { server?: Array<{ uuid?: string; title?: string; state?: string; zone?: string }> };
      };
      const servers = listJson.servers?.server || [];
      const detailed = await Promise.all(
        servers.map(async (s) => {
          if (!s.uuid) return s;
          const [dRes, fwRes] = await Promise.all([
            fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(s.uuid)}`, {
              headers: { Authorization: authHeader, Accept: 'application/json' },
            }),
            fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(s.uuid)}/firewall_rule`, {
              headers: { Authorization: authHeader, Accept: 'application/json' },
            }),
          ]);
          const dJson = (await dRes.json().catch(() => ({}))) as Record<string, unknown>;
          const fwJson = (await fwRes.json().catch(() => ({}))) as Record<string, unknown>;
          return {
            uuid: s.uuid,
            detail: dJson.server || dJson,
            firewallRules: fwJson,
          };
        })
      );

      res.json({ servers: detailed });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/deploy/upcloud/firewall', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may configure UpCloud firewall rules.',
        });
      }
      const authHeader = buildUpCloudAuthHeader({
        token: process.env.UPCLOUD_TOKEN,
        username: process.env.UPCLOUD_USERNAME,
        password: process.env.UPCLOUD_PASSWORD,
      });

      const uuid = sanitizeString(req.body?.uuid, 64);
      if (!uuid) throw new ValidationError('UpCloud server uuid is required.');

      const rules = [
        { direction: 'in', family: 'IPv4', protocol: 'tcp', destination_port_start: '80', destination_port_end: '80', action: 'accept', comment: 'HTTP ACME & Redirect' },
        { direction: 'in', family: 'IPv4', protocol: 'tcp', destination_port_start: '443', destination_port_end: '443', action: 'accept', comment: 'HTTPS TLS' },
        { direction: 'in', family: 'IPv4', protocol: 'udp', destination_port_start: '443', destination_port_end: '443', action: 'accept', comment: 'HTTP/3 QUIC' },
        { direction: 'in', family: 'IPv4', protocol: 'tcp', destination_port_start: '22', destination_port_end: '22', action: 'accept', comment: 'SSH' },
        { direction: 'in', family: 'IPv4', protocol: 'icmp', action: 'accept', comment: 'ICMP Ping' },
        { direction: 'in', action: 'accept', comment: 'Allow inbound fallback' },
      ];

      const results = [];
      for (const rule of rules) {
        const r = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(uuid)}/firewall_rule`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ firewall_rule: rule }),
        });
        results.push({ comment: rule.comment, status: r.status, body: await r.json().catch(() => ({})) });
      }

      res.json({ uuid, results });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/deploy/upcloud/restart', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      if (authReq.authUser?.role !== 'admin') {
        throw new ApiError({
          status: 403,
          code: 'FORBIDDEN',
          title: 'Admin Role Required',
          detail: 'Only workspace administrators may restart UpCloud servers.',
        });
      }
      const authHeader = buildUpCloudAuthHeader({
        token: process.env.UPCLOUD_TOKEN,
        username: process.env.UPCLOUD_USERNAME,
        password: process.env.UPCLOUD_PASSWORD,
      });

      const uuid = sanitizeString(req.body?.uuid, 64);
      if (!uuid) throw new ValidationError('UpCloud server uuid is required.');

      const r = await fetch(`${UPCLOUD_API_BASE}/server/${encodeURIComponent(uuid)}/restart`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          restart_server: {
            stop_type: 'soft',
            timeout: '30',
            timeout_action: 'destroy',
          },
        }),
      });
      const body = (await r.json().catch(() => ({}))) as UpCloudServerResponse;
      if (!r.ok) {
        throw new ApiError({
          status: 502,
          code: body.error?.error_code || 'UPCLOUD_RESTART_FAILED',
          title: 'UpCloud Server Restart Failed',
          detail: body.error?.error_message || `UpCloud restart returned HTTP ${r.status}.`,
        });
      }

      recordAudit({
        actorEmail: authReq.authUser.email,
        action: 'UPCLOUD_SERVER_RESTARTED',
        resource: `/api/v1/deploy/upcloud/${uuid}/restart`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({ uuid, restarted: true, state: body.server?.state || 'started' });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/audit-logs', requireJwt, (req: Request, res: Response) => {
    if (req.query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="webmailclient-audit-logs.csv"');
      res.send(formatAuditLogsCsv(store.auditLogs));
      return;
    }
    res.json({ data: store.auditLogs, total: store.auditLogs.length });
  });

  // =========================================================================
  // Gemini AI Suite (Server-Side Only via @google/genai)
  // =========================================================================
  const docUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_DOCUMENT_UPLOAD_BYTES,
      files: 1,
    },
  });

  app.post('/api/v1/ai/chat', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const message = sanitizeString(req.body?.message, 12000);
      if (!message) {
        throw new ValidationError('A non-empty message is required.', {
          message: 'Enter a prompt for the Gemini assistant.',
        });
      }

      const speedMode = sanitizeString(req.body?.speedMode, 24) as ChatSpeedMode;
      const rolePreset = sanitizeString(req.body?.rolePreset, 40) as ChatRolePresetId;
      const customSystemInstruction = sanitizeString(req.body?.customSystemInstruction, 4000);
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history = rawHistory
        .filter(
          (item: unknown): item is { role: 'user' | 'model'; text: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as { text?: unknown }).text === 'string' &&
            ((item as { role?: unknown }).role === 'user' || (item as { role?: unknown }).role === 'model')
        )
        .slice(-24)
        .map((item: { role: 'user' | 'model'; text: string }) => ({
          role: item.role,
          text: item.text.slice(0, 12000),
        }));

      const { model, stream } = await createGeminiChatStream({
        message,
        history,
        speedMode,
        rolePreset,
        customSystemInstruction,
      });

      const wantsStream = req.body?.stream !== false;
      if (!wantsStream) {
        let fullText = '';
        for await (const chunk of stream) {
          if (chunk.text) fullText += chunk.text;
        }
        recordAudit({
          actorEmail: authReq.authUser?.email || 'michaelts259@gmail.com',
          action: 'GEMINI_CHAT_COMPLETED',
          resource: `/api/v1/ai/chat (${model})`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        res.json({ text: fullText, model });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      res.write(`data: ${JSON.stringify({ meta: { model } })}\n\n`);

      try {
        for await (const chunk of stream) {
          if (chunk.text) {
            res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
          }
        }
        recordAudit({
          actorEmail: authReq.authUser?.email || 'michaelts259@gmail.com',
          action: 'GEMINI_CHAT_STREAMED',
          resource: `/api/v1/ai/chat (${model})`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });
        res.write(`data: ${JSON.stringify({ done: true, model })}\n\n`);
        res.end();
      } catch (streamErr) {
        const classified = classifyGeminiError(streamErr);
        res.write(`data: ${JSON.stringify({ error: classified.message, code: classified.code })}\n\n`);
        res.end();
      }
    } catch (err) {
      next(classifyGeminiError(err));
    }
  });

  app.post(
    '/api/v1/ai/analyze-doc',
    requireJwt,
    (req: Request, res: Response, next: NextFunction) => {
      docUpload.single('file')(req, res, (uploadErr: unknown) => {
        if (uploadErr) {
          const msg =
            uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE'
              ? 'Uploaded file exceeds the 25 MB limit.'
              : uploadErr instanceof Error
                ? uploadErr.message
                : 'File upload failed.';
          next(new ValidationError(msg, { file: msg }));
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const authReq = req as AuthenticatedRequest;
        const uploadedFile = req.file;
        if (!uploadedFile || !uploadedFile.buffer?.byteLength) {
          throw new ValidationError('Please upload a PDF, Word, Excel, or PowerPoint file.', {
            file: 'File is required.',
          });
        }

        const resolvedType = resolveDocumentMimeType(
          uploadedFile.originalname,
          uploadedFile.mimetype
        );
        if (!resolvedType) {
          throw new ValidationError(
            'Unsupported file format. Upload a .pdf, .docx, .xlsx, or .pptx document.',
            { file: 'Allowed formats: .pdf, .docx, .xlsx, .pptx' }
          );
        }

        const focusPrompt = sanitizeString(req.body?.focusPrompt, 1000);
        const result = await analyzeUploadedDocument({
          buffer: uploadedFile.buffer,
          fileName: sanitizeString(uploadedFile.originalname, 200) || `document${resolvedType.extension}`,
          mimeType: resolvedType.mimeType,
          focusPrompt,
        });

        recordAudit({
          actorEmail: authReq.authUser?.email || 'michaelts259@gmail.com',
          action: 'GEMINI_DOCUMENT_ANALYZED',
          resource: `${result.fileName} (${resolvedType.extension})`,
          method: 'POST',
          status: 'success',
          ip: req.ip,
          requestId: authReq.requestId,
        });

        res.json({ data: result });
      } catch (err) {
        next(classifyGeminiError(err));
      }
    }
  );

  app.post('/api/v1/ai/analyze-doc/ask', requireJwt, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const docSessionId = sanitizeString(req.body?.docSessionId, 80);
      const question = sanitizeString(req.body?.question, 4000);

      if (!docSessionId) {
        throw new ValidationError('Document session ID is required.', {
          docSessionId: 'Upload a document first.',
        });
      }
      if (!question) {
        throw new ValidationError('Question is required.', {
          question: 'Enter a question about the uploaded document.',
        });
      }

      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history = rawHistory
        .filter(
          (item: unknown): item is { role: 'user' | 'model'; text: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as { text?: unknown }).text === 'string' &&
            ((item as { role?: unknown }).role === 'user' || (item as { role?: unknown }).role === 'model')
        )
        .slice(-10);

      const answer = await askGroundedDocumentQuestion({
        docSessionId,
        question,
        history,
      });

      recordAudit({
        actorEmail: authReq.authUser?.email || 'michaelts259@gmail.com',
        action: 'GEMINI_DOCUMENT_QA',
        resource: answer.fileName,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({ data: answer });
    } catch (err) {
      next(classifyGeminiError(err));
    }
  });

  // Centralized RFC-7807 API Error Handler
  app.use('/api', (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    const problem = formatProblemDetails(err, authReq.requestId || 'req_unknown');
    if (problem.status >= 500 && !(err instanceof ApiError)) {
      console.error(`[API Error ${problem.requestId}]`, err);
    }
    res.status(problem.status).type('application/problem+json').json(problem);
  });

  return app;
}

async function startServer() {
  let getWsClientCount = () => 0;
  const app = createApiApp({ getWsClientCount: () => getWsClientCount() });

  // Mount Vite middleware in dev (initialized asynchronously so port 3000 binds immediately) or static dist in production
  if (!IS_PROD) {
    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
        },
        appType: 'spa',
      })
    );
    vitePromise.catch((err) => {
      console.error('Failed to initialize Vite middleware:', err);
    });
    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    const cachedIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf8')
      : '';
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      if (!cachedIndexHtml) {
        res.sendFile(indexHtmlPath);
        return;
      }
      const host = (req.headers['x-forwarded-host'] as string) || req.hostname || 'webmailclient.ai';
      res.type('text/html; charset=utf-8').send(injectSeoHead(cachedIndexHtml, req.path, host));
    });
  }

  // Create HTTP server & attach WebSocket Servers on the same port (3000) via a unified upgrade dispatcher
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const translateWss = new WebSocketServer({ noServer: true });
  getWsClientCount = () => wss.clients.size + translateWss.clients.size;
  const connectedPresence = new Map<WebSocket, PresenceUser>();

  server.on('upgrade', (request, socket, head) => {
    const parsedUrl = new URL(request.url || '/', 'http://localhost');
    if (parsedUrl.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
      return;
    }
    if (parsedUrl.pathname === '/ws/translate') {
      const token = parsedUrl.searchParams.get('token') || '';
      try {
        verifyWorkspaceToken(token);
      } catch {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      translateWss.handleUpgrade(request, socket, head, (ws) => {
        translateWss.emit('connection', ws, request);
      });
      return;
    }
  });

  // Gemini Live Speech-to-Speech Translation WebSocket Bridge (/ws/translate)
  translateWss.on('connection', (clientWs, req) => {
    const parsedUrl = new URL(req.url || '/ws/translate', 'http://localhost');
    const targetLanguageCode =
      validateTargetLanguageCode(parsedUrl.searchParams.get('targetLanguage')) || 'es';
    const echoTargetLanguage = parsedUrl.searchParams.get('echoTargetLanguage') === 'true';

    const sendFrame = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    let closed = false;
    const sessionPromise = connectLiveTranslatorSession({
      targetLanguageCode,
      echoTargetLanguage,
      callbacks: {
        onopen: () => {
          sendFrame({
            type: 'status',
            state: 'connected',
            model: 'gemini-3.5-live-translate-preview',
            targetLanguageCode,
            echoTargetLanguage,
          });
        },
        onmessage: (message) => {
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            sendFrame({ type: 'transcript:input', text: content.inputTranscription.text });
          }
          if (content?.outputTranscription?.text) {
            sendFrame({ type: 'transcript:output', text: content.outputTranscription.text });
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              sendFrame({ type: 'audio', audio: part.inlineData.data });
            }
          }
          if (content?.interrupted) {
            sendFrame({ type: 'interrupted' });
          }
          if (content?.turnComplete) {
            sendFrame({ type: 'turnComplete' });
          }
        },
        onerror: (err) => {
          const classified = classifyGeminiError(
            err instanceof Error ? err : new Error(String((err as { message?: unknown })?.message || 'Live translation error'))
          );
          sendFrame({ type: 'error', message: classified.message, code: classified.code });
        },
        onclose: () => {
          sendFrame({ type: 'status', state: 'closed' });
        },
      },
    }).catch((err) => {
      const classified = classifyGeminiError(err);
      sendFrame({ type: 'error', message: classified.message, code: classified.code });
      clientWs.close();
      return null;
    });

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(raw.toString()) as { audio?: string };
        if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
          void sessionPromise.then((session) => {
            if (session && !closed) {
              session.sendRealtimeInput({
                audio: { data: parsed.audio!, mimeType: 'audio/pcm;rate=16000' },
              });
            }
          });
        }
      } catch {
        // Ignore malformed client audio frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      void sessionPromise.then((session) => {
        try {
          session?.close();
        } catch {
          // ignore close errors
        }
      });
    });
  });

  function broadcast(payload: unknown) {
    const encoded = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  }

  function broadcastPresence() {
    const users = Array.from(connectedPresence.values());
    broadcast({ type: 'presence:update', users });
  }

  wss.on('connection', (ws) => {
    const guestId = `peer_${crypto.randomBytes(4).toString('hex')}`;
    connectedPresence.set(ws, {
      id: guestId,
      name: 'Workspace Member',
      email: 'michaelts259@gmail.com',
      timezone: 'UTC',
      activeRoom: 'security-ops',
    });

    // Initial full state synchronization
    ws.send(
      JSON.stringify({
        type: 'collab:init',
        chatMessages: store.chatMessages,
        sharedDocs: store.sharedDocs,
        presence: Array.from(connectedPresence.values()),
      })
    );
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'presence:identify') {
          const current = connectedPresence.get(ws);
          if (current) {
            current.name = sanitizeString(msg.name, 80) || current.name;
            current.email = sanitizeString(msg.email, 160) || current.email;
            current.timezone = sanitizeString(msg.timezone, 64) || current.timezone;
            current.activeRoom = sanitizeString(msg.activeRoom, 40) || current.activeRoom;
            broadcastPresence();
          }
          return;
        }

        if (msg.type === 'chat:send') {
          const id = sanitizeString(msg.id, 64) || `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          // Idempotent create guard
          if (store.chatMessages.some((c) => c.id === id)) return;

          const text = sanitizeString(msg.text, 2000);
          const room = sanitizeString(msg.room, 40) || 'security-ops';
          if (!text) return;

          const peer = connectedPresence.get(ws);
          const chatItem: ChatMessage = {
            id,
            room,
            senderName: sanitizeString(msg.senderName, 80) || peer?.name || 'Workspace Member',
            senderEmail: sanitizeString(msg.senderEmail, 160) || peer?.email || 'michaelts259@gmail.com',
            text,
            encrypted: msg.encrypted !== false,
            timestamp: new Date().toISOString(),
          };
          store.chatMessages.push(chatItem);
          if (store.chatMessages.length > 200) store.chatMessages.shift();

          broadcast({ type: 'chat:created', message: chatItem });
          return;
        }

        if (msg.type === 'doc:update') {
          const docId = sanitizeString(msg.docId, 64) || 'doc-1';
          const content = sanitizeString(msg.content, 20000);
          const target = store.sharedDocs.find((d) => d.id === docId);
          if (!target) return;

          const peer = connectedPresence.get(ws);
          target.content = content;
          target.updatedBy = sanitizeString(msg.updatedBy, 80) || peer?.name || 'Workspace Member';
          target.updatedAt = new Date().toISOString();
          target.version += 1;

          broadcast({ type: 'doc:updated', document: target });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      connectedPresence.delete(ws);
      broadcastPresence();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`webmailclient.ai running on http://0.0.0.0:${PORT}`);
  });

  // Graceful shutdown for Cloud Run SIGTERM / SIGINT
  const shutdown = () => {
    wss.close();
    translateWss.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
