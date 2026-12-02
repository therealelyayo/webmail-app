export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'webmailclient.ai Enterprise REST API',
    version: '1.0.0',
    description:
      'RESTful API for encrypted messaging, smart folder automation, calendar synchronization, task management, custom domains, and audit compliance reporting. Protected with HS256 Bearer JWT authentication and RFC-7807 error responses.',
    contact: {
      name: 'webmailclient.ai Platform Engineering',
      url: 'https://webmailclient.ai',
    },
  },
  servers: [{ url: '/api/v1', description: 'Primary API v1 Gateway' }],
  components: {
    securitySchemes: {
      BearerJwt: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Obtain a signed HS256 JWT from POST /api/v1/auth/token and send via Authorization: Bearer <token>.',
      },
    },
    schemas: {
      ProblemDetails: {
        type: 'object',
        required: ['type', 'title', 'status', 'detail', 'code', 'requestId', 'timestamp'],
        properties: {
          type: { type: 'string', format: 'uri' },
          title: { type: 'string' },
          status: { type: 'integer' },
          detail: { type: 'string' },
          code: { type: 'string' },
          requestId: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          fields: { type: 'object', additionalProperties: { type: 'string' } },
        },
      },
      EmailMessage: {
        type: 'object',
        required: ['id', 'senderEmail', 'recipientEmail', 'subject', 'folder', 'smartFolder', 'isEncrypted', 'createdAt'],
        properties: {
          id: { type: 'string' },
          senderName: { type: 'string' },
          senderEmail: { type: 'string', format: 'email' },
          recipientEmail: { type: 'string', format: 'email' },
          subject: { type: 'string', maxLength: 240 },
          body: { type: 'string' },
          encryptedPayload: { type: 'string', description: 'Base64 AES-256-GCM ciphertext' },
          iv: { type: 'string', description: 'Base64 96-bit initialization vector' },
          keyFingerprint: { type: 'string' },
          folder: { type: 'string', enum: ['inbox', 'sent', 'drafts', 'archive', 'snoozed'] },
          smartFolder: { type: 'string', enum: ['priority', 'encrypted', 'team', 'updates', 'general'] },
          isEncrypted: { type: 'boolean' },
          isRead: { type: 'boolean' },
          isStarred: { type: 'boolean' },
          priority: { type: 'string', enum: ['high', 'normal', 'low'] },
          domain: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      CreateMessageRequest: {
        type: 'object',
        required: ['recipientEmail', 'subject', 'body'],
        properties: {
          recipientEmail: { type: 'string', format: 'email' },
          subject: { type: 'string', minLength: 1, maxLength: 240 },
          body: { type: 'string', minLength: 1, maxLength: 12000 },
          isEncrypted: { type: 'boolean', default: true },
          encryptedPayload: { type: 'string' },
          iv: { type: 'string' },
          keyFingerprint: { type: 'string' },
          folder: { type: 'string', enum: ['sent', 'drafts', 'inbox'], default: 'sent' },
        },
      },
      SmartFolderRule: {
        type: 'object',
        required: ['id', 'name', 'matchField', 'matchMode', 'matchValue', 'targetFolder', 'enabled', 'createdAt'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string', maxLength: 64 },
          matchField: { type: 'string', enum: ['keyword', 'sender', 'subject', 'domain', 'encryption'] },
          matchMode: { type: 'string', enum: ['contains', 'exact', 'wildcard'] },
          matchValue: { type: 'string', maxLength: 120 },
          targetFolder: { type: 'string', enum: ['inbox', 'sent', 'drafts', 'archive', 'snoozed'] },
          enabled: { type: 'boolean' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuditLogEntry: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          timestamp: { type: 'string', format: 'date-time' },
          actorEmail: { type: 'string' },
          action: { type: 'string' },
          resource: { type: 'string' },
          method: { type: 'string' },
          status: { type: 'string', enum: ['success', 'denied', 'warning'] },
          requestId: { type: 'string' },
        },
      },
    },
  },
  security: [{ BearerJwt: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness & readiness probe for Kubernetes ingress',
        security: [],
        responses: {
          '200': { description: 'Service healthy and ready to accept traffic' },
        },
      },
    },
    '/auth/token': {
      post: {
        tags: ['Authentication'],
        summary: 'Issue a scoped HS256 JWT Bearer token for API integration',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email' },
                  name: { type: 'string' },
                  scopes: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Signed JWT access token and expiration metadata' },
          '400': { description: 'Validation error', content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/ProblemDetails' } } } },
        },
      },
    },
    '/messages': {
      get: {
        tags: ['Messages'],
        summary: 'List encrypted mailbox messages with optional folder & smart-folder filters',
        parameters: [
          { name: 'folder', in: 'query', schema: { type: 'string', enum: ['inbox', 'sent', 'drafts', 'archive', 'snoozed'] } },
          { name: 'smartFolder', in: 'query', schema: { type: 'string', enum: ['priority', 'encrypted', 'team', 'updates', 'general'] } },
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Full-text query filter' },
        ],
        responses: {
          '200': { description: 'Filtered list of email messages and folder counters' },
          '401': { description: 'Missing or invalid JWT Bearer token' },
        },
      },
      post: {
        tags: ['Messages'],
        summary: 'Send or store an end-to-end encrypted email message',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateMessageRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Message created and classified into smart folder' },
          '400': { description: 'RFC-7807 validation error' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/messages/{id}': {
      patch: {
        tags: ['Messages'],
        summary: 'Update message read, star, folder, or archive state',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Updated message' },
          '404': { description: 'Message not found' },
        },
      },
      delete: {
        tags: ['Messages'],
        summary: 'Permanently delete a message',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '204': { description: 'Deleted successfully' },
          '404': { description: 'Message not found' },
        },
      },
    },
    '/smart-folders': {
      get: {
        tags: ['Smart Folders'],
        summary: 'Retrieve deterministic smart filter rules',
        responses: { '200': { description: 'Configured smart filter rules' } },
      },
      post: {
        tags: ['Smart Folders'],
        summary: 'Create an automated move-to-folder Smart Filter rule (optionally applying immediately)',
        responses: {
          '201': { description: 'Rule created and optionally applied to existing threads' },
          '400': { description: 'RFC-7807 validation error' },
        },
      },
    },
    '/smart-folders/apply': {
      post: {
        tags: ['Smart Folders'],
        summary: 'Execute one or all active Smart Filter rules to move matching mailbox threads',
        responses: { '200': { description: 'Summary of moved threads and refreshed mailbox counts' } },
      },
    },
    '/smart-folders/{id}': {
      patch: {
        tags: ['Smart Folders'],
        summary: 'Enable, pause, or edit an existing Smart Filter rule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Updated rule' },
          '404': { description: 'Rule not found' },
        },
      },
      delete: {
        tags: ['Smart Folders'],
        summary: 'Delete a Smart Filter rule',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '204': { description: 'Rule removed' },
          '404': { description: 'Rule not found' },
        },
      },
    },
    '/calendar/events': {
      get: {
        tags: ['Calendar'],
        summary: 'List synced encrypted calendar events across team time zones',
        responses: { '200': { description: 'Calendar events list' } },
      },
      post: {
        tags: ['Calendar'],
        summary: 'Create a calendar event (optionally linked to an email thread)',
        responses: { '201': { description: 'Calendar event created' } },
      },
    },
    '/tasks': {
      get: {
        tags: ['Tasks'],
        summary: 'List team tasks synchronized with inbox threads',
        responses: { '200': { description: 'Tasks list' } },
      },
      post: {
        tags: ['Tasks'],
        summary: 'Create a new workspace task',
        responses: { '201': { description: 'Task created' } },
      },
    },
    '/tasks/{id}': {
      patch: {
        tags: ['Tasks'],
        summary: 'Transition task status or priority',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Task updated' } },
      },
    },
    '/domains': {
      get: {
        tags: ['Custom Domains'],
        summary: 'List custom domains and SPF/DKIM/DMARC verification status',
        responses: { '200': { description: 'Custom domains list' } },
      },
      post: {
        tags: ['Custom Domains'],
        summary: 'Register a custom domain with E2EE policy',
        responses: { '201': { description: 'Custom domain registered' } },
      },
    },
    '/reports/compliance': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Generate automated encryption coverage, task SLA, and audit compliance report',
        responses: { '200': { description: 'Compliance summary JSON' } },
      },
    },
    '/nylas/status': {
      get: {
        tags: ['Nylas Auth & Mailboxes'],
        summary: 'Check Nylas v3 configuration status, OAuth callback URL, and connected mailboxes',
        security: [],
        responses: { '200': { description: 'Nylas configuration and connected mailboxes' } },
      },
    },
    '/nylas/auth-url': {
      get: {
        tags: ['Nylas Auth & Mailboxes'],
        summary: 'Generate a CSRF-protected Nylas v3 Hosted OAuth authorization URL for popup login & mailbox linking',
        security: [],
        parameters: [
          { name: 'provider', in: 'query', schema: { type: 'string', enum: ['auto', 'google', 'microsoft', 'imap', 'icloud', 'yahoo'] } },
          { name: 'loginHint', in: 'query', schema: { type: 'string', format: 'email' } },
        ],
        responses: {
          '200': { description: 'Hosted OAuth authorization URL and state token' },
          '503': { description: 'NYLAS_CLIENT_ID or NYLAS_API_KEY not configured on server' },
        },
      },
    },
    '/nylas/callback': {
      get: {
        tags: ['Nylas Auth & Mailboxes'],
        summary: 'Nylas v3 OAuth redirect callback exchanging authorization code for a permanent Grant ID',
        security: [],
        responses: { '200': { description: 'Popup completion script posting connected mailbox & JWT to opener' } },
      },
    },
    '/nylas/mailboxes/{grantId}/sync': {
      post: {
        tags: ['Nylas Auth & Mailboxes'],
        summary: 'Synchronize live messages from a connected Nylas grant and evaluate active Smart Filters',
        parameters: [{ name: 'grantId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '200': { description: 'Synced messages and updated mailbox folder counts' },
          '404': { description: 'Connected mailbox grant not found' },
        },
      },
    },
    '/nylas/mailboxes/{grantId}': {
      delete: {
        tags: ['Nylas Auth & Mailboxes'],
        summary: 'Disconnect a Nylas mailbox from the workspace',
        parameters: [{ name: 'grantId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          '204': { description: 'Mailbox disconnected' },
          '404': { description: 'Mailbox grant not found' },
        },
      },
    },
    '/audit-logs': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Retrieve immutable activity audit logs (JSON or CSV via ?format=csv)',
        parameters: [
          { name: 'format', in: 'query', schema: { type: 'string', enum: ['json', 'csv'] } },
        ],
        responses: { '200': { description: 'Audit logs stream' } },
      },
    },
  },
};
