import { useState } from 'react';
import { ArrowRight, Check, Copy, Moon, Sun } from 'lucide-react';
import heroArtwork from '../assets/images/hero_webmailclient_architecture_1796380975177.jpg';
import {
  buildDomainDnsRecords,
  DEFAULT_UPCLOUD_IP,
  isProductionWebsiteHost,
  PORTAL_DOMAIN,
  PRODUCT_WEBSITE_DOMAIN,
} from '../lib/domains';

interface ProductWebsiteProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onEnterPortal: (initialSection?: 'mail' | 'agents' | 'api') => void;
}

export function ProductWebsite({
  theme,
  onToggleTheme,
  onEnterPortal,
}: ProductWebsiteProps) {
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [contactDomain, setContactDomain] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSubmitted, setFormSubmitted] = useState(false);

  const dnsRecords = buildDomainDnsRecords(DEFAULT_UPCLOUD_IP);
  const onProdWebsite =
    typeof window !== 'undefined' && isProductionWebsiteHost(window.location.hostname);

  const handleOpenPortal = (section: 'mail' | 'agents' | 'api' = 'mail') => {
    if (onProdWebsite) {
      window.location.assign(`https://${PORTAL_DOMAIN}`);
      return;
    }
    onEnterPortal(section);
  };

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedValue(value);
      window.setTimeout(() => setCopiedValue((prev) => (prev === value ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOnboardingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const email = contactEmail.trim();
    const domain = contactDomain.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setFormError('Enter a valid work email address.');
      return;
    }
    if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      setFormError('Enter a valid domain name (for example, company.com).');
      return;
    }
    setFormError(null);
    setFormSubmitted(true);
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {PRODUCT_WEBSITE_DOMAIN}
          </a>

          <nav
            aria-label="Product website navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#security"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#domains"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Domains &amp; SSL
            </a>
            <a
              href="#onboarding"
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Custom Domain
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => handleOpenPortal('mail')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Open Portal
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-6xl mx-auto px-6">
        {/* Hero Section — Balanced 2-Column Split */}
        <section className="py-14 lg:py-20 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Zero-Knowledge Mail Workspace · {PORTAL_DOMAIN}
                </p>

                <h1 className="font-display font-bold tracking-tight text-slate-900 dark:text-white text-[clamp(2.25rem,4vw,3.4rem)] leading-[1.08] [text-wrap:balance]">
                  Encrypted email, agent inboxes, and team workflows under one domain.
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  Run client-side AES-256-GCM webmail, live Nylas v3 agent accounts, automated smart
                  routing rules, and WebSocket collaboration on dedicated infrastructure with
                  automatic HTTPS certificates.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-2">
                <button
                  type="button"
                  onClick={() => handleOpenPortal('mail')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Launch {PORTAL_DOMAIN}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#domains"
                  className="text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Inspect DNS &amp; SSL setup
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="w-full h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0F1521]">
                {heroLoaded ? (
                  <img
                    src={heroArtwork}
                    alt="Minimalist architectural studio workstation running webmailclient.ai in twilight"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroLoaded(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {PRODUCT_WEBSITE_DOMAIN}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Encrypted workspace portal at {PORTAL_DOMAIN}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Quantified Architecture Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
            <div className="p-5 space-y-1">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                AES-256-GCM
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Browser-side Web Crypto message sealing
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                TLS 1.3 Auto
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Let&apos;s Encrypt HTTPS via Caddy proxy
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                Nylas v3
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hosted OAuth &amp; native Agent Accounts
              </p>
            </div>
            <div className="p-5 space-y-1">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                OpenAPI 3.1
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                HS256 JWT endpoints &amp; CSV audit logs
              </p>
            </div>
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Bento Grid */}
        <section
          id="capabilities"
          className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Built for teams that own their mail stack
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Every workspace combines human mailboxes, automated agent accounts, and verifiable
              cryptographic controls in a single web portal.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  01. Zero-Knowledge Encrypted Mail &amp; Smart Filters
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Encrypt outgoing messages in the browser with AES-256-GCM before transmission,
                  inspect ciphertext and SHA-256 key fingerprints inline, and automatically route
                  incoming threads by keyword, sender, domain, or wildcard pattern.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <span>Web Crypto API · Offline Sync Queue · Custom Routing Rules</span>
                <button
                  type="button"
                  onClick={() => handleOpenPortal('mail')}
                  className="font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Open Inbox
                </button>
              </div>
            </div>

            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  02. Nylas Agent Accounts
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Provision and manage dedicated agent inboxes directly via Nylas v3 custom grants
                  with zero OAuth friction, live inbox sync, and one-click sender switching.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>POST /v3/connect/custom</span>
                <button
                  type="button"
                  onClick={() => handleOpenPortal('agents')}
                  className="font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Manage Agents
                </button>
              </div>
            </div>

            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  03. Real-Time Collaboration &amp; Tasks
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Convert any message into a tracked task or calendar meeting, edit shared notes
                  over live WebSockets, and monitor teammate presence across time zones.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                WebSocket Sync · Shared Briefs · Calendar Bridge
              </div>
            </div>

            <div
              id="security"
              className="lg:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6"
            >
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  04. Audited REST API, Custom Domains &amp; Zero-Secret Frontend
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  All provider tokens stay strictly inside server-side environment secrets. Every
                  API mutation records an immutable audit event with correlation IDs, RFC-7807
                  problem details, and one-click CSV compliance export.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <span>HS256 JWT · SPF / DKIM / DMARC Tracking · Immutable Audit Log</span>
                <button
                  type="button"
                  onClick={() => handleOpenPortal('api')}
                  className="font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  View API &amp; Audit
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Domain Routing & Automatic SSL/TLS Table */}
        <section
          id="domains"
          className="py-14 border-t border-slate-200 dark:border-slate-800 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Domain Routing &amp; Automatic SSL
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Point these DNS records to your UpCloud server (<code className="font-mono">{DEFAULT_UPCLOUD_IP}</code>).
                Caddy provisions and renews Let&apos;s Encrypt TLS certificates automatically for both{' '}
                <code className="font-mono">{PRODUCT_WEBSITE_DOMAIN}</code> and{' '}
                <code className="font-mono">{PORTAL_DOMAIN}</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(`https://${PORTAL_DOMAIN}/api/v1/nylas/callback`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 self-start"
            >
              {copiedValue === `https://${PORTAL_DOMAIN}/api/v1/nylas/callback` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Copy Portal Nylas Callback URI
            </button>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-white dark:bg-[#0F1521]">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4">Target IPv4</th>
                  <th className="py-3 px-4">Route Role</th>
                  <th className="py-3 px-4">SSL / TLS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {dnsRecords.map((rec) => (
                  <tr key={rec.fqdn} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {rec.type}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-900 dark:text-white">
                      {rec.fqdn}
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => void handleCopy(rec.value)}
                        className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
                      >
                        <span>{rec.value}</span>
                        {copiedValue === rec.value ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {rec.purpose}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      {rec.ssl}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Custom Domain Onboarding Form */}
        <section
          id="onboarding"
          className="py-14 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-2">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Deploy on your domain
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Bring your organization domain for enforced DMARC, automatic Let&apos;s Encrypt SSL,
                and dedicated Nylas agent accounts.
              </p>
            </div>

            <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
              {formSubmitted ? (
                <div className="space-y-3">
                  <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Onboarding workspace ready
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Recorded configuration request for{' '}
                    <span className="font-mono text-xs">{contactEmail}</span>
                    {contactDomain ? ` (${contactDomain})` : ''}. Open{' '}
                    <span className="font-mono text-xs">{PORTAL_DOMAIN}</span> to manage domains
                    and agent grants directly.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleOpenPortal('mail')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
                  >
                    <span>Open {PORTAL_DOMAIN}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <form onSubmit={handleOnboardingSubmit} className="space-y-4">
                  {formError && (
                    <p
                      role="alert"
                      className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                    >
                      {formError}
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label
                        htmlFor="website-work-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Work Email
                      </label>
                      <input
                        id="website-work-email"
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="you@company.com"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="website-custom-domain"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Target Domain (Optional)
                      </label>
                      <input
                        id="website-custom-domain"
                        type="text"
                        value={contactDomain}
                        onChange={(e) => setContactDomain(e.target.value)}
                        placeholder="mail.company.com"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end">
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
                    >
                      Request Domain Setup
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
        <div className="max-w-6xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-display font-semibold text-slate-900 dark:text-white">
              {PRODUCT_WEBSITE_DOMAIN}
            </span>
            <span aria-hidden>·</span>
            <span>Portal: {PORTAL_DOMAIN}</span>
            <span aria-hidden>·</span>
            <span>© 2026 webmailclient.ai</span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleOpenPortal('mail')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Mail Portal
            </button>
            <button
              type="button"
              onClick={() => handleOpenPortal('agents')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Agent Accounts
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
