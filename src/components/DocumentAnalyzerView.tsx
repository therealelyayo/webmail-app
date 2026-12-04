import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  FileSpreadsheet,
  FileText,
  Loader2,
  LogIn,
  Presentation,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MAX_DOCUMENT_UPLOAD_BYTES,
  resolveDocumentMimeType,
  type AnalyzedDocumentRecord,
  type DocumentAnalysisResult,
} from '../lib/aiCatalog';

interface DocumentAnalyzerViewProps {
  jwtToken: string;
  onRefreshJwt: () => Promise<string>;
  isOffline: boolean;
  isSignedIn: boolean;
  onSignIn: () => void;
  savedDocuments: AnalyzedDocumentRecord[];
  onSaveDocument: (input: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    documentType: string;
    summary: string;
    keyPoints: string[];
    actionItems: string[];
  }) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
}

interface QaTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileIcon(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx')) return FileSpreadsheet;
  if (lower.endsWith('.pptx')) return Presentation;
  return FileText;
}

export function DocumentAnalyzerView({
  jwtToken,
  onRefreshJwt,
  isOffline,
  isSignedIn,
  onSignIn,
  savedDocuments,
  onSaveDocument,
  onDeleteDocument,
}: DocumentAnalyzerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [focusPrompt, setFocusPrompt] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [activeResult, setActiveResult] = useState<DocumentAnalysisResult | null>(null);
  const [qaTurns, setQaTurns] = useState<QaTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const handleSelectFile = (file: File | null) => {
    setErrorMsg(null);
    if (!file) return;
    if (file.size > MAX_DOCUMENT_UPLOAD_BYTES) {
      setErrorMsg('File exceeds the 25 MB upload limit.');
      return;
    }
    const resolved = resolveDocumentMimeType(file.name, file.type);
    if (!resolved) {
      setErrorMsg('Unsupported file type. Please choose a .pdf, .docx, .xlsx, or .pptx file.');
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    if (!selectedFile || analyzing) return;
    if (isOffline) {
      setErrorMsg('Disable offline mode to analyze documents with Gemini.');
      return;
    }
    const token = jwtToken || (await onRefreshJwt());
    if (!token) {
      setErrorMsg('Workspace session token is unavailable.');
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);
    setQaTurns([]);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (focusPrompt.trim()) {
        formData.append('focusPrompt', focusPrompt.trim());
      }

      const res = await fetch('/api/v1/ai/analyze-doc', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const json = (await res.json().catch(() => ({}))) as {
        data?: DocumentAnalysisResult;
        detail?: string;
        title?: string;
      };

      if (!res.ok || !json.data) {
        throw new Error(json.detail || json.title || `Document analysis failed (${res.status})`);
      }

      setActiveResult(json.data);
      await onSaveDocument({
        id: json.data.docSessionId,
        fileName: json.data.fileName,
        mimeType: json.data.mimeType,
        sizeBytes: json.data.sizeBytes,
        documentType: json.data.documentType,
        summary: json.data.summary,
        keyPoints: json.data.keyPoints,
        actionItems: json.data.actionItems,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || !activeResult || asking) return;
    if (!activeResult.docSessionId.startsWith('doc_')) {
      setErrorMsg('Re-upload this file to ask live follow-up questions against its full contents.');
      return;
    }
    if (isOffline) {
      setErrorMsg('Disable offline mode to ask document questions.');
      return;
    }

    const token = jwtToken || (await onRefreshJwt());
    if (!token) return;

    const userTurn: QaTurn = { id: `qa_u_${Date.now()}`, role: 'user', text: trimmed };
    const nextHistory = [...qaTurns, userTurn];
    setQaTurns(nextHistory);
    setQuestion('');
    setAsking(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/v1/ai/analyze-doc/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          docSessionId: activeResult.docSessionId,
          question: trimmed,
          history: qaTurns.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { answer: string };
        detail?: string;
        title?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.detail || json.title || 'Follow-up question failed.');
      }
      setQaTurns((prev) => [
        ...prev,
        { id: `qa_m_${Date.now()}`, role: 'model', text: json.data!.answer },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to answer document question.');
    } finally {
      setAsking(false);
    }
  };

  const handleOpenSaved = (saved: AnalyzedDocumentRecord) => {
    setErrorMsg(null);
    setQaTurns([]);
    setActiveResult({
      docSessionId: saved.id,
      fileName: saved.fileName,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
      documentType: saved.documentType,
      summary: saved.summary,
      keyPoints: saved.keyPoints,
      structuredData: [],
      actionItems: saved.actionItems,
      modelUsed: 'gemini-4-hydrogen',
      analyzedAt: saved.createdAt,
    });
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-white dark:bg-[#0B0F17]">
      {/* Primary Upload & Analysis Workspace */}
      <div className="flex-1 overflow-y-auto px-5 py-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Powered by gemini-4-hydrogen · .pdf, .docx, .xlsx, .pptx
            </p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Document &amp; File Analyzer
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Upload contracts, spreadsheets, reports, or decks to extract executive summaries,
              structured metrics, action items, and grounded follow-up answers.
            </p>
          </div>

          {/* Dropzone + Focus Prompt */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleSelectFile(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                dragOver
                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/50'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
                className="sr-only"
                id="doc-upload-input"
              />
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {formatFileSize(selectedFile.size)}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    Choose a different file
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Drop a PDF, Word, Excel, or PowerPoint file here
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Supports .pdf, .docx, .xlsx, .pptx up to 25 MB
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Select File
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                aria-label="Optional analysis focus"
                value={focusPrompt}
                onChange={(e) => setFocusPrompt(e.target.value)}
                placeholder="Optional focus (e.g., Extract renewal dates, pricing tiers, and risk clauses)"
                className="flex-1 min-w-0 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <button
                type="button"
                disabled={!selectedFile || analyzing}
                onClick={() => void handleAnalyze()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  'Analyze with Gemini'
                )}
              </button>
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {errorMsg}
              </p>
            )}
          </div>

          {/* Analysis Results */}
          {activeResult && (
            <div className="space-y-5">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1521] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {activeResult.fileName}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {activeResult.documentType} · {formatFileSize(activeResult.sizeBytes)} ·{' '}
                      <span className="font-mono">{activeResult.modelUsed}</span>
                    </p>
                  </div>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {isSignedIn ? 'Saved to Firestore' : 'Analyzed'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Executive Summary
                  </h3>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {activeResult.summary}
                  </p>
                </div>

                {activeResult.keyPoints.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Key Points
                    </h3>
                    <ul className="space-y-2">
                      {activeResult.keyPoints.map((point, idx) => (
                        <li
                          key={`${idx}-${point.slice(0, 20)}`}
                          className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200"
                        >
                          <span className="font-mono text-xs text-blue-700 dark:text-blue-400 mt-0.5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeResult.structuredData.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Extracted Structured Data
                    </h3>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                      <table className="w-full text-left text-xs border-collapse">
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {activeResult.structuredData.map((row, idx) => (
                            <tr key={`${idx}-${row.label}`}>
                              <td className="py-2.5 px-3 font-medium text-slate-600 dark:text-slate-300 bg-[#F7F8FA] dark:bg-slate-900/50 w-1/3">
                                {row.label}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-900 dark:text-slate-100">
                                {row.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeResult.actionItems.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Action Items &amp; Risks
                    </h3>
                    <ul className="space-y-1.5">
                      {activeResult.actionItems.map((item, idx) => (
                        <li
                          key={`${idx}-${item.slice(0, 20)}`}
                          className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200"
                        >
                          <Check className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Grounded Follow-Up Q&A */}
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] space-y-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Ask Questions Grounded in {activeResult.fileName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Answers are strictly derived from the uploaded document.
                  </p>
                </div>

                {qaTurns.length > 0 && (
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {qaTurns.map((t) => (
                      <div
                        key={t.id}
                        className={`p-3 rounded-lg text-sm whitespace-pre-wrap ${
                          t.role === 'user'
                            ? 'bg-blue-700 text-white ml-8'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 mr-8'
                        }`}
                      >
                        {t.text}
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={(e) => void handleAskQuestion(e)} className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Ask a question about this document"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ask about specific figures, clauses, dates, or sections..."
                    className="flex-1 min-w-0 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                  <button
                    type="submit"
                    disabled={!question.trim() || asking}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white whitespace-nowrap shrink-0"
                  >
                    {asking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Ask
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Saved Analyses Rail (Firestore-synced) */}
      <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0F1521] flex flex-col max-h-64 lg:max-h-none">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200">Saved Analyses</span>
          {isSignedIn ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              <Cloud className="w-3 h-3" />
              Synced
            </span>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              <LogIn className="w-3 h-3" />
              Google Sync
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {savedDocuments.length === 0 ? (
            <p className="px-2 py-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Analyzed documents will appear here.
              {!isSignedIn && ' Sign in with Google to persist them in Firestore.'}
            </p>
          ) : (
            savedDocuments.map((docItem) => {
              const Icon = getFileIcon(docItem.fileName);
              const selected = activeResult?.docSessionId === docItem.id;
              return (
                <div
                  key={docItem.id}
                  className={`group flex items-start gap-2 p-2.5 rounded-lg border text-xs transition-colors ${
                    selected
                      ? 'bg-white dark:bg-slate-800 border-blue-600/40 text-slate-900 dark:text-white'
                      : 'bg-white/70 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                  <button
                    type="button"
                    onClick={() => handleOpenSaved(docItem)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="font-medium truncate">{docItem.fileName}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {docItem.documentType} · {formatFileSize(docItem.sizeBytes)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteDocument(docItem.id)}
                    aria-label={`Delete saved analysis ${docItem.fileName}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
