import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUpCloudAuthHeader,
  buildUpCloudCloudInit,
  buildUpCloudCreateServerPayload,
  extractPublicIpv4,
  selectUbuntuTemplateUuid,
  validateUpCloudZone,
} from '../upcloud.ts';

test('buildUpCloudAuthHeader prefers Bearer token and falls back to Basic auth', () => {
  assert.equal(
    buildUpCloudAuthHeader({ token: 'ucat_test_token_123' }),
    'Bearer ucat_test_token_123'
  );
  assert.equal(
    buildUpCloudAuthHeader({ username: 'apiuser', password: 'secret' }),
    `Basic ${Buffer.from('apiuser:secret').toString('base64')}`
  );
  assert.throws(() => buildUpCloudAuthHeader({ token: 'MY_UPCLOUD_TOKEN' }), /Missing UpCloud API credentials/);
});

test('validateUpCloudZone accepts valid UpCloud zones and rejects invalid ones', () => {
  assert.equal(validateUpCloudZone('FI-HEL1'), 'fi-hel1');
  assert.equal(validateUpCloudZone('us-nyc1'), 'us-nyc1');
  assert.throws(() => validateUpCloudZone('mars-1'), /Unsupported UpCloud zone/);
});

test('selectUbuntuTemplateUuid prefers Ubuntu Server 24.04 LTS over older templates', () => {
  const uuid = selectUbuntuTemplateUuid([
    { uuid: 'uuid-debian', title: 'Debian GNU/Linux 12 (Bookworm)' },
    { uuid: 'uuid-u22', title: 'Ubuntu Server 22.04 LTS (Jammy Jellyfish)' },
    { uuid: 'uuid-u24', title: 'Ubuntu Server 24.04 LTS (Noble Numbat)' },
  ]);
  assert.equal(uuid, 'uuid-u24');
});

test('buildUpCloudCloudInit generates hardened bash bootstrap script with swap + Caddy SSL and blocks unsafe repo URLs', () => {
  const cloudInit = buildUpCloudCloudInit({
    repoUrl: 'https://github.com/therealelyayo/webmail-app.git',
    branch: 'main',
    appUrl: 'https://portal.webmailclient.ai',
    nylasClientId: 'client_123',
    nylasApiKey: 'key_456',
    portalAccessPassword: 'secret-portal-pass',
    geminiApiKey: 'gemini-test-key',
    stripeSecretKey: 'rk_test_123456',
    stripeWebhookSecret: 'whsec_test_789',
    hostPort: 80,
    containerPort: 8080,
  });
  assert.match(cloudInit, /^#!\/bin\/bash/);
  assert.match(cloudInit, /chmod 600 \/etc\/webmailclient\/app\.env/);
  assert.match(cloudInit, /PORTAL_ACCESS_PASSWORD=secret-portal-pass/);
  assert.match(cloudInit, /GEMINI_API_KEY=gemini-test-key/);
  assert.match(cloudInit, /STRIPE_SECRET_KEY=rk_test_123456/);
  assert.match(cloudInit, /STRIPE_WEBHOOK_SECRET=whsec_test_789/);
  assert.match(cloudInit, /fallocate -l 2G \/swapfile/);
  assert.match(cloudInit, /\/etc\/webmailclient\/Caddyfile/);
  assert.match(cloudInit, /portal\.webmailclient\.ai/);
  assert.match(cloudInit, /webmailclient\.ai/);
  assert.match(cloudInit, /git clone --depth 1 --branch 'main' 'https:\/\/github\.com\/therealelyayo\/webmail-app\.git'/);
  assert.match(cloudInit, /caddy:2-alpine/);

  assert.throws(
    () =>
      buildUpCloudCloudInit({
        repoUrl: 'https://github.com/user/repo.git; rm -rf /',
      }),
    /unsafe characters/
  );
});

test('buildUpCloudCreateServerPayload builds valid v1.3 payload with metadata enabled and extracts public IPv4', () => {
  const payload = buildUpCloudCreateServerPayload({
    zone: 'fi-hel1',
    title: 'webmailclient-prod',
    hostname: 'webmailclient.example.com',
    plan: '1xCPU-2GB',
    templateUuid: '01000000-0000-4000-8000-000030260200',
    userData: '#cloud-config\npackage_update: true',
  });
  assert.equal(payload.server.metadata, 'yes');
  assert.equal(payload.server.zone, 'fi-hel1');
  assert.equal(payload.server.storage_devices.storage_device[0].size, 25);
  assert.match(payload.server.login_user.ssh_keys.ssh_key[0], /^ssh-ed25519 [A-Za-z0-9+/=]+ /);

  const ip = extractPublicIpv4({
    server: {
      uuid: 'srv-1',
      state: 'started',
      ip_addresses: {
        ip_address: [
          { access: 'utility', family: 'IPv4', address: '10.0.0.5' },
          { access: 'public', family: 'IPv4', address: '94.237.10.20' },
        ],
      },
    },
  });
  assert.equal(ip, '94.237.10.20');
});

test('buildUpCloudBundleCloudInit validates token/SHA-256 and produces hardened one-shot receiver bootstrap', async () => {
  const { buildUpCloudBundleCloudInit } = await import('../upcloud.ts');
  const script = buildUpCloudBundleCloudInit({
    uploadToken: 'a'.repeat(64),
    expectedSha256: 'b'.repeat(64),
    appUrl: 'https://portal.webmailclient.ai',
    nylasClientId: 'cid_123',
    nylasApiKey: 'key_456',
    geminiApiKey: 'gem_789',
  });
  assert.match(script, /^#!\/bin\/bash/);
  assert.match(script, /hmac\.compare_digest/);
  assert.match(script, /chmod 600 \/etc\/webmailclient\/app\.env/);
  assert.match(script, /docker build -t webmailclient:latest \/opt\/webmailclient/);
  assert.match(script, /caddy:2-alpine/);

  assert.throws(
    () =>
      buildUpCloudBundleCloudInit({
        uploadToken: 'short-invalid',
        expectedSha256: 'b'.repeat(64),
      }),
    /Invalid uploadToken/
  );
  assert.throws(
    () =>
      buildUpCloudBundleCloudInit({
        uploadToken: 'a'.repeat(64),
        expectedSha256: 'not-a-sha256',
      }),
    /Invalid expectedSha256/
  );
});
