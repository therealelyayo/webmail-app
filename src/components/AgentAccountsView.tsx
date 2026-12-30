import { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { filterNylasAgentAccounts } from '../lib/nylas';
import type { NylasAgentAccount } from '../types/workspace';
import { NylasKeyConfigCard } from './NylasKeyConfigCard';

interface AgentAccountsSummary {
  totalGrants: number;
  agentAccounts: number;
  oauthGrants: number;
  syncedMessages: number;
}

interface AgentAccountsViewProps {
  configured: boolean;
  apiBase: string;
  apiKeyPreview: string | null;
  clientIdPreview: string | null;
  configSaving: boolean;
  accounts: NylasAgentAccount[];
  summary: AgentAccountsSummary;
  activeMailboxGrantId: string | null;
  loading: boolean;
  error: string | null;
  onSaveConfig: (input: {
    apiKey: string;
    clientId: string;
    apiUri?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onResetConfig: () => Promise<boolean>;
  onRefresh: () => Promise<void>;
  onCreateAgent: (input: { email: string; name?: string }) => Promise<boolean>;
  onDeleteAgent: (grantId: string) => Promise<void>;
  onSyncGrant: (grantId: string) => Promise<void>;
  onSelectSender: (grantId: string) => void;
  onOpenApiDocs: () => void;
  onOpenComposeWithGrant: (grantId: string) => void;
}

export function AgentAccountsView({
  configured,
  apiBase,
  apiKeyPreview,
  clientIdPreview,
  configSaving,
  accounts,
  summary,
  activeMailboxGrantId,
  loading,
  error,
  onSaveConfig,
  onResetConfig,
  onRefresh,
  onCreateAgent,
  onDeleteAgent,
  onSyncGrant,
  onSelectSender,
  onOpenApiDocs,
  onOpenComposeWithGrant,
}: AgentAccountsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | 'agent' | 'oauth'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredAccounts = useMemo(
    () => filterNylasAgentAccounts(accounts, searchQuery, filterKind),
    [accounts, searchQuery, filterKind]
  );

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentEmail.trim()) return;
    setCreating(true);
    try {
      const ok = await onCreateAgent({
        email: agentEmail.trim(),
        name: agentName.trim() || undefined,
      });
      if (ok) {
        setAgentName('');
        setAgentEmail('');
        setShowCreateForm(false);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSync = async (grantId: string) => {
    setSyncingId(grantId);
    try {
      await onSyncGrant(grantId);
    } finally {
      setSyncingId(null);
    }
  };

  const handleCopyGrantId = async (grantId: string) => {
    try {
      await navigator.clipboard.writeText(grantId);
      setCopiedId(grantId);
      window.setTimeout(() => setCopiedId((prev) => (prev === grantId ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const regionLabel = apiBase.includes('.eu.') ? 'EU (api.eu.nylas.com)' : 'US (api.us.nylas.com)';

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#0B0F17]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Agent Accounts
              </h1>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Manage your Nylas agent accounts and inbox grants directly via{' '}
              <code className="font-mono text-xs">{regionLabel}</code>.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenApiDocs}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              View API
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              disabled={!configured}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors disabled:opacity-50"
            >
              {showCreateForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showCreateForm ? 'Cancel' : 'Add agent account'}
            </button>
          </div>
        </div>

        {/* In-App Nylas API Key Request / Active Key Reset Panel */}
        <NylasKeyConfigCard
          configured={configured}
          apiBase={apiBase}
          apiKeyPreview={apiKeyPreview}
          clientIdPreview={clientIdPreview}
          saving={configSaving}
          onSaveConfig={onSaveConfig}
          onResetConfig={onResetConfig}
          onConfiguredSuccess={() => {
            void onRefresh();
          }}
        />

        {/* Live Usage Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]">
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Inbox grants</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {summary.totalGrants}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Agent accounts (Nylas)</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {summary.agentAccounts}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">OAuth mailboxes</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {summary.oauthGrants}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Synced messages</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {summary.syncedMessages}
            </p>
          </div>
        </div>

        {/* Error Notice (only for runtime API errors when configured) */}
        {error && configured && (
          <div
            role="alert"
            className="px-4 py-3 text-xs border rounded-lg leading-relaxed text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900"
          >
            {error}
          </div>
        )}

        {/* Inline Add Agent Account Form */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateSubmit}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4"
          >
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Create Nylas Agent Account
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Provisions a Nylas-hosted inbox grant via{' '}
                <code className="font-mono">POST /v3/connect/custom</code> (<code className="font-mono">provider: &quot;nylas&quot;</code>). Use your verified custom domain or Nylas agent domain.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label
                  htmlFor="agent-account-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Agent Name
                </label>
                <input
                  id="agent-account-name"
                  type="text"
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Support Triage Agent"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="agent-account-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Agent Account Email
                </label>
                <input
                  id="agent-account-email"
                  type="email"
                  required
                  value={agentEmail}
                  onChange={(e) => setAgentEmail(e.target.value)}
                  placeholder="agent@yourapp.nylas.email"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !agentEmail.trim()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white disabled:opacity-60"
              >
                {creating ? 'Provisioning...' : 'Create Agent Account'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by agent account email or agent name"
              aria-label="Search by agent account email or agent name"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] p-0.5 self-start">
            {(
              [
                { id: 'all', label: `All (${accounts.length})` },
                { id: 'agent', label: `Agents (${summary.agentAccounts})` },
                { id: 'oauth', label: `OAuth (${summary.oauthGrants})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterKind(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  filterKind === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Accounts List */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#0F1521]">
          {loading && accounts.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading live Nylas grants and agent accounts...
            </div>
          ) : filteredAccounts.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Mail className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {accounts.length === 0 ? 'No Nylas grants found yet' : 'No matching agent accounts'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {accounts.length === 0
                  ? 'Click "Add agent account" above to provision a Nylas-hosted agent inbox, or connect an existing mailbox via Nylas OAuth.'
                  : 'Try clearing your search query or switching the filter.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredAccounts.map((acc) => {
                const isActive = activeMailboxGrantId === acc.grantId;
                const isDeleting = confirmDeleteId === acc.grantId;
                return (
                  <div
                    key={acc.grantId}
                    className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {acc.email}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {acc.name}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            acc.grantStatus === 'valid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : acc.grantStatus === 'invalid'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          · {acc.grantStatus}
                        </span>
                        {isActive && (
                          <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400">
                            · Active Sender
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 dark:text-slate-400 font-mono">
                        <span>{acc.isAgentAccount ? 'agent (nylas)' : acc.provider}</span>
                        <span aria-hidden>·</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyGrantId(acc.grantId)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          title="Copy full Nylas grant ID"
                        >
                          <span>{acc.grantId}</span>
                          {copiedId === acc.grantId ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                        {acc.messageCount !== undefined && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{acc.messageCount} synced</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectSender(acc.grantId)}
                          className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Use as Sender
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenComposeWithGrant(acc.grantId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Send className="w-3 h-3" />
                        Compose
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSync(acc.grantId)}
                        disabled={syncingId === acc.grantId}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${syncingId === acc.grantId ? 'animate-spin' : ''}`}
                        />
                        Sync Inbox
                      </button>
                      {isDeleting ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteAgent(acc.grantId);
                            }}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(acc.grantId)}
                          aria-label={`Delete agent account ${acc.email}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
