import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Shuffle,
  Download,
  RotateCcw,
  Plus,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../lib/api';
import { exportFlashcardsToAnkiTSV, exportFlashcardsToCSV } from '../lib/exporters';

export default function FlashcardsPage() {
  const [searchParams] = useSearchParams();
  const initialDocId = searchParams.get('documentId') || '';
  const initialDue = searchParams.get('due') === '1';

  const [cards, setCards] = useState([]);
  const [allCards, setAllCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState('All');
  const [dueOnly, setDueOnly] = useState(initialDue);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newDef, setNewDef] = useState('');
  const [newSubj, setNewSubj] = useState('General');

  const loadCards = async () => {
    setLoading(true);
    try {
      const full = await api.getFlashcards({ documentId: initialDocId || undefined });
      setAllCards(full);
      const filtered = await api.getFlashcards({
        documentId: initialDocId || undefined,
        subject: subject !== 'All' ? subject : undefined,
        dueOnly,
      });
      setCards(filtered);
      setIndex(0);
      setFlipped(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCards();
  }, [subject, dueOnly, initialDocId]);

  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(allCards.map((c) => c.subject || 'General')))],
    [allCards]
  );

  const currentCard = cards[index] || null;

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.code === 'Space' && currentCard) {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.code === 'ArrowRight' && index < cards.length - 1) {
        setIndex((i) => i + 1);
        setFlipped(false);
      } else if (e.code === 'ArrowLeft' && index > 0) {
        setIndex((i) => i - 1);
        setFlipped(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, index, cards.length]);

  const handleShuffle = () => {
    const copy = [...cards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setCards(copy);
    setIndex(0);
    setFlipped(false);
  };

  const handleRate = async (rating) => {
    if (!currentCard) return;
    const updated = await api.reviewFlashcard(currentCard.id, rating);
    setCards((prev) => {
      const next = prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c));
      if (dueOnly && rating > 0) {
        // Remove from due-today queue when rated Hard/Good/Easy
        const remaining = next.filter((c) => c.id !== updated.id);
        setIndex((i) => Math.min(i, Math.max(0, remaining.length - 1)));
        return remaining;
      }
      if (index < next.length - 1) setIndex(index + 1);
      return next;
    });
    setFlipped(false);
  };

  const handleCreateCard = async (e) => {
    e.preventDefault();
    if (!newTerm.trim() || !newDef.trim()) return;
    await api.createFlashcard({
      documentId: initialDocId ? Number(initialDocId) : null,
      subject: newSubj.trim() || 'General',
      term: newTerm,
      definition: newDef,
    });
    setNewTerm('');
    setNewDef('');
    setShowNewForm(false);
    loadCards();
  };

  const masteredCount = allCards.filter((c) => c.mastery_level === 'mastered').length;
  const dueCount = allCards.filter((c) => !c.due_date || c.due_date <= new Date().toISOString().slice(0, 10)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Flashcards &amp; Spaced Repetition</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            SM-2 active recall scheduler &middot; {dueCount} due today &middot; {masteredCount}/{allCards.length} mastered
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowNewForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border cursor-pointer"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Plus className="w-3.5 h-3.5" /> Add Card
          </button>
          <button
            onClick={() => exportFlashcardsToCSV(cards)}
            disabled={!cards.length}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            onClick={() => exportFlashcardsToAnkiTSV(cards)}
            disabled={!cards.length}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <Download className="w-3.5 h-3.5" /> Anki TSV
          </button>
        </div>
      </div>

      {showNewForm && (
        <form
          onSubmit={handleCreateCard}
          className="p-5 rounded-lg border space-y-3"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <h2 className="text-sm font-semibold">Create Custom Flashcard</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="Front (Term or Question)"
              className="px-3 py-2 rounded-md border text-sm bg-transparent"
              style={{ borderColor: 'var(--border-subtle)' }}
              required
            />
            <input
              type="text"
              value={newSubj}
              onChange={(e) => setNewSubj(e.target.value)}
              placeholder="Subject deck"
              className="px-3 py-2 rounded-md border text-sm bg-transparent"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
          </div>
          <textarea
            value={newDef}
            onChange={(e) => setNewDef(e.target.value)}
            rows={2}
            placeholder="Back (Definition or Answer)"
            className="w-full px-3 py-2 rounded-md border text-sm bg-transparent"
            style={{ borderColor: 'var(--border-subtle)' }}
            required
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNewForm(false)} className="px-3 py-1.5 text-xs rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 text-xs rounded font-medium text-white" style={{ backgroundColor: 'var(--accent)' }}>
              Save Card
            </button>
          </div>
        </form>
      )}

      {/* Deck Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="px-3 py-2 rounded-md border text-sm"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Subject Decks' : s}
              </option>
            ))}
          </select>

          <button
            onClick={() => setDueOnly((d) => !d)}
            className="px-3 py-2 rounded-md border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: dueOnly ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: dueOnly ? 'var(--accent)' : 'var(--border-subtle)',
              color: dueOnly ? 'var(--accent-text)' : 'var(--text-secondary)',
            }}
          >
            {dueOnly ? 'Showing: Due Today' : 'Showing: All Cards'}
          </button>
        </div>

        <button
          onClick={handleShuffle}
          disabled={cards.length < 2}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <Shuffle className="w-3.5 h-3.5" /> Shuffle Deck
        </button>
      </div>

      {/* Card Stage */}
      {loading ? (
        <div className="h-72 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
      ) : !currentCard ? (
        <div className="rounded-lg border p-12 text-center space-y-2" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          {dueOnly && allCards.length > 0 ? (
            <>
              <CheckCircle2 className="w-9 h-9 mx-auto" style={{ color: 'var(--success)' }} />
              <p className="text-base font-medium">All due revisions complete</p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                You&apos;ve reviewed every card scheduled for today. Switch to &ldquo;All Cards&rdquo; to practice ahead.
              </p>
              <button
                onClick={() => setDueOnly(false)}
                className="mt-3 px-4 py-2 rounded-md text-xs font-medium border cursor-pointer"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                Browse Full Deck
              </button>
            </>
          ) : (
            <>
              <Layers className="w-9 h-9 mx-auto" style={{ color: 'var(--text-muted)' }} />
              <p className="text-base font-medium">No flashcards in this deck</p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Upload a document in the Library or click Add Card above.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="font-mono-num">
              Card {index + 1} of {cards.length}
            </span>
            <span className="flex items-center gap-2">
              <span>{currentCard.subject || 'General'}</span>
              <span>&middot;</span>
              <span className="uppercase font-mono-num">{currentCard.mastery_level || 'new'}</span>
              {currentCard.interval_days > 0 && <span>({currentCard.interval_days}d interval)</span>}
            </span>
          </div>

          {/* Flip Card */}
          <div
            onClick={() => setFlipped((f) => !f)}
            className="perspective-1000 cursor-pointer select-none"
            role="button"
            tabIndex={0}
            aria-label="Flip flashcard"
          >
            <div
              className={`relative w-full min-h-[280px] transition-transform duration-300 transform-style-3d ${
                flipped ? 'rotate-y-180' : ''
              }`}
            >
              {/* Front */}
              <div
                className="absolute inset-0 backface-hidden rounded-xl border p-8 flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Prompt / Term
                </span>
                <p className="font-serif-editorial text-2xl text-center leading-snug my-auto">
                  {currentCard.term}
                </p>
                <span className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
                  Click or press Space to reveal answer
                </span>
              </div>

              {/* Back */}
              <div
                className="absolute inset-0 backface-hidden rotate-y-180 rounded-xl border p-8 flex flex-col justify-between"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-strong)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: 'var(--accent-text)' }}>
                    Definition / Answer
                  </span>
                  {currentCard.source_ref && (
                    <span className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                      {currentCard.source_ref}
                    </span>
                  )}
                </div>
                <p className="text-base text-center leading-relaxed my-auto" style={{ color: 'var(--text-primary)' }}>
                  {currentCard.definition}
                </p>
                <span className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
                  Rate your recall below to schedule next review
                </span>
              </div>
            </div>
          </div>

          {/* SM-2 Rating Controls */}
          <div className="grid grid-cols-4 gap-2.5">
            <button
              onClick={() => handleRate(0)}
              className="py-2.5 px-3 rounded-md border text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}
            >
              Difficult (1d)
            </button>
            <button
              onClick={() => handleRate(1)}
              className="py-2.5 px-3 rounded-md border text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--warning-soft)', borderColor: 'var(--warning)', color: 'var(--warning)' }}
            >
              Hard
            </button>
            <button
              onClick={() => handleRate(2)}
              className="py-2.5 px-3 rounded-md border text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            >
              Good
            </button>
            <button
              onClick={() => handleRate(3)}
              className="py-2.5 px-3 rounded-md border text-xs font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)' }}
            >
              Known / Easy
            </button>
          </div>

          {/* Prev / Next Navigation */}
          <div className="flex items-center justify-between pt-2">
            <button
              onClick={() => {
                setIndex((i) => Math.max(0, i - 1));
                setFlipped(false);
              }}
              disabled={index === 0}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border text-xs font-medium disabled:opacity-40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              <ChevronLeft className="w-4 h-4" /> Previous
            </button>
            <button
              onClick={() => setFlipped((f) => !f)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Flip
            </button>
            <button
              onClick={() => {
                setIndex((i) => Math.min(cards.length - 1, i + 1));
                setFlipped(false);
              }}
              disabled={index >= cards.length - 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border text-xs font-medium disabled:opacity-40 cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
            >
              Next <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
