import { useState } from 'react';
import { Eye, EyeOff, KeyRound, RotateCcw, ShieldCheck } from 'lucide-react';

interface NylasKeyConfigCardProps {
  configured: boolean;
  apiBase: string;
  apiKeyPreview: string | null;
  clientIdPreview: string | null;
  saving: boolean;
  onSaveConfig: (input: {
    apiKey: string;
    clientId: string;
    apiUri?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onResetConfig: () => Promise<boolean>;
  onConfiguredSuccess?: () => void;
  compact?: boolean;
}

export function NylasKeyConfigCard({
  configured,
  apiBase,
  apiKeyPreview,
  clientIdPreview,
  saving,
  onSaveConfig,
  onResetConfig,
  onConfiguredSuccess,
  compact = false,
}: NylasKeyConfigCardProps) {
  const [apiKey, setApiKey] = useState('');
  const [clientId, setClientId] = useState('');
  const [regionUri, setRegionUri] = useState(
    apiBase.includes('.eu.') ? 'https://api.eu.nylas.com' : 'https://api.us.nylas.com'
  );
  const [showKey, setShowKey] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = apiKey.trim();
    const cleanedClientId = clientId.trim();
    if (cleanedKey.length < 16) {
      setLocalError('Enter your full Nylas v3 API Key (for example, nyk_v0_...).');
      return;
    }
    if (cleanedClientId.length < 8) {
      setLocalError('Enter your Nylas Application Client ID.');
      return;
    }
    setLocalError(null);
    const res = await onSaveConfig({
      apiKey: cleanedKey,
      clientId: cleanedClientId,
      apiUri: regionUri,
    });
    if (!res.ok) {
      setLocalError(res.error || 'Could not verify Nylas API key.');
      return;
    }
    setApiKey('');
    setClientId('');
    setShowKey(false);
    setConfirmReset(false);
    onConfiguredSuccess?.();
  };

  const handleReset = async () => {
    setLocalError(null);
    const ok = await onResetConfig();
    if (ok) {
      setConfirmReset(false);
      setApiKey('');
      setClientId('');
    }
  };

  if (configured) {
    return (
      <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/70 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="font-semibold text-emerald-950 dark:text-emerald-100">
                Nylas v3 API Key Active
              </p>
              <p className="text-[11px] font-mono text-emerald-800/90 dark:text-emerald-300/90 truncate">
                Key: {apiKeyPreview || 'Configured'} · Client: {clientIdPreview || 'Set'} ·{' '}
                {apiBase.includes('.eu.') ? 'EU' : 'US'}
              </p>
            </div>
          </div>

          {confirmReset ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleReset()}
                className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
              >
                {saving ? 'Resetting...' : 'Confirm Reset'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:text-red-700 dark:hover:text-red-300 hover:border-red-300 dark:hover:border-red-800 transition-colors shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Reset API Key
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className={`${
        compact ? 'p-3.5' : 'p-5'
      } rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/70 space-y-3 text-xs`}
    >
      <div className="flex items-start gap-2.5">
        <KeyRound className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Enter Your Nylas v3 API Key
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Nylas credentials are requested directly in-app. Enter your Nylas v3 API Key and
            Application Client ID to unlock Hosted OAuth mailboxes and Agent Accounts.
          </p>
        </div>
      </div>

      {localError && (
        <div
          role="alert"
          className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
        >
          {localError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label
            htmlFor="nylas-inapp-api-key"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Nylas v3 API Key
          </label>
          <div className="relative">
            <input
              id="nylas-inapp-api-key"
              type={showKey ? 'text' : 'password'}
              required
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="nyk_v0_..."
              className="w-full pr-9 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide Nylas API key' : 'Show Nylas API key'}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            >
              {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="nylas-inapp-client-id"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Nylas Client ID
          </label>
          <input
            id="nylas-inapp-client-id"
            type="text"
            required
            autoComplete="off"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 min-w-[200px] flex-1">
          <label
            htmlFor="nylas-inapp-region"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Nylas Region
          </label>
          <select
            id="nylas-inapp-region"
            value={regionUri}
            onChange={(e) => setRegionUri(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="https://api.us.nylas.com">US — https://api.us.nylas.com</option>
            <option value="https://api.eu.nylas.com">EU — https://api.eu.nylas.com</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {saving ? 'Verifying with Nylas...' : 'Verify & Save Nylas Key'}
        </button>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Sealed server-side with AES-256-GCM in an HttpOnly session cookie — never stored in browser{' '}
        <code className="font-mono">localStorage</code>.
      </p>
    </form>
  );
}
