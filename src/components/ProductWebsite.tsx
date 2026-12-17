import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react';
import heroArtwork from '../assets/images/hero_webmailclient_architecture_1796380975177.jpg';
import workspaceArtwork from '../assets/images/service_encrypted_workspace_1796386096970.jpg';
import infraArtwork from '../assets/images/service_agent_infrastructure_1796386096984.jpg';
import {
  isProductionWebsiteHost,
  PORTAL_DOMAIN,
  PRODUCT_WEBSITE_DOMAIN,
} from '../lib/domains';
import { getSeoMetaForPath, resolveWebsitePage, type WebsitePageId } from '../lib/seo';
import { InteractiveDemoSection } from './InteractiveDemoSection';
import { SeoSubpages } from './SeoSubpages';

interface ProductWebsiteProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onEnterPortal: (initialSection?: 'mail' | 'agents' | 'api') => void;
}

type FeatureTabId = 'inbox' | 'agents' | 'collab' | 'security';
type BillingCycle = 'annual' | 'monthly';
type PlanId = 'starter' | 'pro' | 'enterprise';

interface FeatureModule {
  id: FeatureTabId;
  tabLabel: string;
  heading: string;
  summary: string;
  bullets: string[];
  portalRoute: 'mail' | 'agents' | 'api';
  ctaLabel: string;
  specLine: string;
}

const FEATURE_MODULES: FeatureModule[] = [
  {
    id: 'inbox',
    tabLabel: 'Encrypted Inbox',
    heading: 'Client-side AES-256-GCM webmail with automated Smart Filters',
    summary:
      'Every outgoing message is sealed inside the browser with Web Crypto AES-256-GCM before leaving your device. Teams inspect ciphertext, IVs, and SHA-256 key fingerprints directly inside the reader while custom Smart Filter rules route threads automatically by keyword, sender, domain, or wildcard.',
    bullets: [
      'Zero-knowledge browser sealing with PBKDF2-SHA256 key derivation and inline decryption',
      'Automated Smart Folders for Priority, Encrypted Vault, Team Shared, and custom rules',
      'Offline local cache with queued send buffer that flushes automatically when reconnected',
      'One-click conversion from any email thread into a tracked workspace task or calendar event',
    ],
    portalRoute: 'mail',
    ctaLabel: 'Open Mail Portal',
    specLine: 'Web Crypto API · Custom Routing Rules · Offline Sync Queue',
  },
  {
    id: 'agents',
    tabLabel: 'Agent Accounts',
    heading: 'Native Nylas v3 Agent Accounts alongside human OAuth mailboxes',
    summary:
      'Provision dedicated programmatic inboxes for support, operations, and AI workflows without OAuth consent screens. Manage every agent grant, monitor storage and inbox counts, sync live messages on demand, and switch sending identities directly from the compose bar.',
    bullets: [
      'Direct Nylas v3 custom grant creation and live grant directory sync',
      'Unified inbox combining Gmail, Microsoft 365, IMAP, and dedicated Agent Accounts',
      'Instant sender switching between personal mailboxes and verified agent addresses',
      'Zero provider keys in the browser—all Nylas tokens remain strictly server-side',
    ],
    portalRoute: 'agents',
    ctaLabel: 'Open Agent Console',
    specLine: 'Nylas v3 Grants · Custom Agent Inboxes · Live Sync',
  },
  {
    id: 'collab',
    tabLabel: 'Team Collaboration',
    heading: 'Shared briefs, real-time WebSocket chat, and time-zone calendar sync',
    summary:
      'Keep sensitive project coordination inside the same encrypted workspace as your inbox. Collaborate in encrypted team channels, co-edit live runbooks over WebSockets with live presence, and track linked deliverables on a unified task board.',
    bullets: [
      'Live WebSocket rooms and collaborative shared briefs synchronized across active teammates',
      'Time-zone-aware calendar meetings linked directly back to originating email threads',
      'Task board with priority triage, assignees, and terminal archive state protection',
      'Customizable executive overview dashboard with compliance coverage metrics',
    ],
    portalRoute: 'mail',
    ctaLabel: 'Explore Workspace',
    specLine: 'WebSocket Presence · Shared Briefs · Linked Calendar & Tasks',
  },
  {
    id: 'security',
    tabLabel: 'Portal Lock & API',
    heading: 'Password-gated dedicated portal with audited OpenAPI 3.1 REST endpoints',
    summary:
      'Each organization operates on its own password-protected portal domain with automatic Let’s Encrypt TLS 1.3 certificates, SPF/DKIM/DMARC verification tracking, scoped HS256 JWT tokens, and immutable CSV-exportable compliance audit logs.',
    bullets: [
      'Server-verified portal password gate backed by salted scrypt hashing and brute-force rate limiting',
      'Automatic HTTPS certificate issuance and renewal via Caddy on your dedicated domain',
      'Full OpenAPI 3.1 REST API with scoped JWT tokens, RFC-7807 error contracts, and API key provisioning',
      'Immutable audit trail recording every login, message mutation, rule change, and domain update',
    ],
    portalRoute: 'api',
    ctaLabel: 'Inspect API & Audit',
    specLine: 'Salted scrypt Gate · TLS 1.3 + HSTS · OpenAPI 3.1 Audit Log',
  },
];

interface PricingTier {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  recommended?: boolean;
  includes: string[];
  ctaLabel: string;
}

const PRICING_TIERS: PricingTier[] = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For founders and independent operators running a private encrypted mailbox.',
    monthlyPrice: 24,
    annualPrice: 19,
    includes: [
      'Up to 3 team seats on portal.webmailclient.ai',
      '2 Nylas v3 Agent Accounts + OAuth mailbox sync',
      'Client-side AES-256-GCM encryption & Smart Filters',
      'Password-protected portal access with rate limiting',
      '1 custom domain with automatic Let’s Encrypt TLS',
    ],
    ctaLabel: 'Start with Starter',
  },
  {
    id: 'pro',
    name: 'Pro Team',
    tagline: 'For growing teams unifying human mailboxes, AI agents, and audited APIs.',
    monthlyPrice: 59,
    annualPrice: 49,
    recommended: true,
    includes: [
      'Up to 25 team seats with role-based access controls',
      '15 Nylas v3 Agent Accounts & automated routing rules',
      'Real-time WebSocket collaboration, calendar & tasks',
      'Up to 5 custom domains with SPF/DKIM/DMARC tracking',
      'Scoped HS256 JWT REST API & CSV compliance audit exports',
    ],
    ctaLabel: 'Provision Pro Team',
  },
  {
    id: 'enterprise',
    name: 'Dedicated Cloud',
    tagline: 'Single-tenant UpCloud isolation, custom portal hostname, and SLA.',
    monthlyPrice: 179,
    annualPrice: 149,
    includes: [
      'Unlimited team seats on a dedicated UpCloud node',
      'Unlimited Nylas Agent Accounts & priority sync throughput',
      'Custom portal domain (portal.yourdomain.com) + auto TLS 1.3',
      'Environment-managed portal password secret & SSO enforcement',
      '99.95% uptime SLA with dedicated onboarding support',
    ],
    ctaLabel: 'Request Dedicated Node',
  },
];

const CUSTOMER_OUTCOMES = [
  {
    metric: '100% client-sealed',
    context: 'Zero plaintext stored for legal & board correspondence',
    quote:
      'We moved our M&A correspondence off shared generic inboxes onto a password-gated webmailclient.ai portal. Every sensitive thread is now sealed in the browser and auditable in CSV format in under a minute.',
    author: 'Hannah Lindqvist',
    role: 'General Counsel, Nordmark Advisory',
  },
  {
    metric: '42% faster triage',
    context: 'Automated Smart Filters + Nylas Agent Accounts in 30 days',
    quote:
      'Connecting our support agent inbox alongside engineering mailboxes eliminated manual forwarding. Custom keyword and domain rules sort incoming security reports before anyone opens their laptop.',
    author: 'David Okafor',
    role: 'Head of Security Operations, Kestrel Cloud',
  },
  {
    metric: 'Under 10 minutes',
    context: 'From DNS A-record update to live HTTPS portal deployment',
    quote:
      'Spinning up a dedicated UpCloud portal with automatic Let’s Encrypt SSL and a password lock gave our finance team an isolated mail workspace without hiring a full-time mail administrator.',
    author: 'Elena Morales',
    role: 'VP of Infrastructure, Veridian Freight',
  },
];

const FAQ_ITEMS = [
  {
    q: 'How does the portal password protection work?',
    a: 'Every deployment of portal.webmailclient.ai requires a server-verified password before any mailbox, agent grant, or workspace JWT token is released. Administrators can set the password via the PORTAL_ACCESS_PASSWORD environment secret or claim it once on first visit (stored exclusively as a salted scrypt hash) and lock or rotate it at any time.',
  },
  {
    q: 'What is the difference between webmailclient.ai and portal.webmailclient.ai?',
    a: 'webmailclient.ai is the public product and service website where teams evaluate capabilities, inspect security architecture, compare pricing, and request onboarding. portal.webmailclient.ai is the dedicated, password-protected application where authenticated users read encrypted mail, manage Nylas agent accounts, and access the REST API.',
  },
  {
    q: 'Can we connect both existing Gmail / Microsoft 365 accounts and Nylas Agent Accounts?',
    a: 'Yes. The portal supports Nylas v3 Hosted OAuth for human mailboxes as well as native Nylas custom grants for dedicated Agent Accounts (such as support@yourdomain.com or billing@yourdomain.com), all manageable inside one unified console.',
  },
  {
    q: 'How does end-to-end encryption work inside the webmail portal?',
    a: 'Messages are encrypted directly inside the browser using the Web Crypto API (AES-256-GCM with PBKDF2-SHA256 derived keys and unique per-message initialization vectors). Recipients verify SHA-256 key fingerprints and decrypt inline without exposing passphrases to the server.',
  },
  {
    q: 'How are SSL certificates and custom domains handled?',
    a: 'Dedicated UpCloud deployments run behind Caddy, which automatically provisions and renews Let’s Encrypt TLS 1.3 certificates with HSTS headers as soon as your DNS A records point to the server IP.',
  },
];

export function ProductWebsite({
  theme,
  onToggleTheme,
  onEnterPortal,
}: ProductWebsiteProps) {
  const [activePage, setActivePage] = useState<WebsitePageId>(() =>
    typeof window !== 'undefined' ? resolveWebsitePage(window.location.pathname) : 'home'
  );
  const [stripeEnabled, setStripeEnabled] = useState<boolean>(false);
  const [stripeDemoMode, setStripeDemoMode] = useState<boolean>(true);
  const [cryptoConfig, setCryptoConfig] = useState<{
    enabled: boolean;
    primaryMode: 'nowpayments' | 'direct-wallet' | 'unconfigured';
    nowPaymentsEnabled: boolean;
    nowPaymentsSandbox: boolean;
    directWalletEnabled: boolean;
    directWallets: Array<{
      code: string;
      symbol: string;
      name: string;
      network: string;
      address: string;
    }>;
  }>({
    enabled: false,
    primaryMode: 'unconfigured',
    nowPaymentsEnabled: false,
    nowPaymentsSandbox: false,
    directWalletEnabled: false,
    directWallets: [],
  });
  const [paymentMethod, setPaymentMethod] = useState<'crypto' | 'stripe'>('crypto');
  const [cryptoCurrency, setCryptoCurrency] = useState<
    'xmr' | 'any' | 'btc' | 'usdcsol' | 'usdcbase' | 'eth'
  >('xmr');
  const [cryptoRail, setCryptoRail] = useState<'auto' | 'nowpayments' | 'direct'>('auto');
  const [checkoutBanner, setCheckoutBanner] = useState<
    'success' | 'crypto-success' | 'canceled' | null
  >(() => {
    if (typeof window === 'undefined') return null;
    const status = new URLSearchParams(window.location.search).get('checkout');
    if (status === 'success' || status === 'crypto-success' || status === 'canceled') return status;
    return null;
  });
  const [returnedOrderId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('order_id');
  });

  const [heroLoaded, setHeroLoaded] = useState(true);
  const [workspaceImgLoaded, setWorkspaceImgLoaded] = useState(true);
  const [infraImgLoaded, setInfraImgLoaded] = useState(true);
  const [activeTab, setActiveTab] = useState<FeatureTabId>('inbox');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('pro');
  const [openFaqIndex, setOpenFaqIndex] = useState<number>(0);

  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [contactCompany, setContactCompany] = useState('');
  const [contactDomain, setContactDomain] = useState('');
  const [contactSeats, setContactSeats] = useState('5');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<{
    id: string;
    email: string;
    domain?: string;
    plan: string;
    billing: string;
    seats: number;
    demoSessionId?: string;
    message?: string;
  } | null>(null);
  const [cryptoCheckoutResult, setCryptoCheckoutResult] = useState<{
    mode: 'nowpayments' | 'direct-wallet' | 'crypto-request';
    checkoutUrl?: string;
    message?: string;
    fallbackReason?: string;
    order: {
      orderId: string;
      email: string;
      plan: string;
      billing: string;
      seats: number;
      amountUsd: number;
      currency: string;
      status: string;
      walletAddress?: string;
      walletNetwork?: string;
      paymentUri?: string;
      estimatedCryptoAmount?: string;
      spotRateUsd?: number;
      txHash?: string;
    };
  } | null>(null);
  const [txHashInput, setTxHashInput] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const managedDnsTemplate = [
    {
      type: 'A',
      fqdn: PRODUCT_WEBSITE_DOMAIN,
      target: 'Managed Edge / Assigned Node IPv4',
      purpose: `Public Website (https://${PRODUCT_WEBSITE_DOMAIN})`,
      ssl: "Auto TLS 1.3 (Let's Encrypt via Caddy)",
    },
    {
      type: 'A',
      fqdn: PORTAL_DOMAIN,
      target: 'Isolated Portal IPv4 (provided on activation)',
      purpose: `Encrypted Mail Portal & API (https://${PORTAL_DOMAIN})`,
      ssl: "Auto TLS 1.3 + HSTS Preload",
    },
    {
      type: 'TXT',
      fqdn: 'yourdomain.com',
      target: 'SPF + DKIM + DMARC verification records',
      purpose: 'Verified custom-domain deliverability & sender authentication',
      ssl: 'Automated DNS Health Check',
    },
  ];

  const onProdWebsite =
    typeof window !== 'undefined' && isProductionWebsiteHost(window.location.hostname);
  const currentFeature =
    FEATURE_MODULES.find((m) => m.id === activeTab) ?? FEATURE_MODULES[0];
  const selectedTierSpec =
    PRICING_TIERS.find((t) => t.id === selectedPlan) ?? PRICING_TIERS[1];
  const currentOrderTotalUsd =
    billingCycle === 'annual' ? selectedTierSpec.annualPrice * 12 : selectedTierSpec.monthlyPrice;

  const CRYPTO_CHOICES: Array<{
    code: 'xmr' | 'any' | 'btc' | 'usdcsol' | 'usdcbase' | 'eth';
    label: string;
    sublabel: string;
    featured?: boolean;
  }> = [
    { code: 'xmr', label: 'Monero (XMR)', sublabel: 'Privacy Default', featured: true },
    { code: 'any', label: '300+ Coins', sublabel: 'NOWPayments' },
    { code: 'btc', label: 'BTC', sublabel: 'Bitcoin' },
    { code: 'usdcsol', label: 'USDC (Sol)', sublabel: 'Solana SPL' },
    { code: 'usdcbase', label: 'USDC (Base)', sublabel: 'Base L2' },
    { code: 'eth', label: 'ETH', sublabel: 'Ethereum' },
  ];

  useEffect(() => {
    let active = true;
    fetch('/api/v1/billing/config')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          json: {
            data?: {
              stripeEnabled?: boolean;
              stripeDemoMode?: boolean;
              crypto?: {
                enabled?: boolean;
                primaryMode?: 'nowpayments' | 'direct-wallet' | 'unconfigured';
                nowPaymentsEnabled?: boolean;
                nowPaymentsSandbox?: boolean;
                directWalletEnabled?: boolean;
                directWallets?: Array<{
                  code: string;
                  symbol: string;
                  name: string;
                  network: string;
                  address: string;
                }>;
              };
            };
          } | null
        ) => {
          if (!active || !json?.data) return;
          setStripeEnabled(Boolean(json.data.stripeEnabled));
          setStripeDemoMode(json.data.stripeDemoMode !== false);
          if (json.data.crypto) {
            setCryptoConfig({
              enabled: Boolean(json.data.crypto.enabled),
              primaryMode: json.data.crypto.primaryMode || 'unconfigured',
              nowPaymentsEnabled: Boolean(json.data.crypto.nowPaymentsEnabled),
              nowPaymentsSandbox: Boolean(json.data.crypto.nowPaymentsSandbox),
              directWalletEnabled: Boolean(json.data.crypto.directWalletEnabled),
              directWallets: json.data.crypto.directWallets || [],
            });
          }
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const pageToPath: Record<WebsitePageId, string> = {
      home: '/',
      'compare-proton': '/compare/proton',
      'compare-tuta': '/compare/tuta',
      security: '/security',
      demo: '/demo',
    };
    const meta = getSeoMetaForPath(pageToPath[activePage]);
    document.title = meta.title;
  }, [activePage]);

  useEffect(() => {
    const onPopState = () => {
      setActivePage(resolveWebsitePage(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPage = useCallback(
    (page: WebsitePageId, hash?: string) => {
      setActivePage(page);
      const pathMap: Record<WebsitePageId, string> = {
        home: onProdWebsite ? '/' : '/website',
        'compare-proton': '/compare/proton',
        'compare-tuta': '/compare/tuta',
        security: '/security',
        demo: '/demo',
      };
      const targetUrl = hash ? `${pathMap[page]}#${hash}` : pathMap[page];
      if (typeof window !== 'undefined' && window.location.pathname + window.location.hash !== targetUrl) {
        window.history.pushState({}, '', targetUrl);
      }
      if (hash) {
        window.setTimeout(() => {
          const el = document.getElementById(hash);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 40);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [onProdWebsite]
  );

  const handleOpenPortal = (section: 'mail' | 'agents' | 'api' = 'mail') => {
    if (onProdWebsite) {
      window.location.assign(`https://${PORTAL_DOMAIN}`);
      return;
    }
    onEnterPortal(section);
  };

  const handleSelectPlan = (planId: PlanId) => {
    setSelectedPlan(planId);
    if (activePage !== 'home') {
      navigateToPage('home', 'start');
      return;
    }
    const el = document.getElementById('start');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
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

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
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
    setTxError(null);
    setSubmitting(true);
    try {
      if (paymentMethod === 'crypto') {
        const res = await fetch('/api/v1/billing/crypto/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            company: contactCompany.trim() || undefined,
            domain: domain || undefined,
            plan: selectedPlan,
            billing: billingCycle,
            seats: Number(contactSeats) || 5,
            currency: cryptoCurrency,
            rail: cryptoRail,
          }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: {
            mode: 'nowpayments' | 'direct-wallet' | 'crypto-request';
            checkoutUrl?: string;
            message?: string;
            fallbackReason?: string;
            order: {
              orderId: string;
              email: string;
              plan: string;
              billing: string;
              seats: number;
              amountUsd: number;
              currency: string;
              status: string;
              walletAddress?: string;
              walletNetwork?: string;
              paymentUri?: string;
              estimatedCryptoAmount?: string;
              spotRateUsd?: number;
              txHash?: string;
            };
          };
          detail?: string;
        };
        if (!res.ok || !json.data) {
          setFormError(json.detail || 'Could not initialize crypto checkout.');
          return;
        }
        setCryptoCheckoutResult(json.data);
        setSubmittedRecord(null);
        if (json.data.mode === 'nowpayments' && json.data.checkoutUrl) {
          window.location.assign(json.data.checkoutUrl);
        }
        return;
      }

      const res = await fetch('/api/v1/billing/checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          company: contactCompany.trim() || undefined,
          domain: domain || undefined,
          plan: selectedPlan,
          billing: billingCycle,
          seats: Number(contactSeats) || 5,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: {
          mode?: 'stripe' | 'stripe-demo' | 'inquiry';
          demoSessionId?: string;
          checkoutUrl?: string;
          message?: string;
          inquiry?: {
            id: string;
            email: string;
            domain?: string;
            plan: string;
            billing: string;
            seats: number;
          };
        };
        detail?: string;
      };
      if (!res.ok || !json.data) {
        setFormError(json.detail || 'Could not start checkout or provisioning.');
        return;
      }
      if (json.data.mode === 'stripe' && json.data.checkoutUrl) {
        window.location.assign(json.data.checkoutUrl);
        return;
      }
      if (json.data.inquiry) {
        setCryptoCheckoutResult(null);
        setSubmittedRecord({
          ...json.data.inquiry,
          demoSessionId: json.data.demoSessionId,
          message: json.data.message,
        });
      }
    } catch {
      setFormError('Network error while submitting your request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCryptoTxHash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cryptoCheckoutResult) return;
    const txHash = txHashInput.trim();
    if (!txHash) {
      setTxError('Paste your on-chain transaction hash to submit for verification.');
      return;
    }
    setTxError(null);
    setTxSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/billing/crypto/orders/${encodeURIComponent(cryptoCheckoutResult.order.orderId)}/submit-tx`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ txHash }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as {
        data?: { status: string; txHash: string };
        detail?: string;
        errors?: { txHash?: string };
      };
      if (!res.ok || !json.data) {
        setTxError(json.errors?.txHash || json.detail || 'Could not verify transaction hash format.');
        return;
      }
      setCryptoCheckoutResult((prev) =>
        prev
          ? {
              ...prev,
              order: {
                ...prev.order,
                status: json.data!.status,
                txHash: json.data!.txHash,
              },
            }
          : prev
      );
      setTxHashInput('');
    } catch {
      setTxError('Network error submitting transaction hash.');
    } finally {
      setTxSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateToPage('home')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {PRODUCT_WEBSITE_DOMAIN}
          </button>

          <nav
            aria-label="Product website navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <button
              type="button"
              onClick={() => navigateToPage('demo')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'demo' ? 'text-blue-700 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              Live Demo
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('compare-proton')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'compare-proton' ? 'text-blue-700 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              vs Proton
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('compare-tuta')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'compare-tuta' ? 'text-blue-700 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              vs Tuta
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('home', 'pricing')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => navigateToPage('security')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'security' ? 'text-blue-700 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              Security
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenPortal('mail')}
              className="hidden sm:inline-flex px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Open Portal
            </button>
            <button
              type="button"
              onClick={() => handleSelectPlan('pro')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Start Now
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-6xl mx-auto px-6">
        {(checkoutBanner === 'success' || checkoutBanner === 'crypto-success') && (
          <div
            role="status"
            className="mt-6 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              {checkoutBanner === 'crypto-success'
                ? `Crypto payment received${returnedOrderId ? ` (Order ${returnedOrderId})` : ''}! Your encrypted workspace activates automatically once NOWPayments confirms settlement—sign in at ${PORTAL_DOMAIN}.`
                : `Payment confirmed! Your encrypted workspace provisioning is active—check your email or sign in at ${PORTAL_DOMAIN}.`}
            </span>
            <button
              type="button"
              onClick={() => setCheckoutBanner(null)}
              className="underline font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {checkoutBanner === 'canceled' && (
          <div
            role="status"
            className="mt-6 p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <span>Checkout was canceled—no charge was made. Try the live browser sandbox below or pick any plan when ready.</span>
            <button
              type="button"
              onClick={() => setCheckoutBanner(null)}
              className="underline font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {activePage !== 'home' ? (
          <SeoSubpages
            page={activePage}
            onNavigate={navigateToPage}
            onSelectPlan={handleSelectPlan}
            onOpenPortal={handleOpenPortal}
          />
        ) : (
        <>
        {/* 01. Proposition — Hero Section */}
        <section className="py-14 lg:py-20 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                  Zero-Knowledge Team Webmail · Beyond Proton Mail &amp; Tuta
                </p>

                <h1 className="font-display font-bold tracking-tight text-slate-900 dark:text-white text-[clamp(2.2rem,3.9vw,3.35rem)] leading-[1.08] [text-wrap:balance]">
                  Encrypted team webmail with flat-rate seats, Nylas v3 sync, and zero Bridge headaches.
                </h1>

                <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  Built for privacy-first founders and small teams outgrowing Proton or Tuta. Seal
                  emails client-side with Web Crypto AES-256-GCM, unify Gmail/M365/IMAP and Nylas v3
                  Agent Accounts, and collaborate over live WebSockets—starting at{' '}
                  <strong className="text-slate-900 dark:text-white">$19/mo flat</strong>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#demo"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Lock className="w-4 h-4" />
                  <span>Try Live Encryption Sandbox</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#pricing"
                  className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Plans ($19–$49/mo)
                </a>
                <button
                  type="button"
                  onClick={() => navigateToPage('compare-proton')}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Compare vs Proton &amp; Tuta
                </button>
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
                      Password-protected mail portal at {PORTAL_DOMAIN}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-Width 4-Column Quantified Architecture Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
            <div className="p-4 sm:p-5 space-y-1 min-w-0">
              <p className="font-mono text-base sm:text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                AES-256-GCM
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Client-side Web Crypto sealing before transmit
              </p>
            </div>
            <div className="p-4 sm:p-5 space-y-1 min-w-0">
              <p className="font-mono text-base sm:text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                Password Gate
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Salted scrypt portal lock with rate limiting
              </p>
            </div>
            <div className="p-4 sm:p-5 space-y-1 min-w-0">
              <p className="font-mono text-base sm:text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                Nylas v3
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hosted OAuth &amp; native Agent Accounts
              </p>
            </div>
            <div className="p-4 sm:p-5 space-y-1 min-w-0">
              <p className="font-mono text-base sm:text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                TLS 1.3 Auto
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Let&apos;s Encrypt HTTPS + HSTS via Caddy
              </p>
            </div>
          </div>
        </section>

        {/* Live Zero-Login Interactive Sandbox (AES-256-GCM + Smart Filters + Proton/Tuta Savings) */}
        <InteractiveDemoSection
          onSelectPlan={handleSelectPlan}
          onOpenPortal={handleOpenPortal}
        />

        {/* 02. Interactive Full Product Description — Inside the Portal */}
        <section
          id="product"
          className="py-16 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="flex flex-col gap-5">
            <div className="max-w-3xl space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Full Product Description · Hosted at {PORTAL_DOMAIN}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                Everything inside the portal, operated for your organization
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Instead of stitching together separate webmail clients, automation scripts, and
                compliance loggers, your team logs into one password-locked web portal built for
                encrypted communication and agent-driven mail operations.
              </p>
            </div>

            {/* Functional Segmented Module Switcher */}
            <div
              role="tablist"
              aria-label="Portal product modules"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F7F8FA] dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 w-fit max-w-full"
            >
              {FEATURE_MODULES.map((mod) => {
                const active = mod.id === activeTab;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(mod.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mod.tabLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white leading-snug">
                  {currentFeature.heading}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentFeature.summary}
                </p>
                <ul className="space-y-2.5 pt-2">
                  {currentFeature.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200"
                    >
                      <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {currentFeature.specLine}
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenPortal(currentFeature.portalRoute)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <span>{currentFeature.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="w-full h-full min-h-[300px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0F1521]">
                {workspaceImgLoaded ? (
                  <img
                    src={workspaceArtwork}
                    alt="Minimalist desktop workstation displaying the webmailclient.ai encrypted inbox interface"
                    referrerPolicy="no-referrer"
                    onError={() => setWorkspaceImgLoaded(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {PORTAL_DOMAIN}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Unified encrypted webmail &amp; agent inbox console
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 03. Core Service Capabilities — Asymmetric Bento Grid */}
        <section
          id="capabilities"
          className="py-16 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Built for teams that own their mail stack
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Every workspace includes full mailbox encryption, live Nylas v3 agent provisioning,
              real-time team rooms, and an auditable REST API without vendor lock-in.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  01. Zero-Knowledge Encrypted Mail &amp; Smart Filters
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Seal messages in the browser using AES-256-GCM before transmission, verify SHA-256
                  key fingerprints inline, and automatically organize incoming mail with custom
                  Smart Filter rules that execute on every live sync.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <span>Web Crypto API · Offline Sync Queue · Wildcard Routing</span>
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
                  02. Nylas v3 Agent Accounts
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Create and manage dedicated agent inboxes on your verified domain with live grant
                  sync, usage tracking, and one-click sender switching.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Custom Grants · Live Sync</span>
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
                  Turn emails into scheduled meetings or assigned tasks, co-edit shared operational
                  notes over live WebSockets, and monitor teammate presence across time zones.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                WebSocket Sync · Shared Briefs · Calendar Bridge
              </div>
            </div>

            <div className="lg:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  04. Password-Protected Portal, Audited REST API &amp; Compliance
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  Lock the entire portal behind a server-verified password before any session token
                  is issued. Every API call produces correlation IDs, RFC-7807 error details, and
                  immutable audit records exportable as CSV.
                </p>
              </div>
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <span>scrypt Portal Lock · HS256 JWT · CSV Compliance Export</span>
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

        {/* 04. Proof & Customer Outcomes (Adjacent to Capabilities) */}
        <section className="py-16 border-t border-slate-200 dark:border-slate-800 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Measured results in security-sensitive operations
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              How legal, security, and infrastructure teams use {PRODUCT_WEBSITE_DOMAIN} to isolate
              confidential mail and automate agent workflows.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {CUSTOMER_OUTCOMES.map((item) => (
              <figure
                key={item.author}
                className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-6"
              >
                <div className="space-y-3">
                  <div>
                    <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                      {item.metric}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.context}
                    </p>
                  </div>
                  <blockquote className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;{item.quote}&rdquo;
                  </blockquote>
                </div>
                <figcaption className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">{item.author}</p>
                  <p className="text-slate-500 dark:text-slate-400">{item.role}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* 05. Service Pricing Plans */}
        <section
          id="pricing"
          className="py-16 border-t border-slate-200 dark:border-slate-800 space-y-8"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Transparent service pricing
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Every plan includes automatic Let&apos;s Encrypt TLS 1.3, browser-side AES-256-GCM
                encryption, and password-gated access to your portal. Pay privately with{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">Monero (XMR)</strong>{' '}
                or 300+ cryptocurrencies via NOWPayments &amp; direct non-custodial wallets.
              </p>
            </div>

            <div
              role="group"
              aria-label="Billing interval"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F7F8FA] dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 self-start"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  billingCycle === 'monthly'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  billingCycle === 'annual'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Annual (Save 18%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {PRICING_TIERS.map((tier) => {
              const price = billingCycle === 'annual' ? tier.annualPrice : tier.monthlyPrice;
              const isSelected = selectedPlan === tier.id;
              return (
                <div
                  key={tier.id}
                  className={`p-6 rounded-xl border flex flex-col justify-between space-y-6 ${
                    tier.recommended
                      ? 'border-blue-700 dark:border-blue-500 bg-[#F7F8FA] dark:bg-[#0F1521]'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {tier.recommended ? 'Most Selected · Managed Portal' : 'Managed Service Plan'}
                      </p>
                      <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                        {tier.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {tier.tagline}
                      </p>
                    </div>

                    <div className="pt-2 flex items-baseline gap-1.5">
                      <span className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                        ${price}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        / month {billingCycle === 'annual' ? 'billed annually' : 'billed monthly'}
                      </span>
                    </div>

                    <ul className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                      {tier.includes.map((line) => (
                        <li
                          key={line}
                          className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200"
                        >
                          <Check className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectPlan(tier.id)}
                    className={`w-full py-2.5 px-4 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      tier.recommended || isSelected
                        ? 'bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tier.ctaLabel}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* 06. Security Architecture, Dedicated Infrastructure & Live Domain SSL */}
        <section
          id="security"
          className="py-16 border-t border-slate-200 dark:border-slate-800 space-y-10"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-5">
              <div className="w-full h-full min-h-[260px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0F1521]">
                {infraImgLoaded ? (
                  <img
                    src={infraArtwork}
                    alt="Minimalist European private cloud data center hall hosting dedicated webmailclient.ai servers"
                    referrerPolicy="no-referrer"
                    onError={() => setInfraImgLoaded(false)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 text-xs text-slate-500">
                    Isolated UpCloud Infrastructure · Automatic TLS 1.3
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Zero-Knowledge Cryptography · Automatic TLS 1.3 · Portal Password Gate
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  Isolated hosting and verifiable domain security
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Every production portal runs on isolated UpCloud infrastructure fronted by Caddy
                  for automatic Let&apos;s Encrypt TLS 1.3 issuance and strict HSTS headers. Your
                  dedicated node IPv4 is assigned privately upon activation, and all provider keys
                  and scrypt-hashed portal passwords stay strictly server-side.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => navigateToPage('security')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <span>Read full Cryptographic Architecture &amp; Threat Model</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="min-w-0 text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                  <p className="font-medium text-slate-900 dark:text-white">
                    Nylas v3 OAuth Callback Pattern
                  </p>
                  <p className="font-mono text-[11px] break-all">
                    https://{PORTAL_DOMAIN}/api/v1/nylas/callback
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(`https://${PORTAL_DOMAIN}/api/v1/nylas/callback`)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  {copiedValue === `https://${PORTAL_DOMAIN}/api/v1/nylas/callback` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy Callback URI
                </button>
              </div>
            </div>
          </div>

          <div className="w-full max-w-full border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-white dark:bg-[#0F1521]">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Host Pattern</th>
                  <th className="py-3 px-4">Provisioned Target</th>
                  <th className="py-3 px-4">Route Role</th>
                  <th className="py-3 px-4">SSL / Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {managedDnsTemplate.map((rec) => (
                  <tr key={rec.fqdn} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {rec.type}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-900 dark:text-white">
                      {rec.fqdn}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {rec.target}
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

        {/* 07. Frequently Asked Questions */}
        <section
          id="faq"
          className="py-16 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          <div className="lg:col-span-4 space-y-2">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Common questions
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Technical answers on switching from Proton or Tuta, portal password protection, Nylas
              v3 agent accounts, and dedicated domain encryption.
            </p>
          </div>

          <div className="lg:col-span-8 divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left"
                  >
                    <span className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed pr-6">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 08. Conversion — Crypto Primary Checkout (Monero XMR & NOWPayments) + Stripe Demo */}
        <section
          id="start"
          className="py-16 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>Live Crypto Checkout · Monero (XMR) &amp; 300+ Coins</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Pay privately with crypto &amp; launch in minutes
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Start on Starter ($19/mo for 3 seats) or Pro Team ($49/mo for up to 25 seats + 15
                Nylas v3 Agent Accounts) with automatic Let&apos;s Encrypt TLS 1.3 and browser-side
                AES-256-GCM sealing. Settle privately in{' '}
                <strong className="font-semibold text-slate-900 dark:text-white">Monero (XMR)</strong>{' '}
                or 300+ coins via NOWPayments hosted invoices or direct non-custodial wallet transfer.
              </p>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-2 text-xs">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Privacy-First Payment Rails</span>
                </div>
                <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
                  <li>
                    <strong className="text-slate-900 dark:text-white">Monero (XMR) Default:</strong>{' '}
                    Ring-signature private settlement with zero card trail.
                  </li>
                  <li>
                    <strong className="text-slate-900 dark:text-white">NOWPayments + Direct Fallback:</strong>{' '}
                    Hosted 300+ coin checkout with HMAC-SHA512 IPN verification plus direct wallet support.
                  </li>
                  <li>
                    <strong className="text-slate-900 dark:text-white">Stripe Card Billing:</strong>{' '}
                    {stripeEnabled && !stripeDemoMode
                      ? 'Live alongside crypto checkout.'
                      : 'Available in Demo Preview mode while crypto checkout is live.'}
                  </li>
                </ul>
              </div>

              <div className="pt-1 flex flex-col items-start gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenPortal('mail')}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  <span>Already have portal access? Open {PORTAL_DOMAIN}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <div className="flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <button
                    type="button"
                    onClick={() => navigateToPage('compare-proton')}
                    className="hover:text-blue-700 dark:hover:text-blue-400 underline underline-offset-4"
                  >
                    Migrating from Proton Mail?
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToPage('compare-tuta')}
                    className="hover:text-blue-700 dark:hover:text-blue-400 underline underline-offset-4"
                  >
                    Migrating from Tuta?
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
              {cryptoCheckoutResult ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {cryptoCheckoutResult.mode === 'direct-wallet'
                          ? 'Direct Non-Custodial Wallet Settlement'
                          : cryptoCheckoutResult.mode === 'nowpayments'
                            ? 'NOWPayments Hosted Crypto Invoice'
                            : 'Crypto Payment Order Queued'}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-0.5">
                        Order {cryptoCheckoutResult.order.orderId}
                      </h3>
                    </div>
                    <span className="px-2.5 py-1 text-xs font-mono font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                      ${cryptoCheckoutResult.order.amountUsd} USD ·{' '}
                      {cryptoCheckoutResult.order.currency.toUpperCase()}
                    </span>
                  </div>

                  {cryptoCheckoutResult.fallbackReason && (
                    <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2">
                      Switched automatically to Direct Non-Custodial Wallet fallback ({cryptoCheckoutResult.fallbackReason}).
                    </p>
                  )}

                  {cryptoCheckoutResult.mode === 'nowpayments' && cryptoCheckoutResult.checkoutUrl && (
                    <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                      <p>
                        Your NOWPayments invoice is ready for{' '}
                        <span className="font-mono text-xs text-slate-900 dark:text-white">
                          {cryptoCheckoutResult.order.email}
                        </span>{' '}
                        ({cryptoCheckoutResult.order.plan.toUpperCase()} ·{' '}
                        {cryptoCheckoutResult.order.billing}). Complete payment in{' '}
                        <strong>{cryptoCheckoutResult.order.currency.toUpperCase()}</strong> or any
                        supported coin—activation triggers automatically via verified IPN webhook.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <a
                          href={cryptoCheckoutResult.checkoutUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white"
                        >
                          <span>Open NOWPayments Checkout</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setCryptoCheckoutResult(null)}
                          className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        >
                          Start another order
                        </button>
                      </div>
                    </div>
                  )}

                  {cryptoCheckoutResult.mode === 'direct-wallet' && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            Network:{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {cryptoCheckoutResult.order.walletNetwork}
                            </strong>
                          </span>
                          {cryptoCheckoutResult.order.estimatedCryptoAmount && (
                            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              ≈ {cryptoCheckoutResult.order.estimatedCryptoAmount}{' '}
                              {cryptoCheckoutResult.order.currency.toUpperCase()}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1">
                          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                            Send exact USD equivalent to this non-custodial address:
                          </span>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 break-all">
                              {cryptoCheckoutResult.order.walletAddress}
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy(cryptoCheckoutResult.order.walletAddress || '')
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>
                                {copiedValue === cryptoCheckoutResult.order.walletAddress
                                  ? 'Copied'
                                  : 'Copy'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {cryptoCheckoutResult.order.paymentUri && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                            <a
                              href={cryptoCheckoutResult.order.paymentUri}
                              className="inline-flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>Open in Local Wallet App</span>
                            </a>
                            <span className="text-slate-500 dark:text-slate-400">
                              Ref: <span className="font-mono">{cryptoCheckoutResult.order.orderId}</span>
                            </span>
                          </div>
                        )}
                      </div>

                      {cryptoCheckoutResult.order.status === 'tx_submitted' &&
                      cryptoCheckoutResult.order.txHash ? (
                        <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 space-y-2 text-xs text-emerald-900 dark:text-emerald-200">
                          <p className="font-semibold flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Transaction hash submitted for confirmation</span>
                          </p>
                          <p className="font-mono break-all text-emerald-800 dark:text-emerald-300">
                            TX: {cryptoCheckoutResult.order.txHash}
                          </p>
                          <p>
                            Your workspace activation for{' '}
                            <span className="font-mono">{cryptoCheckoutResult.order.email}</span> is
                            queued for on-chain verification.
                          </p>
                        </div>
                      ) : (
                        <form
                          onSubmit={(e) => void handleSubmitCryptoTxHash(e)}
                          className="space-y-2.5"
                        >
                          <label
                            htmlFor="crypto-tx-hash"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            Already sent? Paste your transaction hash (TXID) to speed up activation:
                          </label>
                          {txError && (
                            <p
                              role="alert"
                              className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                            >
                              {txError}
                            </p>
                          )}
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              id="crypto-tx-hash"
                              type="text"
                              value={txHashInput}
                              onChange={(e) => setTxHashInput(e.target.value)}
                              placeholder="64-character Monero / BTC TXID or 0x hash..."
                              className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="submit"
                              disabled={txSubmitting}
                              className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white whitespace-nowrap shrink-0"
                            >
                              {txSubmitting ? 'Submitting...' : 'Submit TX Hash'}
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => handleOpenPortal('mail')}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
                        >
                          <span>Open {PORTAL_DOMAIN}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCryptoCheckoutResult(null);
                            setTxHashInput('');
                            setTxError(null);
                          }}
                          className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        >
                          Configure another order
                        </button>
                      </div>
                    </div>
                  )}

                  {cryptoCheckoutResult.mode === 'crypto-request' && (
                    <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                      <p>
                        Your crypto order (<span className="font-mono text-xs">{cryptoCheckoutResult.order.orderId}</span>) for{' '}
                        <span className="font-mono text-xs">{cryptoCheckoutResult.order.email}</span>{' '}
                        ({cryptoCheckoutResult.order.plan.toUpperCase()} ·{' '}
                        {cryptoCheckoutResult.order.billing} · ${cryptoCheckoutResult.order.amountUsd}{' '}
                        USD in {cryptoCheckoutResult.order.currency.toUpperCase()}) is recorded. We
                        will send your private Monero (XMR) / NOWPayments invoice link immediately.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenPortal('mail')}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
                        >
                          <span>Open {PORTAL_DOMAIN}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCryptoCheckoutResult(null)}
                          className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        >
                          Edit order
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : submittedRecord ? (
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs font-medium text-amber-800 dark:text-amber-300">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Stripe Demo Preview · No Card Charged</span>
                  </div>
                  <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Demo session simulated ({submittedRecord.demoSessionId || submittedRecord.id})
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Workspace details captured for{' '}
                    <span className="font-mono text-xs">{submittedRecord.email}</span> (
                    {submittedRecord.plan.toUpperCase()} · {submittedRecord.billing} ·{' '}
                    {submittedRecord.seats} seats
                    {submittedRecord.domain ? ` · ${submittedRecord.domain}` : ''}).{' '}
                    {submittedRecord.message ||
                      'Stripe card billing is currently in Demo Preview mode. Switch to Monero (XMR) or crypto checkout for instant live activation.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedRecord(null);
                        setPaymentMethod('crypto');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white"
                    >
                      <Coins className="w-3.5 h-3.5" />
                      <span>Activate Now with Monero (XMR) / Crypto</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmittedRecord(null)}
                      className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      Back to form
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleOnboardingSubmit(e)} className="space-y-4">
                  {/* Payment Method Switcher: Crypto Primary + Stripe Demo */}
                  <div
                    role="tablist"
                    aria-label="Payment method"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={paymentMethod === 'crypto'}
                      onClick={() => {
                        setPaymentMethod('crypto');
                        setFormError(null);
                      }}
                      className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                        paymentMethod === 'crypto'
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Coins className="w-4 h-4 shrink-0" />
                        <span>Pay with Crypto (XMR)</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] rounded font-mono ${
                          paymentMethod === 'crypto'
                            ? 'bg-emerald-900/40 text-emerald-100'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                        }`}
                      >
                        Live
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={paymentMethod === 'stripe'}
                      onClick={() => {
                        setPaymentMethod('stripe');
                        setFormError(null);
                      }}
                      className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                        paymentMethod === 'stripe'
                          ? 'bg-slate-900 dark:bg-slate-700 text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <CreditCard className="w-4 h-4 shrink-0" />
                        <span>Card via Stripe</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] rounded font-mono ${
                          paymentMethod === 'stripe'
                            ? 'bg-amber-400/20 text-amber-200'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {stripeEnabled && !stripeDemoMode ? 'Live' : 'Demo'}
                      </span>
                    </button>
                  </div>

                  {paymentMethod === 'stripe' && (!stripeEnabled || stripeDemoMode) && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      <strong>Stripe Demo Mode:</strong> Card checkout runs in preview mode right
                      now (no charge is made). For immediate live workspace activation, choose{' '}
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('crypto')}
                        className="underline font-semibold"
                      >
                        Pay with Crypto (Monero XMR &amp; 300+ coins)
                      </button>
                      .
                    </div>
                  )}

                  {paymentMethod === 'crypto' && (
                    <div className="space-y-3 p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Select Cryptocurrency
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {cryptoConfig.nowPaymentsEnabled && cryptoConfig.directWalletEnabled
                            ? 'NOWPayments + Direct Wallet Ready'
                            : cryptoConfig.nowPaymentsEnabled
                              ? cryptoConfig.nowPaymentsSandbox
                                ? 'NOWPayments Sandbox Active'
                                : 'NOWPayments Live (300+ Coins)'
                              : cryptoConfig.directWalletEnabled
                                ? 'Direct Non-Custodial Wallet Live'
                                : 'NOWPayments + Direct XMR Fallback'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {CRYPTO_CHOICES.map((coin) => {
                          const selected = cryptoCurrency === coin.code;
                          return (
                            <button
                              key={coin.code}
                              type="button"
                              onClick={() => setCryptoCurrency(coin.code)}
                              className={`p-2.5 rounded-lg border text-left transition-colors ${
                                selected
                                  ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-slate-300 dark:hover:border-slate-600'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                                  {coin.label}
                                </span>
                                {coin.featured && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                    XMR
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {coin.sublabel}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {cryptoConfig.nowPaymentsEnabled && cryptoConfig.directWalletEnabled && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">Checkout rail:</span>
                          {(
                            [
                              { id: 'auto', label: 'NOWPayments Hosted (Auto)' },
                              { id: 'direct', label: 'Direct Non-Custodial Wallet' },
                            ] as const
                          ).map((option) => (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => setCryptoRail(option.id)}
                              className={`px-2.5 py-1 rounded-md border text-xs font-medium ${
                                cryptoRail === option.id
                                  ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {option.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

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
                        placeholder="founder@company.com"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="website-company"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Organization Name
                      </label>
                      <input
                        id="website-company"
                        type="text"
                        value={contactCompany}
                        onChange={(e) => setContactCompany(e.target.value)}
                        placeholder="Acme Privacy Labs"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label
                        htmlFor="website-custom-domain"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Custom Domain (Optional)
                      </label>
                      <input
                        id="website-custom-domain"
                        type="text"
                        value={contactDomain}
                        onChange={(e) => setContactDomain(e.target.value)}
                        placeholder="portal.company.com"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="website-plan"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Service Plan
                      </label>
                      <select
                        id="website-plan"
                        value={selectedPlan}
                        onChange={(e) => setSelectedPlan(e.target.value as PlanId)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      >
                        <option value="starter">
                          Starter (${billingCycle === 'annual' ? '19' : '24'}/mo · 3 seats)
                        </option>
                        <option value="pro">
                          Pro Team (${billingCycle === 'annual' ? '49' : '59'}/mo · 25 seats)
                        </option>
                        <option value="enterprise">
                          Dedicated (${billingCycle === 'annual' ? '149' : '179'}/mo · Unlimited)
                        </option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="website-seats"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Team Seats
                      </label>
                      <input
                        id="website-seats"
                        type="number"
                        min={1}
                        max={500}
                        value={contactSeats}
                        onChange={(e) => setContactSeats(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        Total: ${currentOrderTotalUsd} USD
                      </span>{' '}
                      ({billingCycle === 'annual' ? '12 months · save 18%' : 'monthly'}) ·{' '}
                      {paymentMethod === 'crypto'
                        ? cryptoCurrency === 'xmr'
                          ? 'Monero (XMR) private checkout'
                          : cryptoCurrency === 'any'
                            ? '300+ coins via NOWPayments'
                            : `${cryptoCurrency.toUpperCase()} settlement`
                        : 'Stripe Demo Preview'}
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg disabled:opacity-60 text-white whitespace-nowrap shrink-0 transition-colors ${
                        paymentMethod === 'crypto'
                          ? 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500'
                          : 'bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                      }`}
                    >
                      {paymentMethod === 'crypto' ? (
                        <Coins className="w-3.5 h-3.5" />
                      ) : (
                        <CreditCard className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {submitting
                          ? 'Creating Invoice...'
                          : paymentMethod === 'crypto'
                            ? cryptoCurrency === 'xmr'
                              ? `Pay $${currentOrderTotalUsd} in Monero (XMR)`
                              : `Pay $${currentOrderTotalUsd} with Crypto`
                            : stripeEnabled && !stripeDemoMode
                              ? 'Continue to Stripe Checkout'
                              : 'Preview Stripe Checkout (Demo)'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
        </>
        )}
      </main>

      {/* Quiet Footer with Full SEO Crawlable Navigation */}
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

          <div className="flex items-center gap-4 flex-wrap">
            <a
              href="/demo"
              onClick={(e) => {
                e.preventDefault();
                navigateToPage('demo');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Live Demo
            </a>
            <a
              href="/compare/proton"
              onClick={(e) => {
                e.preventDefault();
                navigateToPage('compare-proton');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              vs Proton
            </a>
            <a
              href="/compare/tuta"
              onClick={(e) => {
                e.preventDefault();
                navigateToPage('compare-tuta');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              vs Tuta
            </a>
            <a
              href="/security"
              onClick={(e) => {
                e.preventDefault();
                navigateToPage('security');
              }}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Security
            </a>
            <button
              type="button"
              onClick={() => handleOpenPortal('mail')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Mail Portal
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
