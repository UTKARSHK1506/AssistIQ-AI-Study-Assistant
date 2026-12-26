import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Upload,
  FileText,
  Clock,
  Layers,
  CheckCircle2,
  Flame,
  ArrowRight,
  Calendar,
  BookOpen,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { api } from '../lib/api';

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api
      .getDashboard()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-lg border text-sm" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
        <strong>Unable to load dashboard:</strong> {error}
      </div>
    );
  }

  const { recentDocs = [], dueFlashcardsCount = 0, upcomingTasks = [], recentAttempts = [], todayActivity = {}, streak = 0, weeklyActivity = [] } = data || {};

  // Build last 7 days map for weekly strip
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const iso = d.toISOString().slice(0, 10);
    const match = weeklyActivity.find((w) => w.day === iso);
    return {
      iso,
      label: d.toLocaleDateString(undefined, { weekday: 'short' }),
      active: Boolean(match && (match.focus_minutes > 0 || match.reviews > 0 || match.quizzes > 0)),
      minutes: match?.focus_minutes || 0,
      reviews: match?.reviews || 0,
      quizzes: match?.quizzes || 0,
    };
  });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">AssistIQ Workspace</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Continue reading your study materials, clear due revisions, or upload a new document.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/library?upload=1')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium text-white transition-colors cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Upload className="w-4 h-4" />
            Upload Material
          </button>
        </div>
      </div>

      {/* Today's Activity + Streak + Due Revisions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <span>Today&apos;s Focus</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-semibold">{todayActivity.focusMinutes || 0} min</div>
          <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {todayActivity.quizzesTaken || 0} quizzes &middot; {todayActivity.flashcardReviews || 0} cards reviewed
          </div>
        </div>

        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <span>Due Revisions</span>
            <Layers className="w-4 h-4" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-semibold">{dueFlashcardsCount} cards</div>
          <Link to="/flashcards?due=1" className="mt-1 inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--accent-text)' }}>
            Review queue <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <span>Study Streak</span>
            <Flame className="w-4 h-4" style={{ color: streak > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-semibold">{streak} {streak === 1 ? 'day' : 'days'}</div>
          <div className="mt-2 flex items-center gap-1.5">
            {days.map((d) => (
              <div
                key={d.iso}
                title={`${d.label}: ${d.minutes}m focus, ${d.reviews} reviews, ${d.quizzes} quizzes`}
                className="flex-1 text-center"
              >
                <div
                  className="h-2 rounded-sm mb-1"
                  style={{ backgroundColor: d.active ? 'var(--accent)' : 'var(--bg-subtle)' }}
                />
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {d.label.slice(0, 2)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <span>Upcoming Tasks</span>
            <Calendar className="w-4 h-4" />
          </div>
          <div className="mt-2 font-mono-num text-2xl font-semibold">{upcomingTasks.length}</div>
          <Link to="/planner" className="mt-1 inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--accent-text)' }}>
            Open planner <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Continue Studying & Recent Summaries */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-base font-semibold">Continue Studying</h2>
              <Link to="/library" className="text-xs font-medium" style={{ color: 'var(--accent-text)' }}>
                View all documents
              </Link>
            </div>
            {recentDocs.length === 0 ? (
              <div className="p-8 text-center">
                <BookOpen className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium">No documents yet</p>
                <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Upload a PDF, DOCX, PPTX, or paste notes to start building your library.
                </p>
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {recentDocs.map((doc) => (
                  <Link
                    key={doc.id}
                    to={`/workspace/${doc.id}`}
                    className="flex items-start justify-between gap-4 px-5 py-4 hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
                        <span className="font-medium text-sm truncate">{doc.filename}</span>
                        <span
                          className="text-[11px] px-2 py-0.5 rounded border shrink-0"
                          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                        >
                          {doc.subject || 'General'}
                        </span>
                      </div>
                      {doc.summary && (
                        <p className="text-xs mt-1.5 line-clamp-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                          {doc.summary}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs block" style={{ color: 'var(--text-muted)' }}>
                        {doc.last_opened_at ? formatDistanceToNow(new Date(doc.last_opened_at + (doc.last_opened_at.includes('Z') ? '' : 'Z')), { addSuffix: true }) : 'Recently'}
                      </span>
                      <span className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                        {doc.page_count || 1} {doc.page_count === 1 ? 'page' : 'pages'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Revision Tasks & Recent Quizzes */}
        <div className="space-y-6">
          <section className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-sm font-semibold">Upcoming Revision Tasks</h2>
              <Link to="/planner" className="text-xs" style={{ color: 'var(--accent-text)' }}>
                Manage
              </Link>
            </div>
            {upcomingTasks.length === 0 ? (
              <div className="p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                No pending study tasks. Add deadlines or revision sessions in the Study Planner.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {upcomingTasks.map((t) => (
                  <div key={t.id} className="px-5 py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{t.title}</p>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {t.subject_name || 'General'} &middot; {t.priority} priority
                      </p>
                    </div>
                    {t.due_date && (
                      <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-secondary)' }}>
                        {t.due_date}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-sm font-semibold">Recent Quiz Performance</h2>
              <Link to="/analytics" className="text-xs" style={{ color: 'var(--accent-text)' }}>
                Analytics
              </Link>
            </div>
            {recentAttempts.length === 0 ? (
              <div className="p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                No quiz attempts yet. Open any document to test your comprehension.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {recentAttempts.map((a) => {
                  const pct = Math.round((a.score / (a.total_questions || 1)) * 100);
                  return (
                    <Link
                      key={a.id}
                      to={`/workspace/${a.document_id}`}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{a.filename}</p>
                        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          {a.subject || 'General'}
                        </p>
                      </div>
                      <span
                        className="font-mono-num text-xs font-semibold px-2 py-1 rounded shrink-0 flex items-center gap-1"
                        style={{
                          backgroundColor: pct >= 70 ? 'var(--success-soft)' : 'var(--warning-soft)',
                          color: pct >= 70 ? 'var(--success)' : 'var(--warning)',
                        }}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {pct}%
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
