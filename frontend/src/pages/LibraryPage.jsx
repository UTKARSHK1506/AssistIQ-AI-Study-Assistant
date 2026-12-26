import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Upload,
  Search,
  FileText,
  Trash2,
  Edit3,
  RotateCw,
  Check,
  X,
  AlertCircle,
  Loader2,
  Plus,
} from 'lucide-react';
import { api } from '../lib/api';

export default function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [sortBy, setSortBy] = useState('recent');
  const [error, setError] = useState('');

  // Upload / Paste modal state
  const [showUpload, setShowUpload] = useState(searchParams.get('upload') === '1');
  const [uploadTab, setUploadTab] = useState('file'); // file | text
  const [dragActive, setDragActive] = useState(false);
  const [rawText, setRawText] = useState('');
  const [pastedTitle, setPastedTitle] = useState('');
  const [uploadSubject, setUploadSubject] = useState('');
  const [difficulty, setDifficulty] = useState('medium');
  const [questionCount, setQuestionCount] = useState(5);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [uploadStage, setUploadStage] = useState('');
  const [ocrProgress, setOcrProgress] = useState({ current: null, total: null });
  const [activeUploadDocId, setActiveUploadDocId] = useState(null);
  const cancelRequestedRef = React.useRef(false);

  // Rename state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [retryingId, setRetryingId] = useState(null);

  const navigate = useNavigate();

  const loadDocs = async () => {
    setLoading(true);
    try {
      const list = await api.getDocuments({ q: query, subject: subjectFilter, sort: sortBy });
      setDocs(list);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(loadDocs, 180);
    return () => clearTimeout(t);
  }, [query, subjectFilter, sortBy]);

  const subjects = ['All', ...Array.from(new Set(docs.map((d) => d.subject || 'General')))];

  const pollUntilComplete = async (docId) => {
    setActiveUploadDocId(docId);
    cancelRequestedRef.current = false;
    for (let i = 0; i < 400; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (cancelRequestedRef.current) {
        throw new Error('Processing cancelled by user.');
      }
      const st = await api.getDocumentStatus(docId);
      if (st.progress_message) setUploadProgress(st.progress_message);
      setUploadStage(st.stage || '');
      setOcrProgress({ current: st.ocrCurrent || null, total: st.ocrTotal || null });
      if (st.status === 'completed') return true;
      if (st.status === 'failed') {
        throw new Error(st.error_message || 'Document processing failed.');
      }
    }
    throw new Error('Processing is taking longer than expected. Check the Document Library for status.');
  };

  const handleCancelUpload = async () => {
    if (!activeUploadDocId) return;
    cancelRequestedRef.current = true;
    try {
      await api.cancelDocumentProcessing(activeUploadDocId);
    } catch {
      // Ignore cancel errors
    }
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setUploadProgress('Uploading and extracting text...');
    setError('');
    const formData = new FormData();
    formData.append('file', file);
    if (uploadSubject.trim()) formData.append('subject', uploadSubject.trim());
    formData.append('difficulty', difficulty);
    formData.append('questionCount', String(questionCount));

    try {
      const res = await api.uploadDocument(formData);
      if (res.status === 'processing') {
        await pollUntilComplete(res.documentId);
      }
      setShowUpload(false);
      setSearchParams({});
      navigate(`/workspace/${res.documentId}`);
    } catch (err) {
      setError(err.message);
      loadDocs();
    } finally {
      setUploading(false);
      setUploadProgress('');
      setUploadStage('');
      setOcrProgress({ current: null, total: null });
      setActiveUploadDocId(null);
    }
  };

  const handleTextUpload = async (e) => {
    e.preventDefault();
    if (!rawText.trim()) return;
    setUploading(true);
    setUploadProgress('Submitting notes...');
    setError('');
    const formData = new FormData();
    formData.append('rawText', rawText);
    formData.append('fileName', (pastedTitle.trim() || 'Pasted_Notes') + '.txt');
    if (uploadSubject.trim()) formData.append('subject', uploadSubject.trim());
    formData.append('difficulty', difficulty);
    formData.append('questionCount', String(questionCount));

    try {
      const res = await api.uploadDocument(formData);
      if (res.status === 'processing') {
        await pollUntilComplete(res.documentId);
      }
      setShowUpload(false);
      setSearchParams({});
      navigate(`/workspace/${res.documentId}`);
    } catch (err) {
      setError(err.message);
      loadDocs();
    } finally {
      setUploading(false);
      setUploadProgress('');
      setUploadStage('');
      setOcrProgress({ current: null, total: null });
      setActiveUploadDocId(null);
    }
  };

  const handleSaveEdit = async (id) => {
    try {
      await api.updateDocument(id, { filename: editTitle, subject: editSubject });
      setEditingId(null);
      loadDocs();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}" and its flashcards and quiz history?`)) return;
    try {
      await api.deleteDocument(id);
      loadDocs();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRetry = async (id) => {
    setRetryingId(id);
    setError('');
    try {
      await api.retryDocument(id, { difficulty, questionCount });
      await pollUntilComplete(id);
      loadDocs();
    } catch (err) {
      setError(err.message);
      loadDocs();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Document Library</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Search, organize, and reopen your study materials ({docs.length} {docs.length === 1 ? 'document' : 'documents'}).
          </p>
        </div>
        <button
          onClick={() => setShowUpload((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Plus className="w-4 h-4" />
          Add Document
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-md border flex items-start gap-2.5 text-sm" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Upload / Paste Panel */}
      {showUpload && (
        <div className="rounded-lg border p-6 space-y-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between">
            <div className="flex gap-2">
              <button
                onClick={() => setUploadTab('file')}
                className="px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: uploadTab === 'file' ? 'var(--accent-soft)' : 'transparent',
                  color: uploadTab === 'file' ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                Upload File
              </button>
              <button
                onClick={() => setUploadTab('text')}
                className="px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: uploadTab === 'text' ? 'var(--accent-soft)' : 'transparent',
                  color: uploadTab === 'text' ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                Paste Notes
              </button>
            </div>
            <button onClick={() => setShowUpload(false)} className="p-1 rounded" style={{ color: 'var(--text-muted)' }}>
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Subject (optional)
              </label>
              <input
                type="text"
                value={uploadSubject}
                onChange={(e) => setUploadSubject(e.target.value)}
                placeholder="Auto-detected if blank"
                className="w-full px-3 py-2 rounded-md border text-sm bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Quiz Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="w-full px-3 py-2 rounded-md border text-sm"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Initial Questions
              </label>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border text-sm"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <option value={5}>5 Questions</option>
                <option value={8}>8 Questions</option>
                <option value={10}>10 Questions</option>
              </select>
            </div>
          </div>

          {uploading ? (
            <div className="py-8 text-center space-y-3 max-w-md mx-auto">
              <Loader2 className="w-7 h-7 animate-spin mx-auto" style={{ color: 'var(--accent-text)' }} />
              {uploadStage && (
                <span
                  className="inline-block text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded border"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {uploadStage === 'ocr' ? 'Stage 1/2 · OCR Extraction' : 'Stage 2/2 · AI Analysis'}
                </span>
              )}
              <p className="text-sm font-medium">{uploadProgress || 'Extracting text and generating study materials...'}</p>

              {ocrProgress.current && ocrProgress.total && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((ocrProgress.current / ocrProgress.total) * 100))}%`,
                        backgroundColor: 'var(--accent)',
                      }}
                    />
                  </div>
                  <p className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    Page {ocrProgress.current} of {ocrProgress.total} ({Math.round((ocrProgress.current / ocrProgress.total) * 100)}%)
                  </p>
                </div>
              )}

              {activeUploadDocId && (
                <button
                  type="button"
                  onClick={handleCancelUpload}
                  className="px-3 py-1.5 rounded border text-xs font-medium cursor-pointer"
                  style={{ borderColor: 'var(--border-strong)', color: 'var(--text-secondary)' }}
                >
                  Cancel (Keep Extracted Pages)
                </button>
              )}
            </div>
          ) : uploadTab === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.[0]) handleFileUpload(e.dataTransfer.files[0]);
              }}
              onClick={() => document.getElementById('library-file-input').click()}
              className="border-2 border-dashed rounded-lg p-10 text-center cursor-pointer transition-colors"
              style={{
                borderColor: dragActive ? 'var(--accent)' : 'var(--border-strong)',
                backgroundColor: dragActive ? 'var(--accent-soft)' : 'var(--bg-subtle)',
              }}
            >
              <Upload className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--accent-text)' }} />
              <p className="text-sm font-medium">Drop a file here, or click to browse</p>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                Supports PDF, DOCX, PPTX, TXT, MD, and handwritten/scanned note images (PNG, JPG, WEBP) up to 25 MB
              </p>
              <input
                id="library-file-input"
                type="file"
                accept=".pdf,.docx,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </div>
          ) : (
            <form onSubmit={handleTextUpload} className="space-y-3">
              <input
                type="text"
                value={pastedTitle}
                onChange={(e) => setPastedTitle(e.target.value)}
                placeholder="Document title (e.g. Lecture 4 — Neural Networks)"
                className="w-full px-3 py-2 rounded-md border text-sm bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <textarea
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                rows={6}
                placeholder="Paste lecture notes, textbook excerpts, or articles..."
                className="w-full px-3 py-2 rounded-md border text-sm bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!rawText.trim()}
                  className="px-4 py-2 rounded-md text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  Process Notes
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search across titles, summaries, and document text..."
            className="w-full pl-9 pr-3 py-2 rounded-md border text-sm"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 rounded-md border text-sm"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s === 'All' ? 'All Subjects' : s}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-2 rounded-md border text-sm"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <option value="recent">Recently Opened</option>
          <option value="date">Date Added</option>
          <option value="title">Title (A–Z)</option>
        </select>
      </div>

      {/* Documents List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-lg border p-10 text-center" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <FileText className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium">No matching documents found</p>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Try adjusting your search or upload a new document.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border divide-y" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          {docs.map((doc) => {
            const isEditing = editingId === doc.id;
            return (
              <div key={doc.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="px-2.5 py-1 rounded border text-sm"
                        style={{ borderColor: 'var(--border-strong)' }}
                      />
                      <input
                        type="text"
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        placeholder="Subject"
                        className="px-2.5 py-1 rounded border text-sm w-36"
                        style={{ borderColor: 'var(--border-strong)' }}
                      />
                      <button onClick={() => handleSaveEdit(doc.id)} className="p-1.5 rounded text-white" style={{ backgroundColor: 'var(--accent)' }}>
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setEditingId(null)} className="p-1.5 rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/workspace/${doc.id}`} className="font-medium text-base hover:underline truncate">
                          {doc.filename}
                        </Link>
                        <span
                          className="text-[11px] px-2 py-0.5 rounded border"
                          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                        >
                          {doc.subject || 'General'}
                        </span>
                        {doc.status === 'failed' && (
                          <span className="text-[11px] px-2 py-0.5 rounded font-medium" style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}>
                            Failed
                          </span>
                        )}
                      </div>
                      <p className="text-xs mt-1 line-clamp-1" style={{ color: 'var(--text-secondary)' }}>
                        {doc.status === 'failed' ? doc.error_message : doc.summary || 'No summary yet.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-4 mt-2 text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                        <span>{doc.page_count || 1} pages</span>
                        <span>{doc.flashcard_count || 0} flashcards</span>
                        <span>{doc.question_count || 0} questions</span>
                        {doc.avg_score !== null && doc.avg_score !== undefined && <span>Avg quiz: {doc.avg_score}%</span>}
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {doc.status === 'failed' && (
                    <button
                      onClick={() => handleRetry(doc.id)}
                      disabled={retryingId === doc.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer"
                      style={{ borderColor: 'var(--border-strong)', color: 'var(--accent-text)' }}
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${retryingId === doc.id ? 'animate-spin' : ''}`} />
                      Retry
                    </button>
                  )}
                  <Link
                    to={`/workspace/${doc.id}`}
                    className="px-3 py-1.5 rounded-md text-xs font-medium border"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    Open
                  </Link>
                  <button
                    onClick={() => {
                      setEditingId(doc.id);
                      setEditTitle(doc.filename);
                      setEditSubject(doc.subject || 'General');
                    }}
                    className="p-1.5 rounded-md border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    aria-label="Rename document"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(doc.id, doc.filename)}
                    className="p-1.5 rounded-md border cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--danger)' }}
                    aria-label="Delete document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
