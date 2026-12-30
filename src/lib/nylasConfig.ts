import crypto from 'node:crypto';
import { getNylasCallbackUrl, resolveNylasApiBase } from './nylas.ts';

export const NYLAS_CONFIG_COOKIE_NAME = 'wmc_nylas_cfg';
export const NYLAS_CONFIG_HEADER_NAME = 'x-nylas-config-token';

export interface NylasRuntimeCredentials {
  clientId: string;
  apiKey: string;
  apiBase: string;
  updatedAt: string;
}

export interface EffectiveNylasConfig {
  clientId: string;
  apiKey: string;
  apiBase: string;
  callbackUrl: string;
  configured: boolean;
  requiresInAppKey: boolean;
  source: 'in-app' | 'env' | 'none';
  apiKeyPreview: string | null;
  clientIdPreview: string | null;
}

const PLACEHOLDER_RE = /^MY_NYLAS_[A-Z0-9_]+$/i;

function deriveSealingKey(secret: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(`${secret}:webmailclient:nylas-runtime-config`, 'utf8')
    .digest();
}

export function maskSecretValue(value: string, prefixLen = 6, suffixLen = 4): string | null {
  const trimmed = (value || '').trim();
  if (!trimmed) return null;
  if (trimmed.length <= prefixLen + suffixLen + 2) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, prefixLen)}••••••${trimmed.slice(-suffixLen)}`;
}

export function validateNylasCredentialsInput(raw: Record<string, unknown>): {
  value?: NylasRuntimeCredentials;
  fieldErrors?: Record<string, string>;
} {
  const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const clientId = typeof raw.clientId === 'string' ? raw.clientId.trim() : '';
  const apiBase = resolveNylasApiBase(
    typeof raw.apiUri === 'string'
      ? raw.apiUri
      : typeof raw.apiBase === 'string'
        ? raw.apiBase
        : undefined
  );

  const fieldErrors: Record<string, string> = {};
  if (!apiKey || PLACEHOLDER_RE.test(apiKey) || apiKey.length < 16 || apiKey.length > 256 || /\s/.test(apiKey)) {
    fieldErrors.apiKey = 'Enter a valid Nylas v3 API Key (for example, nyk_v0_...).';
  }
  if (
    !clientId ||
    PLACEHOLDER_RE.test(clientId) ||
    clientId.length < 8 ||
    clientId.length > 128 ||
    !/^[a-zA-Z0-9._-]+$/.test(clientId)
  ) {
    fieldErrors.clientId = 'Enter a valid Nylas Application Client ID.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { fieldErrors };
  }

  return {
    value: {
      clientId,
      apiKey,
      apiBase,
      updatedAt: new Date().toISOString(),
    },
  };
}

/**
 * Encrypts runtime Nylas credentials with AES-256-GCM so stateless hosts (such as Vercel)
 * and OAuth callback redirects can recover the user's in-app key securely via HttpOnly cookie
 * or request header without persisting plaintext in browser storage.
 */
export function sealNylasRuntimeConfig(
  creds: NylasRuntimeCredentials,
  secret: string
): string {
  const key = deriveSealingKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify({
    c: creds.clientId,
    k: creds.apiKey,
    b: resolveNylasApiBase(creds.apiBase),
    u: creds.updatedAt,
  });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function unsealNylasRuntimeConfig(
  token: string | undefined | null,
  secret: string
): NylasRuntimeCredentials | null {
  const trimmed = (token || '').trim();
  if (!trimmed) return null;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;

  try {
    const [ivB64, tagB64, ctB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(ctB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;

    const key = deriveSealingKey(secret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decoded) as { c?: string; k?: string; b?: string; u?: string };
    if (!parsed.c || !parsed.k) return null;

    return {
      clientId: parsed.c,
      apiKey: parsed.k,
      apiBase: resolveNylasApiBase(parsed.b),
      updatedAt: parsed.u || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(eqIdx + 1).trim());
    }
  }
  return undefined;
}

export function buildNylasConfigCookieHeader(
  sealedToken: string | null,
  isProd: boolean
): string {
  const baseFlags = ['Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (isProd) baseFlags.push('Secure');
  if (!sealedToken) {
    return `${NYLAS_CONFIG_COOKIE_NAME}=; Max-Age=0; ${baseFlags.join('; ')}`;
  }
  // 30-day rolling HttpOnly encrypted session cookie
  return `${NYLAS_CONFIG_COOKIE_NAME}=${encodeURIComponent(sealedToken)}; Max-Age=${30 * 24 * 60 * 60}; ${baseFlags.join('; ')}`;
}

/**
 * Resolves the active Nylas configuration.
 * Defaults to in-app key entry mode (ignoring stale server env vars unless
 * NYLAS_USE_ENV_CREDENTIALS="true" is explicitly set and the key has not been reset).
 */
export function resolveEffectiveNylasConfig(params: {
  runtimeCredentials: NylasRuntimeCredentials | null;
  sealedToken?: string | null;
  sealingSecret: string;
  keyReset?: boolean;
  env?: Record<string, string | undefined>;
  fallbackPort?: number;
  requestOrigin?: string;
}): EffectiveNylasConfig {
  const env = params.env || process.env;
  const vercelUrl = (env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL || '').trim();
  const effectiveAppUrl =
    (env.APP_URL || '').trim() ||
    (params.requestOrigin ? params.requestOrigin.trim() : '') ||
    (vercelUrl ? `https://${vercelUrl}` : undefined);
  const callbackUrl = getNylasCallbackUrl(effectiveAppUrl, params.fallbackPort ?? 3000);

  // 1. In-app sealed request token / cookie takes highest priority (works on stateless Vercel)
  const unsealed = unsealNylasRuntimeConfig(params.sealedToken, params.sealingSecret);
  if (unsealed) {
    return {
      clientId: unsealed.clientId,
      apiKey: unsealed.apiKey,
      apiBase: unsealed.apiBase,
      callbackUrl,
      configured: true,
      requiresInAppKey: false,
      source: 'in-app',
      apiKeyPreview: maskSecretValue(unsealed.apiKey),
      clientIdPreview: maskSecretValue(unsealed.clientId, 6, 4),
    };
  }

  // 2. Server in-memory runtime config set via POST /api/v1/nylas/config
  if (params.runtimeCredentials && !params.keyReset) {
    return {
      clientId: params.runtimeCredentials.clientId,
      apiKey: params.runtimeCredentials.apiKey,
      apiBase: resolveNylasApiBase(params.runtimeCredentials.apiBase),
      callbackUrl,
      configured: true,
      requiresInAppKey: false,
      source: 'in-app',
      apiKeyPreview: maskSecretValue(params.runtimeCredentials.apiKey),
      clientIdPreview: maskSecretValue(params.runtimeCredentials.clientId, 6, 4),
    };
  }

  // 3. Explicit opt-in server env fallback ONLY when NYLAS_USE_ENV_CREDENTIALS="true" and not reset
  const allowEnvFallback = (env.NYLAS_USE_ENV_CREDENTIALS || '').trim().toLowerCase() === 'true';
  if (allowEnvFallback && !params.keyReset) {
    const clientId = (env.NYLAS_CLIENT_ID || '').trim();
    const apiKey = (env.NYLAS_API_KEY || '').trim();
    const apiBase = resolveNylasApiBase(env.NYLAS_API_URI);
    const configured = Boolean(
      clientId &&
        apiKey &&
        !PLACEHOLDER_RE.test(clientId) &&
        !PLACEHOLDER_RE.test(apiKey)
    );
    if (configured) {
      return {
        clientId,
        apiKey,
        apiBase,
        callbackUrl,
        configured: true,
        requiresInAppKey: false,
        source: 'env',
        apiKeyPreview: maskSecretValue(apiKey),
        clientIdPreview: maskSecretValue(clientId, 6, 4),
      };
    }
  }

  // 4. Default reset state: request Nylas API Key & Client ID directly in the app
  return {
    clientId: '',
    apiKey: '',
    apiBase: resolveNylasApiBase(env.NYLAS_API_URI),
    callbackUrl,
    configured: false,
    requiresInAppKey: true,
    source: 'none',
    apiKeyPreview: null,
    clientIdPreview: null,
  };
}
