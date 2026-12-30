export type MailFolder = 'inbox' | 'sent' | 'drafts' | 'archive' | 'snoozed' | 'trash';
export type SmartFolderType = 'priority' | 'encrypted' | 'team' | 'updates' | 'general';
export type MailPriority = 'high' | 'normal' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'archived';
export type TaskPriority = 'high' | 'medium' | 'low';
export type WorkspaceSection =
  | 'mail'
  | 'agents'
  | 'assistant'
  | 'documents'
  | 'translate'
  | 'dashboard'
  | 'calendar'
  | 'collaboration'
  | 'api'
  | 'architecture'
  | 'settings';

export interface EmailAttachment {
  id: string;
  name: string;
  sizeKb: number;
  provider: 'Vault' | 'Google Drive' | 'Dropbox' | 'OneDrive';
  encrypted: boolean;
}

export interface EmailMessage {
  id: string;
  ownerId: string;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  recipientEmail: string;
  ccRecipients?: string[];
  bccRecipients?: string[];
  isMailMergeBcc?: boolean;
  subject: string;
  preview: string;
  body: string;
  htmlBody?: string;
  encryptedPayload: string;
  iv: string;
  keyFingerprint: string;
  folder: MailFolder;
  trashedFromFolder?: MailFolder;
  smartFolder: SmartFolderType;
  isEncrypted: boolean;
  isRead: boolean;
  isStarred: boolean;
  priority: MailPriority;
  domain: string;
  grantId?: string;
  mailboxEmail?: string;
  nylasMessageId?: string;
  nylasFolders?: string[];
  attachments?: EmailAttachment[];
  createdAt: string;
  updatedAt: string;
  queuedOffline?: boolean;
}

export type SmartFilterMatchField = 'keyword' | 'sender' | 'subject' | 'domain' | 'encryption';
export type SmartFilterMatchMode = 'contains' | 'exact' | 'wildcard';

export interface SmartFolderRule {
  id: string;
  name: string;
  matchField: SmartFilterMatchField;
  matchMode: SmartFilterMatchMode;
  matchValue: string;
  targetFolder: MailFolder;
  enabled: boolean;
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
  timezone: string;
  location: string;
  attendees: string[];
  linkedMessageId?: string;
  isEncrypted: boolean;
}

export interface WorkspaceTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  assignee: string;
  linkedMessageId?: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  room: string;
  senderName: string;
  senderEmail: string;
  senderAvatar?: string;
  text: string;
  encrypted: boolean;
  timestamp: string;
}

export interface SharedDocument {
  id: string;
  title: string;
  content: string;
  updatedBy: string;
  updatedAt: string;
  version: number;
  encrypted: boolean;
}

export interface PresenceUser {
  id: string;
  name: string;
  email: string;
  timezone: string;
  activeRoom: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  action: string;
  resource: string;
  method: string;
  status: 'success' | 'denied' | 'warning';
  ipHash: string;
  requestId: string;
}

export interface CustomDomainConfig {
  id: string;
  domain: string;
  verified: boolean;
  spfStatus: 'verified' | 'pending';
  dkimStatus: 'verified' | 'pending';
  dmarcStatus: 'verified' | 'pending';
  e2eePolicy: 'enforce' | 'optional';
  addedAt: string;
}

export interface CloudStorageConnector {
  id: string;
  name: 'Encrypted Vault' | 'Google Drive' | 'Dropbox' | 'OneDrive';
  connected: boolean;
  usedGb: number;
  quotaGb: number;
  lastSynced: string;
  zeroKnowledge: boolean;
}

export interface DashboardWidgetsConfig {
  priorityInbox: boolean;
  upcomingCalendar: boolean;
  activeTasks: boolean;
  encryptionCompliance: boolean;
  cloudStorage: boolean;
  automatedReports: boolean;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string;
}

export type NylasProvider = 'auto' | 'google' | 'microsoft' | 'imap' | 'icloud' | 'yahoo';

export interface NylasFolder {
  id: string;
  grantId: string;
  name: string;
  systemFolder?: string;
  totalCount?: number;
  unreadCount?: number;
  mappedFolder?: MailFolder;
}

export interface ConnectedMailbox {
  grantId: string;
  email: string;
  provider: string;
  name: string;
  status: 'connected' | 'syncing' | 'error';
  connectedAt: string;
  lastSyncedAt?: string;
  messageCount?: number;
  folders?: NylasFolder[];
}

export interface NylasAgentAccount {
  grantId: string;
  email: string;
  name: string;
  provider: string;
  grantStatus: 'valid' | 'invalid' | 'unknown';
  isAgentAccount: boolean;
  createdAt: string;
  updatedAt?: string;
  lastSyncedAt?: string;
  messageCount?: number;
  scopes?: string[];
}

export interface NylasStatusResponse {
  configured: boolean;
  apiBase: string;
  callbackUrl: string;
  requiresInAppKey?: boolean;
  source?: 'in-app' | 'env' | 'none';
  apiKeyPreview?: string | null;
  clientIdPreview?: string | null;
  mailboxes: ConnectedMailbox[];
}
