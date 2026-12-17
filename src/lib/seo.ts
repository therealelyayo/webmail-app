import { PORTAL_DOMAIN, PRODUCT_WEBSITE_DOMAIN } from './domains.ts';

export type WebsitePageId = 'home' | 'compare-proton' | 'compare-tuta' | 'security' | 'demo';

export interface WebsiteSeoMeta {
  page: WebsitePageId;
  path: string;
  canonicalUrl: string;
  title: string;
  description: string;
  keywords: string;
  jsonLd: Record<string, unknown>[];
}

const BASE_WEBSITE_URL = `https://${PRODUCT_WEBSITE_DOMAIN}`;

const SOFTWARE_APP_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'webmailclient.ai',
  applicationCategory: 'BusinessApplication',
  applicationSubCategory: 'Encrypted Email & Team Collaboration',
  operatingSystem: 'Web',
  url: BASE_WEBSITE_URL,
  description:
    'Zero-knowledge encrypted webmail with client-side AES-256-GCM sealing, Nylas v3 Agent Accounts, real-time WebSocket collaboration, and flat-rate team pricing for privacy-first founders outgrowing Proton or Tuta.',
  offers: [
    {
      '@type': 'Offer',
      name: 'Starter',
      price: '19',
      priceCurrency: 'USD',
      billingDuration: 'P1M',
      description: 'Up to 3 team seats, 2 Nylas v3 Agent Accounts, 1 custom domain with automatic TLS 1.3.',
    },
    {
      '@type': 'Offer',
      name: 'Pro Team',
      price: '49',
      priceCurrency: 'USD',
      billingDuration: 'P1M',
      description: 'Up to 25 team seats, 15 Nylas v3 Agent Accounts, WebSocket workspace, OpenAPI 3.1 REST API & CSV audit logs.',
    },
    {
      '@type': 'Offer',
      name: 'Dedicated Cloud',
      price: '149',
      priceCurrency: 'USD',
      billingDuration: 'P1M',
      description: 'Single-tenant isolated node, unlimited team seats & Agent Accounts, custom portal domain & 99.95% SLA.',
    },
  ],
};

const HOME_FAQ_JSON_LD: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Why do privacy-first founders switch from Proton Mail or Tuta to webmailclient.ai?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Teams outgrow Proton and Tuta when they hit per-seat pricing walls, need reliable OAuth mailbox sync without desktop bridge daemons, require an OpenAPI 3.1 REST API or programmatic AI Agent Accounts, or want real-time encrypted team collaboration inside the same portal.',
      },
    },
    {
      '@type': 'Question',
      name: 'How does client-side encryption work in webmailclient.ai?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Messages are encrypted directly inside the browser using the Web Crypto API (AES-256-GCM with PBKDF2-SHA256 derived keys and unique 96-bit initialization vectors). Passphrases never leave the browser and recipients verify SHA-256 key fingerprints inline.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can we keep our existing custom domain and migrate smoothly from Proton or Tuta?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. Starter includes 1 custom domain, Pro Team includes up to 5 custom domains with SPF/DKIM/DMARC verification tracking, and Caddy automatically provisions Let’s Encrypt TLS 1.3 certificates.',
      },
    },
  ],
};

export const WEBSITE_SEO_PAGES: Record<WebsitePageId, WebsiteSeoMeta> = {
  home: {
    page: 'home',
    path: '/',
    canonicalUrl: `${BASE_WEBSITE_URL}/`,
    title: 'webmailclient.ai — Zero-Knowledge Team Webmail Beyond Proton & Tuta',
    description:
      'Browser-side AES-256-GCM encrypted webmail, Nylas v3 Agent Accounts, real-time team collaboration, and flat-rate team plans ($19–$49/mo) for privacy-first founders outgrowing Proton or Tuta.',
    keywords:
      'encrypted team webmail, proton mail alternative for teams, tuta business alternative, zero knowledge webmail, AES-256-GCM email client, nylas agent accounts, private email portal',
    jsonLd: [SOFTWARE_APP_JSON_LD, HOME_FAQ_JSON_LD],
  },
  'compare-proton': {
    page: 'compare-proton',
    path: '/compare/proton',
    canonicalUrl: `${BASE_WEBSITE_URL}/compare/proton`,
    title: 'webmailclient.ai vs Proton Mail for Business — Flat-Rate Team Webmail & API',
    description:
      'Outgrowing Proton Mail Business or Proton Bridge? Compare flat-rate team pricing ($49/mo for 25 seats), native Nylas v3 Agent Accounts, OpenAPI 3.1 REST API, and real-time WebSocket workspaces.',
    keywords:
      'proton mail business alternative, outgrowing proton mail, proton bridge alternative, encrypted business email api, flat rate encrypted email for teams',
    jsonLd: [SOFTWARE_APP_JSON_LD],
  },
  'compare-tuta': {
    page: 'compare-tuta',
    path: '/compare/tuta',
    canonicalUrl: `${BASE_WEBSITE_URL}/compare/tuta`,
    title: 'webmailclient.ai vs Tuta for Business — OAuth Sync, REST API & Team Workspace',
    description:
      'Need zero-knowledge encryption without Tuta’s closed ecosystem? Compare webmailclient.ai with browser-side AES-256-GCM, Gmail/M365/IMAP sync, AI Agent Accounts, and flat-rate team seats.',
    keywords:
      'tuta business alternative, tutanota alternative for teams, encrypted email with api, encrypted email imap oauth sync, zero knowledge collaborative webmail',
    jsonLd: [SOFTWARE_APP_JSON_LD],
  },
  security: {
    page: 'security',
    path: '/security',
    canonicalUrl: `${BASE_WEBSITE_URL}/security`,
    title: 'Security & Cryptographic Architecture — webmailclient.ai Trust Center',
    description:
      'Inspect the webmailclient.ai threat model: Web Crypto AES-256-GCM with PBKDF2-SHA256, salted scrypt portal lock, Caddy TLS 1.3 + HSTS, zero-knowledge boundaries, and CSV audit exports.',
    keywords:
      'web crypto aes-256-gcm email, zero knowledge webmail architecture, scrypt portal lock, encrypted email threat model, email compliance audit trail',
    jsonLd: [SOFTWARE_APP_JSON_LD],
  },
  demo: {
    page: 'demo',
    path: '/demo',
    canonicalUrl: `${BASE_WEBSITE_URL}/demo`,
    title: 'Interactive AES-256-GCM Encryption & Smart Filter Sandbox — webmailclient.ai',
    description:
      'Test real client-side AES-256-GCM email sealing, SHA-256 key fingerprint verification, automated Smart Filter routing, and Proton/Tuta savings directly in your browser—no login required.',
    keywords:
      'live aes-256-gcm encryption demo, encrypted webmail sandbox, zero knowledge email test, proton mail savings calculator',
    jsonLd: [SOFTWARE_APP_JSON_LD],
  },
};

export function resolveWebsitePage(pathname: string): WebsitePageId {
  const clean = pathname
    .trim()
    .toLowerCase()
    .replace(/^\/website(?=\/|$)/, '')
    .replace(/\/+$/, '') || '/';

  if (clean === '/compare/proton' || clean === '/vs/proton') return 'compare-proton';
  if (clean === '/compare/tuta' || clean === '/vs/tuta') return 'compare-tuta';
  if (clean === '/security' || clean === '/trust') return 'security';
  if (clean === '/demo' || clean === '/sandbox') return 'demo';
  return 'home';
}

export function getSeoMetaForPath(pathname: string): WebsiteSeoMeta {
  return WEBSITE_SEO_PAGES[resolveWebsitePage(pathname)];
}

export function buildRobotsTxt(hostname = PRODUCT_WEBSITE_DOMAIN): string {
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  if (host === PORTAL_DOMAIN) {
    return [
      'User-agent: *',
      'Disallow: /',
      '',
    ].join('\n');
  }
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /portal',
    '',
    `Sitemap: ${BASE_WEBSITE_URL}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(lastMod = new Date().toISOString().slice(0, 10)): string {
  const entries: { path: string; changefreq: string; priority: string }[] = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/demo', changefreq: 'weekly', priority: '0.9' },
    { path: '/compare/proton', changefreq: 'weekly', priority: '0.9' },
    { path: '/compare/tuta', changefreq: 'weekly', priority: '0.9' },
    { path: '/security', changefreq: 'monthly', priority: '0.8' },
  ];

  const urls = entries
    .map(
      (entry) => `  <url>
    <loc>${BASE_WEBSITE_URL}${entry.path}</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Injects route-specific SEO tags (title, description, canonical, OpenGraph, Twitter,
 * and JSON-LD structured data) into index.html for crawlers and social link previews.
 */
export function injectSeoHead(html: string, pathname: string, hostname = PRODUCT_WEBSITE_DOMAIN): string {
  const host = hostname.trim().toLowerCase().replace(/:\d+$/, '');
  if (host === PORTAL_DOMAIN) {
    const portalNoIndex = '<meta name="robots" content="noindex, nofollow" />';
    if (html.includes('</head>')) {
      return html.replace('</head>', `    ${portalNoIndex}\n  </head>`);
    }
    return html;
  }

  const meta = getSeoMetaForPath(pathname);
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeKeywords = escapeHtmlAttr(meta.keywords);
  const safeCanonical = escapeHtmlAttr(meta.canonicalUrl);

  let next = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  next = next.replace(/<link\s+rel="canonical"[\s\S]*?\/>\s*/gi, '');
  next = next.replace(/<meta\s+property="og:url"[\s\S]*?\/>\s*/gi, '');
  next = next.replace(/<meta\s+property="og:site_name"[\s\S]*?\/>\s*/gi, '');
  next = next.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  next = next.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  next = next.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );

  const jsonLdBlocks = meta.jsonLd
    .map(
      (schema) =>
        `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`
    )
    .join('\n    ');

  const extraHead = [
    `<link rel="canonical" href="${safeCanonical}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<meta name="keywords" content="${safeKeywords}" />`,
    `<meta property="og:url" content="${safeCanonical}" />`,
    `<meta property="og:site_name" content="webmailclient.ai" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    jsonLdBlocks,
  ].join('\n    ');

  if (next.includes('</head>')) {
    next = next.replace('</head>', `    ${extraHead}\n  </head>`);
  }
  return next;
}
