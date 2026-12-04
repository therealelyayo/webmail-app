import { useEffect, useState } from 'react';
import { Lock, Send, Unlock, X } from 'lucide-react';
import type { ConnectedMailbox, CustomDomainConfig } from '../types/workspace';

export interface ComposeInitialDraft {
  mode?: 'new' | 'reply' | 'forward' | 'draft';
  recipientEmail?: string;
  subject?: string;
  body?: string;
  grantId?: string;
}

interface ComposeModalProps {
  open: boolean;
  onClose: () => void;
  domains: CustomDomainConfig[];
  connectedMailboxes: ConnectedMailbox[];
  activeMailboxGrantId: string | null;
  defaultSignature?: string;
  initialDraft?: ComposeInitialDraft | null;
  isOffline: boolean;
  onSend: (input: {
    recipientEmail: string;
    subject: string;
    body: string;
    isEncrypted: boolean;
    passphrase?: string;
    senderDomain?: string;
    grantId?: string;
    folder?: 'sent' | 'drafts';
  }) => Promise<unknown>;
}

export function ComposeModal({
  open,
  onClose,
  domains,
  connectedMailboxes,
  activeMailboxGrantId,
  defaultSignature = '',
  initialDraft = null,
  isOffline,
  onSend,
}: ComposeModalProps) {
  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [senderSelection, setSenderSelection] = useState(
    activeMailboxGrantId ? `nylas:${activeMailboxGrantId}` : `domain:${domains[0]?.domain || 'webmailclient.ai'}`
  );
  const [isEncrypted, setIsEncrypted] = useState(true);
  const [passphrase, setPassphrase] = useState('webmailclient-team-vault-2026');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const sig = defaultSignature.trim();
    const baseBody = initialDraft?.body ?? '';
    const nextBody =
      sig && initialDraft?.mode !== 'draft' && !baseBody.includes(sig)
        ? baseBody
          ? `${baseBody}\n\n--\n${sig}`
          : `\n\n--\n${sig}`
        : baseBody;

    setRecipientEmail(initialDraft?.recipientEmail ?? '');
    setSubject(initialDraft?.subject ?? '');
    setBody(nextBody);

    const targetGrant = initialDraft?.grantId || activeMailboxGrantId;
    if (targetGrant && connectedMailboxes.some((m) => m.grantId === targetGrant)) {
      setSenderSelection(`nylas:${targetGrant}`);
    } else if (connectedMailboxes[0]) {
      setSenderSelection(`nylas:${connectedMailboxes[0].grantId}`);
    } else {
      setSenderSelection(`domain:${domains[0]?.domain || 'webmailclient.ai'}`);
    }
  }, [open, initialDraft, defaultSignature, activeMailboxGrantId, connectedMailboxes, domains]);

  if (!open) return null;

  const dialogTitle =
    initialDraft?.mode === 'forward'
      ? 'Forward Message'
      : initialDraft?.mode === 'reply'
      ? 'Reply'
      : initialDraft?.mode === 'draft'
      ? 'Edit Draft'
      : 'New Message';

  const submitForm = async (folder: 'sent' | 'drafts') => {
    setError(null);
    if (!recipientEmail.trim() || !recipientEmail.includes('@')) {
      setError('Enter a valid recipient email address.');
      return;
    }
    if (!subject.trim()) {
      setError('Subject line is required.');
      return;
    }
    if (!body.trim()) {
      setError('Message body cannot be empty.');
      return;
    }

    setSubmitting(true);
    try {
      const isNylasSender = senderSelection.startsWith('nylas:');
      const grantId = isNylasSender ? senderSelection.slice('nylas:'.length) : undefined;
      const senderDomain = isNylasSender
        ? undefined
        : senderSelection.replace(/^domain:/, '');

      await onSend({
        recipientEmail: recipientEmail.trim(),
        subject: subject.trim(),
        body,
        isEncrypted,
        passphrase,
        senderDomain,
        grantId,
        folder,
      });
      setRecipientEmail('');
      setSubject('');
      setBody('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seal and send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="compose-dialog-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white"
            >
              {dialogTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEncrypted
                ? 'AES-256-GCM end-to-end encryption enabled before transmission'
                : 'Standard TLS transport without payload sealing'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close compose dialog"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm('sent');
          }}
          className="p-5 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              From Mailbox / Domain
              <select
                value={senderSelection}
                onChange={(e) => setSenderSelection(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {connectedMailboxes.map((mb) => (
                  <option key={mb.grantId} value={`nylas:${mb.grantId}`}>
                    {mb.email} (Nylas · {mb.provider})
                  </option>
                ))}
                {domains.map((d) => (
                  <option key={d.id} value={`domain:${d.domain}`}>
                    @{d.domain} ({d.e2eePolicy === 'enforce' ? 'E2EE enforced' : 'Standard'})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Recipient Email
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="elena@webmailclient.ai"
                className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </label>
          </div>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Subject
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Q1 Security Sign-Off"
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Message Body
            <textarea
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your confidential message..."
              className="mt-1 w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
            />
          </label>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => setIsEncrypted((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  isEncrypted
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isEncrypted ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {isEncrypted ? 'AES-256-GCM Active' : 'Encryption Off'}
              </button>

              {isEncrypted && (
                <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Vault Key
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    aria-label="Encryption vault passphrase"
                    className="w-36 px-2 py-1 text-xs font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitForm('drafts')}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Save Draft
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Encrypting...' : isOffline ? 'Queue Offline' : 'Send Encrypted'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
