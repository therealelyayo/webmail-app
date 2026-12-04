import crypto from 'node:crypto';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type Content,
  type GenerateContentResponse,
  type LiveCallbacks,
  type Part,
} from '@google/genai';
import { ApiError } from './apiErrors.ts';
import {
  INLINE_DATA_THRESHOLD_BYTES,
  resolveChatModelProfile,
  resolveChatRolePreset,
  type ChatRolePresetId,
  type ChatSpeedMode,
  type DocumentAnalysisResult,
  type DocumentStructuredMetric,
} from './aiCatalog.ts';

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new ApiError({
      status: 503,
      code: 'GEMINI_NOT_CONFIGURED',
      title: 'Gemini API Key Not Configured',
      detail:
        'GEMINI_API_KEY is not configured on the server. Add or select an API key in Settings > Secrets.',
    });
  }

  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }

  return cachedAiClient;
}

export function classifyGeminiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;

  const rawMessage = err instanceof Error ? err.message : String(err);
  const upper = rawMessage.toUpperCase();

  if (upper.includes('API_KEY_INVALID') || upper.includes('API KEY NOT VALID')) {
    return new ApiError({
      status: 400,
      code: 'GEMINI_API_KEY_INVALID',
      title: 'Invalid Gemini API Key',
      detail:
        'The configured Gemini API key was rejected. Please verify your key in Settings > Secrets.',
    });
  }

  if (upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return new ApiError({
      status: 403,
      code: 'GEMINI_PERMISSION_DENIED',
      title: 'Gemini Permission Denied',
      detail:
        'Access was denied by the Gemini API. Please verify your API key permissions in Settings > Secrets.',
    });
  }

  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return new ApiError({
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      title: 'Gemini Quota Exceeded',
      detail:
        'Rate limit or quota reached for the Gemini API. Retry shortly or select a billing-enabled API key in Settings > Secrets.',
    });
  }

  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return new ApiError({
      status: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      title: 'Gemini Model Unavailable',
      detail: rawMessage,
    });
  }

  return new ApiError({
    status: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    title: 'Gemini Request Failed',
    detail: rawMessage || 'Upstream Gemini API call failed.',
  });
}

function mapThinkingLevel(level?: 'MEDIUM' | 'HIGH' | 'XHIGH'): ThinkingLevel | undefined {
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  if (level === 'XHIGH') return ThinkingLevel.XHIGH;
  return undefined;
}

export interface StreamChatParams {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  speedMode?: ChatSpeedMode;
  rolePreset?: ChatRolePresetId;
  customSystemInstruction?: string;
}

export async function createGeminiChatStream(params: StreamChatParams): Promise<{
  model: string;
  stream: AsyncGenerator<GenerateContentResponse, void, unknown>;
}> {
  const ai = getGeminiClient();
  const profile = resolveChatModelProfile(params.speedMode);
  const preset = resolveChatRolePreset(params.rolePreset);

  const systemInstruction = (params.customSystemInstruction || '').trim() || preset.systemInstruction;

  const formattedHistory: Content[] = params.history
    .filter((turn) => turn && typeof turn.text === 'string' && turn.text.trim().length > 0)
    .slice(-24)
    .map((turn) => ({
      role: turn.role === 'model' ? 'model' : 'user',
      parts: [{ text: turn.text.slice(0, 12000) }],
    }));

  const thinkingLevel = mapThinkingLevel(profile.thinkingLevel);

  const chat = ai.chats.create({
    model: profile.model,
    history: formattedHistory,
    config: {
      systemInstruction,
      ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  });

  const stream = await chat.sendMessageStream({
    message: params.message,
  });

  return { model: profile.model, stream };
}

interface CachedDocumentSession {
  docSessionId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  part: Part;
  createdAt: number;
}

const documentSessionCache = new Map<string, CachedDocumentSession>();
const MAX_CACHED_DOC_SESSIONS = 20;
const DOC_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour

function pruneDocumentSessions() {
  const cutoff = Date.now() - DOC_SESSION_TTL_MS;
  for (const [id, entry] of documentSessionCache.entries()) {
    if (entry.createdAt < cutoff) {
      documentSessionCache.delete(id);
    }
  }
  while (documentSessionCache.size > MAX_CACHED_DOC_SESSIONS) {
    const oldestKey = documentSessionCache.keys().next().value;
    if (!oldestKey) break;
    documentSessionCache.delete(oldestKey);
  }
}

export async function analyzeUploadedDocument(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  focusPrompt?: string;
}): Promise<DocumentAnalysisResult> {
  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  let filePart: Part;
  if (params.buffer.byteLength > INLINE_DATA_THRESHOLD_BYTES) {
    const uploaded = await ai.files.upload({
      file: new Blob([new Uint8Array(params.buffer)], { type: params.mimeType }),
      config: {
        mimeType: params.mimeType,
        displayName: params.fileName.slice(0, 120),
      },
    });
    if (!uploaded.uri) {
      throw new ApiError({
        status: 502,
        code: 'GEMINI_FILE_UPLOAD_FAILED',
        title: 'File Upload Failed',
        detail: 'Gemini Files API did not return a valid file URI.',
      });
    }
    filePart = {
      fileData: {
        fileUri: uploaded.uri,
        mimeType: params.mimeType,
      },
    };
  } else {
    filePart = {
      inlineData: {
        mimeType: params.mimeType,
        data: params.buffer.toString('base64'),
      },
    };
  }

  const userFocus = (params.focusPrompt || '').trim();
  const instructionText = [
    `Analyze the attached file "${params.fileName}" thoroughly and return structured JSON.`,
    'Ground every statement strictly in the document contents—never fabricate facts or numbers.',
    userFocus ? `Specific focus from the user: ${userFocus}` : '',
    'Provide:',
    '- documentType: short category (e.g., Contract, Financial Spreadsheet, Pitch Deck, Security Report, Memo)',
    '- summary: concise 2-4 sentence executive summary',
    '- keyPoints: 4 to 8 bullet points highlighting critical takeaways',
    '- structuredData: up to 10 extracted key-value fields, figures, dates, entities, or metrics found in the file',
    '- actionItems: up to 6 concrete follow-up actions, risks, or decisions implied by the document',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [filePart, { text: instructionText }],
    },
    config: {
      systemInstruction:
        'You are a precision document analysis engine for webmailclient.ai. Extract factual summaries, structured data, and action items strictly grounded in the uploaded file.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          documentType: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          structuredData: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['label', 'value'],
            },
          },
          actionItems: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['documentType', 'summary', 'keyPoints', 'structuredData', 'actionItems'],
      },
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  let parsed: {
    documentType?: string;
    summary?: string;
    keyPoints?: string[];
    structuredData?: DocumentStructuredMetric[];
    actionItems?: string[];
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new ApiError({
      status: 502,
      code: 'GEMINI_INVALID_JSON',
      title: 'Document Analysis Parse Error',
      detail: 'Gemini returned an unexpected response format while analyzing the document.',
    });
  }

  pruneDocumentSessions();
  const docSessionId = `doc_${crypto.randomBytes(10).toString('hex')}`;
  documentSessionCache.set(docSessionId, {
    docSessionId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.byteLength,
    part: filePart,
    createdAt: Date.now(),
  });

  return {
    docSessionId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.byteLength,
    documentType: (parsed.documentType || 'Uploaded Document').slice(0, 80),
    summary: (parsed.summary || 'Document analyzed successfully.').slice(0, 4000),
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.filter((k) => typeof k === 'string' && k.trim()).slice(0, 10)
      : [],
    structuredData: Array.isArray(parsed.structuredData)
      ? parsed.structuredData
          .filter((item) => item && typeof item.label === 'string' && typeof item.value === 'string')
          .slice(0, 12)
      : [],
    actionItems: Array.isArray(parsed.actionItems)
      ? parsed.actionItems.filter((a) => typeof a === 'string' && a.trim()).slice(0, 8)
      : [],
    modelUsed: model,
    analyzedAt: new Date().toISOString(),
  };
}

export async function askGroundedDocumentQuestion(params: {
  docSessionId: string;
  question: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
}): Promise<{ answer: string; modelUsed: string; fileName: string }> {
  pruneDocumentSessions();
  const session = documentSessionCache.get(params.docSessionId);
  if (!session) {
    throw new ApiError({
      status: 404,
      code: 'DOCUMENT_SESSION_EXPIRED',
      title: 'Document Session Expired',
      detail: 'Please re-upload the document to continue asking follow-up questions.',
    });
  }

  const ai = getGeminiClient();
  const model = 'gemini-4-hydrogen';

  const priorTurns = (params.history ?? [])
    .filter((t) => t && typeof t.text === 'string' && t.text.trim())
    .slice(-10)
    .map((t) => `${t.role === 'model' ? 'Assistant' : 'User'}: ${t.text.slice(0, 3000)}`)
    .join('\n');

  const prompt = [
    `Answer the user's question strictly using the attached file "${session.fileName}".`,
    'If the answer is not present in the document, clearly state that it is not specified in the file.',
    priorTurns ? `\nPrevious Q&A:\n${priorTurns}\n` : '',
    `Question: ${params.question}`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [session.part, { text: prompt }],
    },
    config: {
      systemInstruction:
        'You are a grounded document Q&A analyst for webmailclient.ai. Cite exact figures, headings, or sections from the uploaded document whenever possible.',
    },
  });

  return {
    answer: (response.text ?? '').trim() || 'No answer could be generated from this document.',
    modelUsed: model,
    fileName: session.fileName,
  };
}

export async function connectLiveTranslatorSession(params: {
  targetLanguageCode: string;
  echoTargetLanguage?: boolean;
  callbacks: LiveCallbacks;
}) {
  const ai = getGeminiClient();
  // Strictly follow gemini-3.5-live-translate-preview rules:
  // - responseModalities: [Modality.AUDIO]
  // - inputAudioTranscription & outputAudioTranscription enabled
  // - translationConfig with targetLanguageCode & echoTargetLanguage
  // - NO systemInstruction and NO tools
  return ai.live.connect({
    model: 'gemini-3.5-live-translate-preview',
    config: {
      responseModalities: [Modality.AUDIO],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      translationConfig: {
        targetLanguageCode: params.targetLanguageCode,
        echoTargetLanguage: Boolean(params.echoTargetLanguage),
      },
    },
    callbacks: params.callbacks,
  });
}
