import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { UnauthorizedError } from './apiErrors.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_SECRET;
}

export interface WorkspaceJwtPayload {
  sub: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  scopes: string[];
  domain: string;
  iat?: number;
  exp?: number;
  iss?: string;
}

export function signWorkspaceToken(
  payload: Omit<WorkspaceJwtPayload, 'iat' | 'exp' | 'iss'>,
  expiresInSeconds = 3600
): string {
  return jwt.sign(payload, getSigningSecret(), {
    algorithm: 'HS256',
    expiresIn: expiresInSeconds,
    issuer: 'webmailclient.ai',
  });
}

export function verifyWorkspaceToken(token: string): WorkspaceJwtPayload {
  try {
    const decoded = jwt.verify(token, getSigningSecret(), {
      algorithms: ['HS256'],
      issuer: 'webmailclient.ai',
    });
    if (typeof decoded === 'string' || !decoded || typeof decoded.sub !== 'string') {
      throw new UnauthorizedError('Malformed JWT claims.');
    }
    return decoded as WorkspaceJwtPayload;
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError('Invalid or expired JWT Bearer token.');
  }
}

export function extractBearerToken(authorizationHeader?: string): string {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing Authorization: Bearer <token> header.');
  }
  const token = authorizationHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new UnauthorizedError('Empty Bearer token provided.');
  }
  return token;
}
