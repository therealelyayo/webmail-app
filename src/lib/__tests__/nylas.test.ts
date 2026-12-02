import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNylasAuthUrl,
  formatNylasSendPayload,
  getNylasCallbackUrl,
  mapNylasFoldersToMailFolder,
  normalizeNylasMessage,
  resolveNylasApiBase,
  stripHtmlToPlainText,
} from '../nylas.ts';

test('resolveNylasApiBase allows US/EU Nylas hosts and blocks untrusted URLs', () => {
  assert.equal(resolveNylasApiBase('https://api.us.nylas.com/'), 'https://api.us.nylas.com');
  assert.equal(resolveNylasApiBase('https://api.eu.nylas.com'), 'https://api.eu.nylas.com');
  // SSRF / untrusted host falls back to safe default
  assert.equal(resolveNylasApiBase('http://169.254.169.254/latest'), 'https://api.us.nylas.com');
  assert.equal(resolveNylasApiBase('https://evil.example.com'), 'https://api.us.nylas.com');
});

test('getNylasCallbackUrl derives canonical callback from APP_URL', () => {
  assert.equal(
    getNylasCallbackUrl('https://ais-dev-example.us-east1.run.app/'),
    'https://ais-dev-example.us-east1.run.app/api/v1/nylas/callback'
  );
  assert.equal(getNylasCallbackUrl('MY_APP_URL', 3000), 'http://localhost:3000/api/v1/nylas/callback');
});

test('buildNylasAuthUrl encodes provider, login_hint, state, and offline access', () => {
  const url = buildNylasAuthUrl({
    apiBase: 'https://api.eu.nylas.com',
    clientId: 'client_123',
    redirectUri: 'https://app.example.run.app/api/v1/nylas/callback',
    state: 'csrf_token_abc',
    provider: 'google',
    loginHint: 'elena@webmailclient.ai',
  });

  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://api.eu.nylas.com');
  assert.equal(parsed.pathname, '/v3/connect/auth');
  assert.equal(parsed.searchParams.get('client_id'), 'client_123');
  assert.equal(parsed.searchParams.get('response_type'), 'code');
  assert.equal(parsed.searchParams.get('access_type'), 'offline');
  assert.equal(parsed.searchParams.get('state'), 'csrf_token_abc');
  assert.equal(parsed.searchParams.get('provider'), 'google');
  assert.equal(parsed.searchParams.get('login_hint'), 'elena@webmailclient.ai');
});

test('stripHtmlToPlainText removes scripts, styles, and tags cleanly', () => {
  const html = '<style>body{color:red}</style><script>alert(1)</script><p>Hello &amp; welcome!<br/>Line 2</p>';
  assert.equal(stripHtmlToPlainText(html), 'Hello & welcome!\nLine 2');
});

test('normalizeNylasMessage converts Nylas v3 payload into EmailMessage safely', () => {
  const msg = normalizeNylasMessage(
    {
      id: 'nyl_msg_99',
      subject: 'Urgent Security Audit Update',
      snippet: 'All checks passed.',
      body: '<div>All <b>security</b> checks passed.</div>',
      from: [{ name: 'Alice Chen', email: 'alice@partner.io' }],
      to: [{ email: 'michaelts259@gmail.com' }],
      folders: ['INBOX'],
      unread: true,
      starred: true,
      date: 1733140000,
    },
    'grant-1234567890',
    'michaelts259@gmail.com',
    'usr_1'
  );

  assert.equal(msg.id, 'nylas-grant-12-nyl_msg_99');
  assert.equal(msg.senderName, 'Alice Chen');
  assert.equal(msg.senderEmail, 'alice@partner.io');
  assert.equal(msg.folder, 'inbox');
  assert.equal(msg.isRead, false);
  assert.equal(msg.isStarred, true);
  assert.equal(msg.smartFolder, 'priority');
  assert.equal(msg.body, 'All security checks passed.');
});

test('mapNylasFoldersToMailFolder and formatNylasSendPayload handle standard mail states', () => {
  assert.equal(mapNylasFoldersToMailFolder(['SENT']), 'sent');
  assert.equal(mapNylasFoldersToMailFolder(['DRAFT']), 'drafts');
  assert.equal(mapNylasFoldersToMailFolder(['ARCHIVE']), 'archive');

  const payload = formatNylasSendPayload({
    recipientEmail: 'bob@acme-corp.io',
    subject: 'Quarterly Update',
    body: 'Attached are the metrics.',
  });
  assert.equal(payload.subject, 'Quarterly Update');
  assert.deepEqual(payload.to, [{ email: 'bob@acme-corp.io' }]);
});
