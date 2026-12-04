import { useState } from 'react';
import {
  Archive,
  Bot,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSearch,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Inbox,
  KeyRound,
  Languages,
  Layers,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MailPlus,
  MessageSquare,
  Moon,
  PenSquare,
  RefreshCw,
  Send,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { FolderCounts } from '../lib/smartFolders';
import type {
  ConnectedMailbox,
  MailFolder,
  SmartFolderRule,
  SmartFolderType,
  WorkspaceSection,
} from '../types/workspace';

interface SidebarProps {
  section: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  activeFolder: MailFolder | 'all';
  activeSmartFolder: SmartFolderType | 'all';
  activeCustomRuleId: string | null;
  activeGrantFilter: string | null;
  activeGrantFolderId: string | null;
  onSelectMailFolder: (folder: MailFolder) => void;
  onSelectSmartFolder: (smart: SmartFolderType) => void;
  onSelectCustomRule: (ruleId: string) => void;
  onSelectGrantFolder: (grantId: string, folderId: string | null) => void;
  folderCounts: FolderCounts;
  smartRules: SmartFolderRule[];
  connectedMailboxes: ConnectedMailbox[];
  syncingAll: boolean;
  onSyncAllNow: () => void;
  onOpenNylasModal: () => void;
  onCreateSmartRule: (rule: {
    name: string;
    matchField: SmartFolderRule['matchField'];
    matchMode?: SmartFolderRule['matchMode'];
    matchValue: string;
    targetFolder?: MailFolder;
    enabled?: boolean;
    applyImmediately?: boolean;
  }) => void;
  onOpenCompose: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  isOffline: boolean;
  offlineQueueCount: number;
  onToggleOffline: () => void;
  userEmail: string;
  isSignedIn: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenProductWebsite: () => void;
  onOpenPortalPassword: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  section,
  onSelectSection,
  activeFolder,
  activeSmartFolder,
  activeCustomRuleId,
  activeGrantFilter,
  activeGrantFolderId,
  onSelectMailFolder,
  onSelectSmartFolder,
  onSelectCustomRule,
  onSelectGrantFolder,
  folderCounts,
  smartRules,
  connectedMailboxes,
  syncingAll,
  onSyncAllNow,
  onOpenNylasModal,
  onCreateSmartRule,
  onOpenCompose,
  theme,
  onToggleTheme,
  isOffline,
  offlineQueueCount,
  onToggleOffline,
  userEmail,
  isSignedIn,
  onSignIn,
  onSignOut,
  onOpenProductWebsite,
  onOpenPortalPassword,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [addingRule, setAddingRule] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [ruleField, setRuleField] = useState<SmartFolderRule['matchField']>('keyword');
  const [ruleValue, setRuleValue] = useState('');
  const [ruleTargetFolder, setRuleTargetFolder] = useState<MailFolder>('archive');
  // Track collapsed grants (grants default to expanded so all folders are immediately browsable)
  const [collapsedGrants, setCollapsedGrants] = useState<Record<string, boolean>>({});

  const toggleGrantExpanded = (grantId: string) => {
    setCollapsedGrants((prev) => ({ ...prev, [grantId]: !prev[grantId] }));
  };

  const handleRuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim() || !ruleValue.trim()) return;
    onCreateSmartRule({
      name: ruleName.trim(),
      matchField: ruleField,
      matchMode: 'contains',
      matchValue: ruleValue.trim(),
      targetFolder: ruleTargetFolder,
      enabled: true,
      applyImmediately: true,
    });
    setRuleName('');
    setRuleValue('');
    setAddingRule(false);
  };

  const navItems: { id: WorkspaceSection; label: string; icon: typeof Mail }[] = [
    { id: 'mail', label: 'Mail', icon: Mail },
    { id: 'agents', label: 'Agent Accounts', icon: Bot },
    { id: 'assistant', label: 'Gemini Assistant', icon: Sparkles },
    { id: 'documents', label: 'Doc Analyzer', icon: FileSearch },
    { id: 'translate', label: 'Live Translator', icon: Languages },
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'calendar', label: 'Calendar & Tasks', icon: Calendar },
    { id: 'collaboration', label: 'Collaboration', icon: MessageSquare },
    { id: 'api', label: 'API & Audit', icon: KeyRound },
    { id: 'architecture', label: 'Architecture', icon: Layers },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const mailboxItems: { id: MailFolder; label: string; count: number; icon: typeof Inbox }[] = [
    { id: 'inbox', label: 'Inbox', count: folderCounts.inboxUnread, icon: Inbox },
    { id: 'sent', label: 'Sent', count: folderCounts.sent, icon: Send },
    { id: 'drafts', label: 'Drafts', count: folderCounts.drafts, icon: FileText },
    { id: 'snoozed', label: 'Snoozed', count: folderCounts.snoozed, icon: Clock },
    { id: 'archive', label: 'Archive', count: folderCounts.archive, icon: Archive },
    { id: 'trash', label: 'Trash', count: folderCounts.trash, icon: Trash2 },
  ];

  const smartItems: { id: SmartFolderType; label: string; count: number; icon: typeof Lock }[] = [
    { id: 'priority', label: 'Priority', count: folderCounts.priority, icon: Sparkles },
    { id: 'encrypted', label: 'Encrypted Vault', count: folderCounts.encrypted, icon: Lock },
    { id: 'team', label: 'Team Shared', count: folderCounts.team, icon: Users },
    { id: 'updates', label: 'Reports & Digests', count: folderCounts.updates, icon: Shield },
  ];

  const content = (
    <div className="flex flex-col h-full w-[256px] bg-[#F7F8FA] dark:bg-[#0F1521] border-r border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectSection('mail');
            onSelectMailFolder('inbox');
            onCloseMobile();
          }}
          className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <span className="w-6 h-6 rounded-md bg-blue-700 text-white flex items-center justify-center text-xs font-bold">
            W
          </span>
          webmailclient.ai
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Compose Action */}
      <div className="p-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenCompose();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap"
        >
          <PenSquare className="w-4 h-4 shrink-0" />
          Compose Encrypted
        </button>
      </div>

      {/* Scrollable Navigation Sections */}
      <nav aria-label="Primary workspace navigation" className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-3.5">
        {/* Workspace Views */}
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-800/90 text-slate-900 dark:text-white font-medium border border-slate-200 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mailboxes */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Mailboxes
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenNylasModal();
                onCloseMobile();
              }}
              aria-label="Add mailbox via Nylas"
              title="Add mailbox via Nylas"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded transition-colors"
            >
              <MailPlus className="w-3 h-3" />
              Add
            </button>
          </div>
          <div className="space-y-0.5">
            {mailboxItems.map((item) => {
              const Icon = item.icon;
              const active =
                section === 'mail' &&
                !activeGrantFilter &&
                activeSmartFolder === 'all' &&
                !activeCustomRuleId &&
                activeFolder === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection('mail');
                    onSelectMailFolder(item.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-sm rounded-md transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Connected Nylas Grant Mailboxes & All Folders */}
          {connectedMailboxes.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <div className="flex items-center justify-between px-2.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Grant Mailboxes
                </span>
                <button
                  type="button"
                  onClick={onSyncAllNow}
                  disabled={syncingAll || isOffline}
                  aria-label="Sync all grant mailbox folders now"
                  title="Sync all grant folders"
                  className="p-0.5 text-slate-500 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400 disabled:opacity-40 rounded"
                >
                  <RefreshCw className={`w-3 h-3 ${syncingAll ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="space-y-1">
                {connectedMailboxes.map((mb) => {
                  const isExpanded = !collapsedGrants[mb.grantId];
                  const folders = mb.folders ?? [];
                  const isGrantSelected =
                    section === 'mail' &&
                    activeGrantFilter === mb.grantId &&
                    !activeGrantFolderId;
                  return (
                    <div key={mb.grantId} className="space-y-0.5">
                      <div
                        className={`flex items-center gap-1 px-1.5 py-1 rounded-md transition-colors ${
                          isGrantSelected
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleGrantExpanded(mb.grantId)}
                          aria-label={`${isExpanded ? 'Collapse' : 'Expand'} folders for ${mb.email}`}
                          aria-expanded={isExpanded}
                          className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSection('mail');
                            onSelectGrantFolder(mb.grantId, null);
                            onCloseMobile();
                          }}
                          className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left text-xs font-medium"
                        >
                          <span className="truncate">{mb.email}</span>
                          {folders.length > 0 && (
                            <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                              {folders.length}
                            </span>
                          )}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pl-5 pr-1 space-y-0.5 border-l border-slate-200 dark:border-slate-800 ml-3">
                          {folders.length === 0 ? (
                            <div className="px-2 py-1 text-[11px] text-slate-400 dark:text-slate-500 flex items-center justify-between gap-2">
                              <span>Loading folders...</span>
                              <button
                                type="button"
                                onClick={onSyncAllNow}
                                className="text-blue-700 dark:text-blue-400 hover:underline"
                              >
                                Sync
                              </button>
                            </div>
                          ) : (
                            folders.map((folder) => {
                              const folderActive =
                                section === 'mail' &&
                                activeGrantFilter === mb.grantId &&
                                activeGrantFolderId === folder.id;
                              const badge =
                                typeof folder.unreadCount === 'number' && folder.unreadCount > 0
                                  ? folder.unreadCount
                                  : typeof folder.totalCount === 'number' && folder.totalCount > 0
                                  ? folder.totalCount
                                  : null;
                              return (
                                <button
                                  key={`${mb.grantId}:${folder.id}`}
                                  type="button"
                                  onClick={() => {
                                    onSelectSection('mail');
                                    onSelectGrantFolder(mb.grantId, folder.id);
                                    onCloseMobile();
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-xs rounded-md transition-colors ${
                                    folderActive
                                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    {folder.mappedFolder === 'trash' ? (
                                      <Trash2 className="w-3 h-3 shrink-0 text-slate-400" />
                                    ) : (
                                      <Folder className="w-3 h-3 shrink-0 text-slate-400" />
                                    )}
                                    <span className="truncate">{folder.name}</span>
                                  </span>
                                  {badge !== null && (
                                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                      {badge}
                                    </span>
                                  )}
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Smart Folders */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Smart Folders
            </span>
            <button
              type="button"
              onClick={() => setAddingRule((v) => !v)}
              aria-label="Add smart folder rule"
              className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {smartItems.map((item) => {
              const Icon = item.icon;
              const active =
                section === 'mail' &&
                !activeGrantFilter &&
                !activeCustomRuleId &&
                activeSmartFolder === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectSection('mail');
                    onSelectSmartFolder(item.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-sm rounded-md transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                </button>
              );
            })}

            {smartRules.map((rule) => {
              const active = section === 'mail' && activeCustomRuleId === rule.id;
              return (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => {
                    onSelectSection('mail');
                    onSelectCustomRule(rule.id);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-sm rounded-md transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/40 dark:hover:bg-slate-800/40'
                  } ${rule.enabled === false ? 'opacity-60' : ''}`}
                >
                  <span className="truncate">{rule.name}</span>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate max-w-[76px]">
                    → {rule.targetFolder ?? 'inbox'}
                  </span>
                </button>
              );
            })}
          </div>

          {addingRule && (
            <form
              onSubmit={handleRuleSubmit}
              className="mt-2 p-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Folder name
                <input
                  type="text"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Board Memos"
                  required
                  className="mt-1 w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </label>
              <div className="flex gap-1.5">
                <select
                  aria-label="Match field"
                  value={ruleField}
                  onChange={(e) => setRuleField(e.target.value as SmartFolderRule['matchField'])}
                  className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="keyword">Keyword</option>
                  <option value="sender">Sender</option>
                  <option value="subject">Subject</option>
                  <option value="domain">Domain</option>
                  <option value="encryption">E2EE</option>
                </select>
                <input
                  type="text"
                  aria-label="Match value"
                  value={ruleValue}
                  onChange={(e) => setRuleValue(e.target.value)}
                  placeholder="pattern"
                  required
                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Move matching to
                <select
                  aria-label="Target folder"
                  value={ruleTargetFolder}
                  onChange={(e) => setRuleTargetFolder(e.target.value as MailFolder)}
                  className="mt-1 w-full px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="archive">Archive</option>
                  <option value="snoozed">Snoozed</option>
                  <option value="inbox">Inbox</option>
                  <option value="sent">Sent</option>
                  <option value="drafts">Drafts</option>
                  <option value="trash">Trash</option>
                </select>
              </label>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAddingRule(false)}
                  className="px-2 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded"
                >
                  Save &amp; Apply
                </button>
              </div>
            </form>
          )}
        </div>
      </nav>

      {/* Bottom Controls: Offline Mode, Dark Mode, Auth */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleOffline}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              isOffline
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {isOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
            {isOffline ? `Offline (${offlineQueueCount})` : 'Online Sync'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenProductWebsite();
              onCloseMobile();
            }}
            aria-label="Open webmailclient.ai product website"
            title="View webmailclient.ai product website"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenPortalPassword();
              onCloseMobile();
            }}
            aria-label="Portal password settings and lock"
            title="Portal password & lock"
            className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
              {userEmail}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isSignedIn ? 'Google · Firestore Synced' : 'Firebase Cloud Sync'}
            </p>
          </div>
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => {
                onSignOut();
                onCloseMobile();
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onSignIn();
                onCloseMobile();
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-900/40 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Google Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-full">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
