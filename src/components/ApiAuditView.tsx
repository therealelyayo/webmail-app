import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  KeyRound,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { formatAuditLogsCsv } from '../lib/reporting';
import type {
  ApiKeyRecord,
  AuditLogEntry,
  CustomDomainConfig,
} from '../types/workspace';

interface ApiAuditViewProps {
  jwtToken: string;
  jwtIssuedAt: string;
  domains: CustomDomainConfig[];
  apiKeys: ApiKeyRecord[];
  auditLogs: AuditLogEntry[];
  onRefreshJwt: () => Promise<string>;
  onAddDomain: (domain: string, policy: 'enforce' | 'optional') => Promise<void>;
  onCreateApiKey: (name: string, scopes: string[]) => Promise<string | null>;
}

const SWAGGER_ENDPOINTS = [
  { method: 'GET', path: '/api/v1/messages?folder=inbox', summary: 'List filtered encrypted messages & folder counts', auth: true },
  { method: 'GET', path: '/api/v1/smart-folders', summary: 'List deterministic smart folder rules', auth: true },
  { method: 'GET', path: '/api/v1/calendar/events', summary: 'Retrieve synced multi-timezone calendar events', auth: true },
  { method: 'GET', path: '/api/v1/tasks', summary: 'List team tasks synchronized with inbox threads', auth: true },
  { method: 'GET', path: '/api/v1/domains', summary: 'Inspect custom domain SPF/DKIM/DMARC records', auth: true },
  { method: 'GET', path: '/api/v1/reports/compliance', summary: 'Generate automated encryption & SLA report', auth: true },
  { method: 'GET', path: '/api/v1/audit-logs', summary: 'Query immutable compliance audit trail', auth: true },
  { method: 'GET', path: '/api/v1/health', summary: 'Kubernetes liveness & readiness health probe', auth: false },
];

export function ApiAuditView({
  jwtToken,
  jwtIssuedAt,
  domains,
  apiKeys,
  auditLogs,
  onRefreshJwt,
  onAddDomain,
  onCreateApiKey,
}: ApiAuditViewProps) {
  const [subTab, setSubTab] = useState<'swagger' | 'domains' | 'keys' | 'audit'>('swagger');
  const [selectedEndpoint, setSelectedEndpoint] = useState(SWAGGER_ENDPOINTS[0]);
  const [sendWithJwt, setSendWithJwt] = useState(true);
  const [apiResponse, setApiResponse] = useState<{ status: number; body: string; durationMs: number } | null>(null);
  const [testing, setTesting] = useState(false);

  const [newDomain, setNewDomain] = useState('');
  const [domainPolicy, setDomainPolicy] = useState<'enforce' | 'optional'>('enforce');
  const [domainError, setDomainError] = useState<string | null>(null);

  const [newKeyName, setNewKeyName] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const runLiveRequest = async () => {
    setTesting(true);
    const start = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (sendWithJwt && jwtToken) {
        headers.Authorization = `Bearer ${jwtToken}`;
      }
      const res = await fetch(selectedEndpoint.path, { method: selectedEndpoint.method, headers });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setApiResponse({
        status: res.status,
        body: pretty,
        durationMs: Math.round(performance.now() - start),
      });
    } catch (err) {
      setApiResponse({
        status: 0,
        body: err instanceof Error ? err.message : 'Network error',
        durationMs: Math.round(performance.now() - start),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleDomainSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDomainError(null);
    try {
      await onAddDomain(newDomain, domainPolicy);
      setNewDomain('');
    } catch (err) {
      setDomainError(err instanceof Error ? err.message : 'Invalid domain');
    }
  };

  const handleKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    const secret = await onCreateApiKey(newKeyName.trim(), ['mail:read', 'calendar:sync', 'audit:read']);
    if (secret) setRevealedSecret(secret);
    setNewKeyName('');
  };

  const downloadAuditCsv = () => {
    const csv = formatAuditLogsCsv(auditLogs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'webmailclient-audit-logs.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredLogs = auditLogs.filter((l) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return `${l.actorEmail} ${l.action} ${l.resource} ${l.status} ${l.requestId}`.toLowerCase().includes(q);
  });

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0B0F17] px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              REST API, Swagger Explorer & Audit Compliance
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              JWT-authenticated OpenAPI 3.1 endpoints, custom domain DNS policies, API keys, and immutable activity logs.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 shrink-0">
            {(
              [
                ['swagger', 'Swagger API'],
                ['domains', 'Custom Domains'],
                ['keys', 'API Keys'],
                ['audit', 'Audit Logs'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subTab === id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Active JWT Session Strip */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111827] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              HS256 Bearer JWT Active (Memory-Only)
            </div>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
              {jwtToken ? `${jwtToken.slice(0, 48)}...` : 'Acquiring JWT session token...'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              OpenAPI 3.1 JSON
            </a>
            <button
              type="button"
              onClick={() => void onRefreshJwt()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rotate JWT {jwtIssuedAt ? `(${new Date(jwtIssuedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : ''}
            </button>
          </div>
        </div>

        {/* Tab 1: Interactive Swagger Explorer */}
        {subTab === 'swagger' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
              {SWAGGER_ENDPOINTS.map((ep) => {
                const active = selectedEndpoint.path === ep.path;
                return (
                  <button
                    key={ep.path}
                    type="button"
                    onClick={() => {
                      setSelectedEndpoint(ep);
                      setApiResponse(null);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors space-y-1 ${
                      active
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="font-semibold text-blue-700 dark:text-blue-400">
                        {ep.method}
                      </span>
                      <span className="text-slate-900 dark:text-slate-100 truncate">
                        {ep.path}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{ep.summary}</p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedEndpoint.method} {selectedEndpoint.path}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedEndpoint.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runLiveRequest()}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  {testing ? 'Executing...' : 'Send Live Request'}
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendWithJwt}
                    onChange={(e) => setSendWithJwt(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Attach{' '}
                    <code className="font-mono text-slate-900 dark:text-slate-100">
                      Authorization: Bearer &lt;JWT&gt;
                    </code>{' '}
                    header (uncheck to test RFC-7807 401 error)
                  </span>
                </label>
              </div>

              {apiResponse ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span
                      className={
                        apiResponse.status >= 200 && apiResponse.status < 300
                          ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                          : 'text-red-600 dark:text-red-400 font-semibold'
                      }
                    >
                      HTTP {apiResponse.status}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {apiResponse.durationMs} ms
                    </span>
                  </div>
                  <pre className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[380px]">
                    {apiResponse.body}
                  </pre>
                </div>
              ) : (
                <div className="p-8 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                  Click "Send Live Request" to invoke the live Express REST API and inspect its JSON or RFC-7807 Problem Details payload.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Custom Domains */}
        {subTab === 'domains' && (
          <div className="space-y-4">
            <form
              onSubmit={handleDomainSubmit}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row gap-3 items-end"
            >
              <label className="flex-1 w-full text-xs font-medium text-slate-600 dark:text-slate-400">
                Register Custom Domain
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="mail.yourcompany.io"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="w-full sm:w-48 text-xs font-medium text-slate-600 dark:text-slate-400">
                E2EE Policy
                <select
                  value={domainPolicy}
                  onChange={(e) => setDomainPolicy(e.target.value as 'enforce' | 'optional')}
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="enforce">Enforce AES-256-GCM</option>
                  <option value="optional">Optional E2EE</option>
                </select>
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                Add Domain
              </button>
            </form>
            {domainError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {domainError}
              </p>
            )}

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#111827]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Domain</th>
                      <th className="px-4 py-3 font-medium">SPF</th>
                      <th className="px-4 py-3 font-medium">DKIM</th>
                      <th className="px-4 py-3 font-medium">DMARC</th>
                      <th className="px-4 py-3 font-medium">Encryption Policy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {domains.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 dark:text-white flex items-center gap-2">
                          <Globe className="w-3.5 h-3.5 text-slate-400" />
                          {d.domain}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-emerald-700 dark:text-emerald-400">
                          {d.spfStatus}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-emerald-700 dark:text-emerald-400">
                          {d.dkimStatus}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-mono ${
                            d.dmarcStatus === 'verified'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {d.dmarcStatus}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                          {d.e2eePolicy === 'enforce' ? 'Enforced E2EE' : 'Optional E2EE'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Third-Party API Keys */}
        {subTab === 'keys' && (
          <div className="space-y-4">
            <form
              onSubmit={handleKeySubmit}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row gap-3 items-end"
            >
              <label className="flex-1 w-full text-xs font-medium text-slate-600 dark:text-slate-400">
                Integration Key Label
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="e.g. Jira Workflow Automation"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Provision Key
              </button>
            </form>

            {revealedSecret && (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 space-y-1">
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Copy this secret now — it will not be shown again:
                </p>
                <p className="font-mono text-xs text-slate-900 dark:text-white break-all">
                  {revealedSecret}
                </p>
              </div>
            )}

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800">
              {apiKeys.map((k) => (
                <div key={k.id} className="px-5 py-3.5 flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{k.name}</p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {k.prefix}•••••••• · Scopes: {k.scopes.join(', ')}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Last used: {k.lastUsedAt}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Audit Compliance Logs */}
        {subTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <input
                type="search"
                aria-label="Filter audit logs"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter by actor, action, endpoint, or request ID..."
                className="flex-1 max-w-md px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={downloadAuditCsv}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download Audit CSV
              </button>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-[#111827]">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Timestamp</th>
                      <th className="px-4 py-3 font-medium">Actor</th>
                      <th className="px-4 py-3 font-medium">Action</th>
                      <th className="px-4 py-3 font-medium">Resource</th>
                      <th className="px-4 py-3 font-medium">Outcome</th>
                      <th className="px-4 py-3 font-medium">Request ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                    {filteredLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                          {log.actorEmail}
                        </td>
                        <td className="px-4 py-2.5 text-slate-900 dark:text-white font-medium">
                          {log.action}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {log.method} {log.resource}
                        </td>
                        <td
                          className={`px-4 py-2.5 font-medium ${
                            log.status === 'success'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : log.status === 'denied'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {log.status}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                          {log.requestId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
