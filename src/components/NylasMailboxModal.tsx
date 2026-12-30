import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Link2,
  MailPlus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { buildDirectMailboxConnectUrl, buildPortalAddMailboxUrl } from '../lib/nylas';
import type { ConnectedMailbox, NylasProvider } from '../types/workspace';
import { NylasKeyConfigCard } from './NylasKeyConfigCard';

interface NylasMailboxModalProps {
  open: boolean;
  onClose: () => void;
  configured: boolean;
  apiBase: string;
  callbackUrl: string;
  apiKeyPreview: string | null;
  clientIdPreview: string | null;
  configSaving: boolean;
  mailboxes: ConnectedMailbox[];
  activeMailboxGrantId: string | null;
  loading: boolean;
  error: string | null;
  generatedUrl: string | null;
  initialEmail?: string;
  initialProvider?: NylasProvider;
  onSaveConfig: (input: {
    apiKey: string;
    clientId: string;
    apiUri?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onResetConfig: () => Promise<boolean>;
  onGenerateUrl: (provider: NylasProvider, loginHint?: string) => Promise<string | null>;
  onConnect: (provider: NylasProvider, loginHint?: string) => Promise<void>;
  onSyncMailbox: (grantId: string) => Promise<void>;
  onSelectMailbox: (grantId: string | null) => void;
  onDisconnectMailbox: (grantId: string) => Promise<void>;
}

const PROVIDERS: { id: NylasProvider; label: string; detail: string }[] = [
  { id: 'auto', label: 'Nylas Hosted Selector', detail: 'Choose any provider in Nylas' },
  { id: 'google', label: 'Google / Gmail', detail: 'Workspace & Gmail OAuth' },
  { id: 'microsoft', label: 'Microsoft 365', detail: 'Outlook & Exchange Online' },
  { id: 'imap', label: 'IMAP / Custom', detail: 'Custom domain mail servers' },
  { id: 'icloud', label: 'iCloud Mail', detail: 'Apple iCloud IMAP' },
];

export function NylasMailboxModal({
  open,
  onClose,
  configured,
  apiBase,
  callbackUrl,
  apiKeyPreview,
  clientIdPreview,
  configSaving,
  mailboxes,
  activeMailboxGrantId,
  loading,
  error,
  generatedUrl,
  initialEmail,
  initialProvider,
  onSaveConfig,
  onResetConfig,
  onGenerateUrl,
  onConnect,
  onSyncMailbox,
  onSelectMailbox,
  onDisconnectMailbox,
}: NylasMailboxModalProps) {
  const [provider, setProvider] = useState<NylasProvider>(initialProvider || 'auto');
  const [loginHint, setLoginHint] = useState(initialEmail || '');
  const [copiedTarget, setCopiedTarget] = useState<'auth' | 'direct' | 'portal' | 'callback' | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const prevOpenRef = useRef(false);
  const lastAutoKeyRef = useRef<string | null>(null);

  // Sync URL query params and auto-generate Nylas auth URL immediately when modal opens
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      const nextProvider = initialProvider || provider;
      const nextEmail = initialEmail !== undefined ? initialEmail : loginHint;
      if (initialProvider) setProvider(initialProvider);
      if (initialEmail !== undefined) setLoginHint(initialEmail);
      const cleaned = nextEmail.trim();
      const valid = cleaned && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned) ? cleaned : '';
      lastAutoKeyRef.current = `${nextProvider}|${valid}`;
      void onGenerateUrl(nextProvider, valid || undefined);
    }
    if (!open) {
      lastAutoKeyRef.current = null;
    }
    prevOpenRef.current = open;
  }, [open, initialEmail, initialProvider, provider, loginHint, onGenerateUrl]);

  // Keep generated URL in sync when provider or email changes while modal is open
  useEffect(() => {
    if (!open) return;
    const trimmed = loginHint.trim();
    // Avoid spamming requests mid-typing invalid partial emails; regenerate when empty or valid email
    if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return;
    }
    const nextKey = `${provider}|${trimmed}`;
    if (lastAutoKeyRef.current === nextKey) return;
    const timer = window.setTimeout(() => {
      lastAutoKeyRef.current = nextKey;
      void onGenerateUrl(provider, trimmed || undefined);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open, provider, loginHint, onGenerateUrl]);

  if (!open) return null;

  const effectiveCallback =
    callbackUrl && !callbackUrl.includes('localhost')
      ? callbackUrl
      : `${window.location.origin}/api/v1/nylas/callback`;

  const effectiveOrigin = (() => {
    try {
      return new URL(effectiveCallback).origin;
    } catch {
      return window.location.origin;
    }
  })();

  const trimmedEmail = loginHint.trim();
  const validEmail =
    trimmedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail) ? trimmedEmail : undefined;

  const directConnectUrl = buildDirectMailboxConnectUrl({
    origin: effectiveOrigin,
    email: validEmail,
    provider,
    usePlaceholderWhenEmpty: true,
  });

  const portalDeepLinkUrl = buildPortalAddMailboxUrl({
    origin: effectiveOrigin,
    email: validEmail,
    provider,
    usePlaceholderWhenEmpty: true,
  });

  const handleCopy = async (value: string, target: 'auth' | 'direct' | 'portal' | 'callback') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget((prev) => (prev === target ? null : prev)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConnect(provider, trimmedEmail || undefined);
  };

  const handleSync = async (grantId: string) => {
    setSyncingId(grantId);
    try {
      await onSyncMailbox(grantId);
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nylas-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MailPlus className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2
                id="nylas-modal-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
              >
                Nylas Authentication &amp; Mailboxes
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Enter or rotate your Nylas v3 API key in-app, generate a Hosted OAuth URL, or pass <code className="font-mono">?email=</code> as a URL variable.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Nylas mailbox manager"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left: In-App API Key Setup + Connect Mailbox & Generated URLs */}
          <div className="lg:col-span-7 p-5 space-y-4">
            <NylasKeyConfigCard
              compact
              configured={configured}
              apiBase={apiBase}
              apiKeyPreview={apiKeyPreview}
              clientIdPreview={clientIdPreview}
              saving={configSaving}
              onSaveConfig={onSaveConfig}
              onResetConfig={onResetConfig}
              onConfiguredSuccess={() => {
                void onGenerateUrl(provider, validEmail);
              }}
            />

            <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Add Mailbox with Nylas
              </h3>
              <span
                className={`text-[11px] font-medium ${
                  configured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {configured ? 'OAuth Ready' : 'Enter Nylas Key Above'}
              </span>
            </div>

            {error && configured && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs border rounded-lg leading-relaxed text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900"
              >
                {error}
              </div>
            )}

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Mail Provider
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {PROVIDERS.map((item) => {
                  const selected = provider === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProvider(item.id)}
                      aria-pressed={selected}
                      className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex flex-col gap-0.5 ${
                        selected
                          ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="text-xs font-medium text-slate-900 dark:text-white">
                        {item.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.detail}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-1">
              <label
                htmlFor="nylas-login-hint"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Account Email (Passed as <code className="font-mono text-[11px]">email</code> / <code className="font-mono text-[11px]">login_hint</code>)
              </label>
              <input
                id="nylas-login-hint"
                type="email"
                value={loginHint}
                onChange={(e) => setLoginHint(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {loading ? 'Generating Connect URL...' : 'Generate Connect URL'}
              </button>

              {generatedUrl && (
                <a
                  href={generatedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-950/70 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Nylas Sign-In
                </a>
              )}
            </div>

            {/* Generated OAuth URL + Email Variable Shareable Links */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                  <Link2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  Generated Connect URL
                </div>
                {validEmail && (
                  <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 truncate max-w-[200px]">
                    email={validEmail}
                  </span>
                )}
              </div>

              {/* 1. Live Nylas Hosted OAuth URL */}
              <div className="space-y-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Nylas Hosted OAuth URL (signed state{validEmail ? ` + login_hint=${validEmail}` : ''}):
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    aria-label="Generated Nylas OAuth URL"
                    value={
                      generatedUrl ||
                      (loading
                        ? 'Generating signed Nylas OAuth URL...'
                        : 'Enter your Nylas v3 API Key and Client ID above to generate a signed URL.')
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!generatedUrl}
                    onClick={() => generatedUrl && void handleCopy(generatedUrl, 'auth')}
                    aria-label="Copy generated Nylas OAuth URL"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded shrink-0 disabled:opacity-50"
                  >
                    {copiedTarget === 'auth' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedTarget === 'auth' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* 2. Password-free Shareable Add Mailbox URL accepting ?email= variable */}
              <div className="space-y-1 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add Mailbox URL (no portal password — pass <code className="font-mono">?email=</code> to open Nylas Grant directly):
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    aria-label="Add Mailbox URL with email variable"
                    value={portalDeepLinkUrl}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy(portalDeepLinkUrl, 'portal')}
                    aria-label="Copy Add Mailbox URL with email variable"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded shrink-0"
                  >
                    {copiedTarget === 'portal' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedTarget === 'portal' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              {/* 3. API Direct Redirect Endpoint */}
              <div className="space-y-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  API Redirect URL (HTTP 302 directly to Nylas Grant):
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    aria-label="Direct Connect URL with email variable"
                    value={directConnectUrl}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy(directConnectUrl, 'direct')}
                    aria-label="Copy direct connect URL with email variable"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded shrink-0"
                  >
                    {copiedTarget === 'direct' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedTarget === 'direct' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
            </div>

            {/* Server OAuth Callback URI Reference */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                <KeyRound className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                Nylas Callback URI
              </div>

              <div className="flex items-center gap-1.5">
                <code className="flex-1 min-w-0 truncate px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {effectiveCallback}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy(effectiveCallback, 'callback')}
                  aria-label="Copy Nylas callback URL"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded shrink-0"
                >
                  {copiedTarget === 'callback' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copiedTarget === 'callback' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                API Endpoint: <code className="font-mono">{apiBase}</code> · Register the callback URI above in Nylas Dashboard → Hosted Auth.
              </p>
            </div>
            </form>
          </div>

          {/* Right: Connected Mailboxes */}
          <div className="lg:col-span-5 p-5 flex flex-col min-h-0 space-y-3.5 bg-slate-50/50 dark:bg-[#0B0F17]/60">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Connected Mailboxes
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {mailboxes.length} linked
              </span>
            </div>

            {mailboxes.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-2">
                <ShieldCheck className="w-6 h-6 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No external mailboxes linked yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                  Open or share the generated Nylas OAuth URL on the left to sync live inbox threads, run Smart Filters, and send through your provider.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto pr-0.5">
                {mailboxes.map((mb) => {
                  const isActive = activeMailboxGrantId === mb.grantId;
                  return (
                    <div
                      key={mb.grantId}
                      className={`p-3.5 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-white dark:bg-[#111827] border-blue-600/60 dark:border-blue-500/60'
                          : 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {mb.email}
                            </span>
                            {isActive && (
                              <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                                Active Sender
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {mb.provider} · Grant {mb.grantId.slice(0, 10)}…
                            {mb.messageCount !== undefined ? ` · ${mb.messageCount} synced` : ''}
                          </p>
                          {mb.lastSyncedAt && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Last synced {new Date(mb.lastSyncedAt).toLocaleTimeString()}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => onSelectMailbox(mb.grantId)}
                              className="px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md"
                            >
                              Use
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSync(mb.grantId)}
                            disabled={syncingId === mb.grantId}
                            aria-label={`Sync mailbox ${mb.email}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${syncingId === mb.grantId ? 'animate-spin' : ''}`}
                            />
                            Sync
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDisconnectMailbox(mb.grantId)}
                            aria-label={`Disconnect mailbox ${mb.email}`}
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
