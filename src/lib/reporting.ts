import type { AuditLogEntry, CalendarEvent, EmailMessage, WorkspaceTask } from '../types/workspace';

export interface ComplianceReportSummary {
  generatedAt: string;
  totalMessages: number;
  encryptedMessages: number;
  encryptionCoveragePct: number;
  unreadPriorityCount: number;
  taskCompletionPct: number;
  openTasksCount: number;
  upcomingEventsCount: number;
  auditEventsCount: number;
  deniedAuditEventsCount: number;
  domainBreakdown: { domain: string; count: number; encryptedCount: number }[];
}

export function generateComplianceReport(params: {
  messages: EmailMessage[];
  tasks: WorkspaceTask[];
  events: CalendarEvent[];
  auditLogs: AuditLogEntry[];
  now?: Date;
}): ComplianceReportSummary {
  const now = params.now ?? new Date();
  const totalMessages = params.messages.length;
  const encryptedMessages = params.messages.filter((m) => m.isEncrypted).length;
  const encryptionCoveragePct =
    totalMessages === 0 ? 100 : Math.round((encryptedMessages / totalMessages) * 1000) / 10;

  const unreadPriorityCount = params.messages.filter(
    (m) => !m.isRead && (m.priority === 'high' || m.smartFolder === 'priority')
  ).length;

  const activeTasks = params.tasks.filter((t) => t.status !== 'archived');
  const completedTasks = activeTasks.filter((t) => t.status === 'done').length;
  const taskCompletionPct =
    activeTasks.length === 0 ? 100 : Math.round((completedTasks / activeTasks.length) * 1000) / 10;
  const openTasksCount = activeTasks.filter((t) => t.status !== 'done').length;

  const upcomingEventsCount = params.events.filter(
    (e) => new Date(e.startIso).getTime() >= now.getTime() - 3600 * 1000
  ).length;

  const domainMap = new Map<string, { count: number; encryptedCount: number }>();
  for (const msg of params.messages) {
    const key = msg.domain || 'webmailclient.ai';
    const current = domainMap.get(key) ?? { count: 0, encryptedCount: 0 };
    current.count += 1;
    if (msg.isEncrypted) current.encryptedCount += 1;
    domainMap.set(key, current);
  }

  const domainBreakdown = Array.from(domainMap.entries())
    .map(([domain, stats]) => ({ domain, ...stats }))
    .sort((a, b) => b.count - a.count);

  return {
    generatedAt: now.toISOString(),
    totalMessages,
    encryptedMessages,
    encryptionCoveragePct,
    unreadPriorityCount,
    taskCompletionPct,
    openTasksCount,
    upcomingEventsCount,
    auditEventsCount: params.auditLogs.length,
    deniedAuditEventsCount: params.auditLogs.filter((l) => l.status === 'denied').length,
    domainBreakdown,
  };
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatAuditLogsCsv(logs: AuditLogEntry[]): string {
  const headers = ['id', 'timestamp', 'actorEmail', 'action', 'resource', 'method', 'status', 'requestId'];
  const rows = logs.map((l) =>
    [l.id, l.timestamp, l.actorEmail, l.action, l.resource, l.method, l.status, l.requestId]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}
