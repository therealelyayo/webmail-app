export type ChatSpeedMode = 'fast' | 'general' | 'deep';

export type ChatRolePresetId =
  | 'mail-copilot'
  | 'executive-brief'
  | 'compliance-analyst'
  | 'systems-architect';

export interface ChatModelProfile {
  id: ChatSpeedMode;
  model: 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';
  thinkingLevel?: 'MEDIUM' | 'HIGH' | 'XHIGH';
  label: string;
  shortLabel: string;
  description: string;
}

export interface ChatRolePreset {
  id: ChatRolePresetId;
  label: string;
  shortDescription: string;
  systemInstruction: string;
  suggestedPrompts: string[];
}

export const CHAT_MODEL_PROFILES: Record<ChatSpeedMode, ChatModelProfile> = {
  fast: {
    id: 'fast',
    model: 'gemini-3.1-flash-lite',
    label: 'Fast · Gemini 3.1 Flash-Lite',
    shortLabel: 'Fast (Flash-Lite)',
    description: 'Low-latency drafting, quick replies, and instant triage.',
  },
  general: {
    id: 'general',
    model: 'gemini-4-hydrogen',
    thinkingLevel: 'MEDIUM',
    label: 'General · Gemini 4 Hydrogen',
    shortLabel: 'General (Hydrogen)',
    description: 'Balanced intelligence for summaries, structured responses, and everyday work.',
  },
  deep: {
    id: 'deep',
    model: 'gemini-4-hydrogen',
    thinkingLevel: 'XHIGH',
    label: 'Deep Reasoning · Gemini 4 Hydrogen (XHIGH)',
    shortLabel: 'Deep (Hydrogen XHIGH)',
    description: 'Maximum multi-step reasoning depth for security reviews, audits, and architecture.',
  },
};

export const CHAT_ROLE_PRESETS: Record<ChatRolePresetId, ChatRolePreset> = {
  'mail-copilot': {
    id: 'mail-copilot',
    label: 'Mail & Security Copilot',
    shortDescription: 'Drafts encrypted emails, summarizes threads, and plans inbox actions.',
    systemInstruction:
      'You are the webmailclient.ai Mail & Security Copilot inside an end-to-end encrypted enterprise webmail workspace. Help the user draft crisp, professional emails, summarize complex correspondence, identify security or phishing red flags, and organize follow-up tasks. Be concise, practical, and structured with clear headings or bullet lists when helpful.',
    suggestedPrompts: [
      'Draft a concise incident update email to our executive board confirming AES-256-GCM key rotation is complete.',
      'Write a polite follow-up asking a vendor for their SOC 2 Type II report and DMARC policy.',
      'Suggest 4 Smart Filter rules to separate automated billing notices from urgent security alerts.',
    ],
  },
  'executive-brief': {
    id: 'executive-brief',
    label: 'Executive Brief Writer',
    shortDescription: 'Turns raw notes and correspondence into board-ready briefings.',
    systemInstruction:
      'You are an Executive Communications Strategist for webmailclient.ai. Convert messy notes, emails, or project updates into crisp board-ready memos and executive summaries. Lead with the bottom-line decision, keep language direct and jargon-free, and end with concrete owners and next steps.',
    suggestedPrompts: [
      'Turn our Q4 cloud migration milestones into a 5-bullet board update.',
      'Rewrite a technical outage post-mortem for non-technical enterprise customers.',
      'Outline a 15-minute leadership standup agenda around mail security and uptime SLAs.',
    ],
  },
  'compliance-analyst': {
    id: 'compliance-analyst',
    label: 'Legal & Compliance Analyst',
    shortDescription: 'Reviews encryption controls, audit logs, and mail governance policies.',
    systemInstruction:
      'You are a Privacy, Security, and Compliance Analyst inside webmailclient.ai. Help teams evaluate email retention policies, zero-knowledge encryption workflows, SPF/DKIM/DMARC alignment, access controls, and audit documentation. Clearly distinguish actionable technical recommendations from formal legal advice.',
    suggestedPrompts: [
      'Create a zero-knowledge email retention & audit checklist for regulated financial teams.',
      'Explain how SPF, DKIM, and DMARC enforcement work together on a custom portal domain.',
      'Draft an internal policy for rotating portal passwords and reviewing Nylas Agent Account grants.',
    ],
  },
  'systems-architect': {
    id: 'systems-architect',
    label: 'Infrastructure Architect',
    shortDescription: 'Assists with Nylas v3 APIs, Caddy TLS, UpCloud, and root-cause analysis.',
    systemInstruction:
      'You are a Principal Systems Architect specializing in encrypted webmail platforms, Nylas v3 APIs, Node.js/TypeScript services, WebSockets, Caddy automatic TLS, and Firestore security rules. Provide clear architectural reasoning, trade-offs, and step-by-step verification plans.',
    suggestedPrompts: [
      'Compare Nylas v3 Agent Accounts vs. Hosted OAuth grants for automated support mailboxes.',
      'Design a zero-downtime deployment checklist for an UpCloud server running Caddy + Node.js.',
      'Review best practices for handling WebSocket reconnects and idempotent message delivery.',
    ],
  },
};

export interface SupportedDocumentType {
  extension: '.pdf' | '.docx' | '.xlsx' | '.pptx';
  label: string;
  mimeType: string;
}

export const SUPPORTED_DOCUMENT_TYPES: SupportedDocumentType[] = [
  {
    extension: '.pdf',
    label: 'PDF Document',
    mimeType: 'application/pdf',
  },
  {
    extension: '.docx',
    label: 'Word Document',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  {
    extension: '.xlsx',
    label: 'Excel Spreadsheet',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    extension: '.pptx',
    label: 'PowerPoint Presentation',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
];

export const MAX_DOCUMENT_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
export const INLINE_DATA_THRESHOLD_BYTES = 15 * 1024 * 1024; // 15 MB (use Files API above this)

export function resolveDocumentMimeType(
  fileName: string,
  providedMimeType?: string
): SupportedDocumentType | null {
  const lowerName = (fileName || '').trim().toLowerCase();
  const normalizedMime = (providedMimeType || '').trim().toLowerCase().split(';')[0];

  const byMime = SUPPORTED_DOCUMENT_TYPES.find((item) => item.mimeType === normalizedMime);
  if (byMime) return byMime;

  const byExt = SUPPORTED_DOCUMENT_TYPES.find((item) => lowerName.endsWith(item.extension));
  if (byExt) return byExt;

  return null;
}

export function resolveChatModelProfile(mode?: string): ChatModelProfile {
  if (mode === 'fast' || mode === 'general' || mode === 'deep') {
    return CHAT_MODEL_PROFILES[mode];
  }
  return CHAT_MODEL_PROFILES.general;
}

export function resolveChatRolePreset(roleId?: string): ChatRolePreset {
  if (
    roleId === 'mail-copilot' ||
    roleId === 'executive-brief' ||
    roleId === 'compliance-analyst' ||
    roleId === 'systems-architect'
  ) {
    return CHAT_ROLE_PRESETS[roleId];
  }
  return CHAT_ROLE_PRESETS['mail-copilot'];
}

export interface TranslateLanguageOption {
  code: string;
  name: string;
  nativeName: string;
}

export const LIVE_TRANSLATE_LANGUAGES: TranslateLanguageOption[] = [
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'zh', name: 'Chinese (Mandarin)', nativeName: '中文' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو' },
  { code: 'tl', name: 'Tagalog', nativeName: 'Tagalog' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
];

const BCP47_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

export function validateTargetLanguageCode(code: unknown): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!BCP47_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export interface AiChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  modelUsed?: string;
}

export interface AiChatSessionRecord {
  id: string;
  ownerId: string;
  title: string;
  rolePreset: ChatRolePresetId;
  speedMode: ChatSpeedMode;
  model: string;
  messagesCount: number;
  lastMessagePreview: string;
  transcript: Array<{
    role: 'user' | 'model';
    text: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentStructuredMetric {
  label: string;
  value: string;
}

export interface DocumentAnalysisResult {
  docSessionId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  documentType: string;
  summary: string;
  keyPoints: string[];
  structuredData: DocumentStructuredMetric[];
  actionItems: string[];
  modelUsed: string;
  analyzedAt: string;
}

export interface AnalyzedDocumentRecord {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  documentType: string;
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  createdAt: string;
}
