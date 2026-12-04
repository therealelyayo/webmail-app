import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectMailboxConnectUrl,
  buildNylasAgentAccountPayload,
  buildNylasAuthUrl,
  buildPortalAddMailboxUrl,
  extractEmailFromQuery,
  filterNylasAgentAccounts,
  findNylasTrashFolderId,
  formatNylasSendPayload,
  getNylasCallbackUrl,
  mapNylasFoldersToMailFolder,
  normalizeNylasFolder,
  normalizeNylasGrant,
  normalizeNylasMessage,
  parseMailboxConnectQueryParams,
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

test('email variable helpers build direct connect / portal deep-link URLs and parse query params safely', () => {
  assert.equal(extractEmailFromQuery({ email: '  alice@company.com ' }), 'alice@company.com');
  assert.equal(extractEmailFromQuery({ login_hint: 'bob@acme.io' }), 'bob@acme.io');
  assert.equal(extractEmailFromQuery({ email: 'not-an-email' }), undefined);

  assert.equal(
    buildDirectMailboxConnectUrl({
      origin: 'https://portal.webmailclient.ai/',
      email: 'alice@company.com',
      provider: 'google',
    }),
    'https://portal.webmailclient.ai/api/v1/nylas/connect?email=alice%40company.com&provider=google'
  );
  assert.equal(
    buildDirectMailboxConnectUrl({
      origin: 'https://portal.webmailclient.ai',
      provider: 'auto',
      usePlaceholderWhenEmpty: true,
    }),
    'https://portal.webmailclient.ai/api/v1/nylas/connect?email={{email}}'
  );

  assert.equal(
    buildPortalAddMailboxUrl({
      origin: 'https://portal.webmailclient.ai',
      email: 'alice@company.com',
      provider: 'microsoft',
    }),
    'https://portal.webmailclient.ai/add-mailbox?email=alice%40company.com&provider=microsoft'
  );

  assert.deepEqual(
    parseMailboxConnectQueryParams('?addMailbox=1&email=alice%40company.com&provider=google'),
    {
      openModal: true,
      email: 'alice@company.com',
      provider: 'google',
    }
  );
  assert.deepEqual(
    parseMailboxConnectQueryParams('?email=ops@webmailclient.ai'),
    {
      openModal: true,
      email: 'ops@webmailclient.ai',
      provider: undefined,
    }
  );
  assert.deepEqual(parseMailboxConnectQueryParams(''), {
    openModal: false,
    email: undefined,
    provider: undefined,
  });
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
      snippet: 'We don&#39;t miss Q4 &amp; SOC2 checks.',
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
  assert.equal(msg.preview, "We don't miss Q4 & SOC2 checks.");
  assert.equal(msg.body, 'All security checks passed.');
});

test('mapNylasFoldersToMailFolder and formatNylasSendPayload handle standard mail states', () => {
  assert.equal(mapNylasFoldersToMailFolder(['SENT']), 'sent');
  assert.equal(mapNylasFoldersToMailFolder(['DRAFT']), 'drafts');
  assert.equal(mapNylasFoldersToMailFolder(['ARCHIVE']), 'archive');

  const payload = formatNylasSendPayload({
    recipientEmail: 'bob@acme-corp.io',
    fromEmail: 'alias@webmailclient.ai',
    fromName: 'Ops Alias',
    cc: [{ email: 'lead@acme-corp.io', name: 'Team Lead' }],
    bcc: [
      { email: 'alice@partner.io', name: 'Alice' },
      { email: 'invalid-address' },
    ],
    subject: 'Quarterly Update',
    body: 'Attached are the metrics.',
  });
  assert.equal(payload.subject, 'Quarterly Update');
  assert.deepEqual(payload.from, [{ email: 'alias@webmailclient.ai', name: 'Ops Alias' }]);
  assert.deepEqual(payload.to, [{ email: 'bob@acme-corp.io' }]);
  assert.deepEqual(payload.cc, [{ email: 'lead@acme-corp.io', name: 'Team Lead' }]);
  assert.deepEqual(payload.bcc, [{ email: 'alice@partner.io', name: 'Alice' }]);
});

test('normalizeNylasGrant normalizes Nylas Agent Accounts and OAuth grants accurately', () => {
  const agent = normalizeNylasGrant({
    id: 'grant_agent_01',
    provider: 'nylas',
    grant_status: 'valid',
    email: 'triage@acme.nylas.email',
    name: 'Triage Agent',
    created_at: 1733270400,
  });
  assert.equal(agent.grantId, 'grant_agent_01');
  assert.equal(agent.isAgentAccount, true);
  assert.equal(agent.grantStatus, 'valid');
  assert.equal(agent.name, 'Triage Agent');

  const oauth = normalizeNylasGrant({
    id: 'grant_google_02',
    provider: 'google',
    grant_status: 'valid',
    email: 'elena@webmailclient.ai',
  });
  assert.equal(oauth.isAgentAccount, false);
  assert.equal(oauth.provider, 'google');
});

test('buildNylasAgentAccountPayload validates email and produces Nylas custom connect payload', () => {
  const payload = buildNylasAgentAccountPayload({
    email: '  Support@Acme.nylas.email ',
    name: 'Support Agent',
  });
  assert.deepEqual(payload, {
    provider: 'nylas',
    name: 'Support Agent',
    settings: { email: 'support@acme.nylas.email' },
  });
  assert.throws(() => buildNylasAgentAccountPayload({ email: 'not-an-email' }), /valid agent email/);
});

test('filterNylasAgentAccounts filters by email, name, and grant kind', () => {
  const accounts = [
    normalizeNylasGrant({ id: 'g1', provider: 'nylas', email: 'ops@app.nylas.email', name: 'Ops Bot', grant_status: 'valid' }),
    normalizeNylasGrant({ id: 'g2', provider: 'google', email: 'alice@company.com', name: 'Alice', grant_status: 'valid' }),
  ];
  assert.equal(filterNylasAgentAccounts(accounts, 'ops', 'all').length, 1);
  assert.equal(filterNylasAgentAccounts(accounts, '', 'agent').length, 1);
  assert.equal(filterNylasAgentAccounts(accounts, '', 'oauth').length, 1);
});

test('normalizeNylasFolder, findNylasTrashFolderId, and normalizeNylasMessage preserve sanitized HTML and grant folder metadata', () => {
  const inboxFolder = normalizeNylasFolder(
    { id: 'fld_inbox', name: 'INBOX', total_count: 14, unread_count: 2 },
    'grant_123'
  );
  const trashFolder = normalizeNylasFolder(
    { id: 'fld_trash', name: 'Deleted Items', system_folder: 'trash', total_count: 3, unread_count: 0 },
    'grant_123'
  );
  assert.equal(inboxFolder.mappedFolder, 'inbox');
  assert.equal(trashFolder.mappedFolder, 'trash');
  assert.equal(findNylasTrashFolderId([inboxFolder, trashFolder]), 'fld_trash');
  assert.equal(mapNylasFoldersToMailFolder(['fld_trash'], new Map([['fld_trash', trashFolder]])), 'trash');

  const msg = normalizeNylasMessage(
    {
      id: 'm_html_1',
      subject: 'Rich HTML Report',
      body: '<h2>Summary</h2><p>All <strong>checks</strong> green.</p><script>alert(1)</script>',
      from: [{ name: 'Reporter', email: 'rep@acme.io' }],
      folders: ['fld_inbox'],
      unread: true,
    },
    'grant_123',
    'ops@acme.io',
    'usr_1',
    new Map([['fld_inbox', inboxFolder]])
  );
  assert.equal(msg.grantId, 'grant_123');
  assert.equal(msg.mailboxEmail, 'ops@acme.io');
  assert.equal(msg.nylasMessageId, 'm_html_1');
  assert.ok(msg.htmlBody);
  assert.match(msg.htmlBody!, /<h2>Summary<\/h2>/);
  assert.doesNotMatch(msg.htmlBody!, /<script/i);
});
