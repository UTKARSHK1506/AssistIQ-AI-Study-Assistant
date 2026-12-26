import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Clock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Sparkles,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { api } from '../lib/api';

const STORAGE_KEY = 'study_assistant_active_quiz';

export default function QuizPage() {
  const [searchParams] = useSearchParams();
  const initialDocId = searchParams.get('documentId') || '';

  const [docs, setDocs] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const [docDetail, setDocDetail] = useState(null);
  const [attempts, setAttempts] = useState([]);

  // Configuration
  const [difficulty, setDifficulty] = useState('medium');
  const [questionCount, setQuestionCount] = useState(5);
  const [timedMode, setTimedMode] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Active Quiz State (persisted to localStorage only while in-progress)
  const [quizSession, setQuizSession] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (!parsed || parsed.completed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      if (initialDocId && Number(parsed.documentId) !== Number(initialDocId)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [timeLeft, setTimeLeft] = useState(45);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getDocuments().then((list) => {
      setDocs(list);
      const validIds = new Set(list.map((d) => Number(d.id)));
      if (quizSession && !validIds.has(Number(quizSession.documentId))) {
        setQuizSession(null);
      }
      if (!selectedDocId && list.length > 0) {
        setSelectedDocId(String(list[0].id));
      }
    });
    api.getAttempts().then(setAttempts).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedDocId) return;
    api.getDocument(selectedDocId).then(setDocDetail).catch((e) => setError(e.message));
  }, [selectedDocId]);

  useEffect(() => {
    if (quizSession && !quizSession.completed) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(quizSession));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [quizSession]);

  // Per-question countdown in timed mode
  useEffect(() => {
    if (!quizSession || quizSession.completed || !quizSession.timedMode || quizSession.answeredCurrent) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [quizSession]);

  useEffect(() => {
    if (quizSession && !quizSession.completed && quizSession.timedMode && !quizSession.answeredCurrent && timeLeft === 0) {
      handleSelectOption(-1);
    }
  }, [timeLeft, quizSession]);

  const startQuiz = (questionsToUse, customTitle = null) => {
    if (!questionsToUse?.length) return;
    setQuizSession({
      documentId: Number(selectedDocId || docDetail?.id),
      documentTitle: customTitle || docDetail?.filename || 'Quiz',
      questions: questionsToUse,
      currentIndex: 0,
      selectedOption: null,
      answeredCurrent: false,
      answers: [],
      timedMode,
      difficulty,
      startedAt: Date.now(),
      completed: false,
    });
    setTimeLeft(45);
  };

  const handleGenerateFreshQuiz = async () => {
    if (!selectedDocId) return;
    setGenerating(true);
    setError('');
    try {
      const res = await api.generateQuiz(selectedDocId, { difficulty, questionCount });
      setDocDetail((prev) => (prev ? { ...prev, quiz: res.quiz } : prev));
      startQuiz(res.quiz);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleSelectOption = (optIdx) => {
    if (!quizSession || quizSession.answeredCurrent) return;
    const q = quizSession.questions[quizSession.currentIndex];
    const isCorrect = optIdx === q.correctIndex;
    const answerRecord = {
      questionId: q.id,
      question: q.question,
      options: q.options,
      selectedIndex: optIdx,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation || '',
      topic: q.topic || 'General',
    };

    setQuizSession((prev) => ({
      ...prev,
      selectedOption: optIdx,
      answeredCurrent: true,
      answers: [...prev.answers, answerRecord],
    }));
  };

  const handleNextQuestion = async () => {
    if (!quizSession) return;
    const nextIdx = quizSession.currentIndex + 1;
    if (nextIdx < quizSession.questions.length) {
      setQuizSession((prev) => ({
        ...prev,
        currentIndex: nextIdx,
        selectedOption: null,
        answeredCurrent: false,
      }));
      setTimeLeft(45);
    } else {
      const correctCount = quizSession.answers.filter((a) => a.isCorrect).length;
      const durationSeconds = Math.round((Date.now() - quizSession.startedAt) / 1000);
      try {
        await api.submitQuizAttempt({
          documentId: quizSession.documentId,
          score: correctCount,
          totalQuestions: quizSession.questions.length,
          answers: quizSession.answers,
          mode: quizSession.timedMode ? 'timed' : 'untimed',
          difficulty: quizSession.difficulty,
          durationSeconds,
        });
        api.getAttempts().then(setAttempts).catch(() => {});
      } catch (err) {
        setError(err.message);
      }
      setQuizSession((prev) => ({ ...prev, completed: true }));
    }
  };

  const handleRetryIncorrect = () => {
    if (!quizSession) return;
    const wrongIds = new Set(quizSession.answers.filter((a) => !a.isCorrect).map((a) => a.question));
    const wrongQuestions = quizSession.questions.filter((q) => wrongIds.has(q.question));
    if (wrongQuestions.length > 0) {
      startQuiz(wrongQuestions, `${quizSession.documentTitle} (Retry Incorrect)`);
    }
  };

  // Active Quiz View
  if (quizSession && !quizSession.completed) {
    const q = quizSession.questions?.[quizSession.currentIndex];
    if (!q) {
      setQuizSession(null);
      return null;
    }
    const progressPct = Math.round(((quizSession.currentIndex + (quizSession.answeredCurrent ? 1 : 0)) / quizSession.questions.length) * 100);

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
              {quizSession.documentTitle}
            </span>
            <h1 className="font-serif-editorial text-2xl font-semibold">
              Question {quizSession.currentIndex + 1} of {quizSession.questions.length}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            {quizSession.timedMode && (
              <span
                className="font-mono-num text-xs font-semibold px-2.5 py-1.5 rounded-md border flex items-center gap-1.5"
                style={{
                  backgroundColor: timeLeft <= 10 ? 'var(--danger-soft)' : 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: timeLeft <= 10 ? 'var(--danger)' : 'var(--text-primary)',
                }}
              >
                <Clock className="w-3.5 h-3.5" />
                00:{String(timeLeft).padStart(2, '0')}
              </span>
            )}
            <button
              onClick={() => setQuizSession(null)}
              className="text-xs px-2.5 py-1.5 rounded border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              Exit
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div className="h-full transition-all duration-300" style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent)' }} />
        </div>

        {/* Question Card */}
        <div className="p-6 sm:p-8 rounded-lg border space-y-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="px-2 py-0.5 rounded border" style={{ borderColor: 'var(--border-subtle)' }}>
              {q.topic || 'General'}
            </span>
            {q.sourceRef && <span className="font-mono-num">{q.sourceRef}</span>}
          </div>

          <p className="text-lg font-medium leading-relaxed">{q.question}</p>

          <div className="space-y-2.5">
            {q.options.map((opt, idx) => {
              const isSelected = quizSession.selectedOption === idx;
              const isCorrectOpt = idx === q.correctIndex;
              let borderColor = 'var(--border-subtle)';
              let bg = 'var(--bg-page)';

              if (quizSession.answeredCurrent) {
                if (isCorrectOpt) {
                  borderColor = 'var(--success)';
                  bg = 'var(--success-soft)';
                } else if (isSelected) {
                  borderColor = 'var(--danger)';
                  bg = 'var(--danger-soft)';
                }
              }

              return (
                <button
                  key={idx}
                  disabled={quizSession.answeredCurrent}
                  onClick={() => handleSelectOption(idx)}
                  className="w-full text-left p-4 rounded-md border flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:cursor-default"
                  style={{ borderColor, backgroundColor: bg }}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="font-mono-num text-xs font-semibold w-6 h-6 rounded flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
                    >
                      {['A', 'B', 'C', 'D'][idx]}
                    </span>
                    <span className="text-sm">{opt}</span>
                  </div>
                  {quizSession.answeredCurrent && isCorrectOpt && <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success)' }} />}
                  {quizSession.answeredCurrent && isSelected && !isCorrectOpt && <XCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--danger)' }} />}
                </button>
              );
            })}
          </div>

          {quizSession.answeredCurrent && (
            <div className="pt-4 border-t space-y-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="p-3.5 rounded-md text-xs leading-relaxed" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                <strong className="block mb-1">
                  {quizSession.selectedOption === q.correctIndex
                    ? 'Correct'
                    : quizSession.selectedOption === -1
                    ? 'Time expired'
                    : 'Incorrect'}
                </strong>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {q.explanation || `The correct answer is "${q.options[q.correctIndex]}".`}
                </span>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleNextQuestion}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {quizSession.currentIndex < quizSession.questions.length - 1 ? 'Next Question' : 'Finish Quiz'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Completed Quiz Review View
  if (quizSession && quizSession.completed) {
    const correctCount = quizSession.answers.filter((a) => a.isCorrect).length;
    const total = quizSession.questions.length;
    const pct = Math.round((correctCount / (total || 1)) * 100);
    const incorrectAnswers = quizSession.answers.filter((a) => !a.isCorrect);

    // Topic breakdown
    const topicStats = {};
    quizSession.answers.forEach((a) => {
      if (!topicStats[a.topic]) topicStats[a.topic] = { correct: 0, total: 0 };
      topicStats[a.topic].total += 1;
      if (a.isCorrect) topicStats[a.topic].correct += 1;
    });

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="p-6 sm:p-8 rounded-lg border text-center space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <span className="text-xs uppercase tracking-wider font-semibold" style={{ color: 'var(--text-muted)' }}>
            Quiz Complete &middot; {quizSession.documentTitle}
          </span>
          <div className="font-mono-num text-4xl font-bold" style={{ color: pct >= 70 ? 'var(--success)' : 'var(--warning)' }}>
            {pct}%
          </div>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            You answered {correctCount} of {total} questions correctly.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {incorrectAnswers.length > 0 && (
              <button
                onClick={handleRetryIncorrect}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry {incorrectAnswers.length} Incorrect
              </button>
            )}
            <button
              onClick={() => setQuizSession(null)}
              className="px-4 py-2 rounded-md text-xs font-medium border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Back to Quiz Setup
            </button>
          </div>
        </div>

        {/* Topic-wise Performance */}
        <div className="p-5 rounded-lg border space-y-3" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h2 className="text-sm font-semibold">Topic Breakdown</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(topicStats).map(([topic, s]) => (
              <div key={topic} className="p-3 rounded border flex items-center justify-between text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="font-medium">{topic}</span>
                <span className="font-mono-num">
                  {s.correct}/{s.total} ({Math.round((s.correct / s.total) * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Review Incorrect Answers */}
        {incorrectAnswers.length > 0 && (
          <div className="p-5 rounded-lg border space-y-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
            <h2 className="text-sm font-semibold">Review Incorrect Answers</h2>
            <div className="space-y-4">
              {incorrectAnswers.map((a, i) => (
                <div key={i} className="p-4 rounded-md border space-y-2" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-page)' }}>
                  <p className="text-sm font-medium">{a.question}</p>
                  <p className="text-xs" style={{ color: 'var(--danger)' }}>
                    Your answer: {a.selectedIndex >= 0 ? a.options[a.selectedIndex] : 'Timed out'}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--success)' }}>
                    Correct answer: {a.options[a.correctIndex]}
                  </p>
                  {a.explanation && (
                    <p className="text-xs pt-1" style={{ color: 'var(--text-secondary)' }}>
                      {a.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Setup & History View
  return (
    <div className="space-y-6">
      <div className="pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Quiz Engine</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Configure difficulty, question count, and timing, or review your historical quiz attempts.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-md border text-sm" style={{ backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-6 rounded-lg border space-y-5" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <h2 className="text-base font-semibold">Start a Session</h2>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Select Document
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="w-full px-3 py-2 rounded-md border text-sm"
              style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.subject || 'General'})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="w-full px-3 py-2 rounded-md border text-sm"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Question Count
              </label>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md border text-sm"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value={5}>5 Questions</option>
                <option value={8}>8 Questions</option>
                <option value={10}>10 Questions</option>
                <option value={15}>15 Questions</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Mode
              </label>
              <select
                value={timedMode ? 'timed' : 'untimed'}
                onChange={(e) => setTimedMode(e.target.value === 'timed')}
                className="w-full px-3 py-2 rounded-md border text-sm"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="timed">Timed (45s / Q)</option>
                <option value="untimed">Untimed</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={() => startQuiz(docDetail?.quiz || [])}
              disabled={!docDetail?.quiz?.length || generating}
              className="px-4 py-2.5 rounded-md text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Start Saved Quiz ({docDetail?.quiz?.length || 0} Qs)
            </button>
            <button
              onClick={handleGenerateFreshQuiz}
              disabled={!selectedDocId || generating}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md text-sm font-medium border cursor-pointer disabled:opacity-50"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? 'Generating...' : `Generate ${questionCount} ${difficulty} Qs`}
            </button>
          </div>
        </div>

        {/* Historical Attempts */}
        <div className="lg:col-span-5 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="px-5 py-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <h2 className="text-sm font-semibold">Historical Attempts</h2>
          </div>
          {attempts.length === 0 ? (
            <div className="p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              No quiz attempts recorded yet.
            </div>
          ) : (
            <div className="divide-y max-h-96 overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
              {attempts.slice(0, 12).map((a) => {
                const pct = Math.round((a.score / (a.total_questions || 1)) * 100);
                return (
                  <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{a.filename}</p>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {new Date(a.created_at).toLocaleDateString()} &middot; {a.mode || 'untimed'}
                      </p>
                    </div>
                    <span className="font-mono-num text-xs font-semibold shrink-0">
                      {a.score}/{a.total_questions} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
