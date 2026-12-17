import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
} from 'lucide-react';
import { decryptMessageBody, encryptMessageBody, type EncryptedEnvelope } from '../lib/crypto';
import type { BillingPlanId } from '../lib/billing';

type SandboxTab = 'crypto' | 'filters' | 'savings';

interface InteractiveDemoSectionProps {
  onSelectPlan: (plan: BillingPlanId) => void;
  onOpenPortal: (section?: 'mail' | 'agents' | 'api') => void;
  standalone?: boolean;
}

const MESSAGE_PRESETS = [
  {
    id: 'term-sheet',
    label: 'Seed Term Sheet',
    passphrase: 'nordic-board-seal-2026',
    body: 'Attached is the revised Series Seed term sheet ($3.2M cap, pro-rata rights preserved). Please verify the SHA-256 fingerprint on Signal before countersigning.',
  },
  {
    id: 'security-brief',
    label: 'Security Disclosure',
    passphrase: 'secops-vault-key-94',
    body: 'Incident #418 contained at 04:12 UTC. Rotated all scoped HS256 JWT keys and exported the immutable CSV audit trail for external counsel review.',
  },
  {
    id: 'dpa-review',
    label: 'Customer DPA',
    passphrase: 'eu-privacy-team-key',
    body: 'Confirmed zero-knowledge posture: server only relays AES-256-GCM ciphertext and 96-bit IVs. No plaintext or passphrase ever touches storage.',
  },
];

const FILTER_PRESETS = [
  {
    id: 'sec',
    label: 'Security Alert',
    sender: 'disclosure@security-research.org',
    subject: '[URGENT] CVE-2026 verification & signed key rotation',
    encrypted: true,
  },
  {
    id: 'legal',
    label: 'Board & M&A',
    sender: 'partner@nordmarklaw.eu',
    subject: 'Confidential: Q4 Shareholder Agreement redlines',
    encrypted: true,
  },
  {
    id: 'ops',
    label: 'Support Agent Triage',
    sender: 'cto@acme-dev.io',
    subject: 'Custom domain DKIM verification & Nylas grant webhook',
    encrypted: false,
  },
];

function evaluateDemoRouting(sender: string, subject: string, encrypted: boolean) {
  const hay = `${sender} ${subject}`.toLowerCase();
  const matchedRules: string[] = [];
  let smartFolder = 'Team Shared';
  let suggestedAgent = 'ops@yourdomain.com';

  if (/urgent|cve|incident|disclosure/.test(hay)) {
    matchedRules.push('Security Severity Rule -> Priority Queue');
    smartFolder = 'Priority';
    suggestedAgent = 'security@yourdomain.com';
  }
  if (/legal|board|shareholder|redline|term sheet|m&a/.test(hay)) {
    matchedRules.push('Confidential Deal-Room Rule -> Encrypted Vault');
    smartFolder = 'Encrypted Vault';
    suggestedAgent = 'legal@yourdomain.com';
  } else if (encrypted) {
    matchedRules.push('Zero-Knowledge Encryption Guard -> Encrypted Vault Verified');
  }
  if (/dkim|nylas|webhook|support|billing|invoice/.test(hay)) {
    matchedRules.push('Wildcard Domain Rule (*@*) -> Agent Triage Queue');
    suggestedAgent = 'support@yourdomain.com';
  }
  if (matchedRules.length === 0) {
    matchedRules.push('Default Team Workspace Rule -> Team Shared');
  }

  return { smartFolder, suggestedAgent, matchedRules };
}

export function InteractiveDemoSection({
  onSelectPlan,
  onOpenPortal,
  standalone = false,
}: InteractiveDemoSectionProps) {
  const [tab, setTab] = useState<SandboxTab>('crypto');

  // Tab 1: Real Web Crypto AES-256-GCM Sandbox
  const [plaintext, setPlaintext] = useState(MESSAGE_PRESETS[0].body);
  const [passphrase, setPassphrase] = useState(MESSAGE_PRESETS[0].passphrase);
  const [envelope, setEnvelope] = useState<EncryptedEnvelope | null>(null);
  const [encrypting, setEncrypting] = useState(false);
  const [decryptPassphrase, setDecryptPassphrase] = useState(MESSAGE_PRESETS[0].passphrase);
  const [decryptedOutput, setDecryptedOutput] = useState<string | null>(null);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  // Tab 2: Smart Filter + Agent Routing Sandbox
  const [filterSender, setFilterSender] = useState(FILTER_PRESETS[0].sender);
  const [filterSubject, setFilterSubject] = useState(FILTER_PRESETS[0].subject);
  const [filterEncrypted, setFilterEncrypted] = useState(FILTER_PRESETS[0].encrypted);

  // Tab 3: Proton & Tuta Cost Calculator
  const [teamSeats, setTeamSeats] = useState<number>(8);
  const [calcBilling, setCalcBilling] = useState<'annual' | 'monthly'>('annual');

  const runEncrypt = async (textToSeal: string, keyToUse: string) => {
    if (!textToSeal.trim() || !keyToUse.trim()) return;
    setEncrypting(true);
    setDecryptedOutput(null);
    setDecryptError(null);
    try {
      const sealed = await encryptMessageBody(textToSeal, keyToUse);
      setEnvelope(sealed);
    } finally {
      setEncrypting(false);
    }
  };

  useEffect(() => {
    void runEncrypt(MESSAGE_PRESETS[0].body, MESSAGE_PRESETS[0].passphrase);
  }, []);

  const handleDecrypt = async (overridePassphrase?: string) => {
    if (!envelope) return;
    const candidate = overridePassphrase ?? decryptPassphrase;
    setDecryptError(null);
    try {
      const clear = await decryptMessageBody(envelope.ciphertext, envelope.iv, candidate);
      setDecryptedOutput(clear);
    } catch {
      setDecryptedOutput(null);
      setDecryptError(
        'Decryption rejected by AES-256-GCM authentication tag: passphrase mismatch or tampered ciphertext.'
      );
    }
  };

  const routing = evaluateDemoRouting(filterSender, filterSubject, filterEncrypted);

  // Economics comparison (USD/month)
  const recommendedPlan: BillingPlanId = teamSeats <= 3 ? 'starter' : 'pro';
  const webmailMonthly =
    recommendedPlan === 'starter'
      ? calcBilling === 'annual'
        ? 19
        : 24
      : calcBilling === 'annual'
        ? 49
        : 59;
  const protonBusinessMonthly = Math.round(teamSeats * 12.99);
  const protonEssentialsMonthly = Math.round(teamSeats * 6.99);
  const tutaBusinessMonthly = Math.round(teamSeats * 9.0);
  const annualSavingsVsProtonBiz = Math.max(0, (protonBusinessMonthly - webmailMonthly) * 12);

  return (
    <section
      id="demo"
      className={`${standalone ? 'py-10' : 'py-16 border-t border-slate-200 dark:border-slate-800'} space-y-8`}
    >
      <div className="flex flex-col gap-5">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            Live Browser Sandbox · No Account or Portal Password Required
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Test real AES-256-GCM encryption and compare Proton &amp; Tuta pricing live
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Every operation below runs locally inside your browser using the exact Web Crypto module
            that powers <span className="font-mono text-xs">portal.webmailclient.ai</span>.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Interactive product sandbox tabs"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F7F8FA] dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 w-fit max-w-full"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'crypto'}
            onClick={() => setTab('crypto')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'crypto'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            1. AES-256-GCM Sandbox
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'filters'}
            onClick={() => setTab('filters')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'filters'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            2. Smart Filters &amp; Agents
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'savings'}
            onClick={() => setTab('savings')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'savings'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            3. Proton / Tuta Calculator
          </button>
        </div>
      </div>

      {tab === 'crypto' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Sender Browser (Client-Side Sealing)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MESSAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setPlaintext(preset.body);
                      setPassphrase(preset.passphrase);
                      setDecryptPassphrase(preset.passphrase);
                      void runEncrypt(preset.body, preset.passphrase);
                    }}
                    className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-600"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="demo-plaintext"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Confidential Email Body
              </label>
              <textarea
                id="demo-plaintext"
                rows={4}
                value={plaintext}
                onChange={(e) => setPlaintext(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="demo-passphrase"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Shared Passphrase (PBKDF2-SHA256 · 100,000 iterations · never sent to server)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="demo-passphrase"
                  type="text"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
                <button
                  type="button"
                  disabled={encrypting}
                  onClick={() => {
                    setDecryptPassphrase(passphrase);
                    void runEncrypt(plaintext, passphrase);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{encrypting ? 'Sealing...' : 'Seal in Browser'}</span>
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Uses native <code className="font-mono">crypto.subtle.deriveKey</code> +{' '}
              <code className="font-mono">AES-GCM</code> with a fresh 96-bit IV per message.
            </p>
          </div>

          <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>What the Server Relays (Ciphertext Only)</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {envelope?.algorithm ?? 'AES-256-GCM'}
                </span>
              </div>

              {envelope && (
                <div className="space-y-2.5 text-xs font-mono bg-[#F7F8FA] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">SHA-256 Fingerprint: </span>
                    <span className="text-slate-900 dark:text-emerald-300 font-semibold">
                      {envelope.keyFingerprint}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">96-bit IV (Base64): </span>
                    <span className="text-slate-800 dark:text-slate-200">{envelope.iv}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block mb-1">
                      Ciphertext + GCM Auth Tag:
                    </span>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 break-all max-h-20 overflow-y-auto">
                      {envelope.ciphertext}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  aria-label="Recipient decryption passphrase"
                  type="text"
                  value={decryptPassphrase}
                  onChange={(e) => setDecryptPassphrase(e.target.value)}
                  placeholder="Enter passphrase to decrypt"
                  className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handleDecrypt()}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Decrypt Inline</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const wrong = 'wrong-passphrase-attempt';
                    setDecryptPassphrase(wrong);
                    void handleDecrypt(wrong);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 whitespace-nowrap"
                >
                  Test Wrong Key
                </button>
              </div>

              {decryptedOutput && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <p className="font-semibold inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    Verified Plaintext Decrypted Locally
                  </p>
                  <p className="leading-relaxed">{decryptedOutput}</p>
                </div>
              )}

              {decryptError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{decryptError}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'filters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <SlidersHorizontal className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>Simulate Incoming Team Thread</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {FILTER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setFilterSender(p.sender);
                      setFilterSubject(p.subject);
                      setFilterEncrypted(p.encrypted);
                    }}
                    className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-600"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sender Email
                </label>
                <input
                  type="text"
                  value={filterSender}
                  onChange={(e) => setFilterSender(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Subject Line
                </label>
                <input
                  type="text"
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterEncrypted}
                  onChange={(e) => setFilterEncrypted(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Client-sealed AES-256-GCM payload attached</span>
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Automated Smart Filter &amp; Nylas v3 Agent Routing Result
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#F7F8FA] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Assigned Smart Folder</p>
                  <p className="font-display text-base font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                    {routing.smartFolder}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#F7F8FA] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Reply Agent Identity</p>
                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white mt-1 break-all">
                    {routing.suggestedAgent}
                  </p>
                </div>
              </div>

              <ul className="space-y-2">
                {routing.matchedRules.map((rule) => (
                  <li
                    key={rule}
                    className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                No desktop Bridge daemon required — runs via Nylas v3 &amp; OpenAPI 3.1
              </span>
              <button
                type="button"
                onClick={() => onOpenPortal('agents')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                <span>Open Agent Console</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'savings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="demo-seat-slider"
                  className="text-xs font-semibold text-slate-900 dark:text-white"
                >
                  Your Team Size
                </label>
                <span className="font-mono text-lg font-bold tabular-nums text-blue-700 dark:text-blue-400">
                  {teamSeats} {teamSeats === 1 ? 'seat' : 'seats'}
                </span>
              </div>
              <input
                id="demo-seat-slider"
                type="range"
                min={1}
                max={25}
                value={teamSeats}
                onChange={(e) => setTeamSeats(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-mono">
                <span>1 founder</span>
                <span>3 (Starter max)</span>
                <span>12</span>
                <span>25 (Pro Team)</span>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCalcBilling('annual')}
                  className={`px-3 py-1 text-xs font-medium rounded-md ${
                    calcBilling === 'annual'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Annual billing
                </button>
                <button
                  type="button"
                  onClick={() => setCalcBilling('monthly')}
                  className={`px-3 py-1 text-xs font-medium rounded-md ${
                    calcBilling === 'monthly'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Monthly billing
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Proton &amp; Tuta charge per seat every time you hire a teammate or add a contractor.
                <strong className="text-slate-900 dark:text-white"> webmailclient.ai uses flat team tiers</strong>{' '}
                with native API access and Agent Accounts included.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] flex flex-col justify-between space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-lg border-2 border-blue-700 dark:border-blue-500 bg-[#F7F8FA] dark:bg-slate-900/70 space-y-1">
                <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                  webmailclient.ai ({recommendedPlan === 'starter' ? 'Starter' : 'Pro Team'})
                </p>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ${webmailMonthly}
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Flat rate · {recommendedPlan === 'starter' ? 'Up to 3 seats + 2 agents' : 'Up to 25 seats + 15 agents'}
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Proton Business Suite
                </p>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ${protonBusinessMonthly}
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Est. $12.99/seat · Essentials: ~${protonEssentialsMonthly}/mo
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Tuta Business (Est.)
                </p>
                <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ${tutaBusinessMonthly}
                  <span className="text-xs font-normal text-slate-500">/mo</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Est. $9/seat · No IMAP/OAuth sync or REST API
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {annualSavingsVsProtonBiz > 0 ? (
                  <span>
                    Switching saves approximately{' '}
                    <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                      ${annualSavingsVsProtonBiz.toLocaleString()}/year
                    </strong>{' '}
                    vs Proton Business Suite while unlocking OpenAPI 3.1 &amp; Agent Accounts.
                  </span>
                ) : (
                  <span>
                    Flat-rate pricing stays locked at <strong className="font-mono">${webmailMonthly}/mo</strong>{' '}
                    as you add teammates, custom domains, and AI agent inboxes.
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectPlan(recommendedPlan)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap shrink-0"
              >
                <span>
                  Start {recommendedPlan === 'starter' ? 'Starter' : 'Pro Team'} (${webmailMonthly}/mo)
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
