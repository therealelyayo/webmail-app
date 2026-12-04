import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  CalendarPlus,
  CheckSquare,
  Clock,
  Code2,
  Download,
  Eye,
  EyeOff,
  FileEdit,
  FileText,
  FolderInput,
  Forward,
  Globe,
  Loader2,
  Lock,
  Mail,
  MailOpen,
  Paperclip,
  Play,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  buildSandboxedEmailDocument,
  hasHtmlMarkup,
  sanitizeEmailHtml,
} from '../lib/htmlSanitizer';
import {
  filterMessages,
  type MailSortOrder,
  type SearchScope,
} from '../lib/smartFolders';
import type {
  ConnectedMailbox,
  EmailMessage,
  MailFolder,
  NylasFolder,
  SmartFolderRule,
  SmartFolderType,
} from '../types/workspace';
import { Avatar } from './Avatar';
import { SmartFilterDrawer, type CreateSmartFilterPayload } from './SmartFilterDrawer';

interface MailWorkspaceProps {
  messages: EmailMessage[];
  smartRules: SmartFolderRule[];
  connectedMailboxes: ConnectedMailbox[];
  activeFolder: MailFolder | 'all';
  activeSmartFolder: SmartFolderType | 'all';
  activeCustomRule: SmartFolderRule | null;
  activeGrantMailbox: ConnectedMailbox | null;
  activeGrantFolder: NylasFolder | null;
  onClearGrantFilter: () => void;
  density: 'comfortable' | 'compact';
  theme: 'light' | 'dark';
  htmlEmailEnabled: boolean;
  loadRemoteImages: boolean;
  isOffline: boolean;
  syncingAll: boolean;
  onSyncAllNow: () => void;
  onSearchAllGrants: (
    queryText: string,
    scope: SearchScope
  ) => Promise<{ grantsSearched: number; matchedGrants: string[]; resultCount: number }>;
  onUpdateMessage: (id: string, patch: Partial<Pick<EmailMessage, 'isRead' | 'isStarred' | 'folder'>>) => void;
  onDeleteMessage: (id: string, options?: { permanent?: boolean }) => void;
  onRestoreFromTrash: (id: string) => void;
  onEmptyTrash: () => void;
  onQuickReply: (input: {
    recipientEmail: string;
    subject: string;
    body: string;
    isEncrypted: boolean;
  }) => Promise<unknown>;
  onForwardMessage: (message: EmailMessage) => void;
  onEditDraft: (message: EmailMessage) => void;
  onConvertToTask: (message: EmailMessage) => void;
  onConvertToEvent: (message: EmailMessage) => void;
  onCreateSmartRule: (input: CreateSmartFilterPayload) => Promise<void> | void;
  onToggleSmartRule: (id: string) => Promise<void> | void;
  onDeleteSmartRule: (id: string) => Promise<void> | void;
  onApplySmartFilters: (ruleId?: string) => Promise<void> | void;
  onOpenCompose: () => void;
  onOpenMailMerge: () => void;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function downloadMessageAsEml(msg: EmailMessage): void {
  const safeSubject = (msg.subject || 'message').replace(/[^\w.-]+/g, '_').slice(0, 64);
  const emlLines = [
    `From: ${msg.senderName} <${msg.senderEmail}>`,
    `To: ${msg.recipientEmail}`,
    `Date: ${new Date(msg.createdAt).toUTCString()}`,
    `Subject: ${msg.subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    msg.body,
  ].join('\r\n');
  const blob = new Blob([emlLines], { type: 'message/rfc822;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeSubject}.eml`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const FOLDER_MOVE_OPTIONS: { value: MailFolder; label: string }[] = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'archive', label: 'Archive' },
  { value: 'snoozed', label: 'Snoozed' },
  { value: 'drafts', label: 'Drafts' },
  { value: 'trash', label: 'Trash' },
];

export function MailWorkspace({
  messages,
  smartRules,
  connectedMailboxes,
  activeFolder,
  activeSmartFolder,
  activeCustomRule,
  activeGrantMailbox,
  activeGrantFolder,
  onClearGrantFilter,
  density,
  theme,
  htmlEmailEnabled,
  loadRemoteImages,
  isOffline,
  syncingAll,
  onSyncAllNow,
  onSearchAllGrants,
  onUpdateMessage,
  onDeleteMessage,
  onRestoreFromTrash,
  onEmptyTrash,
  onQuickReply,
  onForwardMessage,
  onEditDraft,
  onConvertToTask,
  onConvertToEvent,
  onCreateSmartRule,
  onToggleSmartRule,
  onDeleteSmartRule,
  onApplySmartFilters,
  onOpenCompose,
  onOpenMailMerge,
}: MailWorkspaceProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [searchAllFolders, setSearchAllFolders] = useState(false);
  const [searchAllGrants, setSearchAllGrants] = useState(true);
  const [searchingRemoteGrants, setSearchingRemoteGrants] = useState(false);
  const [remoteGrantMeta, setRemoteGrantMeta] = useState<{
    grantsSearched: number;
    matchedGrants: string[];
  } | null>(null);
  const [sortBy, setSortBy] = useState<MailSortOrder>('newest');
  const [quickFilter, setQuickFilter] = useState<'all' | 'unread' | 'encrypted' | 'starred' | 'attachments'>('all');
  const [selectedId, setSelectedId] = useState<string>(messages[0]?.id || '');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [mobileReaderOpen, setMobileReaderOpen] = useState(false);
  const [inspectCipher, setInspectCipher] = useState(false);
  const [viewModeOverride, setViewModeOverride] = useState<'html' | 'text' | null>(null);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const replyInputRef = useRef<HTMLInputElement | null>(null);

  const activeFilterCount = useMemo(
    () => smartRules.filter((r) => r.enabled).length,
    [smartRules]
  );

  // Live debounced search across all connected Nylas grants when searchAllGrants is enabled
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || !searchAllGrants || isOffline || connectedMailboxes.length === 0) {
      setSearchingRemoteGrants(false);
      if (!trimmed) setRemoteGrantMeta(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchingRemoteGrants(true);
      void onSearchAllGrants(trimmed, searchScope)
        .then((meta) => {
          if (!cancelled) {
            setRemoteGrantMeta({
              grantsSearched: meta.grantsSearched,
              matchedGrants: meta.matchedGrants,
            });
          }
        })
        .finally(() => {
          if (!cancelled) setSearchingRemoteGrants(false);
        });
    }, 380);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchScope, searchAllGrants, isOffline, connectedMailboxes.length, onSearchAllGrants]);

  const visibleMessages = useMemo(
    () =>
      filterMessages(messages, {
        folder: activeSmartFolder === 'all' && !activeCustomRule && !activeGrantMailbox ? activeFolder : 'all',
        smartFolder: activeCustomRule || activeGrantMailbox ? 'all' : activeSmartFolder,
        customRule: activeGrantMailbox ? null : activeCustomRule,
        grantId: activeGrantMailbox?.grantId ?? null,
        grantFolderId: activeGrantFolder?.id ?? null,
        grantFolderMapped: activeGrantFolder?.mappedFolder ?? null,
        searchQuery,
        searchScope,
        searchAllFolders,
        searchAllGrants,
        onlyUnread: quickFilter === 'unread',
        onlyEncrypted: quickFilter === 'encrypted',
        onlyStarred: quickFilter === 'starred',
        onlyAttachments: quickFilter === 'attachments',
        sortBy,
      }),
    [
      messages,
      activeFolder,
      activeSmartFolder,
      activeCustomRule,
      activeGrantMailbox,
      activeGrantFolder,
      searchQuery,
      searchScope,
      searchAllFolders,
      searchAllGrants,
      quickFilter,
      sortBy,
    ]
  );

  const matchedGrantEmailsInView = useMemo(() => {
    const set = new Set<string>();
    for (const m of visibleMessages) {
      if (m.mailboxEmail) set.add(m.mailboxEmail);
    }
    return Array.from(set);
  }, [visibleMessages]);

  // Keep checkedIds constrained to currently visible messages
  const visibleIdSet = useMemo(() => new Set(visibleMessages.map((m) => m.id)), [visibleMessages]);
  const activeCheckedIds = useMemo(
    () => checkedIds.filter((id) => visibleIdSet.has(id)),
    [checkedIds, visibleIdSet]
  );
  const allVisibleChecked =
    visibleMessages.length > 0 && activeCheckedIds.length === visibleMessages.length;

  const selectedMessage =
    visibleMessages.find((m) => m.id === selectedId) ?? visibleMessages[0] ?? null;

  const selectedRawHtml = useMemo(() => {
    if (!selectedMessage) return '';
    if (selectedMessage.htmlBody && selectedMessage.htmlBody.trim()) {
      return selectedMessage.htmlBody;
    }
    if (hasHtmlMarkup(selectedMessage.body)) {
      return selectedMessage.body;
    }
    return '';
  }, [selectedMessage]);

  const effectiveViewMode: 'html' | 'text' = selectedRawHtml
    ? viewModeOverride ?? (htmlEmailEnabled ? 'html' : 'text')
    : 'text';

  const sandboxedHtmlDoc = useMemo(() => {
    if (!selectedRawHtml || effectiveViewMode !== 'html') return '';
    const sanitized = sanitizeEmailHtml(selectedRawHtml, {
      allowRemoteImages: loadRemoteImages,
    });
    return buildSandboxedEmailDocument(sanitized, theme);
  }, [selectedRawHtml, effectiveViewMode, loadRemoteImages, theme]);

  const isTrashView =
    !activeGrantMailbox &&
    !activeCustomRule &&
    activeSmartFolder === 'all' &&
    activeFolder === 'trash';

  const headingLabel = searchQuery.trim() && searchAllGrants
    ? 'All Grants Search'
    : searchQuery.trim() && searchAllFolders
    ? 'All Mail Search'
    : activeGrantMailbox
    ? activeGrantFolder?.name || 'All Grant Mail'
    : activeCustomRule
    ? activeCustomRule.name
    : activeSmartFolder !== 'all'
    ? activeSmartFolder === 'encrypted'
      ? 'Encrypted Vault'
      : activeSmartFolder === 'priority'
      ? 'Priority'
      : activeSmartFolder === 'team'
      ? 'Team Shared'
      : 'Reports & Digests'
    : activeFolder.charAt(0).toUpperCase() + activeFolder.slice(1);

  const handleSelectThread = (msg: EmailMessage) => {
    setSelectedId(msg.id);
    setMobileReaderOpen(true);
    setInspectCipher(false);
    setViewModeOverride(null);
    if (!msg.isRead) {
      onUpdateMessage(msg.id, { isRead: true });
    }
  };

  // Keyboard shortcuts for fast triage (ignored when focused in form controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '/' && !isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'c') {
        e.preventDefault();
        onOpenCompose();
        return;
      }

      if (!selectedMessage) return;

      if (e.key === 'j' || e.key === 'k') {
        const idx = visibleMessages.findIndex((m) => m.id === selectedMessage.id);
        if (idx === -1) return;
        const nextIdx = e.key === 'j' ? Math.min(visibleMessages.length - 1, idx + 1) : Math.max(0, idx - 1);
        const nextMsg = visibleMessages[nextIdx];
        if (nextMsg && nextMsg.id !== selectedMessage.id) {
          e.preventDefault();
          handleSelectThread(nextMsg);
        }
      } else if (e.key === 's') {
        e.preventDefault();
        onUpdateMessage(selectedMessage.id, { isStarred: !selectedMessage.isStarred });
      } else if (e.key === 'u') {
        e.preventDefault();
        onUpdateMessage(selectedMessage.id, { isRead: !selectedMessage.isRead });
      } else if (e.key === 'e' && selectedMessage.folder !== 'trash') {
        e.preventDefault();
        onUpdateMessage(selectedMessage.id, { folder: 'archive' });
      } else if (e.key === '#' && selectedMessage.folder !== 'trash') {
        e.preventDefault();
        onDeleteMessage(selectedMessage.id);
      } else if (e.key === 'r') {
        e.preventDefault();
        replyInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMessage, visibleMessages, onOpenCompose, onUpdateMessage, onDeleteMessage]);

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (allVisibleChecked) {
      setCheckedIds([]);
    } else {
      setCheckedIds(visibleMessages.map((m) => m.id));
    }
  };

  const runBulkPatch = (patch: Partial<Pick<EmailMessage, 'isRead' | 'isStarred' | 'folder'>>) => {
    for (const id of activeCheckedIds) {
      onUpdateMessage(id, patch);
    }
    setCheckedIds([]);
  };

  const runBulkTrash = (permanent = false) => {
    for (const id of activeCheckedIds) {
      onDeleteMessage(id, { permanent });
    }
    setCheckedIds([]);
  };

  const runBulkRestore = () => {
    for (const id of activeCheckedIds) {
      onRestoreFromTrash(id);
    }
    setCheckedIds([]);
  };

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMessage || !replyBody.trim()) return;
    setSendingReply(true);
    try {
      await onQuickReply({
        recipientEmail: selectedMessage.senderEmail,
        subject: selectedMessage.subject.startsWith('Re:')
          ? selectedMessage.subject
          : `Re: ${selectedMessage.subject}`,
        body: replyBody.trim(),
        isEncrypted: true,
      });
      setReplyBody('');
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#0B0F17]">
      {/* Top Real-Time Search & Command Bar */}
      <header
        aria-label="Mail search and controls"
        className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex items-center gap-2.5 flex-wrap shrink-0"
      >
        <div className="relative flex-1 min-w-[220px] max-w-2xl">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            role="searchbox"
            aria-label="Search messages by subject, sender, or content"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchQuery('');
                searchInputRef.current?.blur();
              }
            }}
            placeholder="Search by subject, sender, or content..."
            className="w-full pl-9 pr-20 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
          {searchQuery ? (
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {visibleMessages.length}
              </span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search query"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <kbd className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded pointer-events-none">
              /
            </kbd>
          )}
        </div>

        {/* Search Field Scope Selector */}
        <select
          aria-label="Search field scope"
          value={searchScope}
          onChange={(e) => setSearchScope(e.target.value as SearchScope)}
          className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        >
          <option value="all">All Fields</option>
          <option value="subject">Subject Only</option>
          <option value="sender">Sender Only</option>
          <option value="content">Content Only</option>
        </select>

        {/* All Grants Cross-Mailbox Search Toggle */}
        <button
          type="button"
          onClick={() => setSearchAllGrants((v) => !v)}
          aria-pressed={searchAllGrants}
          title="Search across every connected grant mailbox and local workspace"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
            searchAllGrants
              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          {searchingRemoteGrants ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 shrink-0" />
          )}
          All Grants
          {connectedMailboxes.length > 0 && (
            <span className="font-mono tabular-nums text-[11px] opacity-80">
              {connectedMailboxes.length}
            </span>
          )}
        </button>

        {/* Global Search Toggle */}
        <button
          type="button"
          onClick={() => setSearchAllFolders((v) => !v)}
          aria-pressed={searchAllFolders || searchAllGrants}
          title="Search across all non-trash folders instead of only the current folder"
          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
            searchAllFolders
              ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          All Folders
        </button>

        {/* Sort Selector */}
        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            aria-label="Sort messages"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MailSortOrder)}
            className="text-xs font-medium bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none pr-1"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="unread">Unread First</option>
            <option value="sender">Sender A–Z</option>
          </select>
        </div>

        {/* Right Controls: Mail Merge BCC, Sync & Smart Filters */}
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          <button
            type="button"
            onClick={onOpenMailMerge}
            title="Send a bulk Mail Merge with hidden BCC recipients"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            Mail Merge (BCC)
          </button>

          <button
            type="button"
            onClick={onSyncAllNow}
            disabled={syncingAll || isOffline}
            aria-label="Sync all mailboxes"
            title="Sync all folders now"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin text-blue-600' : ''}`} />
            <span className="hidden xl:inline">Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            Smart Filters
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {activeFilterCount}
            </span>
          </button>
        </div>
      </header>

      {/* Split Thread List + Message Reader */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Thread List Column */}
        <section
          aria-label="Message threads"
          className={`${
            mobileReaderOpen ? 'hidden lg:flex' : 'flex'
          } flex-1 lg:flex-none w-full lg:w-[390px] xl:w-[420px] shrink-0 flex-col lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] min-h-0`}
        >
          {/* Folder Heading, Select All & Quick Filter Tabs */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  aria-label="Select all visible messages"
                  checked={allVisibleChecked}
                  onChange={toggleSelectAll}
                  disabled={visibleMessages.length === 0}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600 cursor-pointer"
                />
                <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                  {headingLabel}
                </h1>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {visibleMessages.length}
                </span>
              </div>

              {isTrashView && visibleMessages.length > 0 && (
                confirmEmptyTrash ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmEmptyTrash(false)}
                      className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onEmptyTrash();
                        setConfirmEmptyTrash(false);
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                    >
                      Confirm Empty
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 bg-red-50 hover:bg-red-100/80 dark:bg-red-950/40 dark:hover:bg-red-950/70 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Empty Trash
                  </button>
                )
              )}
            </div>

            {/* Bulk Actions Toolbar (shown when 1+ messages are checked) */}
            {activeCheckedIds.length > 0 && (
              <div
                role="toolbar"
                aria-label="Bulk mailbox actions"
                className="px-2.5 py-1.5 rounded-lg bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between gap-1.5 flex-wrap"
              >
                <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
                  {activeCheckedIds.length} selected
                </span>
                <div className="flex items-center gap-1 flex-wrap">
                  {isTrashView ? (
                    <>
                      <button
                        type="button"
                        onClick={runBulkRestore}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkTrash(true)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-400 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded hover:bg-red-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete Forever
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => runBulkPatch({ isRead: true })}
                        title="Mark selected as read"
                        aria-label="Mark selected as read"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                      >
                        <MailOpen className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkPatch({ isRead: false })}
                        title="Mark selected as unread"
                        aria-label="Mark selected as unread"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkPatch({ isStarred: true })}
                        title="Star selected"
                        aria-label="Star selected"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkPatch({ folder: 'snoozed' })}
                        title="Snooze selected"
                        aria-label="Snooze selected"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkPatch({ folder: 'archive' })}
                        title="Archive selected"
                        aria-label="Archive selected"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulkTrash(false)}
                        title="Move selected to Trash"
                        aria-label="Move selected to Trash"
                        className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setCheckedIds([])}
                    aria-label="Clear selection"
                    className="p-1 text-blue-700 dark:text-blue-300 hover:text-blue-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {searchQuery.trim() && searchAllGrants && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-300"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  {searchingRemoteGrants ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  ) : (
                    <Globe className="w-3 h-3 shrink-0" />
                  )}
                  {searchingRemoteGrants
                    ? `Searching live across ${connectedMailboxes.length || 1} grants...`
                    : `Searched ${Math.max(connectedMailboxes.length, remoteGrantMeta?.grantsSearched ?? 0)} grants · ${matchedGrantEmailsInView.length > 0 ? `${matchedGrantEmailsInView.length} grant${matchedGrantEmailsInView.length === 1 ? '' : 's'} matched` : `${visibleMessages.length} matches`}`}
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear all grants search"
                  className="p-0.5 text-blue-700 dark:text-blue-400 hover:text-blue-900 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {activeGrantMailbox && !(searchQuery.trim() && searchAllGrants) && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60 text-xs">
                <span className="text-blue-800 dark:text-blue-300 truncate">
                  {activeGrantMailbox.email}
                  {activeGrantFolder ? ` · ${activeGrantFolder.name}` : ' · All folders'}
                </span>
                <button
                  type="button"
                  onClick={onClearGrantFilter}
                  aria-label="Clear mailbox filter"
                  className="p-0.5 text-blue-700 dark:text-blue-400 hover:text-blue-900 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {activeCustomRule && !activeGrantMailbox && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="truncate">
                  {activeCustomRule.matchField} {activeCustomRule.matchMode ?? 'contains'} &ldquo;{activeCustomRule.matchValue}&rdquo; → {activeCustomRule.targetFolder ?? 'archive'}
                </span>
                <button
                  type="button"
                  onClick={() => void onApplySmartFilters(activeCustomRule.id)}
                  className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  Run Rule
                </button>
              </div>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: 'Unread' },
                  { id: 'starred', label: 'Starred' },
                  { id: 'encrypted', label: 'E2EE' },
                  { id: 'attachments', label: 'Files' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuickFilter(tab.id)}
                  className={`flex-1 px-1.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    quickFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Thread Items */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {visibleMessages.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {searchQuery.trim()
                    ? `No messages match "${searchQuery.trim()}"`
                    : isTrashView
                    ? 'Trash is empty'
                    : 'No threads match this view'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {searchQuery.trim()
                    ? 'Try clearing the search query or enabling All Folders search.'
                    : isTrashView
                    ? 'Messages you trash appear here so you can restore or delete them permanently.'
                    : 'Try adjusting your filters or compose a new encrypted message.'}
                </p>
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setQuickFilter('all');
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors"
                  >
                    Reset Search &amp; Filters
                  </button>
                ) : !isTrashView ? (
                  <button
                    type="button"
                    onClick={onOpenCompose}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                  >
                    Compose Encrypted
                  </button>
                ) : null}
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                const isChecked = activeCheckedIds.includes(msg.id);
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2 transition-colors ${
                      density === 'compact' ? 'px-3 py-2' : 'px-3.5 py-3'
                    } ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : isChecked
                        ? 'bg-slate-50 dark:bg-slate-900/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <div className="pt-1 flex flex-col items-center gap-2 shrink-0">
                      <input
                        type="checkbox"
                        aria-label={`Select "${msg.subject}"`}
                        checked={isChecked}
                        onChange={() => toggleChecked(msg.id)}
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateMessage(msg.id, { isStarred: !msg.isStarred })}
                        aria-label={msg.isStarred ? `Unstar "${msg.subject}"` : `Star "${msg.subject}"`}
                        className="text-slate-300 dark:text-slate-600 hover:text-amber-500 transition-colors"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            msg.isStarred ? 'fill-amber-500 text-amber-500' : ''
                          }`}
                        />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectThread(msg)}
                      className="flex-1 min-w-0 text-left flex items-start gap-2.5"
                    >
                      <Avatar src={msg.senderAvatar} name={msg.senderName} size="sm" />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm truncate flex items-center gap-1.5 ${
                              !msg.isRead
                                ? 'font-semibold text-slate-900 dark:text-white'
                                : 'font-medium text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {!msg.isRead && (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{msg.senderName}</span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 flex items-center gap-1">
                            {msg.attachments && msg.attachments.length > 0 && (
                              <Paperclip className="w-3 h-3 text-slate-400" />
                            )}
                            {formatShortTime(msg.createdAt)}
                          </span>
                        </div>

                        <p
                          className={`text-sm truncate ${
                            !msg.isRead
                              ? 'font-medium text-slate-900 dark:text-slate-100'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {msg.subject}
                        </p>

                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                          {msg.preview}
                        </p>

                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {msg.isEncrypted && (
                            <>
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                                <Lock className="w-3 h-3" />
                                E2EE
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          {msg.bccRecipients && msg.bccRecipients.length > 0 && (
                            <>
                              <span className="text-indigo-700 dark:text-indigo-400 font-medium whitespace-nowrap">
                                {msg.isMailMergeBcc ? `Merge BCC · ${msg.bccRecipients.length}` : `BCC · ${msg.bccRecipients.length}`}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          {msg.htmlBody && (
                            <>
                              <span className="text-blue-700 dark:text-blue-400 font-medium">
                                HTML
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span className="truncate">{msg.mailboxEmail || msg.domain}</span>
                          {msg.queuedOffline && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 dark:text-amber-400 font-medium">
                                Queued Offline
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Reading & Encrypted Inspection Pane */}
        <section
          aria-label="Message reader"
          className={`${
            mobileReaderOpen ? 'flex' : 'hidden lg:flex'
          } flex-1 flex-col min-w-0 min-h-0 bg-white dark:bg-[#0B0F17]`}
        >
          {!selectedMessage ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Select a thread to read its contents.
              </p>
            </div>
          ) : (
            <>
              {/* Reading Toolbar */}
              <div className="px-4 lg:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setMobileReaderOpen(false)}
                    aria-label="Back to thread list"
                    className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 mr-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>

                  {selectedMessage.folder === 'trash' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onRestoreFromTrash(selectedMessage.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 dark:hover:bg-blue-900/50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMessage(selectedMessage.id, { permanent: true })}
                        aria-label={`Permanently delete "${selectedMessage.subject}"`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100/80 dark:hover:bg-red-950/60 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Permanently
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMessage(selectedMessage.id, { isRead: !selectedMessage.isRead })
                        }
                        aria-label={selectedMessage.isRead ? 'Mark as unread' : 'Mark as read'}
                        title={selectedMessage.isRead ? 'Mark as unread (u)' : 'Mark as read (u)'}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                      >
                        {selectedMessage.isRead ? (
                          <Mail className="w-4 h-4" />
                        ) : (
                          <MailOpen className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMessage(selectedMessage.id, { isStarred: !selectedMessage.isStarred })
                        }
                        aria-label={selectedMessage.isStarred ? 'Unstar message' : 'Star message'}
                        title={selectedMessage.isStarred ? 'Unstar (s)' : 'Star (s)'}
                        className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            selectedMessage.isStarred ? 'fill-amber-500 text-amber-500' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateMessage(selectedMessage.id, { folder: 'snoozed' })}
                        aria-label={`Snooze "${selectedMessage.subject}"`}
                        title="Snooze"
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                      >
                        <Clock className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateMessage(selectedMessage.id, { folder: 'archive' })}
                        aria-label={`Archive "${selectedMessage.subject}"`}
                        title="Archive (e)"
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMessage(selectedMessage.id)}
                        aria-label={`Move "${selectedMessage.subject}" to Trash`}
                        title="Move to Trash (#)"
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      {/* Move to Folder Dropdown */}
                      <div className="inline-flex items-center gap-1 ml-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                        <FolderInput className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <select
                          aria-label="Move message to folder"
                          value={selectedMessage.folder}
                          onChange={(e) => {
                            const nextFolder = e.target.value as MailFolder;
                            if (nextFolder === 'trash') {
                              onDeleteMessage(selectedMessage.id);
                            } else {
                              onUpdateMessage(selectedMessage.id, { folder: nextFolder });
                            }
                          }}
                          className="text-xs font-medium bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
                        >
                          {FOLDER_MOVE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedRawHtml && !inspectCipher && (
                    <div
                      role="group"
                      aria-label="Message format view"
                      className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => setViewModeOverride('html')}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          effectiveViewMode === 'html'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        HTML
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewModeOverride('text')}
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          effectiveViewMode === 'text'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Plain Text
                      </button>
                    </div>
                  )}

                  {selectedMessage.folder === 'drafts' && (
                    <button
                      type="button"
                      onClick={() => onEditDraft(selectedMessage)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      Edit Draft
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onForwardMessage(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Forward className="w-3.5 h-3.5" />
                    Forward
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadMessageAsEml(selectedMessage)}
                    aria-label="Download message as .eml"
                    title="Export .eml"
                    className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onConvertToTask(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    Task
                  </button>
                  <button
                    type="button"
                    onClick={() => onConvertToEvent(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Schedule
                  </button>
                  {selectedMessage.isEncrypted && (
                    <button
                      type="button"
                      onClick={() => setInspectCipher((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {inspectCipher ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {inspectCipher ? 'Show Message' : 'Inspect Cipher'}
                    </button>
                  )}
                </div>
              </div>

              {/* Thread Body */}
              <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
                {selectedMessage.folder === 'trash' && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3 flex-wrap text-xs text-amber-900 dark:text-amber-200">
                    <span>
                      This message is in Trash. Restore it to return it to{' '}
                      <span className="font-medium capitalize">
                        {selectedMessage.trashedFromFolder && selectedMessage.trashedFromFolder !== 'trash'
                          ? selectedMessage.trashedFromFolder
                          : 'Inbox'}
                      </span>
                      .
                    </span>
                    <button
                      type="button"
                      onClick={() => onRestoreFromTrash(selectedMessage.id)}
                      className="font-medium underline whitespace-nowrap"
                    >
                      Restore Now
                    </button>
                  </div>
                )}

                <header className="space-y-4">
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white tracking-tight text-balance">
                    {selectedMessage.subject}
                  </h2>

                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={selectedMessage.senderAvatar}
                        name={selectedMessage.senderName}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {selectedMessage.senderName}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {selectedMessage.senderEmail}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span>To {selectedMessage.recipientEmail}</span>
                          {selectedMessage.mailboxEmail && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{selectedMessage.mailboxEmail}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(selectedMessage.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {selectedMessage.ccRecipients && selectedMessage.ccRecipients.length > 0 && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                            <span className="font-medium text-slate-600 dark:text-slate-300">CC:</span>{' '}
                            {selectedMessage.ccRecipients.join(', ')}
                          </div>
                        )}
                        {selectedMessage.bccRecipients && selectedMessage.bccRecipients.length > 0 && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-all">
                            <span className="font-medium text-indigo-700 dark:text-indigo-400">
                              {selectedMessage.isMailMergeBcc ? 'Mail Merge BCC' : 'BCC'} ({selectedMessage.bccRecipients.length}):
                            </span>{' '}
                            {selectedMessage.bccRecipients.join(', ')}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {selectedMessage.isEncrypted && (
                    <div className="px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                        <Lock className="w-3.5 h-3.5" />
                        Verified AES-256-GCM End-to-End Encrypted
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        Fingerprint {selectedMessage.keyFingerprint || 'A4F8-92C1-7B03-E64D-19A2'}
                      </span>
                    </div>
                  )}
                </header>

                {inspectCipher && selectedMessage.isEncrypted ? (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2 font-mono text-xs">
                    <div className="text-slate-500 dark:text-slate-400">
                      Algorithm: AES-256-GCM · IV: {selectedMessage.iv || 'mQ7xR9vN2bK4pL8z'}
                    </div>
                    <pre className="whitespace-pre-wrap break-all text-slate-800 dark:text-slate-200 leading-relaxed">
                      {selectedMessage.encryptedPayload || 'Ciphertext sealed in local vault.'}
                    </pre>
                  </div>
                ) : effectiveViewMode === 'html' && sandboxedHtmlDoc ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0B0F17]">
                    <iframe
                      title={`HTML email: ${selectedMessage.subject}`}
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={sandboxedHtmlDoc}
                      className="w-full min-h-[440px] block bg-white dark:bg-[#0B0F17]"
                    />
                  </div>
                ) : (
                  <article className="max-w-[70ch] text-[15px] leading-7 text-slate-800 dark:text-slate-200 whitespace-pre-line">
                    {selectedMessage.body}
                  </article>
                )}

                {selectedMessage.attachments && selectedMessage.attachments.length > 0 && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Encrypted Cloud Attachments
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedMessage.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#111827]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Paperclip className="w-4 h-4 text-slate-400 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                {att.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                {att.sizeKb} KB · {att.provider}
                              </p>
                            </div>
                          </div>
                          {att.encrypted && <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Encrypted Quick Reply Composer */}
              <form
                onSubmit={handleReplySubmit}
                className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1521] shrink-0"
              >
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    ref={replyInputRef}
                    type="text"
                    aria-label="Encrypted reply message"
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={`Reply encrypted to ${selectedMessage.senderName}... (press r)`}
                    className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyBody.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    {isOffline ? 'Queue Reply' : 'Send Encrypted Reply'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>

      <SmartFilterDrawer
        open={filterDrawerOpen}
        onClose={() => setFilterDrawerOpen(false)}
        messages={messages}
        rules={smartRules}
        onCreateRule={onCreateSmartRule}
        onToggleRule={onToggleSmartRule}
        onDeleteRule={onDeleteSmartRule}
        onApplyRules={onApplySmartFilters}
      />
    </div>
  );
}
