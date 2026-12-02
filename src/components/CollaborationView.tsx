import { useState } from 'react';
import { FileEdit, Hash, Lock, Send, Users } from 'lucide-react';
import type { ChatMessage, PresenceUser, SharedDocument } from '../types/workspace';
import { Avatar } from './Avatar';

interface CollaborationViewProps {
  wsConnected: boolean;
  isOffline: boolean;
  chatMessages: ChatMessage[];
  sharedDocs: SharedDocument[];
  presence: PresenceUser[];
  onSendChat: (room: string, text: string, encrypted?: boolean) => void;
  onUpdateDocument: (docId: string, content: string) => void;
}

const ROOMS = [
  { id: 'security-ops', label: 'security-ops' },
  { id: 'product-sync', label: 'product-sync' },
  { id: 'incident-desk', label: 'incident-desk' },
];

export function CollaborationView({
  wsConnected,
  isOffline,
  chatMessages,
  sharedDocs,
  presence,
  onSendChat,
  onUpdateDocument,
}: CollaborationViewProps) {
  const [activeRoom, setActiveRoom] = useState('security-ops');
  const [draftChat, setDraftChat] = useState('');
  const activeDoc = sharedDocs[0];

  const roomMessages = chatMessages.filter((m) => m.room === activeRoom);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftChat.trim()) return;
    onSendChat(activeRoom, draftChat, true);
    setDraftChat('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#0B0F17]">
      {/* Header Bar */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white tracking-tight">
            Real-Time Team Collaboration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Synchronous encrypted channels and live shared brief editing over WebSockets across time zones.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 font-mono">
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            {Math.max(presence.length, 1)} connected
          </span>
          <span aria-hidden="true">·</span>
          <span
            className={
              isOffline
                ? 'text-amber-700 dark:text-amber-400'
                : wsConnected
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }
          >
            {isOffline ? 'Offline Cache' : wsConnected ? 'WebSocket Connected' : 'Reconnecting'}
          </span>
        </div>
      </div>

      {/* Split Collaboration Grid */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-hidden divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Live Encrypted Chat */}
        <section className="flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0F1521] shrink-0">
            <div className="flex items-center gap-1 overflow-x-auto">
              {ROOMS.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoom(room.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeRoom === room.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Hash className="w-3 h-3" />
                  {room.label}
                </button>
              ))}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 shrink-0">
              <Lock className="w-3 h-3" />
              E2EE
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {roomMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No messages in #{activeRoom} yet. Start a real-time encrypted thread below.
              </p>
            ) : (
              roomMessages.map((msg) => (
                <div key={msg.id} className="flex items-start gap-3">
                  <Avatar src={msg.senderAvatar} name={msg.senderName} size="sm" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {msg.senderName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {msg.text}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1521] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              aria-label={`Message #${activeRoom}`}
              value={draftChat}
              onChange={(e) => setDraftChat(e.target.value)}
              placeholder={`Message #${activeRoom} (encrypted)...`}
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
            <button
              type="submit"
              disabled={!draftChat.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* Shared Live Collaborative Editor */}
        <section className="flex flex-col min-h-0 overflow-hidden">
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-[#0F1521] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FileEdit className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2 className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {activeDoc?.title || 'Shared Brief'}
              </h2>
            </div>
            {activeDoc && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                Rev v{activeDoc.version} · {activeDoc.updatedBy}
              </span>
            )}
          </div>

          <div className="flex-1 p-5 flex flex-col min-h-0">
            <label htmlFor="shared-doc-editor" className="sr-only">
              Shared collaborative document editor
            </label>
            <textarea
              id="shared-doc-editor"
              value={activeDoc?.content || ''}
              onChange={(e) => {
                if (activeDoc) onUpdateDocument(activeDoc.id, e.target.value);
              }}
              className="flex-1 w-full p-4 text-sm font-mono leading-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#111827] text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-none"
            />
            <div className="pt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Server-authoritative WebSocket broadcast (last-write-wins)</span>
              <span className="font-mono tabular-nums">
                {activeDoc ? new Date(activeDoc.updatedAt).toLocaleTimeString() : ''}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
