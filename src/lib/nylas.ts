import { classifyMessage } from './smartFolders.ts';
import type { EmailMessage, MailFolder, NylasProvider } from '../types/workspace.ts';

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
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function mapNylasFoldersToMailFolder(folders?: string[]): MailFolder {
  if (!Array.isArray(folders) || folders.length === 0) return 'inbox';
  const upper = folders.map((f) => String(f).toUpperCase());
  if (upper.some((f) => f.includes('DRAFT'))) return 'drafts';
  if (upper.some((f) => f.includes('SENT'))) return 'sent';
  if (upper.some((f) => f.includes('SNOOZ'))) return 'snoozed';
  if (upper.some((f) => f.includes('ARCHIVE') || f.includes('ALL'))) {
    if (!upper.some((f) => f.includes('INBOX'))) return 'archive';
  }
  return 'inbox';
}

/**
 * Converts a Nylas v3 message object into the workspace EmailMessage format.
 */
export function normalizeNylasMessage(
  raw: NylasRawMessage,
  grantId: string,
  mailboxEmail: string,
  ownerId: string
): EmailMessage {
  const fromEntry = Array.isArray(raw.from) && raw.from.length > 0 ? raw.from[0] : undefined;
  const toEntry = Array.isArray(raw.to) && raw.to.length > 0 ? raw.to[0] : undefined;

  const senderEmail = (fromEntry?.email || 'unknown@nylas.synced').trim();
  const senderName = (fromEntry?.name || senderEmail.split('@')[0] || 'Sender').trim();
  const recipientEmail = (toEntry?.email || mailboxEmail).trim();
  const subject = (raw.subject || '(No Subject)').trim().slice(0, 240);
  const plainBody = stripHtmlToPlainText(raw.body || raw.snippet || '').slice(0, 12000);
  const preview = (raw.snippet || plainBody).replace(/\s+/g, ' ').trim().slice(0, 140);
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
    encryptedPayload: '',
    iv: '',
    keyFingerprint: '',
    folder: mapNylasFoldersToMailFolder(raw.folders),
    smartFolder: classification.smartFolder,
    isEncrypted: false,
    isRead: raw.unread === undefined ? true : !raw.unread,
    isStarred: Boolean(raw.starred),
    priority: classification.priority,
    domain,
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
  subject: string;
  body: string;
  replyToEmail?: string;
}) {
  return {
    subject: input.subject.trim().slice(0, 240),
    body: input.body,
    to: [
      {
        email: input.recipientEmail.trim(),
        ...(input.recipientName ? { name: input.recipientName.trim() } : {}),
      },
    ],
    ...(input.replyToEmail
      ? { reply_to: [{ email: input.replyToEmail.trim() }] }
      : {}),
  };
}
