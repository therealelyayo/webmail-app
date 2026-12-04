import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Cloud,
  Copy,
  History,
  LogIn,
  Plus,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  CHAT_MODEL_PROFILES,
  CHAT_ROLE_PRESETS,
  type AiChatSessionRecord,
  type AiChatTurn,
  type ChatRolePresetId,
  type ChatSpeedMode,
} from '../lib/aiCatalog';
import type { EmailMessage } from '../types/workspace';

interface AiAssistantViewProps {
  jwtToken: string;
  onRefreshJwt: () => Promise<string>;
  isOffline: boolean;
  isSignedIn: boolean;
  onSignIn: () => void;
  sessions: AiChatSessionRecord[];
  onSaveSession: (input: {
    id: string;
    title: string;
    rolePreset: ChatRolePresetId;
    speedMode: ChatSpeedMode;
    model: string;
    transcript: Array<{ role: 'user' | 'model'; text: string; timestamp: string }>;
  }) => Promise<void>;
  onDeleteSession: (chatId: string) => Promise<void>;
  recentMessages: EmailMessage[];
}

function makeChatId(): string {
  return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function AiAssistantView({
  jwtToken,
  onRefreshJwt,
  isOffline,
  isSignedIn,
  onSignIn,
  sessions,
  onSaveSession,
  onDeleteSession,
  recentMessages,
}: AiAssistantViewProps) {
  const [activeChatId, setActiveChatId] = useState<string>(() => makeChatId());
  const [rolePreset, setRolePreset] = useState<ChatRolePresetId>('mail-copilot');
  const [speedMode, setSpeedMode] = useState<ChatSpeedMode>('general');
  const [showSystemEditor, setShowSystemEditor] = useState(false);
  const [customInstruction, setCustomInstruction] = useState('');
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);

  const [turns, setTurns] = useState<AiChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const activeRole = CHAT_ROLE_PRESETS[rolePreset];
  const activeProfile = CHAT_MODEL_PROFILES[speedMode];

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const inboxContextPrompt = useMemo(() => {
    const top = recentMessages.slice(0, 4);
    if (top.length === 0) return '';
    return (
      'Summarize action items from my latest inbox threads:\n' +
      top
        .map(
          (m, idx) =>
            `${idx + 1}. From ${m.senderName} <${m.senderEmail}> — Subject: "${m.subject}" (${m.preview.slice(0, 120)})`
        )
        .join('\n')
    );
  }, [recentMessages]);

  const startNewChat = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveChatId(makeChatId());
    setTurns([]);
    setErrorMsg(null);
    setShowHistoryMobile(false);
  };

  const loadSession = (session: AiChatSessionRecord) => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveChatId(session.id);
    setRolePreset(session.rolePreset);
    setSpeedMode(session.speedMode);
    setTurns(
      session.transcript.map((item, idx) => ({
        id: `${session.id}_${idx}`,
        role: item.role,
        text: item.text,
        timestamp: item.timestamp,
        modelUsed: item.role === 'model' ? session.model : undefined,
      }))
    );
    setErrorMsg(null);
    setShowHistoryMobile(false);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTurnId(id);
      window.setTimeout(() => setCopiedTurnId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const sendMessage = async (promptOverride?: string) => {
    const trimmed = (promptOverride ?? input).trim();
    if (!trimmed || streaming) return;

    if (isOffline) {
      setErrorMsg('Disable offline mode to chat with Gemini.');
      return;
    }

    const token = jwtToken || (await onRefreshJwt());
    if (!token) {
      setErrorMsg('Workspace session token is unavailable. Unlock the portal and try again.');
      return;
    }

    setErrorMsg(null);
    setInput('');

    const nowIso = new Date().toISOString();
    const userTurn: AiChatTurn = {
      id: `turn_u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: nowIso,
    };
    const modelTurnId = `turn_m_${Date.now() + 1}`;
    const placeholderModelTurn: AiChatTurn = {
      id: modelTurnId,
      role: 'model',
      text: '',
      timestamp: nowIso,
      modelUsed: activeProfile.model,
    };

    const historyForServer = turns.map((t) => ({ role: t.role, text: t.text }));
    const nextTurns = [...turns, userTurn, placeholderModelTurn];
    setTurns(nextTurns);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let assembledText = '';
    let resolvedModel: string = activeProfile.model;

    try {
      const res = await fetch('/api/v1/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: trimmed,
          history: historyForServer,
          speedMode,
          rolePreset,
          customSystemInstruction: customInstruction.trim() || undefined,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { detail?: string; title?: string };
        throw new Error(errJson.detail || errJson.title || `Request failed (${res.status})`);
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;
          try {
            const parsed = JSON.parse(payloadStr) as {
              chunk?: string;
              done?: boolean;
              model?: string;
              meta?: { model?: string };
              error?: string;
            };
            if (parsed.meta?.model) {
              resolvedModel = parsed.meta.model;
            }
            if (parsed.error) {
              throw new Error(parsed.error);
            }
            if (typeof parsed.chunk === 'string') {
              assembledText += parsed.chunk;
              const currentText = assembledText;
              const currentModel = resolvedModel;
              setTurns((prev) =>
                prev.map((t) =>
                  t.id === modelTurnId ? { ...t, text: currentText, modelUsed: currentModel } : t
                )
              );
            }
            if (parsed.done && parsed.model) {
              resolvedModel = parsed.model;
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      const finalText = assembledText.trim() || 'No text returned by Gemini.';
      const completedTurns: AiChatTurn[] = [
        ...turns,
        userTurn,
        {
          id: modelTurnId,
          role: 'model',
          text: finalText,
          timestamp: new Date().toISOString(),
          modelUsed: resolvedModel,
        },
      ];
      setTurns(completedTurns);

      const firstUserText = completedTurns.find((t) => t.role === 'user')?.text || trimmed;
      await onSaveSession({
        id: activeChatId,
        title: firstUserText.slice(0, 68),
        rolePreset,
        speedMode,
        model: resolvedModel,
        transcript: completedTurns.map((t) => ({
          role: t.role,
          text: t.text,
          timestamp: t.timestamp,
        })),
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === modelTurnId && !t.text ? { ...t, text: '(Response stopped)' } : t
          )
        );
      } else {
        const message = err instanceof Error ? err.message : 'Unable to reach Gemini chat API.';
        setErrorMsg(message);
        setTurns((prev) => prev.filter((t) => t.id !== modelTurnId));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-white dark:bg-[#0B0F17]">
      {/* Saved Conversation History Sidebar */}
      <aside
        className={`${
          showHistoryMobile ? 'fixed inset-y-0 left-0 z-40 flex shadow-xl' : 'hidden'
        } xl:flex w-64 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521]`}
      >
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={startNewChat}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            New Conversation
          </button>
          {showHistoryMobile && (
            <button
              type="button"
              onClick={() => setShowHistoryMobile(false)}
              className="xl:hidden px-2 py-1.5 text-xs text-slate-600 dark:text-slate-300"
            >
              Close
            </button>
          )}
        </div>

        <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5" />
            {isSignedIn ? 'Firestore Cloud Sync' : 'Local Session Only'}
          </span>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <LogIn className="w-3 h-3" />
              Sign in
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Conversations appear here once you send a message.
              {!isSignedIn && ' Sign in with Google to persist threads in Firestore.'}
            </p>
          ) : (
            sessions.map((s) => {
              const selected = s.id === activeChatId;
              return (
                <div
                  key={s.id}
                  className={`group flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                    selected
                      ? 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadSession(s)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="font-medium truncate">{s.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {CHAT_ROLE_PRESETS[s.rolePreset]?.label ?? 'Assistant'} · {s.messagesCount} msgs
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteSession(s.id)}
                    aria-label={`Delete conversation ${s.title}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Multi-Turn Chat Surface */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Configuration Bar */}
        <header className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-[#F7F8FA]/80 dark:bg-[#0F1521]/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setShowHistoryMobile(true)}
              aria-label="Open saved chat history"
              className="xl:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            >
              <History className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                Gemini Workspace Assistant
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {activeRole.shortDescription}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="gemini-role-select">
              Chatbot Role
            </label>
            <select
              id="gemini-role-select"
              value={rolePreset}
              onChange={(e) => setRolePreset(e.target.value as ChatRolePresetId)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            >
              {Object.values(CHAT_ROLE_PRESETS).map((preset) => (
                <option key={preset.id} value={preset.id}>
                  Role: {preset.label}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="gemini-model-select">
              Model Speed &amp; Reasoning
            </label>
            <select
              id="gemini-model-select"
              value={speedMode}
              onChange={(e) => setSpeedMode(e.target.value as ChatSpeedMode)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
            >
              {Object.values(CHAT_MODEL_PROFILES).map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.shortLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowSystemEditor((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                showSystemEditor
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              System Prompt
            </button>
          </div>
        </header>

        {/* Optional Collapsible System Instruction Editor */}
        {showSystemEditor && (
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1521] space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="gemini-system-instruction"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                System Instruction ({activeRole.label})
              </label>
              {customInstruction.trim() && (
                <button
                  type="button"
                  onClick={() => setCustomInstruction('')}
                  className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Reset to role default
                </button>
              )}
            </div>
            <textarea
              id="gemini-system-instruction"
              rows={2}
              value={customInstruction || activeRole.systemInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>
        )}

        {/* Scrollable Message Thread */}
        <div className="flex-1 overflow-y-auto px-5 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {turns.length === 0 ? (
              <div className="py-10 space-y-6">
                <div className="space-y-2">
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {activeProfile.label}
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white tracking-tight">
                    How can {activeRole.label} help today?
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    {activeProfile.description} Conversation history stays active across turns
                    {isSignedIn
                      ? ' and saves automatically to your Firebase account.'
                      : ' — sign in with Google to save threads to Firestore.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  {activeRole.suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] hover:border-blue-600/50 dark:hover:border-blue-500/50 text-sm text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                  {inboxContextPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendMessage(inboxContextPrompt)}
                      className="text-left p-3.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 hover:border-blue-600 text-sm text-blue-900 dark:text-blue-200 transition-colors"
                    >
                      Summarize action items from my {Math.min(4, recentMessages.length)} latest
                      inbox threads
                    </button>
                  )}
                </div>
              </div>
            ) : (
              turns.map((turn) => {
                const isUser = turn.role === 'user';
                return (
                  <div
                    key={turn.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                        isUser
                          ? 'bg-blue-700 text-white'
                          : 'bg-[#F7F8FA] dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words">
                        {turn.text || (streaming ? 'Thinking...' : '')}
                      </div>
                      {!isUser && turn.text && (
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{turn.modelUsed || activeProfile.model}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(turn.id, turn.text)}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            {copiedTurnId === turn.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {isUser && (
                      <div className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                        <UserIcon className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            <div ref={threadEndRef} />
          </div>
        </div>

        {/* Bottom Prompt Composer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="max-w-3xl mx-auto flex items-end gap-2.5"
          >
            <textarea
              aria-label="Message Gemini assistant"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={`Message ${activeRole.label}... (Enter to send, Shift+Enter for new line)`}
              className="flex-1 min-w-0 resize-none px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0F1521] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl bg-slate-900 dark:bg-slate-700 text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-xl bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
