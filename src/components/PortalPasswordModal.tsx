import { useState } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';
import { PORTAL_DOMAIN } from '../lib/domains';

interface PortalPasswordModalProps {
  open: boolean;
  envManaged: boolean;
  portalToken: string;
  onClose: () => void;
  onPasswordRotated: (newPortalToken: string) => void;
  onLockNow: () => void;
}

export function PortalPasswordModal({
  open,
  envManaged,
  portalToken,
  onClose,
  onPasswordRotated,
  onLockNow,
}: PortalPasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/v1/portal-auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Portal-Token': portalToken,
        },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        updated?: boolean;
        portalToken?: string;
        detail?: string;
      };
      if (!res.ok || !json.portalToken) {
        setError(json.detail || 'Could not update portal password.');
        return;
      }

      onPasswordRotated(json.portalToken);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Portal password updated and re-hashed with scrypt.');
    } catch {
      setError('Network error while updating portal password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-password-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2
              id="portal-password-modal-title"
              className="font-display text-sm font-semibold text-slate-900 dark:text-white"
            >
              Portal Password Protection
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close portal password dialog"
            className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Access to <span className="font-mono">{PORTAL_DOMAIN}</span> is protected by a server-verified
            password gate. Lock the portal immediately when stepping away.
          </p>

          {envManaged ? (
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-slate-900/70 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <p className="font-medium text-slate-900 dark:text-white">
                Managed via Environment Secret
              </p>
              <p>
                This deployment reads its portal password from{' '}
                <code className="font-mono">PORTAL_ACCESS_PASSWORD</code>. Update the secret in
                Settings → Secrets or your UpCloud environment file to rotate it.
              </p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {error && (
                <div
                  role="alert"
                  className="px-3 py-2 text-xs text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg"
                >
                  {error}
                </div>
              )}
              {success && (
                <div
                  role="status"
                  className="px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg"
                >
                  {success}
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="current-portal-pw"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current Portal Password
                </label>
                <input
                  id="current-portal-pw"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="new-portal-pw"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  New Portal Password
                </label>
                <input
                  id="new-portal-pw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="confirm-new-portal-pw"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm New Password
                </label>
                <input
                  id="confirm-new-portal-pw"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 px-4 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors"
              >
                {saving ? 'Updating Password...' : 'Update Portal Password'}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onLockNow}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Portal Now
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
