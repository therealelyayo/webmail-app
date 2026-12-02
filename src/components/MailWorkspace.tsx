import { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CalendarPlus,
  CheckSquare,
  Eye,
  EyeOff,
  Lock,
  Paperclip,
  Play,
  Reply,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import { filterMessages } from '../lib/smartFolders';
import type {
  EmailMessage,
  MailFolder,
  SmartFolderRule,
  SmartFolderType,
} from '../types/workspace';
import { Avatar } from './Avatar';
import { SmartFilterDrawer, type CreateSmartFilterPayload } from './SmartFilterDrawer';

interface MailWorkspaceProps {
  messages: EmailMessage[];
  smartRules: SmartFolderRule[];
  activeFolder: MailFolder | 'all';
  activeSmartFolder: SmartFolderType | 'all';
  activeCustomRule: SmartFolderRule | null;
  density: 'comfortable' | 'compact';
  isOffline: boolean;
  onUpdateMessage: (id: string, patch: Partial<Pick<EmailMessage, 'isRead' | 'isStarred' | 'folder'>>) => void;
  onDeleteMessage: (id: string) => void;
  onQuickReply: (input: {
    recipientEmail: string;
    subject: string;
    body: string;
    isEncrypted: boolean;
  }) => Promise<unknown>;
  onConvertToTask: (message: EmailMessage) => void;
  onConvertToEvent: (message: EmailMessage) => void;
  onCreateSmartRule: (input: CreateSmartFilterPayload) => Promise<void> | void;
  onToggleSmartRule: (id: string) => Promise<void> | void;
  onDeleteSmartRule: (id: string) => Promise<void> | void;
  onApplySmartFilters: (ruleId?: string) => Promise<void> | void;
  onOpenCompose: () => void;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function MailWorkspace({
  messages,
  smartRules,
  activeFolder,
  activeSmartFolder,
  activeCustomRule,
  density,
  isOffline,
  onUpdateMessage,
  onDeleteMessage,
  onQuickReply,
  onConvertToTask,
  onConvertToEvent,
  onCreateSmartRule,
  onToggleSmartRule,
  onDeleteSmartRule,
  onApplySmartFilters,
  onOpenCompose,
}: MailWorkspaceProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'unread' | 'encrypted' | 'starred'>('all');
  const [selectedId, setSelectedId] = useState<string>(messages[0]?.id || '');
  const [mobileReaderOpen, setMobileReaderOpen] = useState(false);
  const [inspectCipher, setInspectCipher] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);

  const activeFilterCount = useMemo(
    () => smartRules.filter((r) => r.enabled).length,
    [smartRules]
  );

  const visibleMessages = useMemo(
    () =>
      filterMessages(messages, {
        folder: activeSmartFolder === 'all' && !activeCustomRule ? activeFolder : 'all',
        smartFolder: activeCustomRule ? 'all' : activeSmartFolder,
        customRule: activeCustomRule,
        searchQuery,
        onlyUnread: quickFilter === 'unread',
        onlyEncrypted: quickFilter === 'encrypted',
        onlyStarred: quickFilter === 'starred',
      }),
    [messages, activeFolder, activeSmartFolder, activeCustomRule, searchQuery, quickFilter]
  );

  const selectedMessage =
    visibleMessages.find((m) => m.id === selectedId) ?? visibleMessages[0] ?? null;

  const headingLabel = activeCustomRule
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
    if (!msg.isRead) {
      onUpdateMessage(msg.id, { isRead: true });
    }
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
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-white dark:bg-[#0B0F17]">
      {/* Thread List Column */}
      <section
        aria-label="Message threads"
        className={`${
          mobileReaderOpen ? 'hidden lg:flex' : 'flex'
        } flex-1 lg:flex-none w-full lg:w-[380px] xl:w-[410px] shrink-0 flex-col lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] min-h-0`}
      >
        {/* Search & Filter Bar */}
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                {headingLabel}
              </h1>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {visibleMessages.length} {visibleMessages.length === 1 ? 'thread' : 'threads'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              Smart Filters
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {activeFilterCount}
              </span>
            </button>
          </div>

          {activeCustomRule && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-0.5">
              <span className="truncate">
                {activeCustomRule.matchField} {activeCustomRule.matchMode ?? 'contains'} &ldquo;{activeCustomRule.matchValue}&rdquo; → Move to {activeCustomRule.targetFolder ?? 'archive'}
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

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search encrypted threads"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sender, subject, or domain..."
              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
            {(['all', 'unread', 'encrypted', 'starred'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setQuickFilter(tab)}
                className={`flex-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                  quickFilter === tab
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Thread Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {visibleMessages.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No threads match this view
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try clearing your search filter or compose a new encrypted message.
              </p>
              <button
                type="button"
                onClick={onOpenCompose}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                Compose Encrypted
              </button>
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isSelected = selectedMessage?.id === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectThread(msg)}
                    className={`w-full text-left flex items-start gap-3 ${
                      density === 'compact' ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
                    }`}
                  >
                    <Avatar src={msg.senderAvatar} name={msg.senderName} size="sm" />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm truncate ${
                            !msg.isRead
                              ? 'font-semibold text-slate-900 dark:text-white'
                              : 'font-medium text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {msg.senderName}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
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
                        <span className="truncate">{msg.domain}</span>
                        {msg.queuedOffline && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-medium">
                              Queued Offline
                            </span>
                          </>
                        )}
                        {!msg.isRead && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-blue-700 dark:text-blue-400 font-medium">
                              Unread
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
              Select a thread to decrypt and read its contents.
            </p>
          </div>
        ) : (
          <>
            {/* Reading Toolbar */}
            <div className="px-4 lg:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap shrink-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileReaderOpen(false)}
                  aria-label="Back to thread list"
                  className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 mr-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMessage(selectedMessage.id, { isStarred: !selectedMessage.isStarred })
                  }
                  aria-label={selectedMessage.isStarred ? 'Unstar message' : 'Star message'}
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
                  onClick={() => onUpdateMessage(selectedMessage.id, { folder: 'archive' })}
                  aria-label={`Archive "${selectedMessage.subject}"`}
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
                >
                  <Archive className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMessage(selectedMessage.id)}
                  aria-label={`Delete "${selectedMessage.subject}"`}
                  className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-slate-800 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => onConvertToTask(selectedMessage)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  Create Task
                </button>
                <button
                  type="button"
                  onClick={() => onConvertToEvent(selectedMessage)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  Schedule
                </button>
                {selectedMessage.isEncrypted && (
                  <button
                    type="button"
                    onClick={() => setInspectCipher((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {inspectCipher ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {inspectCipher ? 'Show Plaintext' : 'Inspect Cipher'}
                  </button>
                )}
              </div>
            </div>

            {/* Thread Body */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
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
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>To {selectedMessage.recipientEmail}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(selectedMessage.createdAt).toLocaleString()}
                        </span>
                      </div>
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
                  type="text"
                  aria-label="Encrypted reply message"
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={`Reply encrypted to ${selectedMessage.senderName}...`}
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
