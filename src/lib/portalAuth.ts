import crypto from 'node:crypto';

export const PORTAL_SESSION_AUDIENCE = 'portal.webmailclient.ai';
export const PORTAL_PASSWORD_MIN_LENGTH = 8;
export const PORTAL_PASSWORD_MAX_LENGTH = 128;

export interface PortalPasswordPolicyResult {
  valid: boolean;
  reason?: string;
}

export interface PortalSessionClaims {
  aud: string;
  iat: number;
  exp: number;
  method: 'env' | 'claimed';
}

export interface PortalSessionVerification {
  valid: boolean;
  claims?: PortalSessionClaims;
}

/**
 * Validates that a portal password meets length and character requirements.
 */
export function validatePortalPasswordPolicy(password: string): PortalPasswordPolicyResult {
  if (typeof password !== 'string' || password.length === 0) {
    return { valid: false, reason: 'Enter a portal password.' };
  }
  if (password.length < PORTAL_PASSWORD_MIN_LENGTH) {
    return {
      valid: false,
      reason: `Portal password must be at least ${PORTAL_PASSWORD_MIN_LENGTH} characters long.`,
    };
  }
  if (password.length > PORTAL_PASSWORD_MAX_LENGTH) {
    return {
      valid: false,
      reason: `Portal password must be ${PORTAL_PASSWORD_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true };
}

/**
 * Hashes a user-chosen portal password with a per-password 16-byte salt via scrypt.
 */
export function hashPortalPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifies a candidate password against a stored scrypt hash using constant-time comparison.
 */
export function verifyPortalPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || expectedHex.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Constant-time verification against a server-side environment passcode.
 * Compares SHA-256 digests so password length cannot leak via timing.
 */
export function verifyEnvPasscodeTimingSafe(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Signs a short-lived HMAC-SHA256 portal unlock token held in memory by the SPA.
 */
export function signPortalSessionToken(
  secret: string,
  options?: { ttlSeconds?: number; method?: 'env' | 'claimed' }
): { token: string; expiresAt: string; issuedAt: string } {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = options?.ttlSeconds && options.ttlSeconds > 60 ? options.ttlSeconds : 12 * 60 * 60;
  const claims: PortalSessionClaims = {
    aud: PORTAL_SESSION_AUDIENCE,
    iat: nowSec,
    exp: nowSec + ttl,
    method: options?.method ?? 'claimed',
  };
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    token: `${payload}.${sig}`,
    issuedAt: new Date(nowSec * 1000).toISOString(),
    expiresAt: new Date(claims.exp * 1000).toISOString(),
  };
}

/**
 * Verifies an HMAC-SHA256 portal unlock token and checks expiration and audience.
 */
export function verifyPortalSessionToken(
  token: string | undefined | null,
  secret: string
): PortalSessionVerification {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };

  try {
    const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest();
    const providedSig = Buffer.from(sig, 'base64url');
    if (expectedSig.length !== providedSig.length) return { valid: false };
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return { valid: false };

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as PortalSessionClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.aud !== PORTAL_SESSION_AUDIENCE || typeof claims.exp !== 'number' || claims.exp <= nowSec) {
      return { valid: false };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false };
  }
}

/**
 * In-memory per-IP rate limiter for portal unlock attempts.
 */
export function createPortalRateLimiter(options?: { maxAttempts?: number; windowMs?: number }) {
  const maxAttempts = options?.maxAttempts ?? 10;
  const windowMs = options?.windowMs ?? 5 * 60 * 1000;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
      const entry = buckets.get(key);
      if (!entry || now >= entry.resetAt) {
        return { allowed: true, retryAfterSec: 0 };
      }
      if (entry.count >= maxAttempts) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
      }
      return { allowed: true, retryAfterSec: 0 };
    },
    recordFailure(key: string, now = Date.now()): void {
      const entry = buckets.get(key);
      if (!entry || now >= entry.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return;
      }
      entry.count += 1;
    },
    reset(key: string): void {
      buckets.delete(key);
    },
  };
}
