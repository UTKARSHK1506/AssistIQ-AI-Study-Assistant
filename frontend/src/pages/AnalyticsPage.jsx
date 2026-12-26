import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../lib/api';

export default function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getAnalytics()
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 rounded-lg border bg-[var(--bg-surface)] animate-pulse" style={{ borderColor: 'var(--border-subtle)' }} />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-lg border text-sm" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
        {error}
      </div>
    );
  }

  const {
    quizProgression = [],
    studyTimeTrends = [],
    subjectPerformance = [],
    masteryBreakdown = [],
    revisionCompletion = { totalTasks: 0, completedTasks: 0 },
    weakTopics = [],
  } = data || {};

  const completionPct = revisionCompletion.totalTasks
    ? Math.round((revisionCompletion.completedTasks / revisionCompletion.totalTasks) * 100)
    : 0;

  return (
    <div className="space-y-8">
      <div className="pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Learning Analytics</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Actual performance metrics computed from your stored quizzes, flashcards, tasks, and focus sessions.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <span className="text-xs uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
            Quiz Attempts
          </span>
          <div className="mt-1 font-mono-num text-2xl font-semibold">{quizProgression.length}</div>
        </div>
        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <span className="text-xs uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
            Revision Completion
          </span>
          <div className="mt-1 font-mono-num text-2xl font-semibold">
            {revisionCompletion.completedTasks}/{revisionCompletion.totalTasks} ({completionPct}%)
          </div>
        </div>
        <div className="p-4 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <span className="text-xs uppercase tracking-wider font-medium" style={{ color: 'var(--text-muted)' }}>
            Flashcards Tracked
          </span>
          <div className="mt-1 font-mono-num text-2xl font-semibold">
            {masteryBreakdown.reduce((sum, m) => sum + (m.count || 0), 0)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Quiz Score Progression */}
        <section className="p-5 rounded-lg border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h2 className="text-sm font-semibold">Quiz Score Progression</h2>
          {quizProgression.length === 0 ? (
            <p className="text-xs py-12 text-center" style={{ color: 'var(--text-muted)' }}>
              Complete a quiz to view score trends.
            </p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizProgression.map((q, idx) => ({ ...q, label: `#${idx + 1}` }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Line type="monotone" dataKey="scorePct" name="Score %" stroke="var(--accent)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Study Time Trends */}
        <section className="p-5 rounded-lg border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h2 className="text-sm font-semibold">Focus Time Trends (Minutes)</h2>
          {studyTimeTrends.length === 0 ? (
            <p className="text-xs py-12 text-center" style={{ color: 'var(--text-muted)' }}>
              Complete a Focus Mode session to track daily study minutes.
            </p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studyTimeTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="minutes" name="Minutes" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Subject-wise Performance */}
        <section className="p-5 rounded-lg border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h2 className="text-sm font-semibold">Subject-wise Quiz Average</h2>
          {subjectPerformance.length === 0 ? (
            <p className="text-xs py-12 text-center" style={{ color: 'var(--text-muted)' }}>
              No subject quiz data yet.
            </p>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectPerformance} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <YAxis type="category" dataKey="subject" width={110} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="avg_score" name="Avg %" fill="var(--accent)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Flashcard Mastery & Weak Topics */}
        <section className="p-5 rounded-lg border space-y-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div>
            <h2 className="text-sm font-semibold mb-3">Flashcard Mastery Distribution</h2>
            {masteryBreakdown.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No flashcards available yet.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {masteryBreakdown.map((m) => (
                  <div key={m.mastery_level} className="p-3 rounded border" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-page)' }}>
                    <span className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      {m.mastery_level || 'new'}
                    </span>
                    <div className="font-mono-num text-lg font-semibold mt-0.5">{m.count}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <h2 className="text-sm font-semibold mb-3">Weak Topics (&lt; 75% Accuracy)</h2>
            {weakTopics.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                No weak topics detected yet from your detailed quiz attempts.
              </p>
            ) : (
              <div className="space-y-2">
                {weakTopics.map((t) => (
                  <div key={t.topic} className="flex items-center justify-between text-xs p-2.5 rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="font-medium">{t.topic}</span>
                    <span className="font-mono-num" style={{ color: 'var(--warning)' }}>
                      {t.correct}/{t.total} ({t.accuracy}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
