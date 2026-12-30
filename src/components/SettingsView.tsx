import { useState } from 'react';
import {
  Check,
  Code2,
  Folder,
  Image,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { StoredPrefs } from '../hooks/useWorkspace';
import type { ConnectedMailbox } from '../types/workspace';

interface SettingsViewProps {
  prefs: StoredPrefs;
  onUpdatePrefs: (patch: Partial<StoredPrefs>) => void;
  onSetTheme: (theme: 'light' | 'dark') => void;
  onSetDensity: (density: 'comfortable' | 'compact') => void;
  nylasConfigured: boolean;
  nylasApiKeyPreview: string | null;
  nylasConfigSaving: boolean;
  onResetNylasConfig: () => Promise<boolean>;
  connectedMailboxes: ConnectedMailbox[];
  syncingAll: boolean;
  lastSyncAllAt: string | null;
  onSyncAllNow: () => void;
  onOpenNylasModal: () => void;
  trashCount: number;
  onEmptyTrash: () => void;
  isOffline: boolean;
  offlineQueueCount: number;
  onToggleOffline: () => void;
  userEmail: string;
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenPortalPassword: () => void;
}

const SYNC_INTERVAL_OPTIONS = [
  { value: 5, label: 'Every 5 seconds (Live)' },
  { value: 10, label: 'Every 10 seconds' },
  { value: 30, label: 'Every 30 seconds' },
  { value: 60, label: 'Every 60 seconds' },
];

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function SettingsView({
  prefs,
  onUpdatePrefs,
  onSetTheme,
  onSetDensity,
  nylasConfigured,
  nylasApiKeyPreview,
  nylasConfigSaving,
  onResetNylasConfig,
  connectedMailboxes,
  syncingAll,
  lastSyncAllAt,
  onSyncAllNow,
  onOpenNylasModal,
  trashCount,
  onEmptyTrash,
  isOffline,
  offlineQueueCount,
  onToggleOffline,
  userEmail,
  isSignedIn,
  onSignIn,
  onSignOut,
  onOpenPortalPassword,
}: SettingsViewProps) {
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [signatureSaved, setSignatureSaved] = useState(false);
  const [signatureDraft, setSignatureDraft] = useState(prefs.defaultSignature);

  const handleSaveSignature = () => {
    onUpdatePrefs({ defaultSignature: signatureDraft.slice(0, 600) });
    setSignatureSaved(true);
    window.setTimeout(() => setSignatureSaved(false), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0B0F17]">
      <div className="max-w-4xl mx-auto px-5 lg:px-8 py-6 lg:py-8 space-y-6">
        {/* Header */}
        <header className="flex items-start justify-between gap-4 flex-wrap pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
                Settings
              </h1>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Configure folder polling, HTML email rendering, trash retention, and workspace preferences.
            </p>
          </div>
          <button
            type="button"
            onClick={onSyncAllNow}
            disabled={syncingAll || isOffline || connectedMailboxes.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            {syncingAll ? 'Syncing Folders...' : 'Sync All Mailboxes Now'}
          </button>
        </header>

        {/* Section 1: Mail Sync & Grant Polling */}
        <section
          aria-labelledby="settings-sync-heading"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1521] divide-y divide-slate-200 dark:divide-slate-800"
        >
          <div className="p-5 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2
                id="settings-sync-heading"
                className="font-display text-sm font-semibold text-slate-900 dark:text-white"
              >
                Mailbox Polling &amp; Folders
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically fetch new messages across every folder in all connected Nylas grant mailboxes.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Last sync: {formatSyncTime(lastSyncAllAt)}
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Auto-sync all folders
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Keep Inbox, Sent, Drafts, Trash, and custom folders updated in the background.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.autoSyncEnabled}
                aria-label="Toggle auto-sync all folders"
                onClick={() => onUpdatePrefs({ autoSyncEnabled: !prefs.autoSyncEnabled })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  prefs.autoSyncEnabled
                    ? 'bg-blue-700 dark:bg-blue-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    prefs.autoSyncEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <label
                  htmlFor="settings-sync-interval"
                  className="text-sm font-medium text-slate-900 dark:text-white block"
                >
                  Polling interval
                </label>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  How frequently all grant mailboxes check every folder for new mail.
                </p>
              </div>
              <select
                id="settings-sync-interval"
                value={prefs.syncIntervalSeconds}
                onChange={(e) =>
                  onUpdatePrefs({ syncIntervalSeconds: Number(e.target.value) || 5 })
                }
                disabled={!prefs.autoSyncEnabled}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                {SYNC_INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Nylas v3 API Key (In-App Setup & Reset) */}
            <div className="pt-2">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      Nylas v3 API Key
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {nylasConfigured
                        ? `Active key: ${nylasApiKeyPreview || 'Configured in-app'}`
                        : 'Reset — enter your Nylas v3 API Key and Client ID in-app to enable OAuth & Agent Accounts.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {nylasConfigured ? (
                    <button
                      type="button"
                      disabled={nylasConfigSaving}
                      onClick={() => void onResetNylasConfig()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 bg-red-50/60 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {nylasConfigSaving ? 'Resetting...' : 'Reset API Key'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenNylasModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Enter Nylas API Key
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Connected Mailboxes Summary */}
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Connected Grant Mailboxes ({connectedMailboxes.length})
                </span>
                <button
                  type="button"
                  onClick={onOpenNylasModal}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Manage Mailboxes
                </button>
              </div>
              {connectedMailboxes.length === 0 ? (
                <div className="p-3.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-3">
                  <span>No Nylas grant mailboxes connected yet.</span>
                  <button
                    type="button"
                    onClick={onOpenNylasModal}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                  >
                    Connect Mailbox
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17]">
                  {connectedMailboxes.map((mb) => (
                    <div
                      key={mb.grantId}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {mb.email}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {mb.provider} · Grant {mb.grantId.slice(0, 12)}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        <Folder className="w-3 h-3 text-slate-400" />
                        {mb.folders?.length ?? 0} folders
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Email Reading & HTML View */}
        <section
          aria-labelledby="settings-reading-heading"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1521] divide-y divide-slate-200 dark:divide-slate-800"
        >
          <div className="p-5">
            <h2
              id="settings-reading-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-white"
            >
              Email Reading &amp; HTML View
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              HTML messages are sanitized and rendered inside a script-free isolated frame.
            </p>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <Code2 className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Enable HTML email view
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Display rich formatted HTML layouts by default when available (can still switch to plain text per message).
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.htmlEmailEnabled}
                aria-label="Enable HTML email view"
                onClick={() => onUpdatePrefs({ htmlEmailEnabled: !prefs.htmlEmailEnabled })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  prefs.htmlEmailEnabled
                    ? 'bg-blue-700 dark:bg-blue-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    prefs.htmlEmailEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <Image className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Load remote images in HTML mail
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Disable to block external image URLs inside incoming HTML messages for stricter privacy.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.loadRemoteImages}
                aria-label="Load remote images in HTML mail"
                onClick={() => onUpdatePrefs({ loadRemoteImages: !prefs.loadRemoteImages })}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  prefs.loadRemoteImages
                    ? 'bg-blue-700 dark:bg-blue-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    prefs.loadRemoteImages ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Thread list density
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adjust spacing in the inbox thread list.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {(['comfortable', 'compact'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => onSetDensity(option)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                      prefs.density === option
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Appearance, Offline & Composer */}
        <section
          aria-labelledby="settings-appearance-heading"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1521] divide-y divide-slate-200 dark:divide-slate-800"
        >
          <div className="p-5">
            <h2
              id="settings-appearance-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-white"
            >
              Appearance &amp; Composer
            </h2>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Interface theme
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Applies to the workspace shell and the HTML email reader.
                </p>
              </div>
              <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => onSetTheme('light')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    prefs.theme === 'light'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  Light
                </button>
                <button
                  type="button"
                  onClick={() => onSetTheme('dark')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    prefs.theme === 'dark'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  Dark
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                {isOffline ? (
                  <WifiOff className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                ) : (
                  <Wifi className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Offline cache mode
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isOffline
                      ? `Currently offline (${offlineQueueCount} queued).`
                      : 'Connected to live Nylas sync and real-time workspace.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleOffline}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {isOffline ? 'Reconnect Online' : 'Switch to Offline'}
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <label
                htmlFor="settings-signature"
                className="block text-sm font-medium text-slate-900 dark:text-white"
              >
                Default email signature
              </label>
              <textarea
                id="settings-signature"
                rows={3}
                value={signatureDraft}
                onChange={(e) => setSignatureDraft(e.target.value)}
                placeholder="Best regards,&#10;Your Name · webmailclient.ai"
                maxLength={600}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <div className="flex items-center justify-end gap-2">
                {signatureSaved && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSaveSignature}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors"
                >
                  Save Signature
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Trash & Security */}
        <section
          aria-labelledby="settings-security-heading"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0F1521] divide-y divide-slate-200 dark:divide-slate-800"
        >
          <div className="p-5">
            <h2
              id="settings-security-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-white"
            >
              Trash &amp; Account Security
            </h2>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-2.5">
                <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Trash folder ({trashCount} {trashCount === 1 ? 'message' : 'messages'})
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Trashed messages can be restored from the Trash folder until permanently deleted.
                  </p>
                </div>
              </div>
              {confirmEmptyTrash ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(false)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onEmptyTrash();
                      setConfirmEmptyTrash(false);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
                  >
                    Confirm Empty Trash
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={trashCount === 0}
                  onClick={() => setConfirmEmptyTrash(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100/70 dark:hover:bg-red-950/60 rounded-lg disabled:opacity-40 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Empty Trash
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Portal password &amp; session lock
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Rotate your workspace unlock password or immediately lock this session.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPortalPassword}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Manage Password
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Google Cloud Sync ({userEmail})
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSignedIn
                    ? 'Signed in with Google — messages and AI sessions sync to Cloud Firestore.'
                    : 'Sign in with Google to persist encrypted messages and AI sessions across devices.'}
                </p>
              </div>
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Google Sign In
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
