import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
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
  buildNylasAgentAccountPayload,
  buildNylasAuthUrl,
  formatNylasSendPayload,
  getNylasCallbackUrl,
  normalizeNylasGrant,
  normalizeNylasMessage,
  resolveNylasApiBase,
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
  buildUpCloudAuthHeader,
  buildUpCloudCloudInit,
  buildUpCloudCreateServerPayload,
  extractPublicIpv4,
  selectUbuntuTemplateUuid,
  UPCLOUD_API_BASE,
  validateUpCloudZone,
  type UpCloudServerResponse,
  type UpCloudStorageTemplate,
} from './src/lib/upcloud.ts';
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
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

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
};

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

function getNylasConfig() {
  const clientId = (process.env.NYLAS_CLIENT_ID || '').trim();
  const apiKey = (process.env.NYLAS_API_KEY || '').trim();
  const apiBase = resolveNylasApiBase(process.env.NYLAS_API_URI);
  const vercelUrl =
    (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').trim();
  const effectiveAppUrl =
    (process.env.APP_URL || '').trim() || (vercelUrl ? `https://${vercelUrl}` : undefined);
  const callbackUrl = getNylasCallbackUrl(effectiveAppUrl, PORT);
  const configured = Boolean(
    clientId &&
      apiKey &&
      clientId !== 'MY_NYLAS_CLIENT_ID' &&
      apiKey !== 'MY_NYLAS_API_KEY'
  );
  return { clientId, apiKey, apiBase, callbackUrl, configured };
}

function renderOAuthPopupHtml(payload: Record<string, unknown>, messageText: string): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
  const safeText = messageText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Nylas Authentication — webmailclient.ai</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; padding: 32px; color: #0f172a; background: #f8fafc; }
    p { font-size: 14px; color: #334155; }
  </style>
</head>
<body>
  <p>${safeText}</p>
  <script>
    (function() {
      var data = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(data, '*');
        window.close();
      } else {
        window.location.href = '/';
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
  app.use(express.json({ limit: '1mb' }));

  // Attach correlation request ID to every HTTP request
  app.use((req: Request, res: Response, next: NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    authReq.requestId = `req_${crypto.randomBytes(6).toString('hex')}`;
    res.setHeader('X-Request-Id', authReq.requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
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

  // Issue scoped HS256 JWT Bearer token
  app.post('/api/v1/auth/token', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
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
      let senderEmail = actor.email;
      let senderName = actor.name;

      if (requestedGrantId && folder !== 'drafts') {
        const mailbox = store.nylasMailboxes.find((m) => m.grantId === requestedGrantId);
        const nylasCfg = getNylasConfig();
        if (mailbox && nylasCfg.configured) {
          const sendPayload = formatNylasSendPayload({
            recipientEmail,
            subject,
            body,
            replyToEmail: mailbox.email,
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
          senderEmail = mailbox.email;
          senderName = mailbox.name || actor.name;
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
        action: deliveredViaNylas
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

  app.patch('/api/v1/messages/:id', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const msg = store.messages.find((m) => m.id === req.params.id);
      if (!msg) throw new NotFoundError('Message', req.params.id);

      if (typeof req.body?.isRead === 'boolean') msg.isRead = req.body.isRead;
      if (typeof req.body?.isStarred === 'boolean') msg.isStarred = req.body.isStarred;
      if (['inbox', 'sent', 'drafts', 'archive', 'snoozed'].includes(req.body?.folder)) {
        msg.folder = req.body.folder as MailFolder;
      }
      msg.updatedAt = new Date().toISOString();

      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'MESSAGE_UPDATED',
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

  app.delete('/api/v1/messages/:id', requireJwt, (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const idx = store.messages.findIndex((m) => m.id === req.params.id);
      if (idx === -1) throw new NotFoundError('Message', req.params.id);

      const [removed] = store.messages.splice(idx, 1);
      recordAudit({
        actorEmail: authReq.authUser!.email,
        action: 'MESSAGE_DELETED',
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
  const VALID_FOLDERS: MailFolder[] = ['inbox', 'sent', 'drafts', 'archive', 'snoozed'];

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

  // --- Nylas v3 Hosted OAuth & Mailbox Integration Endpoints ---

  app.get('/api/v1/nylas/status', (_req: Request, res: Response) => {
    const cfg = getNylasConfig();
    res.json({
      configured: cfg.configured,
      apiBase: cfg.apiBase,
      callbackUrl: cfg.callbackUrl,
      mailboxes: store.nylasMailboxes,
    });
  });

  app.get('/api/v1/nylas/auth-url', (req: Request, res: Response, next: NextFunction) => {
    try {
      const authReq = req as AuthenticatedRequest;
      const cfg = getNylasConfig();
      const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.trim().toLowerCase() : 'auto';
      const provider: NylasProvider = (ALLOWED_NYLAS_PROVIDERS as readonly string[]).includes(rawProvider)
        ? (rawProvider as NylasProvider)
        : 'auto';
      const loginHint = typeof req.query.loginHint === 'string' ? sanitizeString(req.query.loginHint, 254) : undefined;

      if (!cfg.configured) {
        res.status(200).json({
          configured: false,
          url: null,
          callbackUrl: cfg.callbackUrl,
          provider,
          detail: `Set NYLAS_CLIENT_ID and NYLAS_API_KEY in AI Studio Secrets and register ${cfg.callbackUrl} as an Authorized Redirect URI in the Nylas Dashboard.`,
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

      res.json({ configured: true, url, state, callbackUrl: cfg.callbackUrl, provider });
    } catch (err) {
      next(err);
    }
  });

  const handleNylasCallback = async (req: Request, res: Response) => {
    const authReq = req as AuthenticatedRequest;
    const cfg = getNylasConfig();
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

      const cfg = getNylasConfig();
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas Credentials Not Configured',
          detail: 'Set NYLAS_CLIENT_ID and NYLAS_API_KEY in AI Studio Secrets before syncing mailboxes.',
        });
      }

      const nylasRes = await fetch(
        `${cfg.apiBase}/v3/grants/${encodeURIComponent(grantId)}/messages?limit=25`,
        {
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            Accept: 'application/json',
          },
        }
      );

      if (!nylasRes.ok) {
        mailbox.status = 'error';
        throw new ApiError({
          status: 502,
          code: 'NYLAS_SYNC_FAILED',
          title: 'Nylas Mailbox Sync Failed',
          detail: `Nylas returned HTTP ${nylasRes.status} while fetching messages for ${mailbox.email}.`,
        });
      }

      const payload = (await nylasRes.json()) as { data?: NylasRawMessage[] };
      const rawMessages = Array.isArray(payload.data) ? payload.data : [];
      const normalized = rawMessages.map((raw) =>
        normalizeNylasMessage(raw, grantId, mailbox.email, authReq.authUser!.sub)
      );

      // Run active Smart Filter rules automatically over newly synced messages
      const filtered = applySmartFiltersToMailbox(normalized, store.smartRules);

      // Merge into workspace messages (deduplicated by message ID)
      const incomingIds = new Set(filtered.messages.map((m) => m.id));
      store.messages = [
        ...filtered.messages,
        ...store.messages.filter((m) => !incomingIds.has(m.id)),
      ];

      mailbox.status = 'connected';
      mailbox.lastSyncedAt = new Date().toISOString();
      mailbox.messageCount = normalized.length;

      recordAudit({
        actorEmail: mailbox.email,
        action: 'NYLAS_MAILBOX_SYNCED',
        resource: `/api/v1/nylas/mailboxes/${grantId}/sync`,
        method: 'POST',
        status: 'success',
        ip: req.ip,
        requestId: authReq.requestId,
      });

      res.json({
        syncedCount: normalized.length,
        movedByRules: filtered.movedCount,
        mailbox,
        messages: store.messages,
        counts: computeFolderCounts(store.messages),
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

  app.get('/api/v1/nylas/agents', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const cfg = getNylasConfig();
      if (!cfg.configured) {
        res.status(200).json({
          configured: false,
          apiBase: cfg.apiBase,
          accounts: [],
          mailboxes: store.nylasMailboxes,
          summary: {
            totalGrants: 0,
            agentAccounts: 0,
            oauthGrants: 0,
            syncedMessages: store.messages.filter((m) => m.id.startsWith('nylas-')).length,
          },
          detail: 'Set NYLAS_CLIENT_ID and NYLAS_API_KEY in AI Studio Secrets to manage Nylas Agent Accounts.',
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
        apiBase: cfg.apiBase,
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
      const cfg = getNylasConfig();
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas Credentials Not Configured',
          detail: 'Set NYLAS_CLIENT_ID and NYLAS_API_KEY in AI Studio Secrets before creating Agent Accounts.',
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

      const cfg = getNylasConfig();
      if (!cfg.configured) {
        throw new ApiError({
          status: 400,
          code: 'NYLAS_NOT_CONFIGURED',
          title: 'Nylas Credentials Not Configured',
          detail: 'Set NYLAS_CLIENT_ID and NYLAS_API_KEY in AI Studio Secrets.',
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
        nylasClientId: process.env.NYLAS_CLIENT_ID,
        nylasApiKey: process.env.NYLAS_API_KEY,
        nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
        jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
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
        nylasClientId: process.env.NYLAS_CLIENT_ID,
        nylasApiKey: process.env.NYLAS_API_KEY,
        nylasApiUri: process.env.NYLAS_API_URI || 'https://api.us.nylas.com',
        jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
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

  // Mount Vite middleware in dev or static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Create HTTP server & attach WebSocket Server on the same port (3000)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  getWsClientCount = () => wss.clients.size;
  const connectedPresence = new Map<WebSocket, PresenceUser>();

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
