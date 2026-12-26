import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  Bookmark,
  Download,
  Printer,
  RotateCw,
  Search,
  Check,
  AlertCircle,
  Layers,
  CheckSquare,
  BookOpen,
  Zap,
  StickyNote,
  Sparkles,
  X,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { api } from '../lib/api';
import { exportDocumentToMarkdown, exportDocumentToPrintPDF } from '../lib/exporters';
import DocumentPreviewModal from '../components/DocumentPreviewModal';
import MermaidDiagram from '../components/MermaidDiagram';
import AskAssistIQ from '../components/AskAssistIQ';

export default function WorkspacePage() {
  const { id } = useParams();
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Primary 3 tabs: quick | detailed | notes
  const [activeTab, setActiveTab] = useState('detailed');
  const [activeTopicId, setActiveTopicId] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [showConceptsDrawer, setShowConceptsDrawer] = useState(false);
  const [showChatDrawer, setShowChatDrawer] = useState(false);

  // On-demand topic generation (for older documents without v3 topics)
  const [generatingTopics, setGeneratingTopics] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [bookmarkedTitles, setBookmarkedTitles] = useState(new Set());

  // Personal Notes state (topic-linked, searchable, autosaved)
  const [notesList, setNotesList] = useState([]);
  const [selectedNoteTopic, setSelectedNoteTopic] = useState('General');
  const [noteContent, setNoteContent] = useState('');
  const [noteSearch, setNoteSearch] = useState('');
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [noteError, setNoteError] = useState('');
  const autosaveTimer = useRef(null);
  const lastSavedRef = useRef({ topic: 'General', content: '' });

  const loadDoc = async () => {
    setLoading(true);
    try {
      const data = await api.getDocument(id);
      setDoc(data);
      setBookmarkedTitles(new Set((data.bookmarks || []).map((b) => b.title)));

      const loadedNotes = Array.isArray(data.notes) ? data.notes : [];
      setNotesList(loadedNotes);

      const generalNote = loadedNotes.find((n) => n.topic_title === 'General');
      const initialContent = generalNote ? generalNote.content : data.personalNotes || '';
      setSelectedNoteTopic('General');
      setNoteContent(initialContent);
      lastSavedRef.current = { topic: 'General', content: initialContent };

      if (data.topicExplanations?.length) {
        setActiveTopicId(data.topicExplanations[0].id || 'topic-1');
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDoc();
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [id]);

  // Switch active note topic cleanly
  const handleSelectNoteTopic = (topicTitle) => {
    setSelectedNoteTopic(topicTitle);
    const existing = notesList.find((n) => n.topic_title === topicTitle);
    const content = existing ? existing.content : topicTitle === 'General' ? doc?.personalNotes || '' : '';
    setNoteContent(content);
    lastSavedRef.current = { topic: topicTitle, content };
    setSaveState('idle');
    setNoteError('');
  };

  // Reliable debounced autosave for Personal Notes
  useEffect(() => {
    if (!doc) return;
    if (lastSavedRef.current.topic === selectedNoteTopic && lastSavedRef.current.content === noteContent) {
      return;
    }

    setSaveState('saving');
    setNoteError('');
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);

    autosaveTimer.current = setTimeout(async () => {
      try {
        const saved = await api.saveDocumentNote(doc.id, {
          topicTitle: selectedNoteTopic,
          content: noteContent,
        });
        lastSavedRef.current = { topic: selectedNoteTopic, content: noteContent };
        setNotesList((prev) => {
          const idx = prev.findIndex((n) => n.topic_title === selectedNoteTopic);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = saved;
            return copy;
          }
          return [saved, ...prev];
        });
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        setNoteError(err.message || 'Failed to save note.');
      }
    }, 850);

    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [noteContent, selectedNoteTopic, doc?.id]);

  const handleDeleteNote = async (noteId, topicTitle) => {
    try {
      await api.deleteDocumentNote(doc.id, noteId);
      setNotesList((prev) => prev.filter((n) => n.id !== noteId));
      if (selectedNoteTopic === topicTitle) {
        handleSelectNoteTopic('General');
      }
    } catch (err) {
      setNoteError(err.message);
    }
  };

  const handleBookmark = async (title, content, sourceRef = '') => {
    if (bookmarkedTitles.has(title)) return;
    try {
      await api.createBookmark({
        documentId: doc.id,
        itemType: 'concept',
        title,
        content,
        sourceRef,
      });
      setBookmarkedTitles((prev) => new Set([...prev, title]));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleGenerateTopics = async (force = false) => {
    setGeneratingTopics(true);
    setError('');
    try {
      const res = await api.generateDocumentTopics(id, force);
      setDoc((prev) =>
        prev
          ? {
              ...prev,
              quickSummary: res.quickSummary || prev.quickSummary,
              topicExplanations: res.topicExplanations || [],
            }
          : prev
      );
      if (res.topicExplanations?.length) {
        setActiveTopicId(res.topicExplanations[0].id || 'topic-1');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setGeneratingTopics(false);
    }
  };

  const handleRetryAll = async () => {
    setRetrying(true);
    setError('');
    try {
      await api.retryDocument(id);
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const st = await api.getDocumentStatus(id);
        if (st.status === 'completed') break;
        if (st.status === 'failed') throw new Error(st.error_message || 'Regeneration failed');
      }
      await loadDoc();
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  };

  const topics = doc?.topicExplanations || [];
  const quick = doc?.quickSummary;

  const filteredNotes = useMemo(() => {
    if (!noteSearch.trim()) return notesList;
    const q = noteSearch.toLowerCase();
    return notesList.filter(
      (n) => n.topic_title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    );
  }, [notesList, noteSearch]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-96 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
      </div>
    );
  }

  if (error && !doc) {
    return (
      <div className="p-6 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
        <p className="text-sm font-medium" style={{ color: 'var(--danger)' }}>
          {error || 'Document not found.'}
        </p>
        <Link to="/library" className="inline-flex items-center gap-1.5 text-sm mt-3 underline">
          <ArrowLeft className="w-4 h-4" /> Back to Library
        </Link>
      </div>
    );
  }

  const tabs = [
    { id: 'quick', label: 'Quick Summary', icon: Zap },
    { id: 'detailed', label: 'Detailed Explanation', icon: BookOpen },
    { id: 'notes', label: 'Personal Notes', icon: StickyNote },
    { id: 'ask', label: 'Ask AssistIQ', icon: MessageSquare },
  ];

  const noteTopicOptions = ['General', ...topics.map((t) => t.title)];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 pb-5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="min-w-0">
            <Link to="/library" className="inline-flex items-center gap-1.5 text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
              <ArrowLeft className="w-3.5 h-3.5" /> Document Library
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-serif-editorial text-2xl sm:text-3xl font-semibold tracking-tight truncate">
                {doc.filename}
              </h1>
              <span
                className="text-xs px-2 py-0.5 rounded border"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                {doc.subject}
              </span>
              <button
                onClick={() => setShowPreview(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Document
              </button>
            </div>
          </div>

          {/* Secondary Actions & Study Activities */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => setShowConceptsDrawer(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <Bookmark className="w-3.5 h-3.5" /> Concepts ({doc.keyConcepts?.length || 0})
            </button>
            <Link
              to={`/flashcards?documentId=${doc.id}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <Layers className="w-3.5 h-3.5" /> Flashcards ({doc.flashcards?.length || 0})
            </Link>
            <Link
              to={`/quiz?documentId=${doc.id}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border"
              style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--border-subtle)', color: 'var(--accent-text)' }}
            >
              <CheckSquare className="w-3.5 h-3.5" /> Quiz ({doc.quiz?.length || 0})
            </Link>
            <button
              onClick={() => exportDocumentToMarkdown(doc)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              title="Export Markdown"
            >
              <Download className="w-3.5 h-3.5" /> MD
            </button>
            <button
              onClick={() => exportDocumentToPrintPDF(doc)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              title="Print / Save PDF"
            >
              <Printer className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              onClick={handleRetryAll}
              disabled={retrying}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <RotateCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              {retrying ? 'Updating...' : 'Regenerate'}
            </button>
          </div>
        </div>

        {/* Primary 3-Tab Navigation */}
        <div className="flex items-center gap-1 border-b -mb-5" style={{ borderColor: 'var(--border-subtle)' }}>
          {tabs.map(({ id: tabId, label, icon: Icon }) => {
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                onClick={() => setActiveTab(tabId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 cursor-pointer transition-colors"
                style={{
                  borderColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-md border flex items-center gap-2 text-xs" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: QUICK SUMMARY */}
      {activeTab === 'quick' && (
        <article
          className="max-w-3xl mx-auto p-6 sm:p-8 rounded-lg border space-y-6"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              1–2 Minute Overview
            </span>
            <p className="font-serif-editorial text-lg leading-relaxed mt-2">
              {quick?.overview || doc.summary || 'No summary generated yet.'}
            </p>
          </div>

          {quick?.objective && (
            <div className="p-4 rounded-md border-l-2" style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--accent)' }}>
              <span className="text-[11px] font-semibold uppercase tracking-wider block mb-1" style={{ color: 'var(--accent-text)' }}>
                Main Objective
              </span>
              <p className="text-sm leading-relaxed">{quick.objective}</p>
            </div>
          )}

          {quick?.keyFindings?.length > 0 && (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-xs font-semibold uppercase tracking-wider mb-2.5" style={{ color: 'var(--text-muted)' }}>
                Key Findings &amp; Ideas
              </h2>
              <ul className="space-y-2 text-sm leading-relaxed list-disc pl-5">
                {quick.keyFindings.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
          )}

          {(quick?.essentialTakeaways?.length > 0 || doc.keyPoints?.length > 0) && (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-xs font-semibold uppercase tracking-wider mb-2.5" style={{ color: 'var(--text-muted)' }}>
                Essential Takeaways
              </h2>
              <ol className="space-y-2 text-sm leading-relaxed list-decimal pl-5">
                {(quick?.essentialTakeaways?.length ? quick.essentialTakeaways : doc.keyPoints).map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ol>
            </div>
          )}

          {quick?.keyTerms?.length > 0 && (
            <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--text-muted)' }}>
                Key Terminology
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {quick.keyTerms.map((t, i) => (
                  <div key={i} className="p-3 rounded border" style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}>
                    <span className="font-semibold text-sm block">{t.term}</span>
                    <span className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {t.brief}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {/* TAB 2: DETAILED EXPLANATION (DIGITAL TEXTBOOK) */}
      {activeTab === 'detailed' && (
        <div>
          {topics.length === 0 ? (
            <div className="max-w-2xl mx-auto p-8 rounded-lg border text-center space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
              <Sparkles className="w-7 h-7 mx-auto" style={{ color: 'var(--accent-text)' }} />
              <h2 className="font-serif-editorial text-xl font-semibold">Topic-by-Topic Textbook Guide</h2>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Generate ranked core topics with step-by-step explanations, grounded examples, and Mermaid diagrams from this document.
              </p>
              <button
                onClick={() => handleGenerateTopics(false)}
                disabled={generatingTopics}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <RotateCw className={`w-4 h-4 ${generatingTopics ? 'animate-spin' : ''}`} />
                {generatingTopics ? 'Analyzing core topics...' : 'Generate Detailed Explanation'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Compact Topic Navigation */}
              <aside
                className="lg:col-span-3 rounded-lg border p-4 lg:sticky lg:top-6 space-y-2"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider px-2 pb-1" style={{ color: 'var(--text-muted)' }}>
                  Core Topics ({topics.length})
                </div>
                <nav className="space-y-1">
                  {topics.map((topic, idx) => {
                    const tid = topic.id || `topic-${idx + 1}`;
                    const isCurrent = activeTopicId === tid;
                    return (
                      <button
                        key={tid}
                        onClick={() => {
                          setActiveTopicId(tid);
                          document.getElementById(tid)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="w-full text-left px-2.5 py-2 rounded text-xs transition-colors cursor-pointer flex items-start gap-2"
                        style={{
                          backgroundColor: isCurrent ? 'var(--accent-soft)' : 'transparent',
                          color: isCurrent ? 'var(--accent-text)' : 'var(--text-secondary)',
                          fontWeight: isCurrent ? 600 : 400,
                        }}
                      >
                        <span className="font-mono-num shrink-0 opacity-70">{idx + 1}.</span>
                        <span className="leading-snug">{topic.title}</span>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              {/* Textbook Content */}
              <div className="lg:col-span-9 space-y-8">
                {topics.map((topic, idx) => {
                  const tid = topic.id || `topic-${idx + 1}`;
                  return (
                    <section
                      key={tid}
                      id={tid}
                      onMouseEnter={() => setActiveTopicId(tid)}
                      className="p-6 sm:p-8 rounded-lg border space-y-5 scroll-mt-6"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                        <h2 className="font-serif-editorial text-2xl font-semibold tracking-tight">
                          {idx + 1}. {topic.title}
                        </h2>
                        {topic.sourceRef && (
                          <span className="text-xs font-mono-num px-2 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                            {topic.sourceRef}
                          </span>
                        )}
                      </div>

                      <p className="text-[15px] leading-[1.75] whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>
                        {topic.explanation}
                      </p>

                      {topic.howItWorks?.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-text)' }}>
                            How It Works
                          </h3>
                          <ol className="space-y-1.5 text-sm leading-relaxed list-decimal pl-5" style={{ color: 'var(--text-secondary)' }}>
                            {topic.howItWorks.map((step, sIdx) => (
                              <li key={sIdx}>{step}</li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {topic.importantPoints?.length > 0 && (
                        <div className="space-y-2 pt-1">
                          <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                            Important Points
                          </h3>
                          <ul className="space-y-1.5 text-sm leading-relaxed list-disc pl-5" style={{ color: 'var(--text-secondary)' }}>
                            {topic.importantPoints.map((pt, pIdx) => (
                              <li key={pIdx}>{pt}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {topic.example && (
                        <div className="p-4 rounded-md border-l-2 text-sm leading-relaxed" style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-strong)' }}>
                          <span className="text-[11px] font-semibold uppercase tracking-wider block mb-1" style={{ color: 'var(--text-muted)' }}>
                            Example from Source
                          </span>
                          {topic.example}
                        </div>
                      )}

                      {topic.diagram?.code && <MermaidDiagram title={topic.diagram.title} code={topic.diagram.code} />}
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PERSONAL NOTES */}
      {activeTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Note Topics & Search */}
          <aside className="lg:col-span-4 rounded-lg border p-4 space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="Search your notes..."
                className="w-full pl-8 pr-3 py-1.5 rounded border text-xs bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider block mb-2" style={{ color: 'var(--text-muted)' }}>
                Note Scope
              </span>
              <div className="space-y-1">
                {noteTopicOptions.map((t) => {
                  const active = selectedNoteTopic === t;
                  const saved = notesList.find((n) => n.topic_title === t);
                  return (
                    <button
                      key={t}
                      onClick={() => handleSelectNoteTopic(t)}
                      className="w-full text-left px-3 py-2 rounded text-xs flex items-center justify-between cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      <span className="truncate">{t === 'General' ? 'General Document Notes' : t}</span>
                      {saved?.content?.trim() && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {noteSearch.trim() && (
              <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-[11px] font-semibold uppercase tracking-wider block" style={{ color: 'var(--text-muted)' }}>
                  Search Matches ({filteredNotes.length})
                </span>
                {filteredNotes.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => handleSelectNoteTopic(n.topic_title)}
                    className="p-2.5 rounded border text-xs cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-page)' }}
                  >
                    <div className="flex items-center justify-between">
                      <strong className="truncate">{n.topic_title}</strong>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteNote(n.id, n.topic_title);
                        }}
                        className="p-0.5 opacity-60 hover:opacity-100"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="line-clamp-2 mt-1" style={{ color: 'var(--text-secondary)' }}>
                      {n.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </aside>

          {/* Distraction-Free Editor */}
          <div className="lg:col-span-8 rounded-lg border p-5 sm:p-6 space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">
                  {selectedNoteTopic === 'General' ? 'General Document Notes' : `Notes: ${selectedNoteTopic}`}
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Changes autosave automatically and are included in Markdown/PDF exports.
                </p>
              </div>
              <span className="text-xs font-mono-num flex items-center gap-1" style={{ color: saveState === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
                {saveState === 'saving' && 'Saving...'}
                {saveState === 'saved' && (
                  <>
                    <Check className="w-3.5 h-3.5" style={{ color: 'var(--success)' }} /> Saved
                  </>
                )}
                {saveState === 'error' && (noteError || 'Save failed')}
              </span>
            </div>

            <textarea
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              rows={16}
              placeholder="Write your notes, questions, or summaries in your own words..."
              className="w-full p-4 rounded-md border text-sm leading-relaxed bg-transparent focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          </div>
        </div>
      )}

      {/* TAB 4: ASK ASSISTIQ */}
      {activeTab === 'ask' && <AskAssistIQ documentId={doc.id} documentTitle={doc.filename} />}

      {/* Floating Chatbot Icon Button (always visible when not on Ask tab) */}
      {activeTab !== 'ask' && (
        <button
          onClick={() => setShowChatDrawer(true)}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-full shadow-lg text-sm font-medium text-white cursor-pointer transition-transform hover:scale-105"
          style={{ backgroundColor: 'var(--accent)' }}
          aria-label="Open Ask AssistIQ chatbot"
          title="Ask AssistIQ about this document"
        >
          <MessageSquare className="w-5 h-5" />
          <span className="hidden sm:inline">Ask AssistIQ</span>
        </button>
      )}

      {/* Ask AssistIQ Slide-over Drawer */}
      {showChatDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div
            className="w-full max-w-3xl h-full border-l flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-strong)' }}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
                <span className="font-semibold text-sm">Ask AssistIQ</span>
              </div>
              <button
                onClick={() => setShowChatDrawer(false)}
                className="p-1.5 rounded border cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)' }}
                aria-label="Close Ask AssistIQ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              <AskAssistIQ documentId={doc.id} documentTitle={doc.filename} />
            </div>
          </div>
        </div>
      )}

      {/* Preview Document Modal */}
      {showPreview && <DocumentPreviewModal doc={doc} onClose={() => setShowPreview(false)} />}

      {/* Concepts Slide-over Drawer */}
      {showConceptsDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div
            className="w-full max-w-lg h-full border-l flex flex-col overflow-hidden"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="font-semibold text-base">Extracted Concepts ({doc.keyConcepts?.length || 0})</h2>
              <button onClick={() => setShowConceptsDrawer(false)} className="p-1.5 rounded border cursor-pointer" style={{ borderColor: 'var(--border-subtle)' }}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {doc.keyConcepts?.length ? (
                Object.entries(
                  doc.keyConcepts.reduce((acc, c) => {
                    const cat = c.category || 'Core Concepts';
                    if (!acc[cat]) acc[cat] = [];
                    acc[cat].push(c);
                    return acc;
                  }, {})
                ).map(([category, items]) => (
                  <div key={category} className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider pb-1 border-b" style={{ color: 'var(--accent-text)', borderColor: 'var(--border-subtle)' }}>
                      {category} ({items.length})
                    </h3>
                    {items.map((c, idx) => {
                      const isSaved = bookmarkedTitles.has(c.term);
                      return (
                        <div key={idx} className="p-3.5 rounded border flex items-start justify-between gap-3" style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm">{c.term}</span>
                              {c.sourceRef && (
                                <span className="text-[11px] font-mono-num px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                                  {c.sourceRef}
                                </span>
                              )}
                            </div>
                            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                              {c.definition}
                            </p>
                          </div>
                          <button
                            onClick={() => handleBookmark(c.term, c.definition, c.sourceRef)}
                            className="p-1.5 rounded border shrink-0 cursor-pointer"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: isSaved ? 'var(--accent-text)' : 'var(--text-muted)',
                              backgroundColor: isSaved ? 'var(--accent-soft)' : 'transparent',
                            }}
                            title={isSaved ? 'Bookmarked' : 'Bookmark concept'}
                          >
                            <Bookmark className="w-3.5 h-3.5" fill={isSaved ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))
              ) : (
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No concepts extracted yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
