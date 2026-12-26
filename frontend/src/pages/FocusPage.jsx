import React, { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Volume2, VolumeX, Clock } from 'lucide-react';
import { useFocus } from '../context/FocusContext';
import { api } from '../lib/api';

export default function FocusPage() {
  const {
    mode,
    durations,
    secondsLeft,
    isRunning,
    soundEnabled,
    selectedSubject,
    sessionHistory,
    todayMinutes,
    setIsRunning,
    setSoundEnabled,
    setSelectedSubject,
    switchMode,
    resetTimer,
    updateDuration,
  } = useFocus();

  const [subjects, setSubjects] = useState([]);

  useEffect(() => {
    api.getSubjects().then(setSubjects).catch(() => {});
  }, []);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div>
          <h1 className="font-serif-editorial text-3xl font-semibold tracking-tight">Focus Mode</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Distraction-free Pomodoro timer. Your session continues running if you switch pages.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono-num px-3 py-2 rounded-md border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <Clock className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
          Today: <strong>{todayMinutes} min</strong>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Timer Card */}
        <div className="lg:col-span-7 p-8 rounded-lg border text-center space-y-6" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="inline-flex rounded-md p-1 border" style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}>
            {[
              { id: 'focus', label: 'Focus' },
              { id: 'short', label: 'Short Break' },
              { id: 'long', label: 'Long Break' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => switchMode(m.id)}
                className="px-4 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: mode === m.id ? 'var(--bg-surface)' : 'transparent',
                  color: mode === m.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="font-mono-num text-6xl sm:text-7xl font-semibold tracking-tight py-4">
            {mins}:{secs}
          </div>

          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => setIsRunning((r) => !r)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-md text-sm font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {isRunning ? 'Pause' : 'Start Session'}
            </button>
            <button
              onClick={resetTimer}
              className="p-2.5 rounded-md border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)' }}
              aria-label="Reset timer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-2.5 rounded-md border cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: soundEnabled ? 'var(--accent-text)' : 'var(--text-muted)' }}
              aria-label="Toggle sound notification"
              title={soundEnabled ? 'Sound notification on' : 'Sound notification muted'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
          </div>

          {/* Settings Row */}
          <div className="pt-6 border-t grid grid-cols-1 sm:grid-cols-4 gap-3 text-left" style={{ borderColor: 'var(--border-subtle)' }}>
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                Subject
              </label>
              <select
                value={selectedSubject.name}
                onChange={(e) => {
                  const found = subjects.find((s) => s.name === e.target.value);
                  setSelectedSubject({ id: found?.id || null, name: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 rounded border text-xs"
                style={{ backgroundColor: 'var(--bg-page)', borderColor: 'var(--border-subtle)' }}
              >
                <option value="General">General</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                Focus (min)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={durations.focus}
                onChange={(e) => updateDuration('focus', e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs font-mono-num bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                Short Break
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={durations.short}
                onChange={(e) => updateDuration('short', e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs font-mono-num bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
                Long Break
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={durations.long}
                onChange={(e) => updateDuration('long', e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs font-mono-num bg-transparent"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>
        </div>

        {/* Session History */}
        <div className="lg:col-span-5 rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}>
          <div className="px-5 py-4 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
            <h2 className="text-sm font-semibold">Recent Sessions</h2>
          </div>
          {sessionHistory.length === 0 ? (
            <div className="p-5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Complete a focus or break session to record your study log.
            </div>
          ) : (
            <div className="divide-y max-h-96 overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
              {sessionHistory.map((s) => (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium capitalize">{s.session_type} &middot; {s.subject_name || 'General'}</p>
                    <p style={{ color: 'var(--text-muted)' }}>{new Date(s.completed_at).toLocaleString()}</p>
                  </div>
                  <span className="font-mono-num font-semibold">{s.duration_minutes} min</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
