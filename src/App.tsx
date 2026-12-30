import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Menu, PenSquare, WifiOff, X } from 'lucide-react';
import { AgentAccountsView } from './components/AgentAccountsView';
import { AiAssistantView } from './components/AiAssistantView';
import { ApiAuditView } from './components/ApiAuditView';
import { ArchitectureView } from './components/ArchitectureView';
import { CalendarTasksView } from './components/CalendarTasksView';
import { CollaborationView } from './components/CollaborationView';
import { ComposeModal, type ComposeInitialDraft } from './components/ComposeModal';
import { DocumentAnalyzerView } from './components/DocumentAnalyzerView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LiveTranslatorView } from './components/LiveTranslatorView';
import { MailWorkspace } from './components/MailWorkspace';
import { NylasMailboxModal } from './components/NylasMailboxModal';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PortalPasswordGate } from './components/PortalPasswordGate';
import { PortalPasswordModal } from './components/PortalPasswordModal';
import { ProductWebsite } from './components/ProductWebsite';
import { PublicNylasConnectView } from './components/PublicNylasConnectView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { useWorkspace } from './hooks/useWorkspace';
import { resolveSiteMode, type SiteMode } from './lib/domains';
import { parseMailboxConnectQueryParams } from './lib/nylas';

const PREFS_KEY = 'webmailclient_prefs_v1';

function readInitialTheme(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { theme?: string };
      if (parsed.theme === 'dark') return 'dark';
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

interface UnlockedPortalProps {
  portalToken: string;
  envManaged: boolean;
  initialSection?: 'mail' | 'agents' | 'api';
  onPortalTokenChange: (token: string) => void;
  onLockPortal: () => void;
  onSwitchToWebsite: () => void;
  onThemeSync: (theme: 'light' | 'dark') => void;
}

function UnlockedPortalWorkspace({
  portalToken,
  envManaged,
  initialSection,
  onPortalTokenChange,
  onLockPortal,
  onSwitchToWebsite,
  onThemeSync,
}: UnlockedPortalProps) {
  const ws = useWorkspace(portalToken);
  const initialMailboxParams =
    typeof window !== 'undefined' ? parseMailboxConnectQueryParams(window.location.search) : { openModal: false };
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDraft, setComposeDraft] = useState<ComposeInitialDraft | null>(null);
  const [nylasModalOpen, setNylasModalOpen] = useState(initialMailboxParams.openModal);
  const [nylasBannerDismissed, setNylasBannerDismissed] = useState(false);
  const [nylasInitialEmail] = useState<string | undefined>(initialMailboxParams.email);
  const [nylasInitialProvider] = useState(initialMailboxParams.provider);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (initialSection) {
      ws.setSection(initialSection);
    }
    // Only apply initial section once on unlock mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSection]);

  useEffect(() => {
    onThemeSync(ws.prefs.theme);
  }, [ws.prefs.theme, onThemeSync]);

  const activeCustomRule =
    ws.smartRules.find((r) => r.id === ws.activeCustomRuleId) ?? null;

  const activeGrantMailbox =
    ws.connectedMailboxes.find((m) => m.grantId === ws.activeGrantFilter) ?? null;

  const activeGrantFolder =
    activeGrantMailbox?.folders?.find((f) => f.id === ws.activeGrantFolderId) ?? null;

  const recentContacts = useMemo(() => {
    const seen = new Set<string>();
    const list: { name: string; email: string }[] = [];
    for (const msg of ws.messages) {
      const email = (msg.senderEmail || '').trim().toLowerCase();
      if (!email || !email.includes('@') || seen.has(email)) continue;
      seen.add(email);
      list.push({ name: msg.senderName || '', email });
      if (list.length >= 25) break;
    }
    return list;
  }, [ws.messages]);

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <Sidebar
        section={ws.section}
        onSelectSection={ws.setSection}
        activeFolder={ws.activeFolder}
        activeSmartFolder={ws.activeSmartFolder}
        activeCustomRuleId={ws.activeCustomRuleId}
        activeGrantFilter={ws.activeGrantFilter}
        activeGrantFolderId={ws.activeGrantFolderId}
        onSelectMailFolder={(folder) => {
          ws.setActiveFolder(folder);
          ws.setActiveSmartFolder('all');
          ws.setActiveCustomRuleId(null);
          ws.setActiveGrantFilter(null);
          ws.setActiveGrantFolderId(null);
        }}
        onSelectSmartFolder={(smart) => {
          ws.setActiveSmartFolder(smart);
          ws.setActiveCustomRuleId(null);
          ws.setActiveGrantFilter(null);
          ws.setActiveGrantFolderId(null);
        }}
        onSelectCustomRule={(ruleId) => {
          ws.setActiveCustomRuleId(ruleId);
          ws.setActiveSmartFolder('all');
          ws.setActiveGrantFilter(null);
          ws.setActiveGrantFolderId(null);
        }}
        onSelectGrantFolder={(grantId, folderId) => {
          ws.setActiveGrantFilter(grantId);
          ws.setActiveGrantFolderId(folderId);
          ws.setActiveSmartFolder('all');
          ws.setActiveCustomRuleId(null);
        }}
        folderCounts={ws.folderCounts}
        smartRules={ws.smartRules}
        connectedMailboxes={ws.connectedMailboxes}
        syncingAll={ws.syncingAllMailboxes}
        onSyncAllNow={() => void ws.syncAllNylasMailboxes()}
        onOpenNylasModal={() => setNylasModalOpen(true)}
        onCreateSmartRule={(rule) => void ws.createSmartRule(rule)}
        onOpenCompose={() => {
          setComposeDraft(null);
          setComposeOpen(true);
        }}
        theme={ws.prefs.theme}
        onToggleTheme={() => ws.setTheme(ws.prefs.theme === 'dark' ? 'light' : 'dark')}
        isOffline={ws.isOffline}
        offlineQueueCount={ws.offlineQueueCount}
        onToggleOffline={() => void ws.toggleOfflineMode()}
        userEmail={ws.currentUserEmail}
        isSignedIn={Boolean(ws.firebaseUser)}
        onSignIn={() => void ws.handleGoogleSignIn()}
        onSignOut={() => void ws.handleSignOut()}
        onOpenProductWebsite={onSwitchToWebsite}
        onOpenPortalPassword={() => setPasswordModalOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Compact Mobile Top Bar (< 15% mobile height) */}
        <header className="lg:hidden h-13 px-4 border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-2 -ml-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap truncate">
              webmailclient.ai
            </span>
          </div>
          <button
            type="button"
            onClick={() => setComposeOpen(true)}
            aria-label="Compose encrypted message"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
          >
            <PenSquare className="w-3.5 h-3.5" />
            Compose
          </button>
        </header>

        {/* Offline Sync Banner (shown only when offline mode is active) */}
        {ws.isOffline && (
          <div
            role="status"
            className="px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200 shrink-0"
          >
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              Offline access active — reading local encrypted cache ({ws.offlineQueueCount} queued).
            </span>
            <button
              type="button"
              onClick={() => void ws.toggleOfflineMode()}
              className="font-medium underline whitespace-nowrap shrink-0"
            >
              Reconnect &amp; Sync
            </button>
          </div>
        )}

        {/* In-App Nylas API Key Request Banner (shown when Nylas key is reset / not yet configured) */}
        {!ws.nylasConfigured && !nylasBannerDismissed && ws.section !== 'agents' && (
          <div
            role="status"
            className="px-4 py-2 bg-blue-50/90 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900/80 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950 dark:text-blue-100 shrink-0"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <KeyRound className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>
                Nylas API key is not configured yet — enter your Nylas v3 API Key and Client ID in-app to connect mailboxes &amp; Agent Accounts.
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setNylasModalOpen(true)}
                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white whitespace-nowrap"
              >
                Enter Nylas API Key
              </button>
              <button
                type="button"
                onClick={() => setNylasBannerDismissed(true)}
                aria-label="Dismiss Nylas setup prompt"
                className="p-1 rounded text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {ws.section === 'mail' && (
          <MailWorkspace
            messages={ws.messages}
            smartRules={ws.smartRules}
            connectedMailboxes={ws.connectedMailboxes}
            activeFolder={ws.activeFolder}
            activeSmartFolder={ws.activeSmartFolder}
            activeCustomRule={activeCustomRule}
            activeGrantMailbox={activeGrantMailbox}
            activeGrantFolder={activeGrantFolder}
            onClearGrantFilter={() => {
              ws.setActiveGrantFilter(null);
              ws.setActiveGrantFolderId(null);
            }}
            density={ws.prefs.density}
            theme={ws.prefs.theme}
            htmlEmailEnabled={ws.prefs.htmlEmailEnabled}
            loadRemoteImages={ws.prefs.loadRemoteImages}
            isOffline={ws.isOffline}
            syncingAll={ws.syncingAllMailboxes}
            onSyncAllNow={() => void ws.syncAllNylasMailboxes()}
            onSearchAllGrants={ws.searchAcrossAllGrants}
            onUpdateMessage={(id, patch) => void ws.updateMessageState(id, patch)}
            onDeleteMessage={(id, options) => void ws.deleteMessage(id, options)}
            onRestoreFromTrash={(id) => void ws.restoreFromTrash(id)}
            onEmptyTrash={() => void ws.emptyTrash()}
            onQuickReply={(input) => ws.sendEmail({ ...input, folder: 'sent' })}
            onForwardMessage={(msg) => {
              setComposeDraft({
                mode: 'forward',
                recipientEmail: '',
                subject: msg.subject.startsWith('Fwd:') ? msg.subject : `Fwd: ${msg.subject}`,
                body: `\n\n---------- Forwarded message ----------\nFrom: ${msg.senderName} <${msg.senderEmail}>\nDate: ${new Date(msg.createdAt).toLocaleString()}\nSubject: ${msg.subject}\n\n${msg.body}`,
                grantId: msg.grantId,
              });
              setComposeOpen(true);
            }}
            onEditDraft={(msg) => {
              setComposeDraft({
                mode: 'draft',
                recipientEmail: msg.recipientEmail,
                cc: msg.ccRecipients?.join(', '),
                bcc: msg.bccRecipients?.join(', '),
                subject: msg.subject,
                body: msg.body,
                grantId: msg.grantId,
              });
              setComposeOpen(true);
            }}
            onConvertToTask={(msg) => {
              void ws.createTask({
                title: `Follow up: ${msg.subject}`,
                priority: msg.priority === 'high' ? 'high' : 'medium',
                dueDate: new Date(Date.now() + 86400 * 1000).toISOString().slice(0, 10),
                assignee: ws.currentUserName,
                linkedMessageId: msg.id,
              });
            }}
            onConvertToEvent={(msg) => {
              const start = new Date(Date.now() + 3600 * 1000 * 3);
              const end = new Date(start.getTime() + 45 * 60 * 1000);
              void ws.createCalendarEvent({
                title: `Sync: ${msg.subject}`,
                startIso: start.toISOString(),
                endIso: end.toISOString(),
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                location: 'Encrypted Room',
                attendees: [msg.senderEmail, ws.currentUserEmail],
                linkedMessageId: msg.id,
                isEncrypted: true,
              });
            }}
            onCreateSmartRule={ws.createSmartRule}
            onToggleSmartRule={ws.toggleSmartRule}
            onDeleteSmartRule={ws.deleteSmartRule}
            onApplySmartFilters={ws.applySmartFilters}
            onOpenCompose={() => {
              setComposeDraft(null);
              setComposeOpen(true);
            }}
            onOpenMailMerge={() => {
              setComposeDraft({ mode: 'mail-merge-bcc' });
              setComposeOpen(true);
            }}
          />
        )}

        {ws.section === 'agents' && (
          <AgentAccountsView
            configured={ws.nylasConfigured}
            apiBase={ws.nylasApiBase}
            apiKeyPreview={ws.nylasApiKeyPreview}
            clientIdPreview={ws.nylasClientIdPreview}
            configSaving={ws.nylasConfigSaving}
            accounts={ws.agentAccounts}
            summary={ws.agentAccountsSummary}
            activeMailboxGrantId={ws.activeMailboxGrantId}
            loading={ws.agentAccountsLoading}
            error={ws.agentAccountsError}
            onSaveConfig={ws.saveNylasConfig}
            onResetConfig={ws.resetNylasConfig}
            onRefresh={ws.refreshAgentAccounts}
            onCreateAgent={ws.createAgentAccount}
            onDeleteAgent={ws.deleteAgentAccount}
            onSyncGrant={(grantId) => ws.syncNylasMailbox(grantId)}
            onSelectSender={(grantId) => {
              ws.setActiveMailboxGrantId(grantId);
              ws.setSection('mail');
            }}
            onOpenApiDocs={() => ws.setSection('api')}
            onOpenComposeWithGrant={(grantId) => {
              ws.setActiveMailboxGrantId(grantId);
              setComposeOpen(true);
            }}
          />
        )}

        {ws.section === 'assistant' && (
          <AiAssistantView
            jwtToken={ws.jwtToken}
            onRefreshJwt={() => ws.refreshJwtToken()}
            isOffline={ws.isOffline}
            isSignedIn={Boolean(ws.firebaseUser)}
            onSignIn={() => void ws.handleGoogleSignIn()}
            sessions={ws.aiChatSessions}
            onSaveSession={ws.saveAiChatSession}
            onDeleteSession={ws.deleteAiChatSession}
            recentMessages={ws.messages}
          />
        )}

        {ws.section === 'documents' && (
          <DocumentAnalyzerView
            jwtToken={ws.jwtToken}
            onRefreshJwt={() => ws.refreshJwtToken()}
            isOffline={ws.isOffline}
            isSignedIn={Boolean(ws.firebaseUser)}
            onSignIn={() => void ws.handleGoogleSignIn()}
            savedDocuments={ws.analyzedDocuments}
            onSaveDocument={ws.saveAnalyzedDocument}
            onDeleteDocument={ws.deleteAnalyzedDocument}
          />
        )}

        {ws.section === 'translate' && (
          <LiveTranslatorView
            jwtToken={ws.jwtToken}
            onRefreshJwt={() => ws.refreshJwtToken()}
            isOffline={ws.isOffline}
          />
        )}

        {ws.section === 'dashboard' && (
          <OverviewDashboard
            report={ws.complianceReport}
            messages={ws.messages}
            events={ws.events}
            tasks={ws.tasks}
            auditLogs={ws.auditLogs}
            storageConnectors={ws.storageConnectors}
            widgets={ws.prefs.widgets}
            density={ws.prefs.density}
            onToggleWidget={ws.toggleWidget}
            onSetDensity={ws.setDensity}
            onToggleStorage={ws.toggleStorageConnector}
            onOpenMail={() => ws.setSection('mail')}
            onOpenCalendar={() => ws.setSection('calendar')}
          />
        )}

        {ws.section === 'calendar' && (
          <CalendarTasksView
            events={ws.events}
            tasks={ws.tasks}
            onCreateEvent={ws.createCalendarEvent}
            onCreateTask={ws.createTask}
            onUpdateTaskStatus={(id, status) => void ws.updateTaskStatus(id, status)}
          />
        )}

        {ws.section === 'collaboration' && (
          <CollaborationView
            wsConnected={ws.wsConnected}
            isOffline={ws.isOffline}
            chatMessages={ws.chatMessages}
            sharedDocs={ws.sharedDocs}
            presence={ws.presence}
            onSendChat={ws.sendChatMessage}
            onUpdateDocument={ws.updateSharedDocument}
          />
        )}

        {ws.section === 'api' && (
          <ApiAuditView
            jwtToken={ws.jwtToken}
            jwtIssuedAt={ws.jwtIssuedAt}
            domains={ws.domains}
            apiKeys={ws.apiKeys}
            auditLogs={ws.auditLogs}
            onRefreshJwt={() => ws.refreshJwtToken()}
            onAddDomain={ws.addCustomDomain}
            onCreateApiKey={ws.createApiKey}
          />
        )}

        {ws.section === 'architecture' && <ArchitectureView />}

        {ws.section === 'settings' && (
          <SettingsView
            prefs={ws.prefs}
            onUpdatePrefs={ws.updatePrefs}
            onSetTheme={ws.setTheme}
            onSetDensity={ws.setDensity}
            nylasConfigured={ws.nylasConfigured}
            nylasApiKeyPreview={ws.nylasApiKeyPreview}
            nylasConfigSaving={ws.nylasConfigSaving}
            onResetNylasConfig={ws.resetNylasConfig}
            connectedMailboxes={ws.connectedMailboxes}
            syncingAll={ws.syncingAllMailboxes}
            lastSyncAllAt={ws.lastSyncAllAt}
            onSyncAllNow={() => void ws.syncAllNylasMailboxes()}
            onOpenNylasModal={() => setNylasModalOpen(true)}
            trashCount={ws.folderCounts.trash}
            onEmptyTrash={() => void ws.emptyTrash()}
            isOffline={ws.isOffline}
            offlineQueueCount={ws.offlineQueueCount}
            onToggleOffline={() => void ws.toggleOfflineMode()}
            userEmail={ws.currentUserEmail}
            isSignedIn={Boolean(ws.firebaseUser)}
            onSignIn={() => void ws.handleGoogleSignIn()}
            onSignOut={() => void ws.handleSignOut()}
            onOpenPortalPassword={() => setPasswordModalOpen(true)}
          />
        )}
      </main>

      <ComposeModal
        open={composeOpen}
        onClose={() => {
          setComposeOpen(false);
          setComposeDraft(null);
        }}
        domains={ws.domains}
        connectedMailboxes={ws.connectedMailboxes}
        activeMailboxGrantId={ws.activeMailboxGrantId}
        currentUserEmail={ws.currentUserEmail}
        currentUserName={ws.currentUserName}
        defaultSignature={ws.prefs.defaultSignature}
        recentContacts={recentContacts}
        initialDraft={composeDraft}
        isOffline={ws.isOffline}
        onNotify={ws.showToast}
        onSend={ws.sendEmail}
      />

      <NylasMailboxModal
        open={nylasModalOpen}
        onClose={() => setNylasModalOpen(false)}
        configured={ws.nylasConfigured}
        apiBase={ws.nylasApiBase}
        callbackUrl={ws.nylasCallbackUrl}
        apiKeyPreview={ws.nylasApiKeyPreview}
        clientIdPreview={ws.nylasClientIdPreview}
        configSaving={ws.nylasConfigSaving}
        mailboxes={ws.connectedMailboxes}
        activeMailboxGrantId={ws.activeMailboxGrantId}
        loading={ws.nylasLoading}
        error={ws.nylasError}
        generatedUrl={ws.generatedNylasUrl}
        initialEmail={nylasInitialEmail}
        initialProvider={nylasInitialProvider}
        onSaveConfig={ws.saveNylasConfig}
        onResetConfig={ws.resetNylasConfig}
        onGenerateUrl={ws.generateNylasAuthUrl}
        onConnect={ws.connectNylasMailbox}
        onSyncMailbox={(grantId) => ws.syncNylasMailbox(grantId)}
        onSelectMailbox={ws.setActiveMailboxGrantId}
        onDisconnectMailbox={ws.disconnectNylasMailbox}
      />

      <PortalPasswordModal
        open={passwordModalOpen}
        envManaged={envManaged}
        portalToken={portalToken}
        onClose={() => setPasswordModalOpen(false)}
        onPasswordRotated={onPortalTokenChange}
        onLockNow={() => {
          setPasswordModalOpen(false);
          onLockPortal();
        }}
      />

      {ws.toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 lg:top-auto lg:bottom-4 right-4 z-50 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 dark:bg-slate-800 border border-slate-700 rounded-lg shadow-lg"
        >
          {ws.toastMessage}
        </div>
      )}
    </div>
  );
}

function AppShell() {
  const [siteMode, setSiteMode] = useState<SiteMode>(() =>
    typeof window !== 'undefined'
      ? resolveSiteMode(window.location.hostname, window.location.pathname, window.location.hash)
      : 'portal'
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => readInitialTheme());
  const [pendingSection, setPendingSection] = useState<'mail' | 'agents' | 'api' | undefined>(
    undefined
  );

  // Public add-mailbox / connect-mailbox URL params bypass the portal password gate and launch Nylas Grant directly
  const [publicConnectParams, setPublicConnectParams] = useState(() =>
    typeof window !== 'undefined'
      ? parseMailboxConnectQueryParams(window.location.search)
      : { openModal: false }
  );

  // Portal unlock token held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [portalToken, setPortalToken] = useState<string>('');
  const [portalStatusLoading, setPortalStatusLoading] = useState<boolean>(true);
  const [passwordConfigured, setPasswordConfigured] = useState<boolean>(true);
  const [envManaged, setEnvManaged] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...existing, theme }));
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onPopState = () => {
      setSiteMode(
        resolveSiteMode(window.location.hostname, window.location.pathname, window.location.hash)
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshPortalStatus = useCallback(async (tokenOverride?: string) => {
    setPortalStatusLoading(true);
    try {
      const headers: Record<string, string> = {};
      const activeToken = tokenOverride ?? portalToken;
      if (activeToken) headers['X-Portal-Token'] = activeToken;
      const res = await fetch('/api/v1/portal-auth/status', { headers });
      if (res.ok) {
        const json = (await res.json()) as {
          passwordConfigured?: boolean;
          envManaged?: boolean;
          unlocked?: boolean;
        };
        setPasswordConfigured(Boolean(json.passwordConfigured));
        setEnvManaged(Boolean(json.envManaged));
        if (!json.unlocked && activeToken) {
          setPortalToken('');
        }
      }
    } catch {
      // keep existing status
    } finally {
      setPortalStatusLoading(false);
    }
  }, [portalToken]);

  useEffect(() => {
    if (siteMode === 'portal' && !portalToken) {
      void refreshPortalStatus('');
    }
  }, [siteMode, portalToken, refreshPortalStatus]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const switchToWebsite = useCallback(() => {
    setSiteMode('website');
    if (window.location.pathname !== '/website') {
      window.history.pushState({}, '', '/website');
    }
  }, []);

  const switchToPortal = useCallback((initialSection?: 'mail' | 'agents' | 'api') => {
    if (initialSection) {
      setPendingSection(initialSection);
    }
    setSiteMode('portal');
    if (window.location.pathname === '/website') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const handleLockPortal = useCallback(() => {
    void fetch('/api/v1/portal-auth/lock', { method: 'POST' }).catch(() => undefined);
    setPortalToken('');
    setPasswordConfigured(true);
  }, []);

  if (publicConnectParams.openModal && !portalToken) {
    return (
      <PublicNylasConnectView
        email={publicConnectParams.email}
        provider={publicConnectParams.provider}
        onOpenPortal={() => {
          setPublicConnectParams({ openModal: false });
          if (window.location.search) {
            window.history.replaceState({}, '', '/');
          }
        }}
      />
    );
  }

  if (siteMode === 'website') {
    return (
      <ProductWebsite
        theme={theme}
        onToggleTheme={toggleTheme}
        onEnterPortal={switchToPortal}
      />
    );
  }

  if (!portalToken) {
    return (
      <PortalPasswordGate
        loading={portalStatusLoading}
        passwordConfigured={passwordConfigured}
        envManaged={envManaged}
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={({ portalToken: nextToken, envManaged: nextEnv }) => {
          setPortalToken(nextToken);
          setPasswordConfigured(true);
          setEnvManaged(nextEnv);
        }}
        onOpenWebsite={switchToWebsite}
      />
    );
  }

  return (
    <UnlockedPortalWorkspace
      portalToken={portalToken}
      envManaged={envManaged}
      initialSection={pendingSection}
      onPortalTokenChange={setPortalToken}
      onLockPortal={handleLockPortal}
      onSwitchToWebsite={switchToWebsite}
      onThemeSync={setTheme}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
