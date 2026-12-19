import crypto from 'node:crypto';
import { buildCaddyfile, PORTAL_DOMAIN, PRODUCT_WEBSITE_DOMAIN } from './domains.ts';

export const UPCLOUD_API_BASE = 'https://api.upcloud.com/1.3';

export const ALLOWED_UPCLOUD_ZONES = [
  'fi-hel1',
  'fi-hel2',
  'de-fra1',
  'nl-ams1',
  'uk-lon1',
  'es-mad1',
  'pl-waw1',
  'se-sto1',
  'dk-cph1',
  'no-svg1',
  'us-nyc1',
  'us-chi1',
  'us-sjo1',
  'sg-sin1',
  'au-syd1',
] as const;

export type UpCloudZone = (typeof ALLOWED_UPCLOUD_ZONES)[number];

export interface UpCloudAuthCredentials {
  token?: string;
  username?: string;
  password?: string;
}

export interface UpCloudStorageTemplate {
  uuid: string;
  title: string;
  type?: string;
  access?: string;
}

export interface UpCloudCloudInitOptions {
  repoUrl: string;
  branch?: string;
  appUrl?: string;
  portalDomain?: string;
  websiteDomain?: string;
  nylasClientId?: string;
  nylasApiKey?: string;
  nylasApiUri?: string;
  jwtSecret?: string;
  portalAccessPassword?: string;
  geminiApiKey?: string;
  nowPaymentsApiKey?: string;
  nowPaymentsIpnSecret?: string;
  nowPaymentsSandbox?: string;
  cryptoWalletXmr?: string;
  cryptoWalletBtc?: string;
  cryptoWalletUsdcSol?: string;
  cryptoWalletUsdcBase?: string;
  cryptoWalletEth?: string;
  stripeDemoMode?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  stripePriceStarterMonthly?: string;
  stripePriceStarterAnnual?: string;
  stripePriceProMonthly?: string;
  stripePriceProAnnual?: string;
  stripePriceEnterpriseMonthly?: string;
  stripePriceEnterpriseAnnual?: string;
  hostPort?: number;
  containerPort?: number;
}

export interface UpCloudCreateServerOptions {
  zone: string;
  title: string;
  hostname: string;
  plan: string;
  templateUuid: string;
  diskSizeGb?: number;
  sshPublicKey?: string;
  userData: string;
}

export interface UpCloudServerResponse {
  server?: {
    uuid?: string;
    state?: string;
    title?: string;
    hostname?: string;
    zone?: string;
    ip_addresses?: {
      ip_address?: Array<{
        access?: string;
        address?: string;
        family?: string;
      }>;
    };
  };
  error?: {
    error_code?: string;
    error_message?: string;
  };
}

/**
 * Generates a cryptographically valid RFC-4253 OpenSSH Ed25519 public key string
 * for UpCloud cloud-init templates when UPCLOUD_SSH_KEY is not provided.
 */
export function generateEphemeralOpenSshEd25519PublicKey(
  comment = 'upcloud-cloud-init@webmailclient.ai'
): string {
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  // Ed25519 SPKI DER is 44 bytes: 12-byte ASN.1 header + 32-byte raw public key
  const rawPub = spki.subarray(spki.length - 32);
  const keyType = Buffer.from('ssh-ed25519', 'ascii');
  const typeLen = Buffer.alloc(4);
  typeLen.writeUInt32BE(keyType.length, 0);
  const keyLen = Buffer.alloc(4);
  keyLen.writeUInt32BE(rawPub.length, 0);
  const blob = Buffer.concat([typeLen, keyType, keyLen, rawPub]);
  return `ssh-ed25519 ${blob.toString('base64')} ${comment}`;
}

/**
 * Builds the Authorization header for UpCloud REST API v1.3.
 * Prefers UpCloud API Bearer tokens (ucat_...), with fallback to Basic auth.
 */
export function buildUpCloudAuthHeader(creds: UpCloudAuthCredentials): string {
  const token = (creds.token || '').trim();
  if (token && token !== 'MY_UPCLOUD_TOKEN') {
    return `Bearer ${token}`;
  }
  const username = (creds.username || '').trim();
  const password = (creds.password || '').trim();
  if (username && password) {
    const encoded = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
    return `Basic ${encoded}`;
  }
  throw new Error(
    'Missing UpCloud API credentials. Set UPCLOUD_TOKEN (recommended) or UPCLOUD_USERNAME and UPCLOUD_PASSWORD.'
  );
}

/**
 * Validates and normalizes an UpCloud zone identifier.
 */
export function validateUpCloudZone(zone?: string): UpCloudZone {
  const normalized = (zone || 'fi-hel1').trim().toLowerCase();
  if ((ALLOWED_UPCLOUD_ZONES as readonly string[]).includes(normalized)) {
    return normalized as UpCloudZone;
  }
  throw new Error(
    `Unsupported UpCloud zone "${normalized}". Allowed zones: ${ALLOWED_UPCLOUD_ZONES.join(', ')}.`
  );
}

/**
 * Selects the newest Ubuntu LTS public template UUID from UpCloud /1.3/storage/template results.
 */
export function selectUbuntuTemplateUuid(templates: UpCloudStorageTemplate[]): string {
  const preferredPatterns = [
    /ubuntu\s+server\s+24\.04/i,
    /ubuntu.*24\.04/i,
    /ubuntu\s+server\s+22\.04/i,
    /ubuntu.*22\.04/i,
    /ubuntu/i,
  ];
  for (const pattern of preferredPatterns) {
    const match = templates.find((t) => t.uuid && pattern.test(t.title || ''));
    if (match) return match.uuid;
  }
  throw new Error('Could not find an Ubuntu public storage template in UpCloud /1.3/storage/template.');
}

function assertSafeRepoUrl(repoUrl: string): string {
  const trimmed = repoUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid repository URL: "${repoUrl}"`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Repository URL must use https://');
  }
  if (/[`$;|&<>\\\s'"]/.test(trimmed)) {
    throw new Error('Repository URL contains unsafe characters.');
  }
  return trimmed;
}

function assertSafeBranch(branch: string): string {
  const trimmed = branch.trim();
  if (!/^[a-zA-Z0-9._/-]{1,100}$/.test(trimmed)) {
    throw new Error(`Invalid git branch name: "${branch}"`);
  }
  return trimmed;
}

function sanitizeEnvValue(value?: string): string {
  return (value || '').replace(/[\r\n]/g, '').trim();
}

/**
 * Generates a resilient bash cloud-init user_data script that creates swap,
 * installs Docker, clones the repo, writes /etc/webmailclient/app.env (0600)
 * and /etc/webmailclient/Caddyfile (0644), builds the Dockerfile, and launches
 * both the webmailclient app and Caddy automatic Let's Encrypt HTTPS proxy.
 */
export function buildUpCloudCloudInit(options: UpCloudCloudInitOptions): string {
  const repoUrl = assertSafeRepoUrl(options.repoUrl);
  const branch = assertSafeBranch(options.branch || 'main');
  const hostPort = Number.isInteger(options.hostPort) && (options.hostPort as number) > 0 ? options.hostPort! : 80;
  const containerPort =
    Number.isInteger(options.containerPort) && (options.containerPort as number) > 0
      ? options.containerPort!
      : 8080;

  const portalDomain = sanitizeEnvValue(options.portalDomain) || PORTAL_DOMAIN;
  const websiteDomain = sanitizeEnvValue(options.websiteDomain) || PRODUCT_WEBSITE_DOMAIN;
  const customAppUrl = sanitizeEnvValue(options.appUrl) || `https://${portalDomain}`;
  const envContent = [
    'NODE_ENV=production',
    `PORT=${containerPort}`,
    `APP_URL=${customAppUrl}`,
    `NYLAS_CLIENT_ID=${sanitizeEnvValue(options.nylasClientId)}`,
    `NYLAS_API_KEY=${sanitizeEnvValue(options.nylasApiKey)}`,
    `NYLAS_API_URI=${sanitizeEnvValue(options.nylasApiUri) || 'https://api.us.nylas.com'}`,
    `JWT_SECRET=${sanitizeEnvValue(options.jwtSecret)}`,
    `PORTAL_ACCESS_PASSWORD=${sanitizeEnvValue(options.portalAccessPassword)}`,
    `GEMINI_API_KEY=${sanitizeEnvValue(options.geminiApiKey)}`,
    `NOWPAYMENTS_API_KEY=${sanitizeEnvValue(options.nowPaymentsApiKey)}`,
    `NOWPAYMENTS_IPN_SECRET=${sanitizeEnvValue(options.nowPaymentsIpnSecret)}`,
    `NOWPAYMENTS_SANDBOX=${sanitizeEnvValue(options.nowPaymentsSandbox) || 'false'}`,
    `CRYPTO_WALLET_XMR=${sanitizeEnvValue(options.cryptoWalletXmr)}`,
    `CRYPTO_WALLET_BTC=${sanitizeEnvValue(options.cryptoWalletBtc)}`,
    `CRYPTO_WALLET_USDC_SOL=${sanitizeEnvValue(options.cryptoWalletUsdcSol)}`,
    `CRYPTO_WALLET_USDC_BASE=${sanitizeEnvValue(options.cryptoWalletUsdcBase)}`,
    `CRYPTO_WALLET_ETH=${sanitizeEnvValue(options.cryptoWalletEth)}`,
    `STRIPE_DEMO_MODE=${sanitizeEnvValue(options.stripeDemoMode) || 'true'}`,
    `STRIPE_SECRET_KEY=${sanitizeEnvValue(options.stripeSecretKey)}`,
    `STRIPE_WEBHOOK_SECRET=${sanitizeEnvValue(options.stripeWebhookSecret)}`,
    `STRIPE_PRICE_STARTER_MONTHLY=${sanitizeEnvValue(options.stripePriceStarterMonthly)}`,
    `STRIPE_PRICE_STARTER_ANNUAL=${sanitizeEnvValue(options.stripePriceStarterAnnual)}`,
    `STRIPE_PRICE_PRO_MONTHLY=${sanitizeEnvValue(options.stripePriceProMonthly)}`,
    `STRIPE_PRICE_PRO_ANNUAL=${sanitizeEnvValue(options.stripePriceProAnnual)}`,
    `STRIPE_PRICE_ENTERPRISE_MONTHLY=${sanitizeEnvValue(options.stripePriceEnterpriseMonthly)}`,
    `STRIPE_PRICE_ENTERPRISE_ANNUAL=${sanitizeEnvValue(options.stripePriceEnterpriseAnnual)}`,
  ].join('\n');

  const caddyContent = buildCaddyfile({
    portalDomain,
    websiteDomain,
    upstream: `webmailclient:${containerPort}`,
  }).trimEnd();

  return [
    '#!/bin/bash',
    'set -euxo pipefail',
    'exec > >(tee -a /var/log/webmailclient-bootstrap.log) 2>&1',
    'export DEBIAN_FRONTEND=noninteractive',
    '',
    '# Provision 2GB swapfile so npm install + vite build never OOM on smaller nodes',
    'if [ ! -f /swapfile ]; then',
    '  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048',
    '  chmod 600 /swapfile',
    '  mkswap /swapfile',
    '  swapon /swapfile',
    '  echo "/swapfile none swap sw 0 0" >> /etc/fstab',
    'fi',
    '',
    '# Wait for unattended-upgrades/cloud-init apt locks, then install Docker & Git',
    'for i in $(seq 1 30); do',
    '  if apt-get -o DPkg::Lock::Timeout=30 update && apt-get -o DPkg::Lock::Timeout=30 install -y docker.io git curl ca-certificates; then',
    '    break',
    '  fi',
    '  sleep 5',
    'done',
    '',
    'systemctl enable --now docker',
    '',
    '# Ensure host firewall allows HTTP/HTTPS if ufw is active',
    'if command -v ufw >/dev/null 2>&1; then',
    `  ufw allow ${hostPort}/tcp || true`,
    '  ufw allow 443/tcp || true',
    '  ufw allow 443/udp || true',
    `  ufw allow ${containerPort}/tcp || true`,
    'fi',
    '',
    'mkdir -p /etc/webmailclient',
    "cat <<'WEBMAIL_ENV_EOF' > /etc/webmailclient/app.env",
    envContent,
    'WEBMAIL_ENV_EOF',
    'chmod 600 /etc/webmailclient/app.env',
    'chown root:root /etc/webmailclient/app.env',
    '',
    "cat <<'WEBMAIL_CADDY_EOF' > /etc/webmailclient/Caddyfile",
    caddyContent,
    'WEBMAIL_CADDY_EOF',
    'chmod 644 /etc/webmailclient/Caddyfile',
    'chown root:root /etc/webmailclient/Caddyfile',
    '',
    'docker network create webmailnet || true',
    'rm -rf /opt/webmailclient',
    `git clone --depth 1 --branch '${branch}' '${repoUrl}' /opt/webmailclient`,
    "grep -q 'npm_config_legacy_peer_deps' /opt/webmailclient/Dockerfile || sed -i '/^FROM node:/a ENV npm_config_legacy_peer_deps=true' /opt/webmailclient/Dockerfile",
    'docker build -t webmailclient:latest /opt/webmailclient',
    'docker rm -f webmailclient caddy-ssl || true',
    `docker run -d --name webmailclient --network webmailnet --restart unless-stopped --env-file /etc/webmailclient/app.env -p ${containerPort}:${containerPort} webmailclient:latest`,
    `docker run -d --name caddy-ssl --network webmailnet --restart unless-stopped -p ${hostPort}:80 -p 443:443 -p 443:443/udp -v /etc/webmailclient/Caddyfile:/etc/caddy/Caddyfile:ro -v caddy_data:/data -v caddy_config:/config caddy:2-alpine`,
    '',
  ].join('\n');
}

export interface UpCloudBundleCloudInitOptions {
  uploadToken: string;
  expectedSha256: string;
  appUrl?: string;
  portalDomain?: string;
  websiteDomain?: string;
  nylasClientId?: string;
  nylasApiKey?: string;
  nylasApiUri?: string;
  jwtSecret?: string;
  portalAccessPassword?: string;
  geminiApiKey?: string;
  hostPort?: number;
  containerPort?: number;
  directPort?: number;
}

/**
 * Generates a hardened cloud-init bootstrap script that accepts a single
 * token-authenticated, SHA-256-verified .tar.gz source bundle over port 8080,
 * immediately shuts down the one-shot receiver, builds the Docker image, and
 * launches webmailclient + Caddy automatic Let's Encrypt HTTPS proxy.
 */
export function buildUpCloudBundleCloudInit(options: UpCloudBundleCloudInitOptions): string {
  const uploadToken = options.uploadToken.trim();
  if (!/^[a-f0-9]{32,128}$/i.test(uploadToken)) {
    throw new Error('Invalid uploadToken format (expected 32-128 hex characters).');
  }
  const expectedSha256 = options.expectedSha256.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expectedSha256)) {
    throw new Error('Invalid expectedSha256 format (expected 64 hex characters).');
  }

  const hostPort = Number.isInteger(options.hostPort) && (options.hostPort as number) > 0 ? options.hostPort! : 80;
  const containerPort =
    Number.isInteger(options.containerPort) && (options.containerPort as number) > 0
      ? options.containerPort!
      : 8080;
  const directPort =
    Number.isInteger(options.directPort) && (options.directPort as number) > 0
      ? options.directPort!
      : 8880;

  const portalDomain = sanitizeEnvValue(options.portalDomain) || PORTAL_DOMAIN;
  const websiteDomain = sanitizeEnvValue(options.websiteDomain) || PRODUCT_WEBSITE_DOMAIN;
  const customAppUrl = sanitizeEnvValue(options.appUrl) || `https://${portalDomain}`;
  const envContent = [
    'NODE_ENV=production',
    `PORT=${containerPort}`,
    `APP_URL=${customAppUrl}`,
    `NYLAS_CLIENT_ID=${sanitizeEnvValue(options.nylasClientId)}`,
    `NYLAS_API_KEY=${sanitizeEnvValue(options.nylasApiKey)}`,
    `NYLAS_API_URI=${sanitizeEnvValue(options.nylasApiUri) || 'https://api.us.nylas.com'}`,
    `JWT_SECRET=${sanitizeEnvValue(options.jwtSecret)}`,
    `PORTAL_ACCESS_PASSWORD=${sanitizeEnvValue(options.portalAccessPassword)}`,
    `GEMINI_API_KEY=${sanitizeEnvValue(options.geminiApiKey)}`,
  ].join('\n');

  const caddyContent = buildCaddyfile({
    portalDomain,
    websiteDomain,
    upstream: `webmailclient:${containerPort}`,
  }).trimEnd();

  return [
    '#!/bin/bash',
    'set -euxo pipefail',
    'exec > >(tee -a /var/log/webmailclient-bootstrap.log) 2>&1',
    'export DEBIAN_FRONTEND=noninteractive',
    '',
    '# Provision 2GB swapfile so npm install + vite build never OOM on smaller nodes',
    'if [ ! -f /swapfile ]; then',
    '  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048',
    '  chmod 600 /swapfile',
    '  mkswap /swapfile',
    '  swapon /swapfile',
    '  echo "/swapfile none swap sw 0 0" >> /etc/fstab',
    'fi',
    '',
    '# Wait for apt locks, then install Docker, curl, and Python 3',
    'for i in $(seq 1 30); do',
    '  if apt-get -o DPkg::Lock::Timeout=30 update && apt-get -o DPkg::Lock::Timeout=30 install -y docker.io curl ca-certificates python3; then',
    '    break',
    '  fi',
    '  sleep 5',
    'done',
    '',
    'systemctl enable --now docker',
    '',
    'if command -v ufw >/dev/null 2>&1; then',
    `  ufw allow ${hostPort}/tcp || true`,
    '  ufw allow 443/tcp || true',
    '  ufw allow 443/udp || true',
    `  ufw allow ${directPort}/tcp || true`,
    'fi',
    '',
    'mkdir -p /etc/webmailclient',
    "cat <<'WEBMAIL_ENV_EOF' > /etc/webmailclient/app.env",
    envContent,
    'WEBMAIL_ENV_EOF',
    'chmod 600 /etc/webmailclient/app.env',
    'chown root:root /etc/webmailclient/app.env',
    '',
    "cat <<'WEBMAIL_CADDY_EOF' > /etc/webmailclient/Caddyfile",
    caddyContent,
    'WEBMAIL_CADDY_EOF',
    'chmod 644 /etc/webmailclient/Caddyfile',
    'chown root:root /etc/webmailclient/Caddyfile',
    '',
    '# Start one-shot SHA-256-verified bundle receiver (auto-exits after verified upload or 10m timeout)',
    "cat <<'WEBMAIL_RECV_EOF' > /tmp/webmail_receiver.py",
    'import hashlib, hmac, http.server, json, sys, threading',
    `TOKEN = "${uploadToken}"`,
    `EXPECTED_SHA = "${expectedSha256}"`,
    `PORT = ${directPort}`,
    'MAX_BYTES = 50 * 1024 * 1024',
    'DEST = "/tmp/webmailclient-bundle.tar.gz"',
    'done = threading.Event()',
    'class Handler(http.server.BaseHTTPRequestHandler):',
    '    def log_message(self, fmt, *args):',
    '        sys.stderr.write(fmt % args + "\\n")',
    '    def _auth(self):',
    '        got = (self.headers.get("X-Deploy-Token") or "").strip()',
    '        return hmac.compare_digest(got, TOKEN)',
    '    def _send(self, code, obj):',
    '        raw = json.dumps(obj).encode("utf-8")',
    '        self.send_response(code)',
    '        self.send_header("Content-Type", "application/json")',
    '        self.send_header("Content-Length", str(len(raw)))',
    '        self.end_headers()',
    '        self.wfile.write(raw)',
    '    def do_GET(self):',
    '        if self.path != "/ready" or not self._auth():',
    '            self._send(403, {"error": "forbidden"})',
    '            return',
    '        self._send(200, {"ready": True})',
    '    def do_POST(self):',
    '        if self.path != "/upload" or not self._auth():',
    '            self._send(403, {"error": "forbidden"})',
    '            return',
    '        length = int(self.headers.get("Content-Length") or "0")',
    '        if length <= 0 or length > MAX_BYTES:',
    '            self._send(413, {"error": "invalid_size"})',
    '            return',
    '        h = hashlib.sha256()',
    '        remaining = length',
    '        with open(DEST, "wb") as f:',
    '            while remaining > 0:',
    '                chunk = self.rfile.read(min(65536, remaining))',
    '                if not chunk:',
    '                    break',
    '                f.write(chunk)',
    '                h.update(chunk)',
    '                remaining -= len(chunk)',
    '        digest = h.hexdigest()',
    '        if not hmac.compare_digest(digest, EXPECTED_SHA):',
    '            self._send(400, {"error": "sha256_mismatch", "got": digest})',
    '            return',
    '        self._send(200, {"accepted": True, "sha256": digest})',
    '        done.set()',
    'server = http.server.HTTPServer(("0.0.0.0", PORT), Handler)',
    't = threading.Thread(target=server.serve_forever, daemon=True)',
    't.start()',
    'ok = done.wait(600)',
    'server.shutdown()',
    'server.server_close()',
    'sys.exit(0 if ok else 1)',
    'WEBMAIL_RECV_EOF',
    '',
    'python3 /tmp/webmail_receiver.py',
    'rm -f /tmp/webmail_receiver.py',
    '',
    'rm -rf /opt/webmailclient',
    'mkdir -p /opt/webmailclient',
    'tar -xzf /tmp/webmailclient-bundle.tar.gz -C /opt/webmailclient',
    'rm -f /tmp/webmailclient-bundle.tar.gz',
    '',
    'docker network create webmailnet || true',
    "grep -q 'npm_config_legacy_peer_deps' /opt/webmailclient/Dockerfile || sed -i '/^FROM node:/a ENV npm_config_legacy_peer_deps=true' /opt/webmailclient/Dockerfile",
    'docker build -t webmailclient:latest /opt/webmailclient',
    'docker rm -f webmailclient caddy-ssl || true',
    `docker run -d --name webmailclient --network webmailnet --restart unless-stopped --env-file /etc/webmailclient/app.env -p ${directPort}:${containerPort} webmailclient:latest`,
    `docker run -d --name caddy-ssl --network webmailnet --restart unless-stopped -p ${hostPort}:80 -p 443:443 -p 443:443/udp -v /etc/webmailclient/Caddyfile:/etc/caddy/Caddyfile:ro -v caddy_data:/data -v caddy_config:/config caddy:2-alpine`,
    '',
  ].join('\n');
}

/**
 * Constructs a valid UpCloud REST API v1.3 POST /1.3/server request body.
 */
export function buildUpCloudCreateServerPayload(options: UpCloudCreateServerOptions) {
  const zone = validateUpCloudZone(options.zone);
  const sshKey = (options.sshPublicKey || '').trim() || generateEphemeralOpenSshEd25519PublicKey();
  if (!/^(ssh-(ed25519|rsa)|ecdsa-sha2-nistp\d+)\s+\S+/.test(sshKey)) {
    throw new Error(
      'Invalid SSH public key format (expected e.g. "ssh-ed25519 AAAA...").'
    );
  }
  const hostname = options.hostname.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]{1,62}[a-z0-9]$/.test(hostname)) {
    throw new Error(`Invalid hostname "${options.hostname}".`);
  }
  const diskSizeGb = options.diskSizeGb && options.diskSizeGb >= 25 ? options.diskSizeGb : 25;

  return {
    server: {
      zone,
      title: options.title.trim().slice(0, 64) || 'webmailclient-ai',
      hostname,
      plan: options.plan.trim() || '1xCPU-2GB',
      metadata: 'yes',
      login_user: {
        username: 'root',
        ssh_keys: {
          ssh_key: [sshKey],
        },
      },
      networking: {
        interfaces: {
          interface: [
            {
              ip_addresses: {
                ip_address: [{ family: 'IPv4' }],
              },
              type: 'public',
            },
            {
              ip_addresses: {
                ip_address: [{ family: 'IPv4' }],
              },
              type: 'utility',
            },
          ],
        },
      },
      storage_devices: {
        storage_device: [
          {
            action: 'clone',
            storage: options.templateUuid.trim(),
            title: `${hostname}-root`,
            size: diskSizeGb,
            tier: 'maxiops',
          },
        ],
      },
      user_data: options.userData,
    },
  };
}

/**
 * Extracts the assigned public IPv4 address from an UpCloud server API response.
 */
export function extractPublicIpv4(payload: UpCloudServerResponse): string | null {
  const list = payload.server?.ip_addresses?.ip_address;
  if (!Array.isArray(list)) return null;
  const pub = list.find((ip) => ip.access === 'public' && ip.family === 'IPv4' && ip.address);
  return pub?.address || null;
}
