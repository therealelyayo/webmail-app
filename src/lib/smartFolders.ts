import type {
  EmailMessage,
  MailFolder,
  MailPriority,
  SmartFilterMatchField,
  SmartFilterMatchMode,
  SmartFolderRule,
  SmartFolderType,
} from '../types/workspace';

export interface ClassificationResult {
  smartFolder: SmartFolderType;
  priority: MailPriority;
}

const HIGH_PRIORITY_TERMS = ['urgent', 'incident', 'security', 'audit', 'sign-off', 'release', 'breach', 'deadline'];
const TEAM_DOMAINS = ['webmailclient.ai', 'acme-corp.io', 'nordicops.se'];
const UPDATE_TERMS = ['digest', 'report', 'summary', 'weekly', 'invoice', 'statement'];

/**
 * Deterministic smart folder classifier based on encryption status, sender domain, and subject signals.
 */
export function classifyMessage(input: {
  subject: string;
  body: string;
  senderEmail: string;
  isEncrypted: boolean;
}): ClassificationResult {
  const subjectLower = input.subject.toLowerCase();
  const bodyLower = input.body.toLowerCase();
  const senderLower = input.senderEmail.toLowerCase();
  const domain = senderLower.includes('@') ? senderLower.split('@')[1] : '';

  const isUrgent = HIGH_PRIORITY_TERMS.some(
    (term) => subjectLower.includes(term) || bodyLower.includes(term)
  );

  if (isUrgent) {
    return { smartFolder: 'priority', priority: 'high' };
  }

  if (input.isEncrypted && (subjectLower.includes('key') || subjectLower.includes('vault') || subjectLower.includes('confidential'))) {
    return { smartFolder: 'encrypted', priority: 'high' };
  }

  if (TEAM_DOMAINS.includes(domain)) {
    return { smartFolder: 'team', priority: 'normal' };
  }

  if (UPDATE_TERMS.some((term) => subjectLower.includes(term))) {
    return { smartFolder: 'updates', priority: 'low' };
  }

  if (input.isEncrypted) {
    return { smartFolder: 'encrypted', priority: 'normal' };
  }

  return { smartFolder: 'general', priority: 'normal' };
}

/**
 * Linear-time wildcard matcher (* matches any sequence of characters) — safe against ReDoS.
 */
function matchWildcard(text: string, pattern: string): boolean {
  let tIdx = 0;
  let pIdx = 0;
  let starIdx = -1;
  let matchIdx = 0;

  while (tIdx < text.length) {
    if (pIdx < pattern.length && pattern[pIdx] === text[tIdx]) {
      tIdx += 1;
      pIdx += 1;
    } else if (pIdx < pattern.length && pattern[pIdx] === '*') {
      starIdx = pIdx;
      matchIdx = tIdx;
      pIdx += 1;
    } else if (starIdx !== -1) {
      pIdx = starIdx + 1;
      matchIdx += 1;
      tIdx = matchIdx;
    } else {
      return false;
    }
  }

  while (pIdx < pattern.length && pattern[pIdx] === '*') {
    pIdx += 1;
  }

  return pIdx === pattern.length;
}

export function matchesPattern(
  haystack: string,
  pattern: string,
  mode: SmartFilterMatchMode = 'contains'
): boolean {
  const source = haystack.toLowerCase();
  const target = pattern.trim().toLowerCase();
  if (!target) return false;

  switch (mode) {
    case 'exact':
      return source === target;
    case 'wildcard':
      return matchWildcard(source, target);
    case 'contains':
    default:
      return source.includes(target);
  }
}

export interface MatchableRule {
  matchField: SmartFilterMatchField;
  matchMode?: SmartFilterMatchMode;
  matchValue: string;
}

export function matchesCustomRule(message: EmailMessage, rule: MatchableRule): boolean {
  const rawPattern = rule.matchValue.trim();
  if (!rawPattern) return false;
  const mode: SmartFilterMatchMode = rule.matchMode ?? 'contains';

  // Support comma-separated patterns (OR semantics) for keywords and flexible pattern lists
  const patterns = rawPattern
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (patterns.length === 0) return false;

  switch (rule.matchField) {
    case 'keyword': {
      const combined = `${message.subject} ${message.body} ${message.preview} ${message.senderName} ${message.senderEmail}`;
      return patterns.some((p) => matchesPattern(combined, p, mode));
    }
    case 'sender':
      return patterns.some(
        (p) => matchesPattern(message.senderEmail, p, mode) || matchesPattern(message.senderName, p, mode)
      );
    case 'subject':
      return patterns.some((p) => matchesPattern(message.subject, p, mode));
    case 'domain': {
      const senderDomain = message.senderEmail.includes('@')
        ? message.senderEmail.split('@')[1]
        : '';
      return patterns.some(
        (p) => matchesPattern(message.domain, p, mode) || matchesPattern(senderDomain, p, mode)
      );
    }
    case 'encryption': {
      const target = patterns[0].toLowerCase();
      return target === 'encrypted' || target === 'true' || target === 'e2ee'
        ? message.isEncrypted
        : !message.isEncrypted;
    }
    default:
      return false;
  }
}

export function previewRuleMatches(
  messages: EmailMessage[],
  draftRule: MatchableRule
): EmailMessage[] {
  if (!draftRule.matchValue.trim()) return [];
  return messages.filter((msg) => matchesCustomRule(msg, draftRule));
}

export function evaluateSmartFiltersForMessage(
  message: EmailMessage,
  rules: SmartFolderRule[]
): { folder: MailFolder; matchedRule: SmartFolderRule | null } {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (matchesCustomRule(message, rule)) {
      return { folder: rule.targetFolder, matchedRule: rule };
    }
  }
  return { folder: message.folder, matchedRule: null };
}

export interface SmartFilterApplyResult {
  messages: EmailMessage[];
  movedCount: number;
  movedIds: string[];
  ruleMatches: Record<string, number>;
}

/**
 * Pure mailbox engine applying all active Smart Filter rules to move matching messages into their target folders.
 */
export function applySmartFiltersToMailbox(
  messages: EmailMessage[],
  rules: SmartFolderRule[],
  nowIso = new Date().toISOString()
): SmartFilterApplyResult {
  const movedIds: string[] = [];
  const ruleMatches: Record<string, number> = {};

  for (const rule of rules) {
    ruleMatches[rule.id] = 0;
  }

  const updated = messages.map((msg) => {
    const { folder, matchedRule } = evaluateSmartFiltersForMessage(msg, rules);
    if (matchedRule) {
      ruleMatches[matchedRule.id] = (ruleMatches[matchedRule.id] ?? 0) + 1;
      if (msg.folder !== folder) {
        movedIds.push(msg.id);
        return {
          ...msg,
          folder,
          updatedAt: nowIso,
        };
      }
    }
    return msg;
  });

  return {
    messages: updated,
    movedCount: movedIds.length,
    movedIds,
    ruleMatches,
  };
}

export type SearchScope = 'all' | 'subject' | 'sender' | 'content';
export type MailSortOrder = 'newest' | 'oldest' | 'unread' | 'sender';

export interface MailFilterOptions {
  folder?: MailFolder | 'all';
  smartFolder?: SmartFolderType | 'all';
  customRule?: SmartFolderRule | null;
  grantId?: string | null;
  grantFolderId?: string | null;
  grantFolderMapped?: MailFolder | null;
  searchQuery?: string;
  searchScope?: SearchScope;
  searchAllFolders?: boolean;
  searchAllGrants?: boolean;
  onlyUnread?: boolean;
  onlyEncrypted?: boolean;
  onlyStarred?: boolean;
  onlyAttachments?: boolean;
  sortBy?: MailSortOrder;
}

export function filterMessages(messages: EmailMessage[], options: MailFilterOptions): EmailMessage[] {
  const q = (options.searchQuery || '').trim().toLowerCase();
  const scope: SearchScope = options.searchScope ?? 'all';
  const sortBy: MailSortOrder = options.sortBy ?? 'newest';
  const ignoreGrantForCrossGrantSearch = Boolean(q && options.searchAllGrants);
  const ignoreFolderForGlobalSearch = Boolean(q && (options.searchAllFolders || options.searchAllGrants));

  return messages
    .filter((msg) => {
      if (ignoreFolderForGlobalSearch) {
        if (msg.folder === 'trash' && options.folder !== 'trash') return false;
        if (!ignoreGrantForCrossGrantSearch && options.grantId && msg.grantId !== options.grantId) {
          return false;
        }
      } else if (options.grantId && !ignoreGrantForCrossGrantSearch) {
        // Grant-scoped filtering (when user clicks a specific connected Nylas grant mailbox or one of its folders)
        if (msg.grantId !== options.grantId) return false;
        if (options.grantFolderId) {
          const targetId = options.grantFolderId.toLowerCase();
          const hasExactFolder =
            Array.isArray(msg.nylasFolders) &&
            msg.nylasFolders.some((f) => f.toLowerCase() === targetId);
          const matchesMapped = options.grantFolderMapped
            ? msg.folder === options.grantFolderMapped
            : false;
          if (!hasExactFolder && !matchesMapped) return false;
        } else if (msg.folder === 'trash') {
          return false;
        }
      } else if (options.customRule) {
        if (msg.folder === 'trash') return false;
        if (!matchesCustomRule(msg, options.customRule)) return false;
      } else if (options.smartFolder && options.smartFolder !== 'all') {
        if (msg.folder === 'trash') return false;
        if (options.smartFolder === 'encrypted') {
          if (!msg.isEncrypted) return false;
        } else if (msg.smartFolder !== options.smartFolder) {
          return false;
        }
      } else if (options.folder && options.folder !== 'all') {
        if (msg.folder !== options.folder) return false;
      } else if (msg.folder === 'trash') {
        return false;
      }

      if (options.onlyUnread && msg.isRead) return false;
      if (options.onlyEncrypted && !msg.isEncrypted) return false;
      if (options.onlyStarred && !msg.isStarred) return false;
      if (options.onlyAttachments && (!msg.attachments || msg.attachments.length === 0)) return false;

      if (q) {
        let hay = '';
        if (scope === 'subject') {
          hay = msg.subject;
        } else if (scope === 'sender') {
          hay = `${msg.senderName} ${msg.senderEmail} ${msg.domain} ${msg.mailboxEmail || ''}`;
        } else if (scope === 'content') {
          hay = `${msg.preview} ${msg.body}`;
        } else {
          hay = `${msg.subject} ${msg.senderName} ${msg.senderEmail} ${msg.recipientEmail} ${msg.mailboxEmail || ''} ${(msg.bccRecipients || []).join(' ')} ${msg.preview} ${msg.body} ${msg.domain}`;
        }
        if (!hay.toLowerCase().includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      if (sortBy === 'unread') {
        if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'sender') {
        return a.senderName.localeCompare(b.senderName);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export interface FolderCounts {
  inbox: number;
  inboxUnread: number;
  sent: number;
  drafts: number;
  snoozed: number;
  archive: number;
  trash: number;
  priority: number;
  encrypted: number;
  team: number;
  updates: number;
}

export function computeFolderCounts(messages: EmailMessage[]): FolderCounts {
  const counts: FolderCounts = {
    inbox: 0,
    inboxUnread: 0,
    sent: 0,
    drafts: 0,
    snoozed: 0,
    archive: 0,
    trash: 0,
    priority: 0,
    encrypted: 0,
    team: 0,
    updates: 0,
  };

  for (const m of messages) {
    if (m.folder === 'trash') {
      counts.trash += 1;
      continue;
    }

    if (m.folder === 'inbox') {
      counts.inbox += 1;
      if (!m.isRead) counts.inboxUnread += 1;
    } else if (m.folder === 'sent') {
      counts.sent += 1;
    } else if (m.folder === 'drafts') {
      counts.drafts += 1;
    } else if (m.folder === 'snoozed') {
      counts.snoozed += 1;
    } else if (m.folder === 'archive') {
      counts.archive += 1;
    }

    if (m.smartFolder === 'priority') counts.priority += 1;
    if (m.isEncrypted) counts.encrypted += 1;
    if (m.smartFolder === 'team') counts.team += 1;
    if (m.smartFolder === 'updates') counts.updates += 1;
  }

  return counts;
}
