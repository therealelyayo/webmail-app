import { useMemo, useState } from 'react';
import {
  ArrowRight,
  FolderInput,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { previewRuleMatches } from '../lib/smartFolders';
import type {
  EmailMessage,
  MailFolder,
  SmartFilterMatchField,
  SmartFilterMatchMode,
  SmartFolderRule,
} from '../types/workspace';

export interface CreateSmartFilterPayload {
  name: string;
  matchField: SmartFilterMatchField;
  matchMode: SmartFilterMatchMode;
  matchValue: string;
  targetFolder: MailFolder;
  enabled: boolean;
  applyImmediately: boolean;
}

interface SmartFilterDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: EmailMessage[];
  rules: SmartFolderRule[];
  onCreateRule: (input: CreateSmartFilterPayload) => Promise<void> | void;
  onToggleRule: (id: string) => Promise<void> | void;
  onDeleteRule: (id: string) => Promise<void> | void;
  onApplyRules: (ruleId?: string) => Promise<void> | void;
}

const FOLDER_LABELS: Record<MailFolder, string> = {
  inbox: 'Inbox',
  sent: 'Sent',
  drafts: 'Drafts',
  snoozed: 'Snoozed',
  archive: 'Archive',
  trash: 'Trash',
};

const FIELD_LABELS: Record<SmartFilterMatchField, string> = {
  keyword: 'Keyword (Subject or Body)',
  sender: 'Sender (Name or Email)',
  subject: 'Subject Line',
  domain: 'Sender Domain',
  encryption: 'Encryption Status',
};

const MODE_LABELS: Record<SmartFilterMatchMode, string> = {
  contains: 'contains',
  exact: 'equals',
  wildcard: 'matches wildcard',
};

function getPatternPlaceholder(field: SmartFilterMatchField, mode: SmartFilterMatchMode): string {
  if (field === 'encryption') return 'encrypted or unencrypted';
  if (mode === 'wildcard') {
    if (field === 'sender') return '*@acme-corp.io, *elena*';
    if (field === 'subject') return '*digest*, *audit*';
    return '*compliance*, *report*';
  }
  if (field === 'sender') return 'david@acme-corp.io, Elena';
  if (field === 'subject') return 'digest, quarterly report';
  if (field === 'domain') return 'acme-corp.io, nordicops.se';
  return 'digest, webhook, invoice';
}

export function SmartFilterDrawer({
  open,
  onClose,
  messages,
  rules,
  onCreateRule,
  onToggleRule,
  onDeleteRule,
  onApplyRules,
}: SmartFilterDrawerProps) {
  const [name, setName] = useState('');
  const [matchField, setMatchField] = useState<SmartFilterMatchField>('keyword');
  const [matchMode, setMatchMode] = useState<SmartFilterMatchMode>('contains');
  const [matchValue, setMatchValue] = useState('');
  const [targetFolder, setTargetFolder] = useState<MailFolder>('archive');
  const [applyImmediately, setApplyImmediately] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const liveMatches = useMemo(() => {
    if (!matchValue.trim()) return [];
    return previewRuleMatches(messages, {
      matchField,
      matchMode,
      matchValue,
    });
  }, [messages, matchField, matchMode, matchValue]);

  const wouldMoveCount = useMemo(
    () => liveMatches.filter((m) => m.folder !== targetFolder).length,
    [liveMatches, targetFolder]
  );

  const activeRuleCount = useMemo(() => rules.filter((r) => r.enabled).length, [rules]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter a name for this Smart Filter rule.');
      return;
    }
    if (!matchValue.trim()) {
      setFormError('Enter at least one keyword, sender, or subject pattern.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateRule({
        name: name.trim(),
        matchField,
        matchMode,
        matchValue: matchValue.trim(),
        targetFolder,
        enabled: true,
        applyImmediately,
      });
      setName('');
      setMatchValue('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-filter-dialog-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-[#0F1521] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2
                id="smart-filter-dialog-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
              >
                Smart Filter Rule Engine
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Automate move-to-folder routing using keyword, sender, subject, or domain patterns.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onApplyRules()}
              disabled={activeRuleCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Run Active Rules
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Smart Filter Rule Engine"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Left Column: Create Rule Builder */}
          <form onSubmit={handleSubmit} className="lg:col-span-6 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Create Automated Rule
              </h3>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Deterministic · Zero-Knowledge
              </span>
            </div>

            {formError && (
              <div
                role="alert"
                className="px-3 py-2 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg"
              >
                {formError}
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="sf-rule-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Rule Name
              </label>
              <input
                id="sf-rule-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Archive Weekly Digests"
                maxLength={64}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="sf-match-field"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Match Field
                </label>
                <select
                  id="sf-match-field"
                  value={matchField}
                  onChange={(e) => setMatchField(e.target.value as SmartFilterMatchField)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                >
                  <option value="keyword">Keyword (Subject or Body)</option>
                  <option value="sender">Sender (Name or Email)</option>
                  <option value="subject">Subject Line</option>
                  <option value="domain">Sender Domain</option>
                  <option value="encryption">Encryption Status</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="sf-match-mode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Pattern Mode
                </label>
                <select
                  id="sf-match-mode"
                  value={matchMode}
                  onChange={(e) => setMatchMode(e.target.value as SmartFilterMatchMode)}
                  disabled={matchField === 'encryption'}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                >
                  <option value="contains">Contains</option>
                  <option value="exact">Exact Match</option>
                  <option value="wildcard">Wildcard (*)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sf-match-value"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Pattern Value
              </label>
              <input
                id="sf-match-value"
                type="text"
                value={matchValue}
                onChange={(e) => setMatchValue(e.target.value)}
                placeholder={getPatternPlaceholder(matchField, matchMode)}
                maxLength={120}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Separate multiple patterns with commas for OR matching. Wildcard mode supports * globs.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sf-target-folder"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Automated Action: Move to Folder
              </label>
              <select
                id="sf-target-folder"
                value={targetFolder}
                onChange={(e) => setTargetFolder(e.target.value as MailFolder)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              >
                <option value="archive">Archive</option>
                <option value="snoozed">Snoozed</option>
                <option value="inbox">Inbox</option>
                <option value="sent">Sent</option>
                <option value="drafts">Drafts</option>
                <option value="trash">Trash</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={applyImmediately}
                onChange={(e) => setApplyImmediately(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
              />
              Apply immediately to existing mailbox threads
            </label>

            {/* Live Match Preview */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Live Match Preview
                </span>
                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {liveMatches.length} {liveMatches.length === 1 ? 'matching thread' : 'matching threads'}
                  {wouldMoveCount > 0 ? ` · ${wouldMoveCount} to move` : ''}
                </span>
              </div>

              {!matchValue.trim() ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enter a pattern above to preview which threads will be routed to {FOLDER_LABELS[targetFolder]}.
                </p>
              ) : liveMatches.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No existing threads match yet. Future matching emails will still route automatically.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {liveMatches.slice(0, 3).map((msg) => (
                    <li
                      key={msg.id}
                      className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate font-medium">{msg.subject}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        <span>{FOLDER_LABELS[msg.folder]}</span>
                        <ArrowRight className="w-3 h-3" />
                        <span className="text-blue-700 dark:text-blue-400 font-medium">
                          {FOLDER_LABELS[targetFolder]}
                        </span>
                      </span>
                    </li>
                  ))}
                  {liveMatches.length > 3 && (
                    <li className="text-[11px] text-slate-500 dark:text-slate-400">
                      +{liveMatches.length - 3} more matching thread{liveMatches.length - 3 === 1 ? '' : 's'}
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="pt-1 flex items-center justify-end gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                {applyImmediately ? 'Create & Apply Rule' : 'Create Rule'}
              </button>
            </div>
          </form>

          {/* Right Column: Configured Rules List */}
          <div className="lg:col-span-6 p-5 flex flex-col min-h-0 space-y-3.5 bg-slate-50/50 dark:bg-[#0B0F17]/60">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Configured Smart Filters
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {activeRuleCount} active · {rules.length} total
              </span>
            </div>

            {rules.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-2">
                <FolderInput className="w-6 h-6 text-slate-400" />
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  No Smart Filters configured
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                  Create a rule on the left to automatically file incoming and existing messages into folders.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 overflow-y-auto pr-0.5">
                {rules.map((rule) => {
                  const matchCount = previewRuleMatches(messages, rule).length;
                  return (
                    <div
                      key={rule.id}
                      className={`p-3.5 rounded-lg border transition-colors ${
                        rule.enabled
                          ? 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800'
                          : 'bg-slate-100/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800/60 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {rule.name}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                rule.enabled
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {rule.enabled ? 'Active' : 'Paused'}
                            </span>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            If{' '}
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                              {FIELD_LABELS[rule.matchField] ?? rule.matchField}
                            </span>{' '}
                            {MODE_LABELS[rule.matchMode ?? 'contains']}{' '}
                            <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px] text-slate-900 dark:text-slate-100">
                              {rule.matchValue}
                            </code>{' '}
                            → Move to{' '}
                            <span className="font-medium text-blue-700 dark:text-blue-400">
                              {FOLDER_LABELS[rule.targetFolder ?? 'archive']}
                            </span>
                          </p>

                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {matchCount} {matchCount === 1 ? 'thread matches' : 'threads match'} currently
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void onApplyRules(rule.id)}
                            aria-label={`Run rule ${rule.name}`}
                            title="Run this rule now"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            Run
                          </button>
                          <button
                            type="button"
                            onClick={() => void onToggleRule(rule.id)}
                            aria-label={rule.enabled ? `Pause rule ${rule.name}` : `Enable rule ${rule.name}`}
                            title={rule.enabled ? 'Pause rule' : 'Enable rule'}
                            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            {rule.enabled ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteRule(rule.id)}
                            aria-label={`Delete rule ${rule.name}`}
                            title="Delete rule"
                            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
