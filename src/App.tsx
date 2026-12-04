import { useEffect, useState } from 'react';
import { Menu, PenSquare, WifiOff } from 'lucide-react';
import { AgentAccountsView } from './components/AgentAccountsView';
import { ApiAuditView } from './components/ApiAuditView';
import { ArchitectureView } from './components/ArchitectureView';
import { CalendarTasksView } from './components/CalendarTasksView';
import { CollaborationView } from './components/CollaborationView';
import { ComposeModal } from './components/ComposeModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MailWorkspace } from './components/MailWorkspace';
import { NylasMailboxModal } from './components/NylasMailboxModal';
import { OverviewDashboard } from './components/OverviewDashboard';
import { ProductWebsite } from './components/ProductWebsite';
import { Sidebar } from './components/Sidebar';
import { useWorkspace } from './hooks/useWorkspace';
import { resolveSiteMode, type SiteMode } from './lib/domains';

function WorkspaceShell() {
  const ws = useWorkspace();
  const [siteMode, setSiteMode] = useState<SiteMode>(() =>
    typeof window !== 'undefined'
      ? resolveSiteMode(window.location.hostname, window.location.pathname, window.location.hash)
      : 'portal'
  );
  const [composeOpen, setComposeOpen] = useState(false);
  const [nylasModalOpen, setNylasModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setSiteMode(resolveSiteMode(window.location.hostname, window.location.pathname, window.location.hash));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const switchToWebsite = () => {
    setSiteMode('website');
    if (window.location.pathname !== '/website') {
      window.history.pushState({}, '', '/website');
    }
  };

  const switchToPortal = (initialSection?: 'mail' | 'agents' | 'api') => {
    if (initialSection) {
      ws.setSection(initialSection);
    }
    setSiteMode('portal');
    if (window.location.pathname === '/website') {
      window.history.pushState({}, '', '/');
    }
  };

  if (siteMode === 'website') {
    return (
      <ProductWebsite
        theme={ws.prefs.theme}
        onToggleTheme={() => ws.setTheme(ws.prefs.theme === 'dark' ? 'light' : 'dark')}
        onEnterPortal={switchToPortal}
      />
    );
  }

  const activeCustomRule =
    ws.smartRules.find((r) => r.id === ws.activeCustomRuleId) ?? null;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <Sidebar
        section={ws.section}
        onSelectSection={ws.setSection}
        activeFolder={ws.activeFolder}
        activeSmartFolder={ws.activeSmartFolder}
        activeCustomRuleId={ws.activeCustomRuleId}
        onSelectMailFolder={(folder) => {
          ws.setActiveFolder(folder);
          ws.setActiveSmartFolder('all');
          ws.setActiveCustomRuleId(null);
        }}
        onSelectSmartFolder={(smart) => {
          ws.setActiveSmartFolder(smart);
          ws.setActiveCustomRuleId(null);
        }}
        onSelectCustomRule={(ruleId) => {
          ws.setActiveCustomRuleId(ruleId);
          ws.setActiveSmartFolder('all');
        }}
        folderCounts={ws.folderCounts}
        smartRules={ws.smartRules}
        connectedMailboxes={ws.connectedMailboxes}
        onOpenNylasModal={() => setNylasModalOpen(true)}
        onCreateSmartRule={(rule) => void ws.createSmartRule(rule)}
        onOpenCompose={() => setComposeOpen(true)}
        theme={ws.prefs.theme}
        onToggleTheme={() => ws.setTheme(ws.prefs.theme === 'dark' ? 'light' : 'dark')}
        isOffline={ws.isOffline}
        offlineQueueCount={ws.offlineQueueCount}
        onToggleOffline={() => void ws.toggleOfflineMode()}
        userEmail={ws.currentUserEmail}
        isSignedIn={Boolean(ws.firebaseUser)}
        onSignIn={() => void ws.handleGoogleSignIn()}
        onSignOut={() => void ws.handleSignOut()}
        onOpenProductWebsite={switchToWebsite}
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

        {ws.section === 'mail' && (
          <MailWorkspace
            messages={ws.messages}
            smartRules={ws.smartRules}
            activeFolder={ws.activeFolder}
            activeSmartFolder={ws.activeSmartFolder}
            activeCustomRule={activeCustomRule}
            density={ws.prefs.density}
            isOffline={ws.isOffline}
            onUpdateMessage={(id, patch) => void ws.updateMessageState(id, patch)}
            onDeleteMessage={(id) => void ws.deleteMessage(id)}
            onQuickReply={(input) => ws.sendEmail({ ...input, folder: 'sent' })}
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
            onOpenCompose={() => setComposeOpen(true)}
          />
        )}

        {ws.section === 'agents' && (
          <AgentAccountsView
            configured={ws.nylasConfigured}
            apiBase={ws.nylasApiBase}
            accounts={ws.agentAccounts}
            summary={ws.agentAccountsSummary}
            activeMailboxGrantId={ws.activeMailboxGrantId}
            loading={ws.agentAccountsLoading}
            error={ws.agentAccountsError}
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
      </main>

      <ComposeModal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        domains={ws.domains}
        connectedMailboxes={ws.connectedMailboxes}
        activeMailboxGrantId={ws.activeMailboxGrantId}
        isOffline={ws.isOffline}
        onSend={ws.sendEmail}
      />

      <NylasMailboxModal
        open={nylasModalOpen}
        onClose={() => setNylasModalOpen(false)}
        configured={ws.nylasConfigured}
        apiBase={ws.nylasApiBase}
        callbackUrl={ws.nylasCallbackUrl}
        mailboxes={ws.connectedMailboxes}
        activeMailboxGrantId={ws.activeMailboxGrantId}
        loading={ws.nylasLoading}
        error={ws.nylasError}
        onConnect={ws.connectNylasMailbox}
        onSyncMailbox={(grantId) => ws.syncNylasMailbox(grantId)}
        onSelectMailbox={ws.setActiveMailboxGrantId}
        onDisconnectMailbox={ws.disconnectNylasMailbox}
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

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
