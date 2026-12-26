import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

const FocusContext = createContext(null);

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.08, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.55);
    });
  } catch {
    // Ignore audio errors
  }
}

export function FocusProvider({ children }) {
  const [durations, setDurations] = useState(() => {
    try {
      const saved = localStorage.getItem('study_focus_durations');
      return saved ? JSON.parse(saved) : { focus: 25, short: 5, long: 15 };
    } catch {
      return { focus: 25, short: 5, long: 15 };
    }
  });

  const [mode, setMode] = useState('focus'); // focus | short | long
  const [secondsLeft, setSecondsLeft] = useState(durations.focus * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState({ id: null, name: 'General' });
  const [sessionHistory, setSessionHistory] = useState([]);
  const [todayMinutes, setTodayMinutes] = useState(0);
  const completedRef = useRef(false);

  const refreshSessions = async () => {
    try {
      const data = await api.getFocusSessions();
      setSessionHistory(data.sessions || []);
      setTodayMinutes(data.todayMinutes || 0);
    } catch {
      // Ignore initial fetch errors if backend offline
    }
  };

  useEffect(() => {
    refreshSessions();
  }, []);

  useEffect(() => {
    localStorage.setItem('study_focus_durations', JSON.stringify(durations));
  }, [durations]);

  useEffect(() => {
    if (!isRunning) return;
    completedRef.current = false;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning]);

  useEffect(() => {
    if (secondsLeft === 0 && isRunning && !completedRef.current) {
      completedRef.current = true;
      setIsRunning(false);
      if (soundEnabled) playChime();
      const mins = durations[mode];
      api
        .createFocusSession({
          subjectId: selectedSubject.id,
          subjectName: selectedSubject.name,
          durationMinutes: mins,
          sessionType: mode,
        })
        .then(() => refreshSessions())
        .catch(() => {});
    }
  }, [secondsLeft, isRunning, mode, durations, soundEnabled, selectedSubject]);

  const switchMode = (newMode) => {
    setIsRunning(false);
    setMode(newMode);
    setSecondsLeft(durations[newMode] * 60);
  };

  const resetTimer = () => {
    setIsRunning(false);
    setSecondsLeft(durations[mode] * 60);
  };

  const updateDuration = (targetMode, minutes) => {
    const clamped = Math.min(Math.max(Number(minutes) || 1, 1), 120);
    const next = { ...durations, [targetMode]: clamped };
    setDurations(next);
    if (targetMode === mode && !isRunning) {
      setSecondsLeft(clamped * 60);
    }
  };

  return (
    <FocusContext.Provider
      value={{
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
        refreshSessions,
      }}
    >
      {children}
    </FocusContext.Provider>
  );
}

export function useFocus() {
  return useContext(FocusContext);
}
