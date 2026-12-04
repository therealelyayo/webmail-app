import { hasHtmlMarkup, sanitizeEmailHtml } from './htmlSanitizer.ts';
import { classifyMessage } from './smartFolders.ts';
import type { EmailMessage, MailFolder, NylasAgentAccount, NylasFolder, NylasProvider } from '../types/workspace.ts';

export const ALLOWED_NYLAS_API_BASES = [
  'https://api.us.nylas.com',
  'https://api.eu.nylas.com',
] as const;

export const ALLOWED_NYLAS_PROVIDERS: readonly NylasProvider[] = [
  'auto',
  'google',
  'microsoft',
  'imap',
  'icloud',
  'yahoo',
] as const;

/**
 * Resolves and validates the Nylas v3 API base URL against a strict host allowlist (SSRF protection).
 */
export function resolveNylasApiBase(rawUri?: string): string {
  const cleaned = (rawUri || '').trim().replace(/\/+$/, '');
  if (!cleaned) return ALLOWED_NYLAS_API_BASES[0];

  try {
    const parsed = new URL(cleaned);
    const normalized = `${parsed.protocol}//${parsed.host}`;
    if ((ALLOWED_NYLAS_API_BASES as readonly string[]).includes(normalized)) {
      return normalized;
    }
  } catch {
    // Fall through to safe default
  }
  return ALLOWED_NYLAS_API_BASES[0];
}

/**
 * Builds the canonical Nylas Hosted OAuth callback URL using APP_URL.
 */
export function getNylasCallbackUrl(appUrl?: string, fallbackPort = 3000): string {
  const cleaned = (appUrl || '').trim().replace(/\/+$/, '');
  if (cleaned && cleaned !== 'MY_APP_URL') {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.origin}/api/v1/nylas/callback`;
      }
    } catch {
      // fall back to localhost
    }
  }
  return `http://localhost:${fallbackPort}/api/v1/nylas/callback`;
}

/**
 * Constructs the Nylas v3 Hosted OAuth authorization URL (GET /v3/connect/auth).
 */
export function buildNylasAuthUrl(params: {
  apiBase: string;
  clientId: string;
  redirectUri: string;
  state: string;
  provider?: NylasProvider;
  loginHint?: string;
}): string {
  const base = resolveNylasApiBase(params.apiBase);
  const query = new URLSearchParams({
    client_id: params.clientId.trim(),
    redirect_uri: params.redirectUri,
    response_type: 'code',
    access_type: 'offline',
    state: params.state,
  });

  if (params.provider && params.provider !== 'auto' && ALLOWED_NYLAS_PROVIDERS.includes(params.provider)) {
    query.set('provider', params.provider);
  }
  const hint = params.loginHint?.trim();
  if (hint && hint.includes('@') && hint.length <= 254) {
    query.set('login_hint', hint);
  }

  return `${base}/v3/connect/auth?${query.toString()}`;
}

/**
 * Extracts and validates an optional email variable from query parameters
 * (supports ?email=, ?login_hint=, and ?loginHint=).
 */
export function extractEmailFromQuery(query: {
  email?: unknown;
  login_hint?: unknown;
  loginHint?: unknown;
}): string | undefined {
  const candidates = [query.email, query.login_hint, query.loginHint];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, 254);
    if (trimmed && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return undefined;
}

/**
 * Builds a reusable direct-connect URL (/api/v1/nylas/connect) that accepts email as a URL variable.
 */
export function buildDirectMailboxConnectUrl(params: {
  origin: string;
  email?: string;
  provider?: NylasProvider;
  usePlaceholderWhenEmpty?: boolean;
}): string {
  const cleanOrigin = params.origin.trim().replace(/\/+$/, '');
  const email = params.email?.trim();
  const provider =
    params.provider && params.provider !== 'auto' && ALLOWED_NYLAS_PROVIDERS.includes(params.provider)
      ? params.provider
      : undefined;

  if (email) {
    const qs = new URLSearchParams();
    qs.set('email', email);
    if (provider) qs.set('provider', provider);
    return `${cleanOrigin}/api/v1/nylas/connect?${qs.toString()}`;
  }

  if (params.usePlaceholderWhenEmpty) {
    const providerSuffix = provider ? `&provider=${encodeURIComponent(provider)}` : '';
    return `${cleanOrigin}/api/v1/nylas/connect?email={{email}}${providerSuffix}`;
  }

  return provider
    ? `${cleanOrigin}/api/v1/nylas/connect?provider=${encodeURIComponent(provider)}`
    : `${cleanOrigin}/api/v1/nylas/connect`;
}

/**
 * Builds a password-free Add Mailbox URL (/add-mailbox) that accepts email and provider variables
 * and redirects straight to the Nylas Hosted OAuth grant page.
 */
export function buildPortalAddMailboxUrl(params: {
  origin: string;
  email?: string;
  provider?: NylasProvider;
  usePlaceholderWhenEmpty?: boolean;
}): string {
  const cleanOrigin = params.origin.trim().replace(/\/+$/, '');
  const email = params.email?.trim();
  const provider =
    params.provider && params.provider !== 'auto' && ALLOWED_NYLAS_PROVIDERS.includes(params.provider)
      ? params.provider
      : undefined;

  if (email) {
    const qs = new URLSearchParams({ email });
    if (provider) qs.set('provider', provider);
    return `${cleanOrigin}/add-mailbox?${qs.toString()}`;
  }

  if (params.usePlaceholderWhenEmpty) {
    const providerSuffix = provider ? `&provider=${encodeURIComponent(provider)}` : '';
    return `${cleanOrigin}/add-mailbox?email={{email}}${providerSuffix}`;
  }

  return provider
    ? `${cleanOrigin}/add-mailbox?provider=${encodeURIComponent(provider)}`
    : `${cleanOrigin}/add-mailbox`;
}

/**
 * Parses URL query parameters (e.g. ?addMailbox=1&email=alice@company.com&provider=google)
 * to pre-fill and optionally auto-open the Add Mailbox modal.
 */
export function parseMailboxConnectQueryParams(search: string): {
  openModal: boolean;
  email?: string;
  provider?: NylasProvider;
} {
  const qs = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const email = extractEmailFromQuery({
    email: qs.get('email') ?? undefined,
    login_hint: qs.get('login_hint') ?? undefined,
    loginHint: qs.get('loginHint') ?? undefined,
  });

  const rawProvider = (qs.get('provider') || '').trim().toLowerCase();
  const provider = (ALLOWED_NYLAS_PROVIDERS as readonly string[]).includes(rawProvider)
    ? (rawProvider as NylasProvider)
    : undefined;

  const isTruthyFlag = (val: string | null) =>
    val !== null && ['1', 'true', 'yes', 'open'].includes(val.trim().toLowerCase());

  const explicitOpen =
    isTruthyFlag(qs.get('addMailbox')) ||
    isTruthyFlag(qs.get('connectMailbox')) ||
    isTruthyFlag(qs.get('connect')) ||
    (qs.get('action') || '').trim().toLowerCase() === 'add-mailbox';

  return {
    openModal: explicitOpen || Boolean(email),
    email,
    provider,
  };
}

export interface NylasParticipant {
  name?: string;
  email?: string;
}

export interface NylasRawMessage {
  id: string;
  grant_id?: string;
  subject?: string;
  snippet?: string;
  body?: string;
  from?: NylasParticipant[];
  to?: NylasParticipant[];
  folders?: string[];
  unread?: boolean;
  starred?: boolean;
  date?: number;
}

/**
 * Safely strips HTML markup to readable plain text without executing or injecting raw HTML.
 */
export function stripHtmlToPlainText(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface NylasRawFolder {
  id: string;
  grant_id?: string;
  name?: string;
  system_folder?: boolean | string;
  total_count?: number;
  unread_count?: number;
  attributes?: string[];
}

export function mapNylasFoldersToMailFolder(folders?: string[], folderLookup?: Map<string, NylasFolder>): MailFolder {
  if (!Array.isArray(folders) || folders.length === 0) return 'inbox';
  const tokens: string[] = [];
  for (const f of folders) {
    const raw = String(f);
    tokens.push(raw.toUpperCase());
    const meta = folderLookup?.get(raw);
    if (meta) {
      if (meta.name) tokens.push(meta.name.toUpperCase());
      if (meta.systemFolder) tokens.push(meta.systemFolder.toUpperCase());
    }
  }
  if (tokens.some((t) => t.includes('TRASH') || t.includes('DELETED') || t === 'BIN' || t.includes('\\TRASH'))) {
    return 'trash';
  }
  if (tokens.some((t) => t.includes('DRAFT'))) return 'drafts';
  if (tokens.some((t) => t.includes('SENT'))) return 'sent';
  if (tokens.some((t) => t.includes('SNOOZ'))) return 'snoozed';
  if (tokens.some((t) => t.includes('ARCHIVE') || t.includes('ALL MAIL') || t === 'ALL')) {
    if (!tokens.some((t) => t.includes('INBOX'))) return 'archive';
  }
  return 'inbox';
}

/**
 * Normalizes a Nylas v3 /v3/grants/{grant_id}/folders item into a typed NylasFolder.
 */
export function normalizeNylasFolder(raw: NylasRawFolder, grantId: string): NylasFolder {
  const id = String(raw.id || '').trim();
  const name = (raw.name || id || 'Folder').trim().slice(0, 120);
  const attrStr = Array.isArray(raw.attributes) ? raw.attributes.join(' ') : '';
  const systemFolder =
    typeof raw.system_folder === 'string' && raw.system_folder.trim()
      ? raw.system_folder.trim()
      : attrStr || undefined;
  const mappedFolder = mapNylasFoldersToMailFolder([id, name, systemFolder || ''].filter(Boolean));
  return {
    id,
    grantId,
    name,
    systemFolder,
    totalCount: typeof raw.total_count === 'number' ? raw.total_count : undefined,
    unreadCount: typeof raw.unread_count === 'number' ? raw.unread_count : undefined,
    mappedFolder,
  };
}

/**
 * Finds the Nylas Trash folder ID for a grant mailbox so trashed messages can be synced to remote Trash.
 */
export function findNylasTrashFolderId(folders?: NylasFolder[]): string | null {
  if (!Array.isArray(folders) || folders.length === 0) return null;
  const match = folders.find(
    (f) =>
      f.mappedFolder === 'trash' ||
      /trash|deleted|bin/i.test(f.name) ||
      /trash|deleted|bin/i.test(f.systemFolder || '') ||
      /trash|deleted|bin/i.test(f.id)
  );
  return match?.id ?? null;
}

/**
 * Converts a Nylas v3 message object into the workspace EmailMessage format,
 * preserving sanitized HTML markup for rich HTML email viewing alongside plain text.
 */
export function normalizeNylasMessage(
  raw: NylasRawMessage,
  grantId: string,
  mailboxEmail: string,
  ownerId: string,
  folderLookup?: Map<string, NylasFolder>
): EmailMessage {
  const fromEntry = Array.isArray(raw.from) && raw.from.length > 0 ? raw.from[0] : undefined;
  const toEntry = Array.isArray(raw.to) && raw.to.length > 0 ? raw.to[0] : undefined;

  const senderEmail = (fromEntry?.email || 'unknown@nylas.synced').trim();
  const senderName = (fromEntry?.name || senderEmail.split('@')[0] || 'Sender').trim();
  const recipientEmail = (toEntry?.email || mailboxEmail).trim();
  const subject = (raw.subject || '(No Subject)').trim().slice(0, 240);
  const rawBody = raw.body || raw.snippet || '';
  const plainBody = stripHtmlToPlainText(rawBody).slice(0, 12000);
  const htmlBody = hasHtmlMarkup(rawBody) ? sanitizeEmailHtml(rawBody) : undefined;
  const cleanSnippet = raw.snippet ? stripHtmlToPlainText(raw.snippet) : '';
  const preview = (cleanSnippet || plainBody).replace(/\s+/g, ' ').trim().slice(0, 140);
  const domain = senderEmail.includes('@') ? senderEmail.split('@')[1] : 'external';
  const createdIso =
    typeof raw.date === 'number' && Number.isFinite(raw.date)
      ? new Date(raw.date * 1000).toISOString()
      : new Date().toISOString();

  const classification = classifyMessage({
    subject,
    body: plainBody,
    senderEmail,
    isEncrypted: false,
  });

  return {
    id: `nylas-${grantId.slice(0, 8)}-${raw.id}`,
    ownerId,
    senderName,
    senderEmail,
    recipientEmail,
    subject,
    preview,
    body: plainBody || preview,
    ...(htmlBody ? { htmlBody } : {}),
    encryptedPayload: '',
    iv: '',
    keyFingerprint: '',
    folder: mapNylasFoldersToMailFolder(raw.folders, folderLookup),
    smartFolder: classification.smartFolder,
    isEncrypted: false,
    isRead: raw.unread === undefined ? true : !raw.unread,
    isStarred: Boolean(raw.starred),
    priority: classification.priority,
    domain,
    grantId,
    mailboxEmail,
    nylasMessageId: raw.id,
    nylasFolders: Array.isArray(raw.folders) ? raw.folders.map((f) => String(f)) : undefined,
    createdAt: createdIso,
    updatedAt: createdIso,
  };
}

/**
 * Formats a Nylas v3 POST /v3/grants/{grant_id}/messages/send request payload.
 */
export function formatNylasSendPayload(input: {
  recipientEmail: string;
  recipientName?: string;
  fromEmail?: string;
  fromName?: string;
  cc?: Array<{ email: string; name?: string }>;
  bcc?: Array<{ email: string; name?: string }>;
  subject: string;
  body: string;
  replyToEmail?: string;
  replyToName?: string;
}) {
  const cleanHeaderText = (val?: string, maxLen = 120) =>
    (val || '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen);

  const cleanParticipants = (list?: Array<{ email: string; name?: string }>) =>
    (list || [])
      .map((p) => {
        const email = cleanHeaderText(p.email, 254);
        const name = cleanHeaderText(p.name, 120);
        return {
          email,
          ...(name ? { name } : {}),
        };
      })
      .filter((p) => p.email.includes('@') && p.email.length <= 254);

  const cc = cleanParticipants(input.cc);
  const bcc = cleanParticipants(input.bcc);
  const fromEmail = cleanHeaderText(input.fromEmail, 254);
  const fromName = cleanHeaderText(input.fromName, 120);
  const replyToEmail = cleanHeaderText(input.replyToEmail, 254);
  const replyToName = cleanHeaderText(input.replyToName, 120);

  return {
    subject: cleanHeaderText(input.subject, 240),
    body: input.body,
    ...(fromEmail && fromEmail.includes('@')
      ? { from: [{ email: fromEmail, ...(fromName ? { name: fromName } : {}) }] }
      : {}),
    to: [
      {
        email: cleanHeaderText(input.recipientEmail, 254),
        ...(input.recipientName ? { name: cleanHeaderText(input.recipientName, 120) } : {}),
      },
    ],
    ...(cc.length > 0 ? { cc } : {}),
    ...(bcc.length > 0 ? { bcc } : {}),
    ...(replyToEmail && replyToEmail.includes('@')
      ? { reply_to: [{ email: replyToEmail, ...(replyToName ? { name: replyToName } : {}) }] }
      : {}),
  };
}

export interface NylasRawGrant {
  id: string;
  provider?: string;
  grant_status?: string;
  email?: string;
  name?: string;
  settings?: {
    email?: string;
    name?: string;
  };
  scope?: string[];
  created_at?: number;
  updated_at?: number;
}

/**
 * Normalizes a Nylas v3 Grant / Agent Account response into a typed NylasAgentAccount.
 */
export function normalizeNylasGrant(raw: NylasRawGrant): NylasAgentAccount {
  const email = (raw.email || raw.settings?.email || `grant-${raw.id.slice(0, 6)}@nylas.email`).trim();
  const fallbackName = email
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const name = (raw.name || raw.settings?.name || fallbackName || 'Agent Account').trim();
  const provider = (raw.provider || 'nylas').trim().toLowerCase();
  const rawStatus = (raw.grant_status || '').trim().toLowerCase();
  const grantStatus: NylasAgentAccount['grantStatus'] =
    rawStatus === 'valid' ? 'valid' : rawStatus === 'invalid' ? 'invalid' : 'unknown';

  const toIso = (ts?: number) =>
    typeof ts === 'number' && Number.isFinite(ts) && ts > 0
      ? new Date(ts > 1e12 ? ts : ts * 1000).toISOString()
      : new Date().toISOString();

  return {
    grantId: raw.id,
    email,
    name,
    provider,
    grantStatus,
    isAgentAccount: provider === 'nylas' || provider === 'virtual-calendar',
    createdAt: toIso(raw.created_at),
    updatedAt: raw.updated_at ? toIso(raw.updated_at) : undefined,
    scopes: Array.isArray(raw.scope) ? raw.scope : undefined,
  };
}

/**
 * Validates and builds a Nylas v3 POST /v3/connect/custom payload for creating an Agent Account.
 */
export function buildNylasAgentAccountPayload(input: { email: string; name?: string }) {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    throw new Error('Provide a valid agent email address (e.g., support@yourdomain.com or agent@yourapp.nylas.email).');
  }
  const name = (input.name || '').trim().slice(0, 120);
  return {
    provider: 'nylas' as const,
    ...(name ? { name } : {}),
    settings: {
      email,
    },
  };
}

/**
 * Filters Nylas grants/agent accounts by search query (email, name, or grantId) and type filter.
 */
export function filterNylasAgentAccounts(
  accounts: NylasAgentAccount[],
  query: string,
  kind: 'all' | 'agent' | 'oauth' = 'all'
): NylasAgentAccount[] {
  const q = query.trim().toLowerCase();
  return accounts.filter((acc) => {
    if (kind === 'agent' && !acc.isAgentAccount) return false;
    if (kind === 'oauth' && acc.isAgentAccount) return false;
    if (!q) return true;
    return (
      acc.email.toLowerCase().includes(q) ||
      acc.name.toLowerCase().includes(q) ||
      acc.grantId.toLowerCase().includes(q) ||
      acc.provider.toLowerCase().includes(q)
    );
  });
}
