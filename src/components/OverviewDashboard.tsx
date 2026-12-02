import { useState } from 'react';
import {
  Calendar,
  CheckSquare,
  Cloud,
  Download,
  Lock,
  SlidersHorizontal,
} from 'lucide-react';
import type { ComplianceReportSummary } from '../lib/reporting';
import { formatAuditLogsCsv } from '../lib/reporting';
import type {
  AuditLogEntry,
  CalendarEvent,
  CloudStorageConnector,
  DashboardWidgetsConfig,
  EmailMessage,
  WorkspaceTask,
} from '../types/workspace';

interface OverviewDashboardProps {
  report: ComplianceReportSummary;
  messages: EmailMessage[];
  events: CalendarEvent[];
  tasks: WorkspaceTask[];
  auditLogs: AuditLogEntry[];
  storageConnectors: CloudStorageConnector[];
  widgets: DashboardWidgetsConfig;
  density: 'comfortable' | 'compact';
  onToggleWidget: (key: keyof DashboardWidgetsConfig) => void;
  onSetDensity: (density: 'comfortable' | 'compact') => void;
  onToggleStorage: (id: string) => void;
  onOpenMail: () => void;
  onOpenCalendar: () => void;
}

export function OverviewDashboard({
  report,
  messages,
  events,
  tasks,
  auditLogs,
  storageConnectors,
  widgets,
  density,
  onToggleWidget,
  onSetDensity,
  onToggleStorage,
  onOpenMail,
  onOpenCalendar,
}: OverviewDashboardProps) {
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const priorityMessages = messages
    .filter((m) => m.priority === 'high' || m.smartFolder === 'priority')
    .slice(0, 4);
  const activeTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'archived').slice(0, 5);

  const exportCsvReport = () => {
    const csv = formatAuditLogsCsv(auditLogs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `webmailclient-compliance-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportJsonReport = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `webmailclient-report-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const widgetLabels: { key: keyof DashboardWidgetsConfig; label: string }[] = [
    { key: 'priorityInbox', label: 'Priority Inbox' },
    { key: 'upcomingCalendar', label: 'Synced Calendar' },
    { key: 'activeTasks', label: 'Team Tasks' },
    { key: 'encryptionCompliance', label: 'Domain Encryption' },
    { key: 'cloudStorage', label: 'Cloud Storage' },
    { key: 'automatedReports', label: 'Automated Reports' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-[#0B0F17] px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
              Workspace Overview
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Customizable privacy metrics, priority threads, synced schedules, and cloud storage integrations.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onSetDensity('comfortable')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  density === 'comfortable'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Comfortable
              </button>
              <button
                type="button"
                onClick={() => onSetDensity('compact')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  density === 'compact'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Compact
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCustomizeOpen((v) => !v)}
              aria-expanded={customizeOpen}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Customize Dashboard
            </button>
          </div>
        </div>

        {/* Widget Visibility Drawer */}
        {customizeOpen && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Toggle visible dashboard modules
            </p>
            <div className="flex flex-wrap gap-2">
              {widgetLabels.map(({ key, label }) => {
                const active = widgets[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onToggleWidget(key)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700 dark:bg-blue-600 dark:border-blue-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {active ? 'Showing: ' : 'Hidden: '}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Primary KPI Strip (flat single-elevation grid) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#111827]">
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">E2EE Coverage</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {report.encryptionCoveragePct}%
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
              {report.encryptedMessages} of {report.totalMessages} sealed
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Priority Unread</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {report.unreadPriorityCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">High-priority queue</p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Task Completion</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {report.taskCompletionPct}%
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {report.openTasksCount} open tasks
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">Audit Events</p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
              {report.auditEventsCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {report.deniedAuditEventsCount} blocked requests
            </p>
          </div>
        </div>

        {/* Modular Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {widgets.priorityInbox && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Priority Encrypted Threads
                </h2>
                <button
                  type="button"
                  onClick={onOpenMail}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Open Inbox
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {priorityMessages.map((msg) => (
                  <div key={msg.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {msg.subject}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {msg.senderName} · {msg.domain} · {msg.isEncrypted ? 'AES-256-GCM' : 'TLS'}
                      </p>
                    </div>
                    {msg.isEncrypted && <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />}
                  </div>
                ))}
              </div>
            </section>
          )}

          {widgets.upcomingCalendar && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Upcoming Synced Calendar
                </h2>
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Manage Schedule
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {events.slice(0, 4).map((evt) => (
                  <div key={evt.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {evt.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {new Date(evt.startIso).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {evt.timezone} · {evt.location}
                      </p>
                    </div>
                    <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {widgets.activeTasks && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Active Project Tasks
                </h2>
                <button
                  type="button"
                  onClick={onOpenCalendar}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  View Board
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeTasks.map((t) => (
                  <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t.assignee} · Due {t.dueDate} · Priority {t.priority}
                      </p>
                    </div>
                    <CheckSquare className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {widgets.cloudStorage && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Cloud Storage Integrations
                </h2>
                <Cloud className="w-4 h-4 text-slate-400" />
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {storageConnectors.map((conn) => (
                  <div key={conn.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {conn.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {conn.usedGb} GB / {conn.quotaGb} GB · {conn.lastSynced}
                        {conn.zeroKnowledge ? ' · Zero-Knowledge' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleStorage(conn.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        conn.connected
                          ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          : 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                      }`}
                    >
                      {conn.connected ? 'Disconnect' : 'Connect'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {widgets.encryptionCompliance && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Encryption Coverage by Domain
              </h2>
              <div className="space-y-3">
                {report.domainBreakdown.map((row) => {
                  const pct = row.count === 0 ? 0 : Math.round((row.encryptedCount / row.count) * 100);
                  return (
                    <div key={row.domain} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono text-slate-700 dark:text-slate-200">{row.domain}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.encryptedCount}/{row.count} encrypted ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-700 dark:bg-blue-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {widgets.automatedReports && (
            <section className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Automated Compliance & Activity Reporting
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Export verifiable encryption coverage, task completion metrics, and SHA-256 chained audit logs for SOC2 and ISO 27001 reviews.
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 pt-1">
                  Snapshot generated {new Date(report.generatedAt).toLocaleTimeString()}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={exportCsvReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Audit CSV
                </button>
                <button
                  type="button"
                  onClick={exportJsonReport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Summary JSON
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
