import type {
  ApiKeyRecord,
  AuditLogEntry,
  CalendarEvent,
  ChatMessage,
  CloudStorageConnector,
  CustomDomainConfig,
  EmailMessage,
  SharedDocument,
  SmartFolderRule,
  WorkspaceTask,
} from '../types/workspace';

export const TEAM_AVATARS = {
  elena: '/src/assets/images/avatar_elena_rostova_1796224661795.jpg',
  marcus: '/src/assets/images/avatar_marcus_chen_1796224663214.jpg',
  sara: '/src/assets/images/avatar_sara_lindqvist_1796224663575.jpg',
  david: '/src/assets/images/avatar_david_okafor_1796224667423.jpg',
};

export const INITIAL_MESSAGES: EmailMessage[] = [
  {
    id: 'msg-101',
    ownerId: 'demo-user',
    senderName: 'Elena Rostova',
    senderEmail: 'elena@webmailclient.ai',
    senderAvatar: TEAM_AVATARS.elena,
    recipientEmail: 'michaelts259@gmail.com',
    subject: 'Q4 Zero-Knowledge Key Rotation & SOC2 Audit Sign-Off',
    preview: 'All EU-West and US-East HSM key shards passed verification. Please review the attached compliance matrix before 16:00 UTC.',
    body: `Hi team,

All EU-West and US-East HSM key shards passed automated verification this morning with zero drift across our PostgreSQL read replicas.

Action items before 16:00 UTC:
1. Review the attached SOC2 Type II audit bundle in Encrypted Vault.
2. Confirm DKIM selector rotation for mail.webmailclient.ai and acme-corp.io.
3. Approve the Kubernetes HorizontalPodAutoscaler ceiling increase for peak European morning traffic.

Every payload in this thread is sealed with AES-256-GCM end-to-end encryption.

Best,
Elena Rostova
Chief Security Officer`,
    htmlBody: `<div style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6;">
  <p>Hi team,</p>
  <p>All <strong>EU-West</strong> and <strong>US-East</strong> HSM key shards passed automated verification this morning with <strong>zero drift</strong> across our PostgreSQL read replicas.</p>
  <div style="margin: 14px 0; padding: 12px 16px; border-left: 3px solid #1d4ed8; background: #f8fafc; border-radius: 6px; color: #0f172a;">
    <strong style="display:block; margin-bottom:6px;">Action items before 16:00 UTC</strong>
    <ol style="margin: 0; padding-left: 18px;">
      <li>Review the attached <strong>SOC2 Type II</strong> audit bundle in Encrypted Vault.</li>
      <li>Confirm DKIM selector rotation for <code>mail.webmailclient.ai</code> and <code>acme-corp.io</code>.</li>
      <li>Approve the Kubernetes HorizontalPodAutoscaler ceiling increase for peak European morning traffic.</li>
    </ol>
  </div>
  <p>Every payload in this thread is sealed with <strong>AES-256-GCM</strong> end-to-end encryption.</p>
  <p style="margin-top: 16px;">Best,<br/><strong>Elena Rostova</strong><br/><span style="color: #64748b; font-size: 13px;">Chief Security Officer · webmailclient.ai</span></p>
</div>`,
    encryptedPayload: '9fK2mP8qR4vW7xZ1bN5cM0jH3gF6dS9aL2kP8oI5uY7tR4eW1qA3sD6fG8hJ0kL2mN4bV6cX8zQ1wE3rT5yU7iO9pA2sD4fG6hJ8kL0==',
    iv: 'mQ7xR9vN2bK4pL8z',
    keyFingerprint: 'A4F8-92C1-7B03-E64D-19A2',
    folder: 'inbox',
    smartFolder: 'priority',
    isEncrypted: true,
    isRead: false,
    isStarred: true,
    priority: 'high',
    domain: 'webmailclient.ai',
    attachments: [
      { id: 'att-1', name: 'SOC2_TypeII_Controls_Q4.pdf', sizeKb: 1420, provider: 'Vault', encrypted: true },
      { id: 'att-2', name: 'HSM_Key_Attestation.sig', sizeKb: 28, provider: 'Vault', encrypted: true },
    ],
    createdAt: '2026-12-02T14:12:00.000Z',
    updatedAt: '2026-12-02T14:12:00.000Z',
  },
  {
    id: 'msg-102',
    ownerId: 'demo-user',
    senderName: 'Marcus Chen',
    senderEmail: 'marcus@webmailclient.ai',
    senderAvatar: TEAM_AVATARS.marcus,
    recipientEmail: 'michaelts259@gmail.com',
    subject: 'Multi-Region Active-Active Failover Drill Results',
    preview: 'Completed simulated us-east1 zone outage. Traffic drained to eu-west1 in 1.8s with zero dropped WebSocket collaboration frames.',
    body: `Team,

We completed the scheduled multi-region failover drill at 09:30 UTC:

- DNS + Global Load Balancer reroute latency: 1.8s
- PostgreSQL synchronous standby promotion: 4.2s
- Active WebSocket collaboration rooms reconnected with idempotent state reconciliation: 100%
- Zero unread message loss across offline-queued mobile clients

I pushed the updated Kubernetes PodDisruptionBudget and HPA manifests into the Architecture tab for final engineering review.

— Marcus`,
    encryptedPayload: 'kL9mN3bV7cX1zQ5wE8rT2yU6iO0pA4sD8fG2hJ6kL0mN4bV8cX2zQ6wE0rT4yU8iO2pA6sD0fG4hJ8kL2mN6bV0cX4zQ8wE2rT6yU==',
    iv: 'pW3nK8vM1xR5qT9c',
    keyFingerprint: 'A4F8-92C1-7B03-E64D-19A2',
    folder: 'inbox',
    smartFolder: 'team',
    isEncrypted: true,
    isRead: false,
    isStarred: false,
    priority: 'normal',
    domain: 'webmailclient.ai',
    attachments: [
      { id: 'att-3', name: 'failover-latency-trace.json', sizeKb: 384, provider: 'Google Drive', encrypted: true },
    ],
    createdAt: '2026-12-02T11:45:00.000Z',
    updatedAt: '2026-12-02T11:45:00.000Z',
  },
  {
    id: 'msg-103',
    ownerId: 'demo-user',
    senderName: 'Sara Lindqvist',
    senderEmail: 'sara@nordicops.se',
    senderAvatar: TEAM_AVATARS.sara,
    recipientEmail: 'michaelts259@gmail.com',
    subject: 'Custom Domain Onboarding: nordicops.se DMARC Enforcement',
    preview: 'Our Stockholm and Zurich legal teams are ready to switch DMARC policy from quarantine to p=reject with mandatory E2EE.',
    body: `Hello,

Our Stockholm and Zurich legal teams have finished validating SPF and DKIM records on nordicops.se. We are ready to enable strict E2EE enforcement for all external counsel threads.

Could you confirm that our webhook integration for Salesforce case archival will continue receiving metadata-only envelopes without exposing decrypted bodies?

Kind regards,
Sara Lindqvist
Director of Operations, NordicOps`,
    encryptedPayload: 'zX4cV8bN2mK6jH0gF4dS8aL2kP6oI0uY4tR8eW2qA6sD0fG4hJ8kL2mN6bV0cX4zQ8wE2rT6yU0iO4pA8sD2fG6hJ0kL4mN8bV2cX==',
    iv: 'xR9mP2kL7vN4bW1q',
    keyFingerprint: 'D82E-40A7-5F91-C3B2-8E14',
    folder: 'inbox',
    smartFolder: 'encrypted',
    isEncrypted: true,
    isRead: true,
    isStarred: true,
    priority: 'high',
    domain: 'nordicops.se',
    createdAt: '2026-12-02T09:18:00.000Z',
    updatedAt: '2026-12-02T09:18:00.000Z',
  },
  {
    id: 'msg-104',
    ownerId: 'demo-user',
    senderName: 'David Okafor',
    senderEmail: 'david@acme-corp.io',
    senderAvatar: TEAM_AVATARS.david,
    recipientEmail: 'michaelts259@gmail.com',
    subject: 'Weekly Cloud Storage & API Webhook Throughput Digest',
    preview: 'Automated compliance report: 98.4% encryption coverage across 14,290 team messages and 0 unauthorized JWT attempts.',
    body: `Weekly Workspace Summary (Nov 25 – Dec 2):

- Total processed messages: 14,290
- End-to-end encrypted coverage: 98.4%
- Cloud storage synced via Encrypted Vault & Dropbox Business: 41.2 GB
- Third-party REST API requests authenticated via JWT: 82,410 (99.98% 2xx)
- Audit log exports verified with SHA-256 chain signatures.

No action required unless you would like to tighten rate-limit quotas on third-party webhooks.

Best,
David Okafor`,
    encryptedPayload: '',
    iv: '',
    keyFingerprint: '',
    folder: 'inbox',
    smartFolder: 'updates',
    isEncrypted: false,
    isRead: true,
    isStarred: false,
    priority: 'low',
    domain: 'acme-corp.io',
    attachments: [
      { id: 'att-4', name: 'weekly-throughput-dec02.csv', sizeKb: 96, provider: 'Dropbox', encrypted: false },
    ],
    createdAt: '2026-12-01T18:30:00.000Z',
    updatedAt: '2026-12-01T18:30:00.000Z',
  },
  {
    id: 'msg-105',
    ownerId: 'demo-user',
    senderName: 'You',
    senderEmail: 'michaelts259@gmail.com',
    recipientEmail: 'elena@webmailclient.ai',
    subject: 'Re: OpenAPI 3.1 Swagger Spec & Partner Webhook Scopes',
    preview: 'Confirmed — JWT tokens now scope strictly to mail:read, mail:write, calendar:sync, and audit:read.',
    body: `Hi Elena,

Confirmed — our Express /api/v1 gateway now enforces scoped HS256 JWT tokens with RFC-7807 structured error envelopes and immutable audit trail recording on every endpoint.

Developers can inspect and test all endpoints directly inside the API Portal or at /api/v1/openapi.json.

Best,
Michael`,
    encryptedPayload: 'aB1cD2eF3gH4iJ5kL6mN7oP8qR9sT0uV1wX2yZ3aB4cD5eF6gH7iJ8kL9mN0oP1qR2sT3uV4wX5yZ6==',
    iv: 'qW1eR2tY3uI4oP5a',
    keyFingerprint: 'A4F8-92C1-7B03-E64D-19A2',
    folder: 'sent',
    smartFolder: 'team',
    isEncrypted: true,
    isRead: true,
    isStarred: false,
    priority: 'normal',
    domain: 'webmailclient.ai',
    createdAt: '2026-12-01T15:05:00.000Z',
    updatedAt: '2026-12-01T15:05:00.000Z',
  },
];

export const INITIAL_SMART_RULES: SmartFolderRule[] = [
  {
    id: 'rule-1',
    name: 'NordicOps Legal',
    matchField: 'domain',
    matchMode: 'contains',
    matchValue: 'nordicops.se',
    targetFolder: 'inbox',
    enabled: true,
    createdAt: '2026-11-20T09:00:00.000Z',
  },
  {
    id: 'rule-2',
    name: 'SOC2 & Audits',
    matchField: 'subject',
    matchMode: 'contains',
    matchValue: 'audit',
    targetFolder: 'inbox',
    enabled: true,
    createdAt: '2026-11-22T12:00:00.000Z',
  },
];

export const INITIAL_EVENTS: CalendarEvent[] = [
  {
    id: 'evt-1',
    title: 'Zero-Knowledge Key Ceremony Review',
    startIso: '2026-12-02T16:00:00.000Z',
    endIso: '2026-12-02T16:45:00.000Z',
    timezone: 'UTC / CET / PST',
    location: 'Encrypted Room #04',
    attendees: ['elena@webmailclient.ai', 'marcus@webmailclient.ai'],
    linkedMessageId: 'msg-101',
    isEncrypted: true,
  },
  {
    id: 'evt-2',
    title: 'NordicOps Custom Domain Cutover',
    startIso: '2026-12-02T18:30:00.000Z',
    endIso: '2026-12-02T19:15:00.000Z',
    timezone: 'Europe/Stockholm',
    location: 'Bridge Link (E2EE)',
    attendees: ['sara@nordicops.se', 'david@acme-corp.io'],
    linkedMessageId: 'msg-103',
    isEncrypted: true,
  },
  {
    id: 'evt-3',
    title: 'Q1 Multi-Region K8s Scaling Architecture',
    startIso: '2026-12-03T15:00:00.000Z',
    endIso: '2026-12-03T16:00:00.000Z',
    timezone: 'America/Los_Angeles',
    location: 'Shared Architecture Doc',
    attendees: ['marcus@webmailclient.ai', 'david@acme-corp.io'],
    linkedMessageId: 'msg-102',
    isEncrypted: true,
  },
];

export const INITIAL_TASKS: WorkspaceTask[] = [
  {
    id: 'tsk-1',
    title: 'Sign off SOC2 Type II encryption evidence bundle',
    status: 'in_progress',
    priority: 'high',
    dueDate: '2026-12-02',
    assignee: 'Elena Rostova',
    linkedMessageId: 'msg-101',
    createdAt: '2026-12-02T08:00:00.000Z',
  },
  {
    id: 'tsk-2',
    title: 'Promote nordicops.se DMARC policy to p=reject',
    status: 'todo',
    priority: 'high',
    dueDate: '2026-12-03',
    assignee: 'Sara Lindqvist',
    linkedMessageId: 'msg-103',
    createdAt: '2026-12-02T09:30:00.000Z',
  },
  {
    id: 'tsk-3',
    title: 'Publish OpenAPI 3.1 SDK client for webhook consumers',
    status: 'todo',
    priority: 'medium',
    dueDate: '2026-12-05',
    assignee: 'Marcus Chen',
    createdAt: '2026-12-01T14:00:00.000Z',
  },
  {
    id: 'tsk-4',
    title: 'Verify EU-West Kubernetes HPA dry-run telemetry',
    status: 'done',
    priority: 'medium',
    dueDate: '2026-12-02',
    assignee: 'David Okafor',
    linkedMessageId: 'msg-102',
    createdAt: '2026-11-30T11:00:00.000Z',
  },
];

export const INITIAL_CHAT_MESSAGES: ChatMessage[] = [
  {
    id: 'chat-1',
    room: 'security-ops',
    senderName: 'Elena Rostova',
    senderEmail: 'elena@webmailclient.ai',
    senderAvatar: TEAM_AVATARS.elena,
    text: 'EU-West key shard verification completed cleanly. Ready for Q4 sign-off.',
    encrypted: true,
    timestamp: '2026-12-02T14:05:00.000Z',
  },
  {
    id: 'chat-2',
    room: 'security-ops',
    senderName: 'Marcus Chen',
    senderEmail: 'marcus@webmailclient.ai',
    senderAvatar: TEAM_AVATARS.marcus,
    text: 'Failover drill latency held at 1.8s. Shared draft has the updated Helm values.',
    encrypted: true,
    timestamp: '2026-12-02T14:08:00.000Z',
  },
  {
    id: 'chat-3',
    room: 'product-sync',
    senderName: 'Sara Lindqvist',
    senderEmail: 'sara@nordicops.se',
    senderAvatar: TEAM_AVATARS.sara,
    text: 'Stockholm team tested offline queue sync on mobile Safari — zero message duplication.',
    encrypted: true,
    timestamp: '2026-12-02T13:42:00.000Z',
  },
];

export const INITIAL_SHARED_DOCS: SharedDocument[] = [
  {
    id: 'doc-1',
    title: 'Q4 Security Sign-Off & Multi-Region Rollout Brief',
    content: `# Q4 Security Sign-Off & Rollout Brief

## 1. Encryption Controls
- Client-side AES-256-GCM sealing enabled for all internal & partner domains.
- Key rotation cadence verified across EU-West and US-East HSM partitions.

## 2. Custom Domain Readiness
- webmailclient.ai: SPF, DKIM, DMARC (p=reject) verified.
- nordicops.se: Ready for mandatory E2EE enforcement at 18:30 UTC.

## 3. Collaborative Notes
Edit this shared brief live with teammates across time zones. All edits broadcast synchronously via WebSockets.`,
    updatedBy: 'Marcus Chen',
    updatedAt: '2026-12-02T14:10:00.000Z',
    version: 4,
    encrypted: true,
  },
];

export const INITIAL_DOMAINS: CustomDomainConfig[] = [
  {
    id: 'dom-1',
    domain: 'webmailclient.ai',
    verified: true,
    spfStatus: 'verified',
    dkimStatus: 'verified',
    dmarcStatus: 'verified',
    e2eePolicy: 'enforce',
    addedAt: '2026-09-10T08:00:00.000Z',
  },
  {
    id: 'dom-portal',
    domain: 'portal.webmailclient.ai',
    verified: true,
    spfStatus: 'verified',
    dkimStatus: 'verified',
    dmarcStatus: 'verified',
    e2eePolicy: 'enforce',
    addedAt: '2026-12-04T02:42:00.000Z',
  },
  {
    id: 'dom-2',
    domain: 'nordicops.se',
    verified: true,
    spfStatus: 'verified',
    dkimStatus: 'verified',
    dmarcStatus: 'verified',
    e2eePolicy: 'enforce',
    addedAt: '2026-11-04T10:15:00.000Z',
  },
  {
    id: 'dom-3',
    domain: 'acme-corp.io',
    verified: true,
    spfStatus: 'verified',
    dkimStatus: 'verified',
    dmarcStatus: 'pending',
    e2eePolicy: 'optional',
    addedAt: '2026-11-28T16:40:00.000Z',
  },
];

export const INITIAL_STORAGE_CONNECTORS: CloudStorageConnector[] = [
  {
    id: 'st-1',
    name: 'Encrypted Vault',
    connected: true,
    usedGb: 18.4,
    quotaGb: 100,
    lastSynced: '2 min ago',
    zeroKnowledge: true,
  },
  {
    id: 'st-2',
    name: 'Google Drive',
    connected: true,
    usedGb: 14.2,
    quotaGb: 50,
    lastSynced: '5 min ago',
    zeroKnowledge: false,
  },
  {
    id: 'st-3',
    name: 'Dropbox',
    connected: true,
    usedGb: 8.6,
    quotaGb: 50,
    lastSynced: '14 min ago',
    zeroKnowledge: false,
  },
  {
    id: 'st-4',
    name: 'OneDrive',
    connected: false,
    usedGb: 0,
    quotaGb: 50,
    lastSynced: 'Not linked',
    zeroKnowledge: false,
  },
];

export const INITIAL_API_KEYS: ApiKeyRecord[] = [
  {
    id: 'key-1',
    name: 'CI/CD Automated Compliance Exporter',
    prefix: 'wmc_live_94f2',
    scopes: ['audit:read', 'reports:read'],
    createdAt: '2026-11-01T10:00:00.000Z',
    lastUsedAt: '2026-12-02T14:00:00.000Z',
  },
  {
    id: 'key-2',
    name: 'Calendar & CRM Webhook Sync',
    prefix: 'wmc_live_38c1',
    scopes: ['calendar:sync', 'mail:read'],
    createdAt: '2026-11-18T12:20:00.000Z',
    lastUsedAt: '2026-12-02T13:52:00.000Z',
  },
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-101',
    timestamp: '2026-12-02T14:12:04.000Z',
    actorEmail: 'elena@webmailclient.ai',
    action: 'MESSAGE_ENCRYPTED_DELIVERY',
    resource: '/api/v1/messages/msg-101',
    method: 'POST',
    status: 'success',
    ipHash: 'sha256:9f84b2c1',
    requestId: 'req_94a1f02e',
  },
  {
    id: 'aud-102',
    timestamp: '2026-12-02T13:55:19.000Z',
    actorEmail: 'marcus@webmailclient.ai',
    action: 'JWT_TOKEN_ISSUED',
    resource: '/api/v1/auth/token',
    method: 'POST',
    status: 'success',
    ipHash: 'sha256:3c72e901',
    requestId: 'req_81c2b91a',
  },
  {
    id: 'aud-103',
    timestamp: '2026-12-02T12:40:11.000Z',
    actorEmail: 'sara@nordicops.se',
    action: 'DOMAIN_DNS_VERIFIED',
    resource: '/api/v1/domains/nordicops.se',
    method: 'PATCH',
    status: 'success',
    ipHash: 'sha256:7d19a4f0',
    requestId: 'req_73e0c44b',
  },
  {
    id: 'aud-104',
    timestamp: '2026-12-02T11:02:48.000Z',
    actorEmail: 'unauthenticated',
    action: 'JWT_VERIFICATION_FAILED',
    resource: '/api/v1/audit-logs',
    method: 'GET',
    status: 'denied',
    ipHash: 'sha256:1e65c8d2',
    requestId: 'req_62f9a10d',
  },
];
