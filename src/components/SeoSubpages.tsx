import { ArrowLeft, ArrowRight, Check, Lock, ShieldCheck, X } from 'lucide-react';
import type { BillingPlanId } from '../lib/billing';
import type { WebsitePageId } from '../lib/seo';
import { InteractiveDemoSection } from './InteractiveDemoSection';

interface SeoSubpageProps {
  page: Exclude<WebsitePageId, 'home'>;
  onNavigate: (page: WebsitePageId) => void;
  onSelectPlan: (plan: BillingPlanId) => void;
  onOpenPortal: (section?: 'mail' | 'agents' | 'api') => void;
}

interface ComparisonRow {
  capability: string;
  webmail: string;
  competitor: string;
  advantage: boolean;
}

const PROTON_ROWS: ComparisonRow[] = [
  {
    capability: 'Team Pricing Model (10 seats)',
    webmail: '$49/mo flat (up to 25 seats on Pro Team)',
    competitor: '~$70–$130/mo per-seat scaling',
    advantage: true,
  },
  {
    capability: 'Client-Side Zero-Knowledge Encryption',
    webmail: 'Web Crypto AES-256-GCM + SHA-256 fingerprints',
    competitor: 'OpenPGP zero-access encryption',
    advantage: false,
  },
  {
    capability: 'Third-Party & OAuth Mailbox Sync',
    webmail: 'Native Nylas v3 Hosted OAuth (Gmail, M365, IMAP) — zero Bridge daemon',
    competitor: 'Requires local Proton Mail Bridge desktop app for IMAP/SMTP',
    advantage: true,
  },
  {
    capability: 'Programmatic AI / Ops Agent Inboxes',
    webmail: '2–15+ native Nylas v3 Agent Accounts included',
    competitor: 'No native AI/programmatic agent grant model',
    advantage: true,
  },
  {
    capability: 'Audited OpenAPI 3.1 REST API & Webhooks',
    webmail: 'Scoped HS256 JWT API, RFC-7807 errors, CSV audit export',
    competitor: 'No official public REST API for business inbox automation',
    advantage: true,
  },
  {
    capability: 'Real-Time Team Collaboration',
    webmail: 'Live WebSocket rooms, co-edited shared briefs, thread-to-task board',
    competitor: 'Separate Drive/Docs apps; no live inbox-linked WebSocket rooms',
    advantage: true,
  },
  {
    capability: 'Dedicated Single-Tenant Portal Option',
    webmail: 'Dedicated UpCloud node + custom portal.yourdomain.com ($149/mo)',
    competitor: 'Shared multi-tenant Swiss infrastructure only',
    advantage: true,
  },
];

const TUTA_ROWS: ComparisonRow[] = [
  {
    capability: 'Team Pricing Model (10 seats)',
    webmail: '$49/mo flat (up to 25 seats on Pro Team)',
    competitor: 'Per-seat pricing + add-on storage/alias tiers',
    advantage: true,
  },
  {
    capability: 'Existing Gmail / M365 / IMAP Coexistence',
    webmail: 'Full Nylas v3 Hosted OAuth & IMAP sync in one unified inbox',
    competitor: 'Walled garden — no IMAP/SMTP or external mailbox sync',
    advantage: true,
  },
  {
    capability: 'REST API & Automation Workflows',
    webmail: 'Full OpenAPI 3.1 REST API + automated Smart Filter routing',
    competitor: 'No business REST API or programmatic agent accounts',
    advantage: true,
  },
  {
    capability: 'Client-Side Encryption',
    webmail: 'Browser-side Web Crypto AES-256-GCM + inline fingerprint verification',
    competitor: 'Proprietary E2EE (requires Tuta client or external password link)',
    advantage: false,
  },
  {
    capability: 'Dedicated Agent Accounts (support@, billing@)',
    webmail: 'Native Nylas v3 custom grants without OAuth consent walls',
    competitor: 'Manual shared aliases only; no agent API orchestration',
    advantage: true,
  },
  {
    capability: 'Compliance Audit Trail',
    webmail: 'Immutable login, message mutation, and rule audit logs (CSV export)',
    competitor: 'Basic admin logs without API-driven compliance reporting',
    advantage: true,
  },
  {
    capability: 'Real-Time Workspace Collaboration',
    webmail: 'WebSocket channels, shared briefs, tasks & timezone calendar sync',
    competitor: 'Calendar only; no real-time shared briefs or team task board',
    advantage: true,
  },
];

function ComparisonView({
  competitorName,
  slug,
  headline,
  subheadline,
  painPoints,
  rows,
  onNavigate,
  onSelectPlan,
}: {
  competitorName: string;
  slug: 'proton' | 'tuta';
  headline: string;
  subheadline: string;
  painPoints: { title: string; body: string }[];
  rows: ComparisonRow[];
  onNavigate: (page: WebsitePageId) => void;
  onSelectPlan: (plan: BillingPlanId) => void;
}) {
  return (
    <div className="py-12 space-y-12">
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to webmailclient.ai overview</span>
        </button>

        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
          Technical Comparison · webmailclient.ai vs {competitorName}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white max-w-3xl [text-wrap:balance]">
          {headline}
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
          {subheadline}
        </p>

        <div className="flex flex-wrap items-center gap-4 pt-2">
          <button
            type="button"
            onClick={() => onSelectPlan('pro')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
          >
            <span>Start Pro Team ($49/mo flat · 25 seats)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('demo')}
            className="px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Try Live Encryption Sandbox
          </button>
          <button
            type="button"
            onClick={() => onNavigate(slug === 'proton' ? 'compare-tuta' : 'compare-proton')}
            className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 underline underline-offset-4"
          >
            Compare vs {slug === 'proton' ? 'Tuta' : 'Proton Mail'} instead
          </button>
        </div>
      </div>

      {/* Why Privacy-First Teams Outgrow Competitor */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {painPoints.map((pt) => (
          <div
            key={pt.title}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-2"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {pt.title}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{pt.body}</p>
          </div>
        ))}
      </div>

      {/* Side-by-Side Technical Table */}
      <div className="space-y-4">
        <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white">
          Capability-by-capability breakdown
        </h2>
        <div className="w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3.5 px-4">Capability</th>
                <th className="py-3.5 px-4 text-blue-700 dark:text-blue-400">webmailclient.ai</th>
                <th className="py-3.5 px-4">{competitorName}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {rows.map((row) => (
                <tr key={row.capability} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3.5 px-4 font-medium text-slate-900 dark:text-white">
                    {row.capability}
                  </td>
                  <td className="py-3.5 px-4 text-slate-800 dark:text-slate-100">
                    <span className="inline-flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{row.webmail}</span>
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-start gap-2">
                      {row.advantage ? (
                        <X className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span>{row.competitor}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 10-Minute Migration Checklist */}
      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Switch from {competitorName} in 3 low-risk steps (no downtime)
        </h2>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700 dark:text-slate-300">
          <li className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="font-mono font-semibold text-blue-700 dark:text-blue-400">Step 1 · 2 min</p>
            <p className="font-semibold text-slate-900 dark:text-white">
              Provision Starter ($19/mo) or Pro Team ($49/mo)
            </p>
            <p className="leading-relaxed">
              Lock your dedicated portal password and invite teammates without per-seat surprises.
            </p>
          </li>
          <li className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="font-mono font-semibold text-blue-700 dark:text-blue-400">Step 2 · 4 min</p>
            <p className="font-semibold text-slate-900 dark:text-white">
              Connect existing mailboxes &amp; Agent Accounts
            </p>
            <p className="leading-relaxed">
              Run parallel sync via Nylas v3 OAuth or IMAP while setting up automated Smart Filters.
            </p>
          </li>
          <li className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
            <p className="font-mono font-semibold text-blue-700 dark:text-blue-400">Step 3 · 4 min</p>
            <p className="font-semibold text-slate-900 dark:text-white">
              Verify custom domain TLS + SPF/DKIM/DMARC
            </p>
            <p className="leading-relaxed">
              Point your domain records and Caddy issues Let&apos;s Encrypt TLS 1.3 + HSTS automatically.
            </p>
          </li>
        </ol>
      </div>
    </div>
  );
}

export function SeoSubpages({
  page,
  onNavigate,
  onSelectPlan,
  onOpenPortal,
}: SeoSubpageProps) {
  if (page === 'demo') {
    return (
      <div className="py-10 space-y-6">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to webmailclient.ai overview</span>
        </button>
        <InteractiveDemoSection
          standalone
          onSelectPlan={onSelectPlan}
          onOpenPortal={onOpenPortal}
        />
      </div>
    );
  }

  if (page === 'compare-proton') {
    return (
      <ComparisonView
        competitorName="Proton Mail for Business"
        slug="proton"
        headline="Outgrowing Proton Mail? Keep zero-knowledge security and unlock flat-rate team seats, APIs & AI agents."
        subheadline="Proton Mail is great for solo privacy, but growing founder teams hit a wall with per-seat pricing, Proton Bridge instability, missing REST APIs, and disconnected team tools."
        painPoints={[
          {
            title: 'No more Proton Bridge fragility',
            body: 'Sync Gmail, Microsoft 365, IMAP, and dedicated Agent Accounts natively through server-side Nylas v3 without babysitting a local desktop Bridge daemon.',
          },
          {
            title: 'Flat-rate team economics',
            body: 'Instead of paying $7–$13 per seat every month, Starter covers 3 seats for $19/mo and Pro Team covers up to 25 seats + 15 Agent Accounts for $49/mo.',
          },
          {
            title: 'Built for workflows & automation',
            body: 'Ship custom email automations with a scoped OpenAPI 3.1 REST API, automated Smart Filter rules, and live WebSocket team briefs inside one portal.',
          },
        ]}
        rows={PROTON_ROWS}
        onNavigate={onNavigate}
        onSelectPlan={onSelectPlan}
      />
    );
  }

  if (page === 'compare-tuta') {
    return (
      <ComparisonView
        competitorName="Tuta for Business"
        slug="tuta"
        headline="Outgrowing Tuta’s closed ecosystem? Get browser-side AES-256-GCM with OAuth sync & OpenAPI 3.1."
        subheadline="Tuta locks teams out of IMAP, OAuth sync, and modern APIs. webmailclient.ai keeps zero-knowledge browser sealing while letting your team connect existing mailboxes, automate triage, and run AI Agent Accounts."
        painPoints={[
          {
            title: 'Break out of the walled garden',
            body: 'Coexist cleanly with clients and partners on Gmail, Microsoft 365, and IMAP via Nylas v3 Hosted OAuth while keeping confidential payloads sealed in the browser.',
          },
          {
            title: 'Real API + programmatic inboxes',
            body: 'Provision support@, billing@, and security@ Agent Accounts without OAuth consent screens and audit every mutation via RFC-7807 REST endpoints.',
          },
          {
            title: 'One encrypted team workspace',
            body: 'Turn encrypted emails directly into team tasks, calendar events, and live WebSocket operational briefs—all under flat-rate Starter ($19/mo) or Pro Team ($49/mo) pricing.',
          },
        ]}
        rows={TUTA_ROWS}
        onNavigate={onNavigate}
        onSelectPlan={onSelectPlan}
      />
    );
  }

  // Dedicated Security & Cryptographic Architecture Page (/security)
  return (
    <div className="py-12 space-y-12">
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to webmailclient.ai overview</span>
        </button>

        <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
          Security &amp; Cryptographic Trust Center
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white max-w-3xl [text-wrap:balance]">
          Zero-knowledge browser sealing, salted scrypt portal lock, and verifiable audit trails.
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
          Every cryptographic primitive in webmailclient.ai uses standard, auditable browser and
          Node.js APIs—never roll-your-own ciphers. Inspect exactly what stays sealed client-side
          and what is enforced on the server.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-3">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>1. Client-Side Message Cryptography</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>Cipher:</strong> Web Crypto API <code className="font-mono">AES-256-GCM</code>{' '}
              (authenticated encryption preventing silent ciphertext tampering).
            </li>
            <li>
              <strong>Key Derivation:</strong> <code className="font-mono">PBKDF2-SHA256</code> with
              100,000 iterations derived strictly inside the browser.
            </li>
            <li>
              <strong>Per-Message IV:</strong> Fresh 96-bit cryptographically random IV generated via{' '}
              <code className="font-mono">crypto.getRandomValues</code> for every sealed email.
            </li>
            <li>
              <strong>Fingerprint Verification:</strong> Truncated <code className="font-mono">SHA-256</code>{' '}
              fingerprint displayed inline so teammates verify shared keys out-of-band.
            </li>
          </ul>
        </div>

        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-3">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>2. Portal Gate &amp; Server-Side Isolation</span>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <li>
              <strong>Salted scrypt Gate:</strong> Portal passwords are hashed with random per-portal
              salts and verified in constant time before any mailbox, grant, or JWT is issued.
            </li>
            <li>
              <strong>Brute-Force Protection:</strong> Automatic rate limiting (10 attempts / 5 min
              window) plus in-memory session tokens that never persist to localStorage.
            </li>
            <li>
              <strong>Secret Isolation:</strong> Nylas v3 provider keys, OAuth secrets, and billing
              credentials stay strictly server-side—zero provider keys in client bundles.
            </li>
            <li>
              <strong>Transport &amp; Single-Tenant Cloud:</strong> Caddy enforces automatic Let&apos;s
              Encrypt TLS 1.3 + HSTS preload; Dedicated Cloud isolates each customer on a private
              UpCloud node with its own assigned IPv4 and hostname.
            </li>
          </ul>
        </div>
      </div>

      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Zero-Knowledge Threat Model Boundary
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 space-y-2">
            <p className="font-semibold text-emerald-900 dark:text-emerald-300">
              Never Visible to webmailclient.ai Servers
            </p>
            <ul className="space-y-1.5 text-emerald-900/90 dark:text-emerald-200/90">
              <li>• Plaintext content of browser-sealed AES-256-GCM messages</li>
              <li>• User encryption passphrases and derived AES-256 keys</li>
              <li>• Plaintext portal passwords (only salted scrypt digests stored)</li>
            </ul>
          </div>
          <div className="p-4 rounded-lg bg-[#F7F8FA] dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
            <p className="font-semibold text-slate-900 dark:text-white">
              Processed Server-Side for Transport &amp; Compliance
            </p>
            <ul className="space-y-1.5 text-slate-700 dark:text-slate-300">
              <li>• Standard SMTP/IMAP routing headers (From, To, Subject, Timestamp)</li>
              <li>• Nylas v3 OAuth &amp; Agent Account grant tokens (encrypted at rest)</li>
              <li>• Immutable compliance audit logs (actor hash, action, correlation ID)</li>
            </ul>
          </div>
        </div>

        <div className="pt-3 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onNavigate('demo')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            <span>Verify AES-256-GCM sealing live in the browser sandbox</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSelectPlan('pro')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
          >
            Start with Pro Team ($49/mo)
          </button>
        </div>
      </div>
    </div>
  );
}
