import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBearerToken, signWorkspaceToken, verifyWorkspaceToken } from '../jwt';
import {
  formatProblemDetails,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../apiErrors';
import { formatAuditLogsCsv, generateComplianceReport } from '../reporting';

test('JWT signs and verifies workspace claims with issuer check', () => {
  const token = signWorkspaceToken({
    sub: 'uid_42',
    email: 'elena@webmailclient.ai',
    name: 'Elena Rostova',
    role: 'admin',
    scopes: ['mail:read', 'mail:write', 'audit:read'],
    domain: 'webmailclient.ai',
  });

  const decoded = verifyWorkspaceToken(token);
  assert.equal(decoded.sub, 'uid_42');
  assert.equal(decoded.email, 'elena@webmailclient.ai');
  assert.equal(decoded.role, 'admin');
  assert.equal(decoded.iss, 'webmailclient.ai');
});

test('JWT verification rejects tampered tokens', () => {
  const token = signWorkspaceToken({
    sub: 'uid_42',
    email: 'elena@webmailclient.ai',
    name: 'Elena Rostova',
    role: 'member',
    scopes: ['mail:read'],
    domain: 'webmailclient.ai',
  });

  assert.throws(() => verifyWorkspaceToken(`${token}tampered`), UnauthorizedError);
  assert.throws(() => extractBearerToken('Basic abc123'), UnauthorizedError);
  assert.equal(extractBearerToken(`Bearer ${token}`), token);
});

test('RFC-7807 error formatter encodes validation fields and obscures unknown errors', () => {
  const valErr = new ValidationError('Subject is required.', { subject: 'Must be 1-240 characters' });
  const formatted = formatProblemDetails(valErr, 'req_123');
  assert.equal(formatted.status, 400);
  assert.equal(formatted.code, 'VALIDATION_ERROR');
  assert.equal(formatted.fields?.subject, 'Must be 1-240 characters');
  assert.equal(formatted.requestId, 'req_123');

  const notFound = formatProblemDetails(new NotFoundError('Message', 'msg_999'), 'req_124');
  assert.equal(notFound.status, 404);

  const internal = formatProblemDetails(new Error('sensitive postgres password leak'), 'req_125');
  assert.equal(internal.status, 500);
  assert.ok(!internal.detail.includes('password'));
});

test('Compliance report aggregates encryption coverage and formats CSV safely', () => {
  const report = generateComplianceReport({
    messages: [
      {
        id: '1',
        ownerId: 'u1',
        senderName: 'A',
        senderEmail: 'a@webmailclient.ai',
        recipientEmail: 'b@webmailclient.ai',
        subject: 'S1',
        preview: 'P1',
        body: 'B1',
        encryptedPayload: 'x',
        iv: 'y',
        keyFingerprint: 'fp',
        folder: 'inbox',
        smartFolder: 'priority',
        isEncrypted: true,
        isRead: false,
        isStarred: false,
        priority: 'high',
        domain: 'webmailclient.ai',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
      {
        id: '2',
        ownerId: 'u1',
        senderName: 'B',
        senderEmail: 'b@partner.org',
        recipientEmail: 'a@webmailclient.ai',
        subject: 'S2',
        preview: 'P2',
        body: 'B2',
        encryptedPayload: '',
        iv: '',
        keyFingerprint: '',
        folder: 'inbox',
        smartFolder: 'general',
        isEncrypted: false,
        isRead: true,
        isStarred: false,
        priority: 'normal',
        domain: 'partner.org',
        createdAt: '2026-12-02T09:00:00.000Z',
        updatedAt: '2026-12-02T09:00:00.000Z',
      },
    ],
    tasks: [
      { id: 't1', title: 'Rotate DKIM', status: 'done', priority: 'high', dueDate: '2026-12-03', assignee: 'Elena', createdAt: '2026-12-01' },
      { id: 't2', title: 'Audit logs', status: 'todo', priority: 'medium', dueDate: '2026-12-04', assignee: 'Marcus', createdAt: '2026-12-01' },
    ],
    events: [
      { id: 'e1', title: 'Security Standup', startIso: '2026-12-02T15:00:00.000Z', endIso: '2026-12-02T15:30:00.000Z', timezone: 'UTC', location: 'Encrypted Room', attendees: ['elena@webmailclient.ai'], isEncrypted: true },
    ],
    auditLogs: [
      { id: 'l1', timestamp: '2026-12-02T10:00:00Z', actorEmail: 'elena@webmailclient.ai', action: 'MESSAGE_SENT', resource: '/api/v1/messages/1', method: 'POST', status: 'success', ipHash: '9f8e', requestId: 'req_1' },
      { id: 'l2', timestamp: '2026-12-02T10:01:00Z', actorEmail: 'unknown@ext.io', action: 'AUTH_DENIED', resource: '/api/v1/audit-logs', method: 'GET', status: 'denied', ipHash: '1a2b', requestId: 'req_2' },
    ],
    now: new Date('2026-12-02T12:00:00.000Z'),
  });

  assert.equal(report.encryptionCoveragePct, 50);
  assert.equal(report.taskCompletionPct, 50);
  assert.equal(report.unreadPriorityCount, 1);
  assert.equal(report.deniedAuditEventsCount, 1);

  const csv = formatAuditLogsCsv([
    { id: 'l1', timestamp: '2026-12-02T10:00:00Z', actorEmail: 'elena@webmailclient.ai', action: 'EXPORT,CSV', resource: '/api/v1/reports', method: 'GET', status: 'success', ipHash: '9f8e', requestId: 'req_1' },
  ]);
  assert.ok(csv.includes('"EXPORT,CSV"'));
});
