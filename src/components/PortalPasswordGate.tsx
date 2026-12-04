import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { PORTAL_DOMAIN, PRODUCT_WEBSITE_DOMAIN } from '../lib/domains';

interface PortalPasswordGateProps {
  loading: boolean;
  passwordConfigured: boolean;
  envManaged: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (payload: { portalToken: string; envManaged: boolean }) => void;
  onOpenWebsite: () => void;
}

export function PortalPasswordGate({
  loading,
  passwordConfigured,
  envManaged,
  theme,
  onToggleTheme,
  onAuthenticated,
  onOpenWebsite,
}: PortalPasswordGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetupMode = !passwordConfigured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetupMode) {
      if (password.length < 8) {
        setError('Portal password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match. Re-enter both fields.');
        return;
      }
    } else if (!password) {
      setError('Enter the portal password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetupMode ? '/api/v1/portal-auth/setup' : '/api/v1/portal-auth/unlock';
      const body = isSetupMode ? { password, confirmPassword } : { password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        unlocked?: boolean;
        portalToken?: string;
        envManaged?: boolean;
        detail?: string;
        title?: string;
      };

      if (!res.ok || !json.portalToken) {
        setError(json.detail || json.title || 'Authentication failed. Check your password and try again.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onAuthenticated({
        portalToken: json.portalToken,
        envManaged: Boolean(json.envManaged),
      });
    } catch {
      setError('Unable to reach the authentication server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onOpenWebsite}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {PORTAL_DOMAIN}
          </button>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onOpenWebsite}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{PRODUCT_WEBSITE_DOMAIN}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Security Gate */}
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Context Column */}
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {PORTAL_DOMAIN} · Server-Verified Portal Access
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] [text-wrap:balance]">
              {isSetupMode
                ? 'Set a password to lock your encrypted mail portal.'
                : 'Enter the portal password to open your workspace.'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {isSetupMode
                ? 'No portal password is configured yet. Choose a passphrase of at least 8 characters to protect your inbox, Nylas agent accounts, and API controls. Passwords are hashed on the server with salted scrypt.'
                : 'This workspace is protected by a server-verified portal gate. Mailboxes, agent grants, and scoped API tokens remain sealed until access is verified.'}
            </p>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Salted scrypt hashing and constant-time server verification</span>
              </div>
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>Signed in-memory session token with automatic brute-force rate limiting</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>
                  {envManaged
                    ? 'Managed via PORTAL_ACCESS_PASSWORD environment secret'
                    : 'Can be locked or rotated from the portal sidebar or PORTAL_ACCESS_PASSWORD secret'}
                </span>
              </div>
            </div>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-6">
            <div className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-6">
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  {loading
                    ? 'Checking portal security...'
                    : isSetupMode
                      ? 'Create Portal Password'
                      : 'Portal Password Required'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSetupMode
                    ? 'This password is stored only as a cryptographic hash on the server.'
                    : `Authenticate to access ${PORTAL_DOMAIN}.`}
                </p>
              </div>

              {loading ? (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Verifying portal lock status...
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                  {error && (
                    <div
                      role="alert"
                      className="px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg"
                    >
                      {error}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="portal-password-input"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {isSetupMode ? 'New Portal Password' : 'Portal Password'}
                    </label>
                    <div className="relative">
                      <input
                        id="portal-password-input"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                        required
                        minLength={isSetupMode ? 8 : 1}
                        maxLength={128}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={isSetupMode ? 'At least 8 characters' : 'Enter portal password'}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {isSetupMode && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="portal-password-confirm"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Confirm Portal Password
                      </label>
                      <input
                        id="portal-password-confirm"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={128}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter portal password"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {submitting
                      ? isSetupMode
                        ? 'Saving Password...'
                        : 'Verifying...'
                      : isSetupMode
                        ? 'Set Password & Enter Portal'
                        : 'Sign In to Portal'}
                  </button>
                </form>
              )}

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span>Looking for plans or product details?</span>
                <button
                  type="button"
                  onClick={onOpenWebsite}
                  className="font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  View {PRODUCT_WEBSITE_DOMAIN}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
