import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  Mail,
  Send,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  chunkBccBatches,
  createRecipientFromEmail,
  parseAddressList,
  parseMailMergeRecipients,
  renderMergeTemplate,
} from '../lib/mailMerge';
import type { ConnectedMailbox, CustomDomainConfig } from '../types/workspace';

export interface ComposeInitialDraft {
  mode?: 'new' | 'reply' | 'forward' | 'draft' | 'mail-merge-bcc';
  recipientEmail?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  body?: string;
  grantId?: string;
}

export interface ComposeContactOption {
  name: string;
  email: string;
}

interface ComposeModalProps {
  open: boolean;
  onClose: () => void;
  domains: CustomDomainConfig[];
  connectedMailboxes: ConnectedMailbox[];
  activeMailboxGrantId: string | null;
  currentUserEmail?: string;
  currentUserName?: string;
  defaultSignature?: string;
  recentContacts?: ComposeContactOption[];
  initialDraft?: ComposeInitialDraft | null;
  isOffline: boolean;
  onNotify?: (message: string) => void;
  onSend: (input: {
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
  }) => Promise<unknown>;
}

export function ComposeModal({
  open,
  onClose,
  domains,
  connectedMailboxes,
  activeMailboxGrantId,
  currentUserEmail = 'you@mail.com',
  currentUserName = '',
  defaultSignature = '',
  recentContacts = [],
  initialDraft = null,
  isOffline,
  onNotify,
  onSend,
}: ComposeModalProps) {
  const [composeTab, setComposeTab] = useState<'single' | 'merge-bcc'>('single');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [showCcBcc, setShowCcBcc] = useState(false);
  const [ccInput, setCcInput] = useState('');
  const [bccInput, setBccInput] = useState('');

  // Editable sender display name & email alias for the selected mailbox/domain choice
  const [senderNameInput, setSenderNameInput] = useState('');
  const [senderAliasInput, setSenderAliasInput] = useState('');

  // Mail Merge (BCC) states
  const [mergePrimaryTo, setMergePrimaryTo] = useState('');
  const [mergeRawRecipients, setMergeRawRecipients] = useState('');
  const [mergeDeliveryMode, setMergeDeliveryMode] = useState<'bcc-batch' | 'personalized-bcc'>('bcc-batch');
  const [previewIdx, setPreviewIdx] = useState(0);
  const [showMergePreview, setShowMergePreview] = useState(false);
  const [mergeProgress, setMergeProgress] = useState<{ sent: number; total: number } | null>(null);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [senderSelection, setSenderSelection] = useState(
    activeMailboxGrantId ? `nylas:${activeMailboxGrantId}` : `domain:${domains[0]?.domain || 'webmailclient.ai'}`
  );
  const [isEncrypted, setIsEncrypted] = useState(true);
  const [passphrase, setPassphrase] = useState('webmailclient-team-vault-2026');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const lastDraftRef = useRef<ComposeInitialDraft | null>(null);

  const getDefaultIdentityForSelection = (selection: string) => {
    if (selection.startsWith('nylas:')) {
      const gid = selection.slice('nylas:'.length);
      const mb = connectedMailboxes.find((m) => m.grantId === gid);
      return {
        email: mb?.email || currentUserEmail,
        name: mb?.name || currentUserName,
      };
    }
    const dom = selection.replace(/^domain:/, '') || 'webmailclient.ai';
    const local = (currentUserEmail.split('@')[0] || 'you').trim();
    return {
      email: `${local}@${dom}`,
      name: currentUserName,
    };
  };

  const resolvedSenderEmail = useMemo(() => {
    if (senderSelection.startsWith('nylas:')) {
      const gid = senderSelection.slice('nylas:'.length);
      return connectedMailboxes.find((m) => m.grantId === gid)?.email || currentUserEmail;
    }
    const dom = senderSelection.replace(/^domain:/, '') || 'webmailclient.ai';
    const local = (currentUserEmail.split('@')[0] || 'team').trim();
    return `${local}@${dom}`;
  }, [senderSelection, connectedMailboxes, currentUserEmail]);

  const parsedMerge = useMemo(
    () => parseMailMergeRecipients(mergeRawRecipients),
    [mergeRawRecipients]
  );

  const hasMergeTags = useMemo(
    () => /\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(`${subject} ${body}`),
    [subject, body]
  );

  const clampedPreviewIdx =
    parsedMerge.recipients.length > 0
      ? Math.min(previewIdx, parsedMerge.recipients.length - 1)
      : 0;

  const previewRecipient = parsedMerge.recipients[clampedPreviewIdx] ?? null;

  const singlePreviewRecipient = useMemo(() => {
    const trimmed = recipientEmail.trim();
    if (!trimmed.includes('@')) return null;
    return createRecipientFromEmail(trimmed);
  }, [recipientEmail]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    const justOpened = !wasOpenRef.current;
    const draftChanged = lastDraftRef.current !== initialDraft;
    if (!justOpened && !draftChanged) return;

    wasOpenRef.current = true;
    lastDraftRef.current = initialDraft;
    setError(null);
    setMergeProgress(null);
    const sig = defaultSignature.trim();
    const baseBody = initialDraft?.body ?? '';
    const nextBody =
      sig && initialDraft?.mode !== 'draft' && !baseBody.includes(sig)
        ? baseBody
          ? `${baseBody}\n\n--\n${sig}`
          : `\n\n--\n${sig}`
        : baseBody;

    setComposeTab(initialDraft?.mode === 'mail-merge-bcc' ? 'merge-bcc' : 'single');
    setRecipientEmail(initialDraft?.recipientEmail ?? '');
    setCcInput(initialDraft?.cc ?? '');
    setBccInput(initialDraft?.bcc ?? '');
    setShowCcBcc(Boolean(initialDraft?.cc || initialDraft?.bcc));
    setSubject(initialDraft?.subject ?? '');
    setBody(nextBody);
    setPreviewIdx(0);
    setShowMergePreview(false);

    const targetGrant = initialDraft?.grantId || activeMailboxGrantId;
    let nextSelection = `domain:${domains[0]?.domain || 'webmailclient.ai'}`;
    if (targetGrant && connectedMailboxes.some((m) => m.grantId === targetGrant)) {
      nextSelection = `nylas:${targetGrant}`;
    } else if (connectedMailboxes[0]) {
      nextSelection = `nylas:${connectedMailboxes[0].grantId}`;
    }
    setSenderSelection(nextSelection);
    const identity = getDefaultIdentityForSelection(nextSelection);
    setSenderNameInput(identity.name);
    setSenderAliasInput(identity.email);
    setMergePrimaryTo(identity.email);
  }, [open, initialDraft, defaultSignature, activeMailboxGrantId, connectedMailboxes, domains, currentUserEmail, currentUserName]);

  if (!open) return null;

  const dialogTitle =
    composeTab === 'merge-bcc'
      ? 'Mail Merge (BCC)'
      : initialDraft?.mode === 'forward'
      ? 'Forward Message'
      : initialDraft?.mode === 'reply'
      ? 'Reply'
      : initialDraft?.mode === 'draft'
      ? 'Edit Draft'
      : 'New Message';

  const insertMergeTag = (tag: string) => {
    const token = `{{${tag}}}`;
    setBody((prev) => (prev ? `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${token}` : token));
    if (composeTab === 'merge-bcc' && mergeDeliveryMode === 'bcc-batch') {
      setMergeDeliveryMode('personalized-bcc');
    }
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text.trim()) {
        setMergeRawRecipients((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadMailboxContacts = () => {
    if (recentContacts.length === 0) return;
    const lines = recentContacts
      .slice(0, 15)
      .map((c) => (c.name ? `${c.name} <${c.email}>` : c.email))
      .join('\n');
    setMergeRawRecipients((prev) => (prev.trim() ? `${prev.trim()}\n${lines}` : lines));
  };

  const submitForm = async (folder: 'sent' | 'drafts') => {
    setError(null);
    if (!subject.trim()) {
      setError('Subject line is required.');
      return;
    }
    if (!body.trim()) {
      setError('Message body cannot be empty.');
      return;
    }

    const isNylasSender = senderSelection.startsWith('nylas:');
    const grantId = isNylasSender ? senderSelection.slice('nylas:'.length) : undefined;
    const senderDomain = isNylasSender ? undefined : senderSelection.replace(/^domain:/, '');
    const editedAlias = senderAliasInput.trim();
    if (editedAlias && !editedAlias.includes('@')) {
      setError('Enter a valid From Email / Alias (e.g. you@mail.com).');
      return;
    }
    const effectiveSenderEmail = editedAlias || resolvedSenderEmail;
    const effectiveSenderName = senderNameInput.trim() || undefined;

    if (composeTab === 'merge-bcc') {
      if (parsedMerge.recipients.length === 0) {
        setError('Add at least one valid recipient email for Mail Merge (BCC).');
        return;
      }
      const primaryTo = (mergePrimaryTo.trim() || effectiveSenderEmail).trim();
      if (!primaryTo.includes('@')) {
        setError('Enter a valid Primary To email (e.g. you@mail.com).');
        return;
      }

      setSubmitting(true);
      try {
        if (folder === 'drafts') {
          await onSend({
            recipientEmail: primaryTo,
            bccRecipients: parsedMerge.recipients.map((r) => r.email),
            isMailMergeBcc: true,
            subject: subject.trim(),
            body,
            isEncrypted,
            passphrase,
            senderName: effectiveSenderName,
            senderEmail: effectiveSenderEmail,
            senderDomain,
            grantId,
            folder: 'drafts',
          });
          onClose();
          return;
        }

        if (mergeDeliveryMode === 'personalized-bcc') {
          const total = parsedMerge.recipients.length;
          setMergeProgress({ sent: 0, total });
          for (let i = 0; i < total; i += 1) {
            const rec = parsedMerge.recipients[i];
            const renderedSubject = renderMergeTemplate(subject.trim(), rec);
            const renderedBody = renderMergeTemplate(body, rec);
            await onSend({
              recipientEmail: primaryTo,
              bccRecipients: [rec.email],
              isMailMergeBcc: true,
              subject: renderedSubject,
              body: renderedBody,
              isEncrypted,
              passphrase,
              senderName: effectiveSenderName,
              senderEmail: effectiveSenderEmail,
              senderDomain,
              grantId,
              folder: 'sent',
              silentToast: true,
            });
            setMergeProgress({ sent: i + 1, total });
          }
          onNotify?.(
            `Sent ${total} personalized Mail Merge ${total === 1 ? 'message' : 'messages'} via BCC.`
          );
        } else {
          // Single BCC Batch (chunked safely at 50 recipients per send)
          const batches = chunkBccBatches(parsedMerge.recipients, 50);
          setMergeProgress({ sent: 0, total: batches.length });
          for (let i = 0; i < batches.length; i += 1) {
            const batch = batches[i];
            await onSend({
              recipientEmail: primaryTo,
              bccRecipients: batch.map((r) => r.email),
              isMailMergeBcc: true,
              subject: subject.trim(),
              body,
              isEncrypted,
              passphrase,
              senderName: effectiveSenderName,
              senderEmail: effectiveSenderEmail,
              senderDomain,
              grantId,
              folder: 'sent',
              silentToast: batches.length > 1,
            });
            setMergeProgress({ sent: i + 1, total: batches.length });
          }
          if (batches.length > 1) {
            onNotify?.(
              `Mail merge sent via BCC to ${parsedMerge.recipients.length} recipients across ${batches.length} batches.`
            );
          }
        }

        setMergeRawRecipients('');
        setSubject('');
        setBody('');
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to send Mail Merge (BCC).');
      } finally {
        setSubmitting(false);
        setMergeProgress(null);
      }
      return;
    }

    // Standard Single Email flow (with optional CC / BCC)
    if (!recipientEmail.trim() || !recipientEmail.includes('@')) {
      setError('Enter a valid recipient email address.');
      return;
    }

    setSubmitting(true);
    try {
      const ccRecipients = parseAddressList(ccInput);
      const bccRecipients = parseAddressList(bccInput);
      const cleanRecipient = recipientEmail.trim();
      const singleRec =
        folder === 'sent' && hasMergeTags ? createRecipientFromEmail(cleanRecipient) : null;
      const finalSubject = singleRec
        ? renderMergeTemplate(subject.trim(), singleRec)
        : subject.trim();
      const finalBody = singleRec ? renderMergeTemplate(body, singleRec) : body;

      await onSend({
        recipientEmail: cleanRecipient,
        ccRecipients: ccRecipients.length > 0 ? ccRecipients : undefined,
        bccRecipients: bccRecipients.length > 0 ? bccRecipients : undefined,
        subject: finalSubject,
        body: finalBody,
        isEncrypted,
        passphrase,
        senderName: effectiveSenderName,
        senderEmail: effectiveSenderEmail,
        senderDomain,
        grantId,
        folder,
      });
      setRecipientEmail('');
      setCcInput('');
      setBccInput('');
      setSubject('');
      setBody('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to seal and send message.');
    } finally {
      setSubmitting(false);
    }
  };

  const singlePlaceholderTags = ['you', 'domain_name', 'mail', 'domain', 'email'];
  const mergeTags = [
    'you',
    'domain_name',
    'mail',
    'domain',
    'email',
    'first_name',
    'name',
    'company',
    ...parsedMerge.customHeaders.slice(0, 4),
  ];
  const tagTooltips: Record<string, string> = {
    you: 'Username before @ (e.g. "you" from you@mail.com, "any" from any@shell.com)',
    domain_name: 'Domain name without TLD (e.g. "mail" from any@mail.com, "shell" from any@shell.com)',
    mail: 'Alias for {{domain_name}} ("mail" from any@mail.com, "shell" from any@shell.com)',
    domain: 'Full domain after @ (e.g. "mail.com", "shell.com")',
    email: 'Full recipient email (e.g. "any@shell.com")',
    first_name: 'Recipient first name',
    name: 'Recipient full name',
    company: 'Recipient company',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-lg">
        {/* Modal Header + Mode Switcher */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0 flex-wrap">
          <div>
            <h2
              id="compose-dialog-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-white"
            >
              {dialogTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {composeTab === 'merge-bcc'
                ? 'Recipients stay hidden in BCC — supports CSV lists and {{variable}} personalization'
                : isEncrypted
                ? 'AES-256-GCM end-to-end encryption enabled before transmission'
                : 'Standard TLS transport without payload sealing'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="tablist"
              aria-label="Compose mode"
              className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={composeTab === 'single'}
                onClick={() => setComposeTab('single')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  composeTab === 'single'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                Single Email
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={composeTab === 'merge-bcc'}
                onClick={() => setComposeTab('merge-bcc')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  composeTab === 'merge-bcc'
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Mail Merge (BCC)
              </button>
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
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm('sent');
          }}
          className="p-5 space-y-4 overflow-y-auto flex-1"
        >
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg"
            >
              {error}
            </div>
          )}

          {/* Sender + Primary Recipient Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              From Mailbox / Domain
              <select
                value={senderSelection}
                onChange={(e) => {
                  const val = e.target.value;
                  setSenderSelection(val);
                  const nextIdentity = getDefaultIdentityForSelection(val);
                  setSenderNameInput(nextIdentity.name);
                  setSenderAliasInput(nextIdentity.email);
                  setMergePrimaryTo(nextIdentity.email);
                }}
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

            {composeTab === 'single' ? (
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="compose-recipient-email"
                    className="text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Recipient Email
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCcBcc((v) => !v)}
                    className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    {showCcBcc ? 'Hide CC / BCC' : '+ CC / BCC'}
                  </button>
                </div>
                <input
                  id="compose-recipient-email"
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="you@mail.com"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </div>
            ) : (
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Primary To Header (Visible)
                <input
                  type="email"
                  value={mergePrimaryTo}
                  onChange={(e) => setMergePrimaryTo(e.target.value)}
                  placeholder="you@mail.com"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </label>
            )}
          </div>

          {/* Editable Sender Name & From Email / Alias */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Sender Name
              <input
                type="text"
                value={senderNameInput}
                onChange={(e) => setSenderNameInput(e.target.value)}
                placeholder="you"
                className="mt-1 w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </label>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="compose-sender-alias"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  From Email / Alias
                </label>
                {(() => {
                  const def = getDefaultIdentityForSelection(senderSelection);
                  const isEdited =
                    senderAliasInput.trim() !== def.email || senderNameInput.trim() !== def.name;
                  return isEdited ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSenderNameInput(def.name);
                        setSenderAliasInput(def.email);
                      }}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Reset to default
                    </button>
                  ) : null;
                })()}
              </div>
              <input
                id="compose-sender-alias"
                type="email"
                value={senderAliasInput}
                onChange={(e) => setSenderAliasInput(e.target.value)}
                placeholder="you@mail.com"
                className="mt-1 w-full px-3 py-1.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
          </div>

          {/* Optional CC / BCC Fields in Single Mode */}
          {composeTab === 'single' && showCcBcc && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                CC (comma-separated)
                <input
                  type="text"
                  value={ccInput}
                  onChange={(e) => setCcInput(e.target.value)}
                  placeholder="you@mail.com"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                BCC (hidden, comma-separated)
                <input
                  type="text"
                  value={bccInput}
                  onChange={(e) => setBccInput(e.target.value)}
                  placeholder="you@mail.com"
                  className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                />
              </label>
            </div>
          )}

          {/* Mail Merge (BCC) Recipients & Delivery Controls */}
          {composeTab === 'merge-bcc' && (
            <div className="p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <label
                    htmlFor="mail-merge-bcc-list"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    BCC Recipient List (CSV, Name &lt;email&gt;, or one email per line)
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    All recipients are sent via hidden BCC so addresses are never exposed to each other.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    ref={csvFileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    onChange={handleImportCsv}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => csvFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-md whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    Import CSV
                  </button>
                  {recentContacts.length > 0 && (
                    <button
                      type="button"
                      onClick={handleLoadMailboxContacts}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 rounded-md whitespace-nowrap"
                    >
                      <UserPlus className="w-3 h-3" />
                      Load Contacts ({Math.min(15, recentContacts.length)})
                    </button>
                  )}
                </div>
              </div>

              <textarea
                id="mail-merge-bcc-list"
                rows={4}
                value={mergeRawRecipients}
                onChange={(e) => setMergeRawRecipients(e.target.value)}
                placeholder={'email,name,company\nyou@mail.com,you,Your Company\nyou <you@mail.com>'}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
              />

              {/* Live Parsed Status + Delivery Strategy */}
              <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`font-medium font-mono tabular-nums ${
                      parsedMerge.recipients.length > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {parsedMerge.recipients.length} valid BCC{' '}
                    {parsedMerge.recipients.length === 1 ? 'recipient' : 'recipients'}
                  </span>
                  {parsedMerge.duplicateCount > 0 && (
                    <span className="text-slate-500 dark:text-slate-400">
                      · {parsedMerge.duplicateCount} duplicate skipped
                    </span>
                  )}
                  {parsedMerge.invalidEntries.length > 0 && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      · {parsedMerge.invalidEntries.length} invalid ignored
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="mergeDeliveryMode"
                      checked={mergeDeliveryMode === 'bcc-batch'}
                      onChange={() => setMergeDeliveryMode('bcc-batch')}
                      className="text-blue-700 focus:ring-blue-600"
                    />
                    Single BCC Batch
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="radio"
                      name="mergeDeliveryMode"
                      checked={mergeDeliveryMode === 'personalized-bcc'}
                      onChange={() => setMergeDeliveryMode('personalized-bcc')}
                      className="text-blue-700 focus:ring-blue-600"
                    />
                    Personalized BCC (per recipient)
                  </label>
                </div>
              </div>

              {hasMergeTags && mergeDeliveryMode === 'bcc-batch' && (
                <div className="px-2.5 py-1.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <span>
                    Template tags detected (e.g. {'{{first_name}}'}). Switch to Personalized BCC so each recipient gets their own merged copy.
                  </span>
                  <button
                    type="button"
                    onClick={() => setMergeDeliveryMode('personalized-bcc')}
                    className="font-semibold underline whitespace-nowrap"
                  >
                    Switch Now
                  </button>
                </div>
              )}

              {/* Merge Variable Insertion Chips */}
              <div className="space-y-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Insert merge tag:</span>
                    {mergeTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        title={tagTooltips[tag] || `Insert {{${tag}}}`}
                        onClick={() => insertMergeTag(tag)}
                        className="px-2 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 rounded"
                      >
                        {`{{${tag}}}`}
                      </button>
                    ))}
                  </div>

                  {parsedMerge.recipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowMergePreview((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {showMergePreview ? 'Hide Preview' : 'Preview Merge'}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Auto-extracted from email: <span className="font-mono">any@mail.com</span> →{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">{'{{domain_name}}'}</span> /{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">{'{{mail}}'}</span> = &quot;mail&quot;,{' '}
                  <span className="font-mono">any@shell.com</span> → &quot;shell&quot;,{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">{'{{you}}'}</span> = &quot;any&quot;
                </p>
              </div>
            </div>
          )}

          {/* Single Email Dynamic Placeholders Bar */}
          {composeTab === 'single' && (
            <div className="px-3 py-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Insert placeholder:</span>
                  {singlePlaceholderTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      title={tagTooltips[tag]}
                      onClick={() => insertMergeTag(tag)}
                      className="px-2 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 rounded"
                    >
                      {`{{${tag}}}`}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono">any@mail.com</span> → &quot;mail&quot; ·{' '}
                  <span className="font-mono">any@shell.com</span> → &quot;shell&quot;
                </span>
              </div>
            </div>
          )}

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Subject
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={
                composeTab === 'merge-bcc'
                  ? 'e.g. Q1 Security Update for {{company}}'
                  : 'e.g. Q1 Security Sign-Off'
              }
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </label>

          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Message Body
            <textarea
              rows={composeTab === 'merge-bcc' ? 5 : 6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={
                composeTab === 'merge-bcc'
                  ? 'Hi {{you}},\n\nSharing the latest encrypted release notes for {{domain_name}}...'
                  : 'Write your confidential message... (supports {{you}}, {{domain_name}}, {{mail}}, {{domain}})'
              }
              className="mt-1 w-full px-3 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30 resize-y"
            />
          </label>

          {/* Live Single Email Placeholder Preview Panel */}
          {composeTab === 'single' && hasMergeTags && singlePreviewRecipient && (
            <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-blue-900 dark:text-blue-200">
                  Live Placeholder Preview
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {singlePreviewRecipient.email} → user=&quot;{singlePreviewRecipient.username}&quot;, mail=&quot;{singlePreviewRecipient.domainName}&quot;
                </span>
              </div>
              <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                Subject: {renderMergeTemplate(subject || '(No Subject)', singlePreviewRecipient)}
              </div>
              <div className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 whitespace-pre-line text-slate-800 dark:text-slate-200">
                {renderMergeTemplate(body || '(Empty body)', singlePreviewRecipient)}
              </div>
            </div>
          )}

          {/* Live Mail Merge Preview Panel */}
          {composeTab === 'merge-bcc' && showMergePreview && previewRecipient && (
            <div className="p-3.5 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/60 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-blue-900 dark:text-blue-200">
                  Live BCC Preview ({clampedPreviewIdx + 1} of {parsedMerge.recipients.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous recipient preview"
                    disabled={clampedPreviewIdx === 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next recipient preview"
                    disabled={clampedPreviewIdx >= parsedMerge.recipients.length - 1}
                    onClick={() =>
                      setPreviewIdx((i) => Math.min(parsedMerge.recipients.length - 1, i + 1))
                    }
                    className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="text-slate-600 dark:text-slate-300 space-y-0.5 font-mono text-[11px]">
                <div>
                  From: {senderNameInput.trim() || 'you'} &lt;{senderAliasInput.trim() || resolvedSenderEmail}&gt;
                </div>
                <div>To: {mergePrimaryTo.trim() || senderAliasInput.trim() || resolvedSenderEmail}</div>
                <div className="text-indigo-700 dark:text-indigo-300">
                  BCC:{' '}
                  {mergeDeliveryMode === 'personalized-bcc'
                    ? previewRecipient.email
                    : `${parsedMerge.recipients.length} hidden recipients (${parsedMerge.recipients
                        .slice(0, 3)
                        .map((r) => r.email)
                        .join(', ')}${parsedMerge.recipients.length > 3 ? ', ...' : ''})`}
                </div>
                <div>
                  Subject:{' '}
                  {mergeDeliveryMode === 'personalized-bcc'
                    ? renderMergeTemplate(subject || '(No Subject)', previewRecipient)
                    : subject || '(No Subject)'}
                </div>
              </div>
              <div className="p-2.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 whitespace-pre-line text-slate-800 dark:text-slate-200">
                {mergeDeliveryMode === 'personalized-bcc'
                  ? renderMergeTemplate(body || '(Empty body)', previewRecipient)
                  : body || '(Empty body)'}
              </div>
            </div>
          )}

          {mergeProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>Sending BCC Mail Merge...</span>
                <span className="font-mono tabular-nums">
                  {mergeProgress.sent} / {mergeProgress.total}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${Math.round((mergeProgress.sent / Math.max(1, mergeProgress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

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
                {submitting
                  ? 'Sending...'
                  : composeTab === 'merge-bcc'
                  ? mergeDeliveryMode === 'personalized-bcc'
                    ? `Send ${parsedMerge.recipients.length || 0} Personalized BCCs`
                    : `Send BCC Merge (${parsedMerge.recipients.length})`
                  : isOffline
                  ? 'Queue Offline'
                  : 'Send Encrypted'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
