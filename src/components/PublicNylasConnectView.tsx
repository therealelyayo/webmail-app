import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, MailPlus, ShieldCheck } from 'lucide-react';
import type { NylasProvider } from '../types/workspace';

interface PublicNylasConnectViewProps {
  email?: string;
  provider?: NylasProvider;
  onOpenPortal: () => void;
}

export function PublicNylasConnectView({
  email,
  provider = 'auto',
  onOpenPortal,
}: PublicNylasConnectViewProps) {
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ provider });
        if (email) params.set('email', email);
        const res = await fetch(`/api/v1/nylas/auth-url?${params.toString()}`);
        const json = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          url?: string | null;
          detail?: string;
        };
        if (cancelled) return;
        if (!res.ok || !json.url) {
          setError(
            json.detail ||
              'Nylas API key is not configured yet. Sign in to the portal and enter your Nylas v3 API Key and Client ID in-app.'
          );
          setLoading(false);
          return;
        }

        setAuthUrl(json.url);
        setLoading(false);

        const qs = new URLSearchParams(window.location.search);
        const skipAutoRedirect = qs.get('noRedirect') === '1';
        let isTopWindow = true;
        try {
          isTopWindow = window.self === window.top;
        } catch {
          isTopWindow = false;
        }

        if (isTopWindow && !skipAutoRedirect) {
          setRedirecting(true);
          window.location.replace(json.url);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach the Nylas OAuth endpoint. Please try again.');
          setLoading(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [email, provider]);

  const handleCopy = async () => {
    if (!authUrl) return;
    try {
      await navigator.clipboard.writeText(authUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F7F8FA] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <main className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex items-center justify-center shrink-0">
            <MailPlus className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Connect Mailbox with Nylas
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {email
                ? `Authorizing ${email} directly through Nylas Hosted OAuth — no portal password needed.`
                : 'Continue directly to the Nylas Hosted OAuth grant page — no portal password needed.'}
            </p>
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-2.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
            Generating signed Nylas grant URL...
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 leading-relaxed"
          >
            {error}
          </div>
        )}

        {authUrl && (
          <div className="space-y-3.5">
            {redirecting && (
              <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                Redirecting you to the Nylas grant page...
              </div>
            )}

            <a
              href={authUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-xl transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Continue to Nylas Grant Page
            </a>

            <div className="space-y-1.5">
              <label
                htmlFor="public-nylas-grant-url"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
              >
                Signed Nylas Hosted OAuth URL
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="public-nylas-grant-url"
                  type="text"
                  readOnly
                  value={authUrl}
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-700 dark:text-slate-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  aria-label="Copy Nylas grant URL"
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            Nylas v3 OAuth 2.0
          </span>
          <button
            type="button"
            onClick={onOpenPortal}
            className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium underline underline-offset-2"
          >
            Go to Portal Sign-In
          </button>
        </div>
      </main>
    </div>
  );
}
