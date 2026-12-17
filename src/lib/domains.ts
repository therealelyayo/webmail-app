export const PRODUCT_WEBSITE_DOMAIN = 'webmailclient.ai';
export const PORTAL_DOMAIN = 'portal.webmailclient.ai';
export const DEFAULT_UPCLOUD_IP = '83.136.251.44';

export type SiteMode = 'website' | 'portal';

export interface DomainDnsRecord {
  type: 'A' | 'CNAME' | 'TXT';
  host: string;
  fqdn: string;
  value: string;
  purpose: string;
  ssl: string;
}

/**
 * Determines whether to render the webmailclient.ai product marketing website
 * or the portal.webmailclient.ai encrypted mail workspace based on host and path.
 */
export function resolveSiteMode(
  hostname: string,
  pathname = '/',
  hash = ''
): SiteMode {
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  const path = pathname.trim().toLowerCase();
  const normalizedHash = hash.trim().toLowerCase();

  if (
    path === '/website' ||
    path.startsWith('/website/') ||
    path === '/compare/proton' ||
    path === '/compare/tuta' ||
    path.startsWith('/compare/') ||
    path === '/security' ||
    path === '/trust' ||
    path === '/demo' ||
    path === '/sandbox' ||
    normalizedHash === '#website'
  ) {
    return 'website';
  }
  if (path === '/portal' || path.startsWith('/portal/')) {
    return 'portal';
  }
  if (host === PRODUCT_WEBSITE_DOMAIN || host === `www.${PRODUCT_WEBSITE_DOMAIN}`) {
    return 'website';
  }
  if (host === PORTAL_DOMAIN) {
    return 'portal';
  }
  return 'portal';
}

/**
 * Returns true when running directly on the production product website domain.
 */
export function isProductionWebsiteHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  return host === PRODUCT_WEBSITE_DOMAIN || host === `www.${PRODUCT_WEBSITE_DOMAIN}`;
}

/**
 * Generates a production Caddyfile with automatic Let's Encrypt TLS certificates
 * for portal.webmailclient.ai (encrypted webmail portal) and webmailclient.ai (product website).
 */
export function buildCaddyfile(options?: {
  portalDomain?: string;
  websiteDomain?: string;
  upstream?: string;
  acmeEmail?: string;
}): string {
  const portal = (options?.portalDomain || PORTAL_DOMAIN).trim().toLowerCase();
  const website = (options?.websiteDomain || PRODUCT_WEBSITE_DOMAIN).trim().toLowerCase();
  const upstream = (options?.upstream || '127.0.0.1:8080').trim();
  const email = (options?.acmeEmail || 'admin@webmailclient.ai').trim();

  return [
    '{',
    `  email ${email}`,
    '}',
    '',
    `www.${website} {`,
    `  redir https://${website}{uri} permanent`,
    '}',
    '',
    `${website} {`,
    '  encode zstd gzip',
    '  header {',
    '    Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"',
    '    X-Content-Type-Options "nosniff"',
    '    Referrer-Policy "strict-origin-when-cross-origin"',
    '    X-Site-Role "product-website"',
    '  }',
    `  reverse_proxy ${upstream} {`,
    '    header_up Host {http.request.host}',
    '    header_up X-Forwarded-Proto {scheme}',
    '  }',
    '}',
    '',
    `${portal} {`,
    '  encode zstd gzip',
    '  header {',
    '    Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"',
    '    X-Content-Type-Options "nosniff"',
    '    Referrer-Policy "strict-origin-when-cross-origin"',
    '    X-Site-Role "webmail-portal"',
    '  }',
    `  reverse_proxy ${upstream} {`,
    '    header_up Host {http.request.host}',
    '    header_up X-Forwarded-Proto {scheme}',
    '  }',
    '}',
    '',
  ].join('\n');
}

/**
 * Returns the exact DNS records needed to activate automatic Let's Encrypt SSL
 * on webmailclient.ai and portal.webmailclient.ai.
 */
export function buildDomainDnsRecords(serverIp = DEFAULT_UPCLOUD_IP): DomainDnsRecord[] {
  return [
    {
      type: 'A',
      host: '@',
      fqdn: PRODUCT_WEBSITE_DOMAIN,
      value: serverIp,
      purpose: 'Product Website (https://webmailclient.ai)',
      ssl: "Auto TLS (Let's Encrypt via Caddy)",
    },
    {
      type: 'A',
      host: 'www',
      fqdn: `www.${PRODUCT_WEBSITE_DOMAIN}`,
      value: serverIp,
      purpose: '301 Redirect to https://webmailclient.ai',
      ssl: "Auto TLS (Let's Encrypt via Caddy)",
    },
    {
      type: 'A',
      host: 'portal',
      fqdn: PORTAL_DOMAIN,
      value: serverIp,
      purpose: 'Encrypted Mail Portal & API (https://portal.webmailclient.ai)',
      ssl: "Auto TLS (Let's Encrypt via Caddy)",
    },
  ];
}
