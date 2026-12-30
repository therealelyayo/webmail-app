import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AiChatSessionRecord,
  AnalyzedDocumentRecord,
  ChatRolePresetId,
  ChatSpeedMode,
} from '../lib/aiCatalog';
import {
  INITIAL_API_KEYS,
  INITIAL_AUDIT_LOGS,
  INITIAL_CHAT_MESSAGES,
  INITIAL_DOMAINS,
  INITIAL_EVENTS,
  INITIAL_MESSAGES,
  INITIAL_SHARED_DOCS,
  INITIAL_SMART_RULES,
  INITIAL_STORAGE_CONNECTORS,
  INITIAL_TASKS,
} from '../data/seedWorkspace';
import { encryptMessageBody } from '../lib/crypto';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testFirestoreConnection } from '../lib/firebase';
import {
  applySmartFiltersToMailbox,
  classifyMessage,
  computeFolderCounts,
  evaluateSmartFiltersForMessage,
} from '../lib/smartFolders';
import { generateComplianceReport } from '../lib/reporting';
import type {
  ApiKeyRecord,
  AuditLogEntry,
  CalendarEvent,
  ChatMessage,
  CloudStorageConnector,
  ConnectedMailbox,
  CustomDomainConfig,
  DashboardWidgetsConfig,
  EmailMessage,
  MailFolder,
  NylasAgentAccount,
  NylasProvider,
  NylasStatusResponse,
  PresenceUser,
  SharedDocument,
  SmartFilterMatchMode,
  SmartFolderRule,
  SmartFolderType,
  TaskPriority,
  TaskStatus,
  WorkspaceSection,
  WorkspaceTask,
} from '../types/workspace';

const CACHE_KEY = 'webmailclient_offline_cache_v1';
const OUTBOX_KEY = 'webmailclient_offline_outbox_v1';
const PREFS_KEY = 'webmailclient_prefs_v1';
const DEFAULT_VAULT_PASSPHRASE = 'webmailclient-team-vault-2026';

export interface StoredPrefs {
  theme: 'light' | 'dark';
  density: 'comfortable' | 'compact';
  widgets: DashboardWidgetsConfig;
  autoSyncEnabled: boolean;
  syncIntervalSeconds: number;
  htmlEmailEnabled: boolean;
  loadRemoteImages: boolean;
  defaultSignature: string;
}

const DEFAULT_WIDGETS: DashboardWidgetsConfig = {
  priorityInbox: true,
  upcomingCalendar: true,
  activeTasks: true,
  encryptionCompliance: true,
  cloudStorage: true,
  automatedReports: true,
};

const DEFAULT_PREFS: StoredPrefs = {
  theme: 'light',
  density: 'comfortable',
  widgets: DEFAULT_WIDGETS,
  autoSyncEnabled: true,
  syncIntervalSeconds: 5,
  htmlEmailEnabled: true,
  loadRemoteImages: true,
  defaultSignature: '',
};

function loadStoredPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      const interval =
        typeof parsed.syncIntervalSeconds === 'number' &&
        Number.isFinite(parsed.syncIntervalSeconds) &&
        parsed.syncIntervalSeconds >= 5 &&
        parsed.syncIntervalSeconds <= 300
          ? Math.round(parsed.syncIntervalSeconds)
          : 5;
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        density: parsed.density === 'compact' ? 'compact' : 'comfortable',
        widgets: { ...DEFAULT_WIDGETS, ...(parsed.widgets ?? {}) },
        autoSyncEnabled: parsed.autoSyncEnabled !== false,
        syncIntervalSeconds: interval,
        htmlEmailEnabled: parsed.htmlEmailEnabled !== false,
        loadRemoteImages: parsed.loadRemoteImages !== false,
        defaultSignature: typeof parsed.defaultSignature === 'string' ? parsed.defaultSignature.slice(0, 600) : '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PREFS;
}

function loadOfflineCache<T>(field: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return (parsed[field] as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function useWorkspace(portalToken = '') {
  const [prefs, setPrefs] = useState<StoredPrefs>(() => loadStoredPrefs());
  const [section, setSection] = useState<WorkspaceSection>('mail');
  const [activeFolder, setActiveFolder] = useState<MailFolder | 'all'>('inbox');
  const [activeSmartFolder, setActiveSmartFolder] = useState<SmartFolderType | 'all'>('all');
  const [activeCustomRuleId, setActiveCustomRuleId] = useState<string | null>(null);
  const [activeGrantFilter, setActiveGrantFilter] = useState<string | null>(null);
  const [activeGrantFolderId, setActiveGrantFolderId] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // JWT token kept strictly in React memory (never persisted to localStorage)
  const [jwtToken, setJwtToken] = useState<string>('');
  const [jwtIssuedAt, setJwtIssuedAt] = useState<string>('');

  const [isOffline, setIsOffline] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<EmailMessage[]>(() => {
    try {
      const raw = localStorage.getItem(OUTBOX_KEY);
      return raw ? (JSON.parse(raw) as EmailMessage[]) : [];
    } catch {
      return [];
    }
  });

  const [messages, setMessages] = useState<EmailMessage[]>(() =>
    loadOfflineCache<EmailMessage[]>('messages', INITIAL_MESSAGES)
  );
  const [smartRules, setSmartRules] = useState<SmartFolderRule[]>(() => {
    const loaded = loadOfflineCache<SmartFolderRule[]>('smartRules', INITIAL_SMART_RULES);
    return loaded.map((rule) => ({
      ...rule,
      matchMode: rule.matchMode ?? 'contains',
      targetFolder: rule.targetFolder ?? 'inbox',
      enabled: rule.enabled !== false,
    }));
  });
  const [events, setEvents] = useState<CalendarEvent[]>(() =>
    loadOfflineCache<CalendarEvent[]>('events', INITIAL_EVENTS)
  );
  const [tasks, setTasks] = useState<WorkspaceTask[]>(() =>
    loadOfflineCache<WorkspaceTask[]>('tasks', INITIAL_TASKS)
  );
  const [domains, setDomains] = useState<CustomDomainConfig[]>(INITIAL_DOMAINS);
  const [storageConnectors, setStorageConnectors] = useState<CloudStorageConnector[]>(
    INITIAL_STORAGE_CONNECTORS
  );
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>(INITIAL_API_KEYS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);

  // Real-time WebSocket collaboration state
  const [wsConnected, setWsConnected] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(INITIAL_CHAT_MESSAGES);
  const [sharedDocs, setSharedDocs] = useState<SharedDocument[]>(INITIAL_SHARED_DOCS);
  const [presence, setPresence] = useState<PresenceUser[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const isRemoteDocUpdateRef = useRef(false);

  const [nylasConfigured, setNylasConfigured] = useState(false);
  const [nylasApiBase, setNylasApiBase] = useState('https://api.us.nylas.com');
  const [nylasCallbackUrl, setNylasCallbackUrl] = useState('');
  const [nylasApiKeyPreview, setNylasApiKeyPreview] = useState<string | null>(null);
  const [nylasClientIdPreview, setNylasClientIdPreview] = useState<string | null>(null);
  const [nylasConfigSource, setNylasConfigSource] = useState<'in-app' | 'env' | 'none'>('none');
  const [nylasConfigSaving, setNylasConfigSaving] = useState(false);
  const nylasConfigTokenRef = useRef<string | null>(null);
  const [connectedMailboxes, setConnectedMailboxes] = useState<ConnectedMailbox[]>([]);
  const [activeMailboxGrantId, setActiveMailboxGrantId] = useState<string | null>(null);
  const [nylasLoading, setNylasLoading] = useState(false);
  const [nylasError, setNylasError] = useState<string | null>(null);
  const [generatedNylasUrl, setGeneratedNylasUrl] = useState<string | null>(null);
  const [generatedNylasConnectUrl, setGeneratedNylasConnectUrl] = useState<string | null>(null);
  const [syncingAllMailboxes, setSyncingAllMailboxes] = useState(false);
  const [lastSyncAllAt, setLastSyncAllAt] = useState<string | null>(null);
  const isSyncingAllRef = useRef(false);
  const [agentAccounts, setAgentAccounts] = useState<NylasAgentAccount[]>([]);
  const [agentAccountsSummary, setAgentAccountsSummary] = useState({
    totalGrants: 0,
    agentAccounts: 0,
    oauthGrants: 0,
    syncedMessages: 0,
  });
  const [agentAccountsLoading, setAgentAccountsLoading] = useState(false);
  const [agentAccountsError, setAgentAccountsError] = useState<string | null>(null);
  const [aiChatSessions, setAiChatSessions] = useState<AiChatSessionRecord[]>([]);
  const [analyzedDocuments, setAnalyzedDocuments] = useState<AnalyzedDocumentRecord[]>([]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const activeNylasMailbox = useMemo(
    () => connectedMailboxes.find((m) => m.grantId === activeMailboxGrantId) ?? connectedMailboxes[0] ?? null,
    [connectedMailboxes, activeMailboxGrantId]
  );

  const currentUserEmail = activeNylasMailbox?.email || firebaseUser?.email || 'michaelts259@gmail.com';
  const currentUserName = activeNylasMailbox?.name || firebaseUser?.displayName || 'Michael Thomas';

  // Apply Dark/Light theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs]);

  // Persist offline cache whenever core workspace collections update
  useEffect(() => {
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ messages, smartRules, events, tasks })
      );
    } catch {
      // ignore quota errors
    }
  }, [messages, smartRules, events, tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTBOX_KEY, JSON.stringify(offlineQueue));
    } catch {
      // ignore
    }
  }, [offlineQueue]);

  // Firebase Auth listener + initial connection validation
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Issue or refresh HS256 JWT token for /api/v1/* endpoints
  const refreshJwtToken = useCallback(
    async (email = currentUserEmail, name = currentUserName, uid?: string) => {
      if (isOffline || !portalToken) return '';
      try {
        const res = await fetch('/api/v1/auth/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Portal-Token': portalToken,
          },
          body: JSON.stringify({ email, name, uid }),
        });
        if (!res.ok) return '';
        const json = (await res.json()) as { accessToken: string };
        setJwtToken(json.accessToken);
        setJwtIssuedAt(new Date().toISOString());
        return json.accessToken;
      } catch {
        return '';
      }
    },
    [currentUserEmail, currentUserName, isOffline, portalToken]
  );

  // Hydrate live REST API state once JWT is acquired
  const hydrateFromApi = useCallback(
    async (token: string) => {
      if (!token || isOffline) return;
      const headers = { Authorization: `Bearer ${token}` };
      try {
        const [msgRes, rulesRes, evtRes, tskRes, domRes, keyRes, audRes] = await Promise.all([
          fetch('/api/v1/messages', { headers }),
          fetch('/api/v1/smart-folders', { headers }),
          fetch('/api/v1/calendar/events', { headers }),
          fetch('/api/v1/tasks', { headers }),
          fetch('/api/v1/domains', { headers }),
          fetch('/api/v1/api-keys', { headers }),
          fetch('/api/v1/audit-logs', { headers }),
        ]);

        if (msgRes.ok) {
          const j = (await msgRes.json()) as { data: EmailMessage[] };
          if (Array.isArray(j.data) && j.data.length > 0) setMessages(j.data);
        }
        if (rulesRes.ok) {
          const j = (await rulesRes.json()) as { data: SmartFolderRule[] };
          if (Array.isArray(j.data)) setSmartRules(j.data);
        }
        if (evtRes.ok) {
          const j = (await evtRes.json()) as { data: CalendarEvent[] };
          if (Array.isArray(j.data)) setEvents(j.data);
        }
        if (tskRes.ok) {
          const j = (await tskRes.json()) as { data: WorkspaceTask[] };
          if (Array.isArray(j.data)) setTasks(j.data);
        }
        if (domRes.ok) {
          const j = (await domRes.json()) as { data: CustomDomainConfig[] };
          if (Array.isArray(j.data)) setDomains(j.data);
        }
        if (keyRes.ok) {
          const j = (await keyRes.json()) as { data: ApiKeyRecord[] };
          if (Array.isArray(j.data)) setApiKeys(j.data);
        }
        if (audRes.ok) {
          const j = (await audRes.json()) as { data: AuditLogEntry[] };
          if (Array.isArray(j.data)) setAuditLogs(j.data);
        }
      } catch {
        // Offline cache remains active
      }
    },
    [isOffline]
  );

  const withNylasHeaders = useCallback((base: Record<string, string> = {}) => {
    if (nylasConfigTokenRef.current) {
      return { ...base, 'X-Nylas-Config-Token': nylasConfigTokenRef.current };
    }
    return base;
  }, []);

  const fetchNylasStatus = useCallback(async () => {
    if (isOffline) return;
    try {
      const res = await fetch('/api/v1/nylas/status', {
        headers: withNylasHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as NylasStatusResponse;
      setNylasConfigured(Boolean(data.configured));
      setNylasApiBase(data.apiBase || 'https://api.us.nylas.com');
      setNylasCallbackUrl(data.callbackUrl || `${window.location.origin}/api/v1/nylas/callback`);
      setNylasApiKeyPreview(data.apiKeyPreview ?? null);
      setNylasClientIdPreview(data.clientIdPreview ?? null);
      setNylasConfigSource(data.source || (data.configured ? 'in-app' : 'none'));
      if (Array.isArray(data.mailboxes)) {
        setConnectedMailboxes(data.mailboxes);
        setActiveMailboxGrantId((prev) =>
          prev && data.mailboxes.some((m) => m.grantId === prev)
            ? prev
            : data.mailboxes[0]?.grantId ?? null
        );
      }
    } catch {
      // ignore offline
    }
  }, [isOffline, withNylasHeaders]);

  const refreshAgentAccounts = useCallback(async () => {
    if (isOffline || !portalToken) return;
    setAgentAccountsLoading(true);
    setAgentAccountsError(null);
    try {
      const headers = withNylasHeaders({ 'X-Portal-Token': portalToken });
      if (jwtToken) headers.Authorization = `Bearer ${jwtToken}`;
      const res = await fetch('/api/v1/nylas/agents', { headers });
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        apiBase?: string;
        source?: 'in-app' | 'env' | 'none';
        apiKeyPreview?: string | null;
        clientIdPreview?: string | null;
        accounts?: NylasAgentAccount[];
        mailboxes?: ConnectedMailbox[];
        summary?: {
          totalGrants: number;
          agentAccounts: number;
          oauthGrants: number;
          syncedMessages: number;
        };
        detail?: string;
      };
      if (typeof data.configured === 'boolean') {
        setNylasConfigured(data.configured);
      }
      if (data.apiBase) {
        setNylasApiBase(data.apiBase);
      }
      if (data.source) {
        setNylasConfigSource(data.source);
      }
      if (data.apiKeyPreview !== undefined) {
        setNylasApiKeyPreview(data.apiKeyPreview);
      }
      if (data.clientIdPreview !== undefined) {
        setNylasClientIdPreview(data.clientIdPreview);
      }
      if (!res.ok) {
        setAgentAccountsError(data.detail || 'Unable to load Nylas Agent Accounts.');
        return;
      }
      if (Array.isArray(data.accounts)) {
        setAgentAccounts(data.accounts);
      }
      if (data.summary) {
        setAgentAccountsSummary(data.summary);
      }
      if (Array.isArray(data.mailboxes) && data.mailboxes.length > 0) {
        setConnectedMailboxes(data.mailboxes);
        setActiveMailboxGrantId((prev) =>
          prev && data.mailboxes!.some((m) => m.grantId === prev)
            ? prev
            : data.mailboxes![0]?.grantId ?? null
        );
      }
      if (data.configured === false && data.detail) {
        setAgentAccountsError(data.detail);
      }
    } catch {
      setAgentAccountsError('Network error while loading Nylas Agent Accounts.');
    } finally {
      setAgentAccountsLoading(false);
    }
  }, [isOffline, jwtToken, portalToken, withNylasHeaders]);

  const saveNylasConfig = useCallback(
    async (input: {
      apiKey: string;
      clientId: string;
      apiUri?: string;
      skipVerify?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (isOffline) {
        return { ok: false, error: 'Disable offline mode before saving your Nylas API key.' };
      }
      setNylasConfigSaving(true);
      setNylasError(null);
      setAgentAccountsError(null);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (portalToken) headers['X-Portal-Token'] = portalToken;
        const token = jwtToken || (await refreshJwtToken());
        if (token) headers.Authorization = `Bearer ${token}`;

        const res = await fetch('/api/v1/nylas/config', {
          method: 'POST',
          headers,
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          apiBase?: string;
          callbackUrl?: string;
          apiKeyPreview?: string | null;
          clientIdPreview?: string | null;
          configToken?: string;
          detail?: string;
          errors?: Record<string, string>;
        };
        if (!res.ok || !json.configured) {
          const firstFieldErr = json.errors ? Object.values(json.errors)[0] : undefined;
          const errMsg = firstFieldErr || json.detail || 'Could not verify Nylas API key.';
          setNylasError(errMsg);
          return { ok: false, error: errMsg };
        }

        if (json.configToken) {
          nylasConfigTokenRef.current = json.configToken;
        }
        setNylasConfigured(true);
        if (json.apiBase) setNylasApiBase(json.apiBase);
        if (json.callbackUrl) setNylasCallbackUrl(json.callbackUrl);
        setNylasApiKeyPreview(json.apiKeyPreview ?? null);
        setNylasClientIdPreview(json.clientIdPreview ?? null);
        setNylasConfigSource('in-app');
        setNylasError(null);
        setAgentAccountsError(null);
        showToast('Nylas v3 API key verified and saved.');
        void refreshAgentAccounts();
        return { ok: true };
      } catch {
        const errMsg = 'Network error while saving Nylas API key.';
        setNylasError(errMsg);
        return { ok: false, error: errMsg };
      } finally {
        setNylasConfigSaving(false);
      }
    },
    [isOffline, jwtToken, portalToken, refreshAgentAccounts, refreshJwtToken, showToast]
  );

  const resetNylasConfig = useCallback(async (): Promise<boolean> => {
    setNylasConfigSaving(true);
    try {
      const headers: Record<string, string> = {};
      if (portalToken) headers['X-Portal-Token'] = portalToken;
      if (jwtToken) headers.Authorization = `Bearer ${jwtToken}`;
      const res = await fetch('/api/v1/nylas/config', {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { detail?: string };
        setNylasError(json.detail || 'Could not reset Nylas API key.');
        return false;
      }
      nylasConfigTokenRef.current = null;
      setNylasConfigured(false);
      setNylasApiKeyPreview(null);
      setNylasClientIdPreview(null);
      setNylasConfigSource('none');
      setGeneratedNylasUrl(null);
      setConnectedMailboxes([]);
      setActiveMailboxGrantId(null);
      setAgentAccounts([]);
      setAgentAccountsSummary({
        totalGrants: 0,
        agentAccounts: 0,
        oauthGrants: 0,
        syncedMessages: 0,
      });
      setNylasError(null);
      setAgentAccountsError(null);
      showToast('Nylas API key reset. Enter a new key in the app to reconnect.');
      return true;
    } catch {
      setNylasError('Network error while resetting Nylas API key.');
      return false;
    } finally {
      setNylasConfigSaving(false);
    }
  }, [jwtToken, portalToken, showToast]);

  const createAgentAccount = useCallback(
    async (input: { email: string; name?: string }): Promise<boolean> => {
      if (isOffline) {
        showToast('Disable offline mode before creating a Nylas Agent Account.');
        return false;
      }
      const token = jwtToken || (await refreshJwtToken());
      if (!token) return false;
      setAgentAccountsError(null);
      try {
        const res = await fetch('/api/v1/nylas/agents', {
          method: 'POST',
          headers: withNylasHeaders({
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => ({}))) as {
          data?: NylasAgentAccount;
          mailbox?: ConnectedMailbox;
          detail?: string;
        };
        if (!res.ok || !json.data) {
          setAgentAccountsError(json.detail || 'Failed to create Nylas Agent Account.');
          return false;
        }
        setAgentAccounts((prev) => [json.data!, ...prev.filter((a) => a.grantId !== json.data!.grantId)]);
        setAgentAccountsSummary((prev) => ({
          ...prev,
          totalGrants: prev.totalGrants + 1,
          agentAccounts: prev.agentAccounts + (json.data!.isAgentAccount ? 1 : 0),
        }));
        if (json.mailbox) {
          setConnectedMailboxes((prev) => [
            json.mailbox!,
            ...prev.filter((m) => m.grantId !== json.mailbox!.grantId),
          ]);
          setActiveMailboxGrantId(json.mailbox.grantId);
        }
        showToast(`Created Nylas agent account ${json.data.email}.`);
        return true;
      } catch {
        setAgentAccountsError('Network error while creating Nylas Agent Account.');
        return false;
      }
    },
    [isOffline, jwtToken, refreshJwtToken, showToast, withNylasHeaders]
  );

  const deleteAgentAccount = useCallback(
    async (grantId: string) => {
      if (isOffline) {
        showToast('Disable offline mode before deleting a Nylas Agent Account.');
        return;
      }
      const token = jwtToken || (await refreshJwtToken());
      if (!token) return;
      setAgentAccountsError(null);
      try {
        const res = await fetch(`/api/v1/nylas/agents/${encodeURIComponent(grantId)}`, {
          method: 'DELETE',
          headers: withNylasHeaders({ Authorization: `Bearer ${token}` }),
        });
        if (!res.ok && res.status !== 204) {
          const json = (await res.json().catch(() => ({}))) as { detail?: string };
          setAgentAccountsError(json.detail || 'Failed to delete Nylas Agent Account.');
          return;
        }
        setAgentAccounts((prev) => prev.filter((a) => a.grantId !== grantId));
        setConnectedMailboxes((prev) => prev.filter((m) => m.grantId !== grantId));
        setActiveMailboxGrantId((prev) => (prev === grantId ? null : prev));
        showToast('Deleted Nylas agent account.');
        void refreshAgentAccounts();
      } catch {
        setAgentAccountsError('Network error while deleting Nylas Agent Account.');
      }
    },
    [isOffline, jwtToken, refreshJwtToken, refreshAgentAccounts, showToast, withNylasHeaders]
  );

  useEffect(() => {
    void fetchNylasStatus();
    void refreshAgentAccounts();
  }, [fetchNylasStatus, refreshAgentAccounts]);

  useEffect(() => {
    if (!authReady) return;
    void refreshJwtToken(currentUserEmail, currentUserName, firebaseUser?.uid).then((token) => {
      if (token) void hydrateFromApi(token);
    });
  }, [authReady, currentUserEmail, currentUserName, firebaseUser?.uid, refreshJwtToken, hydrateFromApi]);

  // Firestore real-time sync when user is authenticated via Google Sign-In
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;

    const q = query(collection(db, 'messages'), where('ownerId', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) return;
        const remoteMsgs: EmailMessage[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId || uid),
            senderName: String(data.senderName || ''),
            senderEmail: String(data.senderEmail || ''),
            recipientEmail: String(data.recipientEmail || ''),
            subject: String(data.subject || ''),
            preview: String(data.preview || ''),
            body: String(data.body || ''),
            encryptedPayload: String(data.encryptedPayload || ''),
            iv: String(data.iv || ''),
            keyFingerprint: String(data.keyFingerprint || ''),
            folder: (data.folder as MailFolder) || 'inbox',
            smartFolder: (data.smartFolder as SmartFolderType) || 'general',
            isEncrypted: Boolean(data.isEncrypted),
            isRead: Boolean(data.isRead),
            isStarred: Boolean(data.isStarred),
            priority: (data.priority as EmailMessage['priority']) || 'normal',
            domain: String(data.domain || 'webmailclient.ai'),
            createdAt:
              typeof data.createdAt?.toDate === 'function'
                ? data.createdAt.toDate().toISOString()
                : new Date().toISOString(),
            updatedAt:
              typeof data.updatedAt?.toDate === 'function'
                ? data.updatedAt.toDate().toISOString()
                : new Date().toISOString(),
          };
        });
        setMessages((prev) => {
          const existingIds = new Set(remoteMsgs.map((m) => m.id));
          return [...remoteMsgs, ...prev.filter((m) => !existingIds.has(m.id))];
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'messages');
      }
    );

    const qChats = query(collection(db, 'aiChats'), where('ownerId', '==', uid));
    const unsubChats = onSnapshot(
      qChats,
      (snap) => {
        const remoteChats: AiChatSessionRecord[] = snap.docs
          .map((d) => {
            const data = d.data();
            const rawTranscript = Array.isArray(data.transcript) ? data.transcript : [];
            return {
              id: d.id,
              ownerId: String(data.ownerId || uid),
              title: String(data.title || 'Untitled conversation'),
              rolePreset: (data.rolePreset as ChatRolePresetId) || 'mail-copilot',
              speedMode: (data.speedMode as ChatSpeedMode) || 'general',
              model: String(data.model || 'gemini-4-hydrogen'),
              messagesCount: typeof data.messagesCount === 'number' ? data.messagesCount : rawTranscript.length,
              lastMessagePreview: String(data.lastMessagePreview || ''),
              transcript: rawTranscript
                .filter((item: unknown): item is { role: 'user' | 'model'; text: string; timestamp: string } =>
                  Boolean(item) && typeof item === 'object'
                )
                .map((item: { role?: unknown; text?: unknown; timestamp?: unknown }) => ({
                  role: item.role === 'model' ? ('model' as const) : ('user' as const),
                  text: String(item.text || ''),
                  timestamp: String(item.timestamp || new Date().toISOString()),
                })),
              createdAt:
                typeof data.createdAt?.toDate === 'function'
                  ? data.createdAt.toDate().toISOString()
                  : new Date().toISOString(),
              updatedAt:
                typeof data.updatedAt?.toDate === 'function'
                  ? data.updatedAt.toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setAiChatSessions(remoteChats);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'aiChats');
      }
    );

    const qDocs = query(collection(db, 'analyzedDocs'), where('ownerId', '==', uid));
    const unsubDocs = onSnapshot(
      qDocs,
      (snap) => {
        const remoteDocs: AnalyzedDocumentRecord[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ownerId: String(data.ownerId || uid),
              fileName: String(data.fileName || 'document'),
              mimeType: String(data.mimeType || 'application/pdf'),
              sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
              documentType: String(data.documentType || 'Uploaded Document'),
              summary: String(data.summary || ''),
              keyPoints: Array.isArray(data.keyPoints)
                ? data.keyPoints.filter((v): v is string => typeof v === 'string')
                : [],
              actionItems: Array.isArray(data.actionItems)
                ? data.actionItems.filter((v): v is string => typeof v === 'string')
                : [],
              createdAt:
                typeof data.createdAt?.toDate === 'function'
                  ? data.createdAt.toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setAnalyzedDocuments(remoteDocs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'analyzedDocs');
      }
    );

    return () => {
      unsub();
      unsubChats();
      unsubDocs();
    };
  }, [authReady, firebaseUser]);

  // Real-time WebSocket connection for live chat & shared document editing
  useEffect(() => {
    if (isOffline) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      return;
    }

    let closedByUnmount = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        setWsConnected(true);
        socket.send(
          JSON.stringify({
            type: 'presence:identify',
            name: currentUserName,
            email: currentUserEmail,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            activeRoom: 'security-ops',
          })
        );
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'collab:init') {
            if (Array.isArray(data.chatMessages)) setChatMessages(data.chatMessages);
            if (Array.isArray(data.sharedDocs)) setSharedDocs(data.sharedDocs);
            if (Array.isArray(data.presence)) setPresence(data.presence);
          } else if (data.type === 'presence:update' && Array.isArray(data.users)) {
            setPresence(data.users);
          } else if (data.type === 'chat:created' && data.message) {
            setChatMessages((prev) =>
              prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
          } else if (data.type === 'doc:updated' && data.document) {
            isRemoteDocUpdateRef.current = true;
            setSharedDocs((prev) =>
              prev.map((d) => (d.id === data.document.id ? data.document : d))
            );
            window.setTimeout(() => {
              isRemoteDocUpdateRef.current = false;
            }, 0);
          }
        } catch {
          // ignore invalid frame
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount && !isOffline) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [isOffline, currentUserEmail, currentUserName]);

  // Flush queued offline messages when returning online
  const flushOfflineQueue = useCallback(
    async (token: string) => {
      if (!token || offlineQueue.length === 0) return;
      const pending = [...offlineQueue];
      const remaining: EmailMessage[] = [];
      let syncedCount = 0;

      for (const item of pending) {
        try {
          const res = await fetch('/api/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              recipientEmail: item.recipientEmail,
              subject: item.subject,
              body: item.body,
              isEncrypted: item.isEncrypted,
              encryptedPayload: item.encryptedPayload,
              iv: item.iv,
              keyFingerprint: item.keyFingerprint,
              folder: item.folder,
            }),
          });
          if (res.ok) {
            syncedCount += 1;
          } else {
            remaining.push(item);
          }
        } catch {
          remaining.push(item);
        }
      }

      setOfflineQueue(remaining);
      if (syncedCount > 0) {
        setMessages((prev) => prev.map((m) => ({ ...m, queuedOffline: false })));
        await hydrateFromApi(token);
        showToast(`Synced ${syncedCount} offline queued message${syncedCount > 1 ? 's' : ''}.`);
      }
    },
    [offlineQueue, hydrateFromApi, showToast]
  );

  const toggleOfflineMode = useCallback(async () => {
    if (!isOffline) {
      setIsOffline(true);
      showToast('Offline mode enabled. Cached threads remain readable and outgoing mail will queue.');
    } else {
      setIsOffline(false);
      const token = jwtToken || (await refreshJwtToken());
      if (token) {
        await flushOfflineQueue(token);
      }
      showToast('Back online. Workspace synchronized.');
    }
  }, [isOffline, jwtToken, refreshJwtToken, flushOfflineQueue, showToast]);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const profileRef = doc(db, 'users', user.uid);
      try {
        const existingSnap = await getDoc(profileRef);
        if (existingSnap.exists()) {
          await updateDoc(profileRef, {
            displayName: (user.displayName || 'Workspace User').slice(0, 120),
            theme: prefs.theme,
            density: prefs.density,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(profileRef, {
            uid: user.uid,
            email: user.email || 'user@webmailclient.ai',
            displayName: (user.displayName || 'Workspace User').slice(0, 120),
            theme: prefs.theme,
            density: prefs.density,
            customDomain: 'webmailclient.ai',
            publicKeyFingerprint: 'A4F8-92C1-7B03-E64D-19A2',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
      showToast(`Signed in with Google as ${user.email}`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
    }
  }, [prefs.density, prefs.theme, showToast]);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    showToast('Signed out of Firebase session.');
  }, [showToast]);

  const syncNylasMailbox = useCallback(
    async (grantId: string, tokenOverride?: string) => {
      if (isOffline) {
        showToast('Disable offline mode before syncing Nylas mailboxes.');
        return;
      }
      const token = tokenOverride || jwtToken || (await refreshJwtToken());
      if (!token) return;
      setNylasError(null);
      try {
        const res = await fetch(`/api/v1/nylas/mailboxes/${encodeURIComponent(grantId)}/sync`, {
          method: 'POST',
          headers: withNylasHeaders({ Authorization: `Bearer ${token}` }),
        });
        const json = (await res.json().catch(() => ({}))) as {
          syncedCount?: number;
          movedByRules?: number;
          mailbox?: ConnectedMailbox;
          messages?: EmailMessage[];
          detail?: string;
        };
        if (!res.ok) {
          const errMsg = json.detail || 'Failed to synchronize Nylas mailbox.';
          setNylasError(errMsg);
          showToast(errMsg);
          return;
        }
        if (Array.isArray(json.messages)) {
          setMessages(json.messages);
        }
        if (json.mailbox) {
          setConnectedMailboxes((prev) =>
            prev.map((m) => (m.grantId === json.mailbox!.grantId ? json.mailbox! : m))
          );
        }
        const count = json.syncedCount ?? 0;
        showToast(
          `Synced ${count} ${count === 1 ? 'message' : 'messages'} from ${json.mailbox?.email || 'Nylas'}.`
        );
      } catch {
        setNylasError('Network error while syncing Nylas mailbox.');
      }
    },
    [isOffline, jwtToken, refreshJwtToken, showToast, withNylasHeaders]
  );

  const syncAllNylasMailboxes = useCallback(
    async (options?: { silent?: boolean }) => {
      if (isOffline || isSyncingAllRef.current) return;
      const token = jwtToken || (await refreshJwtToken());
      if (!token) return;
      isSyncingAllRef.current = true;
      if (!options?.silent) setSyncingAllMailboxes(true);
      try {
        const res = await fetch('/api/v1/nylas/sync-all', {
          method: 'POST',
          headers: withNylasHeaders({ Authorization: `Bearer ${token}` }),
        });
        if (!res.ok) return;
        const json = (await res.json().catch(() => ({}))) as {
          syncedTotal?: number;
          mailboxes?: ConnectedMailbox[];
          messages?: EmailMessage[];
          syncedAt?: string;
        };
        if (Array.isArray(json.mailboxes)) {
          setConnectedMailboxes(json.mailboxes);
        }
        if (Array.isArray(json.messages)) {
          setMessages(json.messages);
        }
        setLastSyncAllAt(json.syncedAt || new Date().toISOString());
        if (!options?.silent) {
          showToast(`Synced all folders across ${json.mailboxes?.length ?? 0} mailboxes.`);
        }
      } catch {
        // silent background retry on next interval
      } finally {
        isSyncingAllRef.current = false;
        if (!options?.silent) setSyncingAllMailboxes(false);
      }
    },
    [isOffline, jwtToken, refreshJwtToken, showToast, withNylasHeaders]
  );

  const searchAcrossAllGrants = useCallback(
    async (
      queryText: string,
      scope: 'all' | 'subject' | 'sender' | 'content' = 'all'
    ): Promise<{ grantsSearched: number; matchedGrants: string[]; resultCount: number }> => {
      const cleaned = queryText.trim();
      if (!cleaned || isOffline) {
        return { grantsSearched: connectedMailboxes.length, matchedGrants: [], resultCount: 0 };
      }
      const token = jwtToken || (await refreshJwtToken());
      if (!token) {
        return { grantsSearched: connectedMailboxes.length, matchedGrants: [], resultCount: 0 };
      }
      try {
        const params = new URLSearchParams({ q: cleaned, scope });
        const res = await fetch(`/api/v1/nylas/search?${params.toString()}`, {
          headers: withNylasHeaders({ Authorization: `Bearer ${token}` }),
        });
        if (!res.ok) {
          return { grantsSearched: connectedMailboxes.length, matchedGrants: [], resultCount: 0 };
        }
        const json = (await res.json().catch(() => ({}))) as {
          grantsSearched?: number;
          matchedGrants?: string[];
          results?: EmailMessage[];
        };
        const found = Array.isArray(json.results) ? json.results : [];
        if (found.length > 0) {
          setMessages((prev) => {
            const existing = new Set(prev.map((m) => m.id));
            const newlyDiscovered = found.filter((m) => !existing.has(m.id));
            return newlyDiscovered.length > 0 ? [...newlyDiscovered, ...prev] : prev;
          });
        }
        return {
          grantsSearched: typeof json.grantsSearched === 'number' ? json.grantsSearched : connectedMailboxes.length,
          matchedGrants: Array.isArray(json.matchedGrants) ? json.matchedGrants : [],
          resultCount: found.length,
        };
      } catch {
        return { grantsSearched: connectedMailboxes.length, matchedGrants: [], resultCount: 0 };
      }
    },
    [connectedMailboxes.length, isOffline, jwtToken, refreshJwtToken, withNylasHeaders]
  );

  // Automatic polling across all connected grant mailboxes & all folders (default: every 5 seconds)
  useEffect(() => {
    if (isOffline || !jwtToken || !prefs.autoSyncEnabled || connectedMailboxes.length === 0) {
      return;
    }
    const intervalMs = Math.max(5, prefs.syncIntervalSeconds) * 1000;
    // Initial sync immediately once grants & JWT are ready
    void syncAllNylasMailboxes({ silent: true });
    const timer = window.setInterval(() => {
      void syncAllNylasMailboxes({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    isOffline,
    jwtToken,
    prefs.autoSyncEnabled,
    prefs.syncIntervalSeconds,
    connectedMailboxes.length,
    syncAllNylasMailboxes,
  ]);

  const generateNylasAuthUrl = useCallback(
    async (provider: NylasProvider, loginHint?: string): Promise<string | null> => {
      setNylasError(null);
      setNylasLoading(true);
      try {
        const params = new URLSearchParams({ provider });
        const cleanedEmail = loginHint?.trim();
        if (cleanedEmail) {
          params.set('email', cleanedEmail);
        }
        const res = await fetch(`/api/v1/nylas/auth-url?${params.toString()}`, {
          headers: withNylasHeaders(),
        });
        const json = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          url?: string | null;
          connectUrl?: string | null;
          callbackUrl?: string;
          detail?: string;
        };
        if (typeof json.configured === 'boolean') {
          setNylasConfigured(json.configured);
        }
        if (json.callbackUrl) {
          setNylasCallbackUrl(json.callbackUrl);
        }
        if (json.connectUrl) {
          setGeneratedNylasConnectUrl(json.connectUrl);
        }
        if (!res.ok || !json.url) {
          setGeneratedNylasUrl(null);
          setNylasError(
            json.detail ||
              'Enter your Nylas v3 API Key and Client ID below before connecting mailboxes.'
          );
          return null;
        }
        setGeneratedNylasUrl(json.url);
        return json.url;
      } catch {
        setGeneratedNylasUrl(null);
        setNylasError('Unable to reach the Nylas OAuth endpoint.');
        return null;
      } finally {
        setNylasLoading(false);
      }
    },
    [withNylasHeaders]
  );

  const connectNylasMailbox = useCallback(
    async (provider: NylasProvider, loginHint?: string) => {
      const url = await generateNylasAuthUrl(provider, loginHint);
      if (url) {
        showToast(
          loginHint?.trim()
            ? `Generated Nylas connect URL for ${loginHint.trim()}.`
            : 'Generated Nylas Hosted OAuth URL.'
        );
      }
    },
    [generateNylasAuthUrl, showToast]
  );

  const disconnectNylasMailbox = useCallback(
    async (grantId: string) => {
      setConnectedMailboxes((prev) => prev.filter((m) => m.grantId !== grantId));
      setActiveMailboxGrantId((prev) => (prev === grantId ? null : prev));
      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/nylas/mailboxes/${encodeURIComponent(grantId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${jwtToken}` },
          });
        } catch {
          // ignore
        }
      }
      showToast('Disconnected Nylas mailbox.');
    },
    [isOffline, jwtToken, showToast]
  );

  // Listen for postMessage completion from the Nylas Hosted OAuth popup
  useEffect(() => {
    const handleOAuthMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (
        origin !== window.location.origin &&
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost')
      ) {
        return;
      }
      const data = event.data as {
        type?: string;
        mailbox?: ConnectedMailbox;
        accessToken?: string;
        error?: string;
      } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'NYLAS_OAUTH_SUCCESS' && data.mailbox) {
        const mb = data.mailbox;
        setNylasError(null);
        setConnectedMailboxes((prev) => [
          mb,
          ...prev.filter((item) => item.grantId !== mb.grantId && item.email !== mb.email),
        ]);
        setActiveMailboxGrantId(mb.grantId);
        if (data.accessToken) {
          setJwtToken(data.accessToken);
          setJwtIssuedAt(new Date().toISOString());
        }
        showToast(`Signed in and connected ${mb.email} via Nylas.`);
        void syncNylasMailbox(mb.grantId, data.accessToken);
      } else if (data.type === 'NYLAS_OAUTH_ERROR') {
        const msg = data.error || 'Nylas authentication did not complete.';
        setNylasError(msg);
        showToast(msg);
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [showToast, syncNylasMailbox]);

  const sendEmail = useCallback(
    async (input: {
      recipientEmail: string;
      ccRecipients?: string[];
      bccRecipients?: string[];
      isMailMergeBcc?: boolean;
      subject: string;
      body: string;
      isEncrypted: boolean;
      passphrase?: string;
      senderName?: string;
      senderEmail?: string;
      senderDomain?: string;
      grantId?: string;
      folder?: 'sent' | 'drafts';
      silentToast?: boolean;
    }) => {
      const folder = input.folder ?? 'sent';
      let encryptedPayload = '';
      let iv = '';
      let keyFingerprint = '';

      if (input.isEncrypted) {
        const envelope = await encryptMessageBody(
          input.body,
          input.passphrase?.trim() || DEFAULT_VAULT_PASSPHRASE
        );
        encryptedPayload = envelope.ciphertext;
        iv = envelope.iv;
        keyFingerprint = envelope.keyFingerprint;
      }

      const selectedGrant = input.grantId
        ? connectedMailboxes.find((m) => m.grantId === input.grantId)
        : undefined;
      const cleanedSenderEmail = input.senderEmail?.trim().toLowerCase();
      const cleanedSenderName = input.senderName?.trim();
      const senderEmail =
        cleanedSenderEmail && cleanedSenderEmail.includes('@')
          ? cleanedSenderEmail
          : selectedGrant
          ? selectedGrant.email
          : input.senderDomain
          ? `${currentUserName.toLowerCase().split(' ')[0]}@${input.senderDomain}`
          : currentUserEmail;
      const senderName = cleanedSenderName || selectedGrant?.name || currentUserName;

      const classification = classifyMessage({
        subject: input.subject,
        body: input.body,
        senderEmail,
        isEncrypted: input.isEncrypted,
      });

      const ccRecipients = Array.isArray(input.ccRecipients) ? input.ccRecipients.filter(Boolean) : [];
      const bccRecipients = Array.isArray(input.bccRecipients) ? input.bccRecipients.filter(Boolean) : [];
      const isMailMergeBcc = Boolean(input.isMailMergeBcc && bccRecipients.length > 0);

      const nowIso = new Date().toISOString();
      const localMsg: EmailMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: firebaseUser?.uid || 'demo-user',
        senderName,
        senderEmail,
        recipientEmail: input.recipientEmail.trim(),
        ...(ccRecipients.length > 0 ? { ccRecipients } : {}),
        ...(bccRecipients.length > 0 ? { bccRecipients } : {}),
        ...(isMailMergeBcc ? { isMailMergeBcc: true } : {}),
        ...(selectedGrant ? { grantId: selectedGrant.grantId, mailboxEmail: selectedGrant.email } : {}),
        subject: input.subject.trim(),
        preview: input.body.replace(/\s+/g, ' ').slice(0, 140),
        body: input.body,
        encryptedPayload,
        iv,
        keyFingerprint,
        folder,
        smartFolder: classification.smartFolder,
        isEncrypted: input.isEncrypted,
        isRead: true,
        isStarred: false,
        priority: classification.priority,
        domain: input.recipientEmail.split('@')[1] || 'webmailclient.ai',
        createdAt: nowIso,
        updatedAt: nowIso,
        queuedOffline: isOffline,
      };

      let routedRuleName: string | null = null;
      if (folder !== 'drafts') {
        const evaluated = evaluateSmartFiltersForMessage(localMsg, smartRules);
        if (evaluated.matchedRule) {
          localMsg.folder = evaluated.folder;
          routedRuleName = evaluated.matchedRule.name;
        }
      }

      setMessages((prev) => [localMsg, ...prev]);

      if (isOffline) {
        setOfflineQueue((prev) => [localMsg, ...prev]);
        if (!input.silentToast) {
          showToast('Saved to offline outbox. Will deliver automatically when reconnected.');
        }
        return localMsg;
      }

      // Sync to Express JWT API (and forward to Nylas v3 when a grantId is specified)
      if (jwtToken) {
        try {
          const res = await fetch('/api/v1/messages', {
            method: 'POST',
            headers: withNylasHeaders({
              'Content-Type': 'application/json',
              Authorization: `Bearer ${jwtToken}`,
            }),
            body: JSON.stringify({
              recipientEmail: localMsg.recipientEmail,
              senderName: localMsg.senderName,
              senderEmail: localMsg.senderEmail,
              ccRecipients: ccRecipients.length > 0 ? ccRecipients : undefined,
              bccRecipients: bccRecipients.length > 0 ? bccRecipients : undefined,
              isMailMergeBcc: isMailMergeBcc || undefined,
              subject: localMsg.subject,
              body: localMsg.body,
              isEncrypted: localMsg.isEncrypted,
              encryptedPayload: localMsg.encryptedPayload,
              iv: localMsg.iv,
              keyFingerprint: localMsg.keyFingerprint,
              grantId: input.grantId || undefined,
              folder,
            }),
          });
          if (res.ok) {
            const json = (await res.json()) as { data: EmailMessage };
            setMessages((prev) => prev.map((m) => (m.id === localMsg.id ? json.data : m)));
            if (!input.silentToast) {
              void hydrateFromApi(jwtToken);
            }
          }
        } catch {
          // keep optimistic local state
        }
      }

      // Also persist to Firestore if signed in
      if (firebaseUser) {
        const docId = localMsg.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        try {
          await setDoc(doc(db, 'messages', docId), {
            ownerId: firebaseUser.uid,
            senderName: localMsg.senderName.slice(0, 120),
            senderEmail: localMsg.senderEmail.slice(0, 254),
            recipientEmail: localMsg.recipientEmail.slice(0, 254),
            subject: localMsg.subject.slice(0, 240),
            preview: localMsg.preview.slice(0, 300),
            body: localMsg.body.slice(0, 12000),
            encryptedPayload: localMsg.encryptedPayload.slice(0, 18000),
            iv: localMsg.iv.slice(0, 64),
            keyFingerprint: localMsg.keyFingerprint.slice(0, 96),
            folder: localMsg.folder,
            smartFolder: localMsg.smartFolder,
            isEncrypted: localMsg.isEncrypted,
            isRead: localMsg.isRead,
            isStarred: localMsg.isStarred,
            priority: localMsg.priority,
            domain: localMsg.domain.slice(0, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `messages/${docId}`);
        }
      }

      if (!input.silentToast) {
        showToast(
          isMailMergeBcc
            ? `Mail merge sent via BCC to ${bccRecipients.length} ${bccRecipients.length === 1 ? 'recipient' : 'recipients'}.`
            : routedRuleName
            ? `Message routed to ${localMsg.folder} by Smart Filter "${routedRuleName}".`
            : folder === 'drafts'
            ? 'Encrypted draft saved.'
            : input.isEncrypted
            ? 'Encrypted message sealed with AES-256-GCM and sent.'
            : 'Message sent.'
        );
      }
      return localMsg;
    },
    [connectedMailboxes, currentUserEmail, currentUserName, firebaseUser, hydrateFromApi, isOffline, jwtToken, showToast, smartRules]
  );

  const updateMessageState = useCallback(
    async (id: string, patch: Partial<Pick<EmailMessage, 'isRead' | 'isStarred' | 'folder'>>) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m))
      );
      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/messages/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${jwtToken}`,
            },
            body: JSON.stringify(patch),
          });
        } catch {
          // optimistic retained
        }
      }
    },
    [isOffline, jwtToken]
  );

  const deleteMessage = useCallback(
    async (id: string, options?: { permanent?: boolean }) => {
      const target = messages.find((m) => m.id === id);
      const shouldPermanentDelete = Boolean(options?.permanent || target?.folder === 'trash');

      if (!shouldPermanentDelete && target) {
        const now = new Date().toISOString();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? { ...m, trashedFromFolder: m.folder, folder: 'trash', updatedAt: now }
              : m
          )
        );
        if (!isOffline && jwtToken) {
          try {
            await fetch(`/api/v1/messages/${encodeURIComponent(id)}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${jwtToken}` },
            });
          } catch {
            // optimistic retained
          }
        }
        showToast('Moved message to Trash.');
        return;
      }

      setMessages((prev) => prev.filter((m) => m.id !== id));
      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/messages/${encodeURIComponent(id)}?permanent=true`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${jwtToken}` },
          });
        } catch {
          // optimistic retained
        }
      }
      showToast('Message permanently deleted.');
    },
    [isOffline, jwtToken, messages, showToast]
  );

  const restoreFromTrash = useCallback(
    async (id: string) => {
      const target = messages.find((m) => m.id === id);
      const restoreFolder: MailFolder =
        target?.trashedFromFolder && target.trashedFromFolder !== 'trash'
          ? target.trashedFromFolder
          : 'inbox';
      await updateMessageState(id, { folder: restoreFolder });
      showToast(`Restored message to ${restoreFolder.charAt(0).toUpperCase() + restoreFolder.slice(1)}.`);
    },
    [messages, showToast, updateMessageState]
  );

  const emptyTrash = useCallback(async () => {
    const trashCount = messages.filter((m) => m.folder === 'trash').length;
    if (trashCount === 0) return;
    setMessages((prev) => prev.filter((m) => m.folder !== 'trash'));
    if (!isOffline && jwtToken) {
      try {
        await fetch('/api/v1/messages/trash/empty', {
          method: 'POST',
          headers: { Authorization: `Bearer ${jwtToken}` },
        });
      } catch {
        // optimistic retained
      }
    }
    showToast(`Permanently deleted ${trashCount} ${trashCount === 1 ? 'message' : 'messages'} from Trash.`);
  }, [isOffline, jwtToken, messages, showToast]);

  const createSmartRule = useCallback(
    async (input: {
      name: string;
      matchField: SmartFolderRule['matchField'];
      matchMode?: SmartFilterMatchMode;
      matchValue: string;
      targetFolder?: MailFolder;
      enabled?: boolean;
      applyImmediately?: boolean;
    }) => {
      const localRule: SmartFolderRule = {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: input.name.trim(),
        matchField: input.matchField,
        matchMode: input.matchMode ?? 'contains',
        matchValue: input.matchValue.trim(),
        targetFolder: input.targetFolder ?? 'archive',
        enabled: input.enabled !== false,
        createdAt: new Date().toISOString(),
      };
      const applyImmediately = input.applyImmediately === true;
      setSmartRules((prev) => [...prev, localRule]);

      let localMoved = 0;
      if (applyImmediately && localRule.enabled) {
        setMessages((prev) => {
          const applied = applySmartFiltersToMailbox(prev, [localRule]);
          localMoved = applied.movedCount;
          return applied.messages;
        });
      }

      if (!isOffline && jwtToken) {
        try {
          const res = await fetch('/api/v1/smart-folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify({
              name: localRule.name,
              matchField: localRule.matchField,
              matchMode: localRule.matchMode,
              matchValue: localRule.matchValue,
              targetFolder: localRule.targetFolder,
              enabled: localRule.enabled,
              applyImmediately,
            }),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              data: SmartFolderRule;
              movedCount?: number;
              messages?: EmailMessage[];
            };
            setSmartRules((prev) => prev.map((r) => (r.id === localRule.id ? json.data : r)));
            if (Array.isArray(json.messages)) {
              setMessages(json.messages);
            }
            if (typeof json.movedCount === 'number') {
              localMoved = json.movedCount;
            }
          }
        } catch {
          // optimistic state retained
        }
      }

      showToast(
        applyImmediately && localMoved > 0
          ? `Smart Filter "${localRule.name}" created and moved ${localMoved} ${localMoved === 1 ? 'thread' : 'threads'} to ${localRule.targetFolder}.`
          : `Smart Filter "${localRule.name}" created.`
      );
    },
    [isOffline, jwtToken, showToast]
  );

  const toggleSmartRule = useCallback(
    async (id: string) => {
      let nextEnabled = true;
      let ruleName = '';
      setSmartRules((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          nextEnabled = !r.enabled;
          ruleName = r.name;
          return { ...r, enabled: nextEnabled };
        })
      );

      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/smart-folders/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify({ enabled: nextEnabled }),
          });
        } catch {
          // optimistic retained
        }
      }

      showToast(nextEnabled ? `Activated rule "${ruleName}".` : `Paused rule "${ruleName}".`);
    },
    [isOffline, jwtToken, showToast]
  );

  const deleteSmartRule = useCallback(
    async (id: string) => {
      setSmartRules((prev) => prev.filter((r) => r.id !== id));
      setActiveCustomRuleId((prev) => (prev === id ? null : prev));

      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/smart-folders/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${jwtToken}` },
          });
        } catch {
          // optimistic retained
        }
      }

      showToast('Smart Filter rule removed.');
    },
    [isOffline, jwtToken, showToast]
  );

  const applySmartFilters = useCallback(
    async (ruleId?: string) => {
      let movedCount = 0;
      const rulesToRun = ruleId
        ? smartRules
            .filter((r) => r.id === ruleId)
            .map((r) => ({ ...r, enabled: true }))
        : smartRules;

      setMessages((prev) => {
        const applied = applySmartFiltersToMailbox(prev, rulesToRun);
        movedCount = applied.movedCount;
        return applied.messages;
      });

      if (!isOffline && jwtToken) {
        try {
          const res = await fetch('/api/v1/smart-folders/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify(ruleId ? { ruleId } : {}),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              movedCount: number;
              messages?: EmailMessage[];
            };
            if (Array.isArray(json.messages)) {
              setMessages(json.messages);
            }
            movedCount = json.movedCount;
          }
        } catch {
          // optimistic retained
        }
      }

      showToast(
        movedCount > 0
          ? `Moved ${movedCount} ${movedCount === 1 ? 'thread' : 'threads'} using Smart Filters.`
          : 'All matching threads are already in their target folders.'
      );
    },
    [isOffline, jwtToken, showToast, smartRules]
  );

  const createTask = useCallback(
    async (input: { title: string; priority: TaskPriority; dueDate: string; assignee: string; linkedMessageId?: string }) => {
      const localTask: WorkspaceTask = {
        id: `tsk-${Date.now()}`,
        title: input.title.trim(),
        status: 'todo',
        priority: input.priority,
        dueDate: input.dueDate,
        assignee: input.assignee.trim() || currentUserName,
        linkedMessageId: input.linkedMessageId,
        createdAt: new Date().toISOString(),
      };
      setTasks((prev) => [localTask, ...prev]);
      if (!isOffline && jwtToken) {
        try {
          const res = await fetch('/api/v1/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify(input),
          });
          if (res.ok) {
            const j = (await res.json()) as { data: WorkspaceTask };
            setTasks((prev) => prev.map((t) => (t.id === localTask.id ? j.data : t)));
          }
        } catch {
          // ignore
        }
      }
      showToast(`Task "${localTask.title}" added.`);
    },
    [currentUserName, isOffline, jwtToken, showToast]
  );

  const updateTaskStatus = useCallback(
    async (id: string, status: TaskStatus) => {
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
      if (!isOffline && jwtToken) {
        try {
          await fetch(`/api/v1/tasks/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify({ status }),
          });
        } catch {
          // ignore
        }
      }
    },
    [isOffline, jwtToken]
  );

  const createCalendarEvent = useCallback(
    async (input: {
      title: string;
      startIso: string;
      endIso: string;
      timezone: string;
      location: string;
      attendees: string[];
      linkedMessageId?: string;
      isEncrypted: boolean;
    }) => {
      const localEvent: CalendarEvent = {
        id: `evt-${Date.now()}`,
        ...input,
      };
      setEvents((prev) => [...prev, localEvent]);
      if (!isOffline && jwtToken) {
        try {
          const res = await fetch('/api/v1/calendar/events', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
            body: JSON.stringify(input),
          });
          if (res.ok) {
            const j = (await res.json()) as { data: CalendarEvent };
            setEvents((prev) => prev.map((e) => (e.id === localEvent.id ? j.data : e)));
          }
        } catch {
          // ignore
        }
      }
      showToast(`Scheduled "${localEvent.title}".`);
    },
    [isOffline, jwtToken, showToast]
  );

  const addCustomDomain = useCallback(
    async (domain: string, e2eePolicy: 'enforce' | 'optional') => {
      const cleaned = domain.trim().toLowerCase();
      if (!cleaned || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned)) {
        throw new Error('Enter a valid domain such as mail.company.io');
      }
      if (!isOffline && jwtToken) {
        const res = await fetch('/api/v1/domains', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
          body: JSON.stringify({ domain: cleaned, e2eePolicy }),
        });
        if (res.ok) {
          const j = (await res.json()) as { data: CustomDomainConfig };
          setDomains((prev) => [...prev, j.data]);
          void hydrateFromApi(jwtToken);
          showToast(`Custom domain ${cleaned} registered.`);
          return;
        }
      }
      setDomains((prev) => [
        ...prev,
        {
          id: `dom-${Date.now()}`,
          domain: cleaned,
          verified: false,
          spfStatus: 'pending',
          dkimStatus: 'pending',
          dmarcStatus: 'pending',
          e2eePolicy,
          addedAt: new Date().toISOString(),
        },
      ]);
      showToast(`Custom domain ${cleaned} added.`);
    },
    [hydrateFromApi, isOffline, jwtToken, showToast]
  );

  const createApiKey = useCallback(
    async (name: string, scopes: string[]): Promise<string | null> => {
      if (!isOffline && jwtToken) {
        const res = await fetch('/api/v1/api-keys', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtToken}` },
          body: JSON.stringify({ name, scopes }),
        });
        if (res.ok) {
          const j = (await res.json()) as { data: ApiKeyRecord; secretOnce: string };
          setApiKeys((prev) => [j.data, ...prev]);
          void hydrateFromApi(jwtToken);
          showToast(`API key "${name}" provisioned.`);
          return j.secretOnce;
        }
      }
      return null;
    },
    [hydrateFromApi, isOffline, jwtToken, showToast]
  );

  const toggleStorageConnector = useCallback(
    (id: string) => {
      setStorageConnectors((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                connected: !c.connected,
                lastSynced: !c.connected ? 'Just now' : 'Disconnected',
              }
            : c
        )
      );
      showToast('Cloud storage connector updated.');
    },
    [showToast]
  );

  // WebSocket actions
  const sendChatMessage = useCallback(
    (room: string, text: string, encrypted = true) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const msg: ChatMessage = {
        id,
        room,
        senderName: currentUserName,
        senderEmail: currentUserEmail,
        text: trimmed,
        encrypted,
        timestamp: new Date().toISOString(),
      };

      setChatMessages((prev) => (prev.some((m) => m.id === id) ? prev : [...prev, msg]));

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'chat:send',
            id,
            room,
            text: trimmed,
            senderName: currentUserName,
            senderEmail: currentUserEmail,
            encrypted,
          })
        );
      }
    },
    [currentUserEmail, currentUserName]
  );

  const updateSharedDocument = useCallback(
    (docId: string, content: string) => {
      setSharedDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? { ...d, content, updatedBy: currentUserName, updatedAt: new Date().toISOString(), version: d.version + 1 }
            : d
        )
      );

      if (!isRemoteDocUpdateRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'doc:update',
            docId,
            content,
            updatedBy: currentUserName,
          })
        );
      }
    },
    [currentUserName]
  );

  const saveAiChatSession = useCallback(
    async (input: {
      id: string;
      title: string;
      rolePreset: ChatRolePresetId;
      speedMode: ChatSpeedMode;
      model: string;
      transcript: Array<{ role: 'user' | 'model'; text: string; timestamp: string }>;
    }) => {
      const safeId = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `chat_${Date.now()}`;
      const boundedTranscript = input.transcript.slice(-40).map((t) => ({
        role: t.role === 'model' ? ('model' as const) : ('user' as const),
        text: t.text.slice(0, 6000),
        timestamp: t.timestamp || new Date().toISOString(),
      }));
      const lastPreview = (boundedTranscript[boundedTranscript.length - 1]?.text || '')
        .replace(/\s+/g, ' ')
        .slice(0, 300);
      const nowIso = new Date().toISOString();
      const record: AiChatSessionRecord = {
        id: safeId,
        ownerId: firebaseUser?.uid || 'local',
        title: (input.title || 'Gemini Conversation').trim().slice(0, 120) || 'Gemini Conversation',
        rolePreset: input.rolePreset,
        speedMode: input.speedMode,
        model: input.model.slice(0, 64),
        messagesCount: Math.min(100, boundedTranscript.length),
        lastMessagePreview: lastPreview,
        transcript: boundedTranscript,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      setAiChatSessions((prev) => {
        const existing = prev.find((c) => c.id === safeId);
        const merged = existing ? { ...record, createdAt: existing.createdAt } : record;
        return [merged, ...prev.filter((c) => c.id !== safeId)];
      });

      if (firebaseUser && !isOffline) {
        const ref = doc(db, 'aiChats', safeId);
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) {
            await updateDoc(ref, {
              title: record.title,
              rolePreset: record.rolePreset,
              speedMode: record.speedMode,
              model: record.model,
              messagesCount: record.messagesCount,
              lastMessagePreview: record.lastMessagePreview,
              transcript: record.transcript,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(ref, {
              ownerId: firebaseUser.uid,
              title: record.title,
              rolePreset: record.rolePreset,
              speedMode: record.speedMode,
              model: record.model,
              messagesCount: record.messagesCount,
              lastMessagePreview: record.lastMessagePreview,
              transcript: record.transcript,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `aiChats/${safeId}`);
        }
      }
    },
    [firebaseUser, isOffline]
  );

  const deleteAiChatSession = useCallback(
    async (chatId: string) => {
      setAiChatSessions((prev) => prev.filter((c) => c.id !== chatId));
      if (firebaseUser && !isOffline) {
        try {
          await deleteDoc(doc(db, 'aiChats', chatId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `aiChats/${chatId}`);
        }
      }
    },
    [firebaseUser, isOffline]
  );

  const saveAnalyzedDocument = useCallback(
    async (input: {
      id: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      documentType: string;
      summary: string;
      keyPoints: string[];
      actionItems: string[];
    }) => {
      const safeId = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || `doc_${Date.now()}`;
      const record: AnalyzedDocumentRecord = {
        id: safeId,
        ownerId: firebaseUser?.uid || 'local',
        fileName: (input.fileName || 'document').slice(0, 200),
        mimeType: (input.mimeType || 'application/pdf').slice(0, 120),
        sizeBytes: Math.max(0, Math.min(26214400, Math.floor(input.sizeBytes))),
        documentType: (input.documentType || 'Uploaded Document').slice(0, 80),
        summary: (input.summary || 'Summary unavailable').slice(0, 4000),
        keyPoints: input.keyPoints.slice(0, 10).map((k) => k.slice(0, 500)),
        actionItems: input.actionItems.slice(0, 8).map((a) => a.slice(0, 500)),
        createdAt: new Date().toISOString(),
      };

      setAnalyzedDocuments((prev) => [record, ...prev.filter((d) => d.id !== safeId)]);

      if (firebaseUser && !isOffline) {
        try {
          await setDoc(doc(db, 'analyzedDocs', safeId), {
            ownerId: firebaseUser.uid,
            fileName: record.fileName,
            mimeType: record.mimeType,
            sizeBytes: record.sizeBytes,
            documentType: record.documentType,
            summary: record.summary,
            keyPoints: record.keyPoints,
            actionItems: record.actionItems,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `analyzedDocs/${safeId}`);
        }
      }
    },
    [firebaseUser, isOffline]
  );

  const deleteAnalyzedDocument = useCallback(
    async (docId: string) => {
      setAnalyzedDocuments((prev) => prev.filter((d) => d.id !== docId));
      if (firebaseUser && !isOffline) {
        try {
          await deleteDoc(doc(db, 'analyzedDocs', docId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `analyzedDocs/${docId}`);
        }
      }
    },
    [firebaseUser, isOffline]
  );

  const folderCounts = useMemo(() => computeFolderCounts(messages), [messages]);
  const complianceReport = useMemo(
    () => generateComplianceReport({ messages, tasks, events, auditLogs }),
    [messages, tasks, events, auditLogs]
  );

  return {
    prefs,
    setTheme: (theme: 'light' | 'dark') => setPrefs((p) => ({ ...p, theme })),
    setDensity: (density: 'comfortable' | 'compact') => setPrefs((p) => ({ ...p, density })),
    updatePrefs: (patch: Partial<StoredPrefs>) => setPrefs((p) => ({ ...p, ...patch })),
    toggleWidget: (key: keyof DashboardWidgetsConfig) =>
      setPrefs((p) => ({ ...p, widgets: { ...p.widgets, [key]: !p.widgets[key] } })),
    section,
    setSection,
    activeFolder,
    setActiveFolder,
    activeSmartFolder,
    setActiveSmartFolder,
    activeCustomRuleId,
    setActiveCustomRuleId,
    activeGrantFilter,
    setActiveGrantFilter,
    activeGrantFolderId,
    setActiveGrantFolderId,
    firebaseUser,
    authReady,
    authError,
    currentUserEmail,
    currentUserName,
    handleGoogleSignIn,
    handleSignOut,
    nylasConfigured,
    nylasApiBase,
    nylasCallbackUrl,
    nylasApiKeyPreview,
    nylasClientIdPreview,
    nylasConfigSource,
    nylasConfigSaving,
    saveNylasConfig,
    resetNylasConfig,
    connectedMailboxes,
    activeMailboxGrantId,
    setActiveMailboxGrantId,
    nylasLoading,
    nylasError,
    generatedNylasUrl,
    generatedNylasConnectUrl,
    generateNylasAuthUrl,
    connectNylasMailbox,
    syncNylasMailbox,
    syncAllNylasMailboxes,
    searchAcrossAllGrants,
    syncingAllMailboxes,
    lastSyncAllAt,
    disconnectNylasMailbox,
    agentAccounts,
    agentAccountsSummary,
    agentAccountsLoading,
    agentAccountsError,
    refreshAgentAccounts,
    createAgentAccount,
    deleteAgentAccount,
    jwtToken,
    jwtIssuedAt,
    refreshJwtToken,
    hydrateFromApi,
    isOffline,
    offlineQueueCount: offlineQueue.length,
    toggleOfflineMode,
    messages,
    smartRules,
    events,
    tasks,
    domains,
    storageConnectors,
    apiKeys,
    auditLogs,
    folderCounts,
    complianceReport,
    wsConnected,
    chatMessages,
    sharedDocs,
    presence,
    sendEmail,
    updateMessageState,
    deleteMessage,
    restoreFromTrash,
    emptyTrash,
    createSmartRule,
    toggleSmartRule,
    deleteSmartRule,
    applySmartFilters,
    createTask,
    updateTaskStatus,
    createCalendarEvent,
    addCustomDomain,
    createApiKey,
    toggleStorageConnector,
    sendChatMessage,
    updateSharedDocument,
    aiChatSessions,
    analyzedDocuments,
    saveAiChatSession,
    deleteAiChatSession,
    saveAnalyzedDocument,
    deleteAnalyzedDocument,
    toastMessage,
    showToast,
  };
}
