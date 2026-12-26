import React, { useEffect, useState } from 'react';
import { BookOpen, ArrowRight, Layers, CheckSquare, MessageSquare } from 'lucide-react';

const BRAND_GREEN = '#1B4D3E';

export default function WelcomeScreen({ onEnter }) {
  const [animateReady, setAnimateReady] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [exiting, setExiting] = useState(false);

  // Wait for initial paint & layout stability, pause ~380ms, then start the sequential reveal
  useEffect(() => {
    if (animateReady) return;
    let timerId = null;
    let rafId = requestAnimationFrame(() => {
      rafId = requestAnimationFrame(() => {
        timerId = setTimeout(() => {
          setAnimateReady(true);
        }, 380);
      });
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
    };
  }, [animateReady]);

  const handleEnterClick = () => {
    if (exiting) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onEnter();
      return;
    }
    setExiting(true);
    setTimeout(() => {
      onEnter();
    }, 380);
  };

  return (
    <div
      className={`min-h-screen flex flex-col items-center justify-center px-6 py-12 transition-opacity duration-[380ms] ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
      style={{ backgroundColor: 'var(--bg-page)', color: 'var(--text-primary)' }}
    >
      <div className="max-w-2xl w-full space-y-8 text-center">
        {/* Stage 1 — Branding: Logo (0-600ms) -> Title (500-1000ms) -> Subtitle (900-1300ms) */}
        <div className="flex flex-col items-center gap-4">
          <div
            className={`w-14 h-14 rounded-xl flex items-center justify-center shadow-sm ${
              animateReady ? 'animate-logo-in' : 'welcome-hidden'
            }`}
            style={{ backgroundColor: BRAND_GREEN, color: '#FFFFFF', animationDelay: '0ms' }}
          >
            <BookOpen className="w-7 h-7" />
          </div>
          <div>
            <h1
              className={`font-serif-editorial text-4xl sm:text-5xl font-semibold tracking-tight ${
                animateReady ? 'animate-title-in' : 'welcome-hidden'
              }`}
              style={{ animationDelay: '500ms' }}
            >
              AssistIQ
            </h1>
            <p
              className={`text-xs uppercase tracking-[0.2em] mt-2 font-medium ${
                animateReady ? 'animate-subtitle-in' : 'welcome-hidden'
              }`}
              style={{ color: 'var(--text-muted)', animationDelay: '900ms' }}
            >
              Academic Learning Workspace
            </p>
          </div>
        </div>

        {/* Stage 2 — Introduction (1400-1900ms) */}
        <p
          className={`text-base sm:text-lg leading-relaxed max-w-xl mx-auto ${
            animateReady ? 'animate-desc-in' : 'welcome-hidden'
          }`}
          style={{ color: 'var(--text-secondary)', animationDelay: '1400ms' }}
        >
          Turn dense lecture PDFs, slides, and notes into structured textbook explanations, diagrams, flashcards, and interactive quizzes.
        </p>

        {/* Stage 3 — Feature cards (2000-2900ms, staggered left to right) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left pt-2">
          <div
            className={`group p-4 rounded-lg border transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] ${
              animateReady ? 'animate-card-in' : 'welcome-hidden'
            }`}
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', animationDelay: '2000ms' }}
          >
            <div className="w-7 h-7 rounded-md flex items-center justify-center mb-2.5 bg-[#1B4D3E] text-white transition-colors duration-200 group-hover:bg-[#143B2F]">
              <MessageSquare className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-semibold">Ask AssistIQ</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Ask questions and get clear answers based on your documents.
            </p>
          </div>

          <div
            className={`group p-4 rounded-lg border transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] ${
              animateReady ? 'animate-card-in' : 'welcome-hidden'
            }`}
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', animationDelay: '2220ms' }}
          >
            <div className="w-7 h-7 rounded-md flex items-center justify-center mb-2.5 bg-[#1B4D3E] text-white transition-colors duration-200 group-hover:bg-[#143B2F]">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-semibold">Flashcards</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Review flashcards and practise what you&apos;ve learned.
            </p>
          </div>

          <div
            className={`group p-4 rounded-lg border transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] ${
              animateReady ? 'animate-card-in' : 'welcome-hidden'
            }`}
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)', animationDelay: '2440ms' }}
          >
            <div className="w-7 h-7 rounded-md flex items-center justify-center mb-2.5 bg-[#1B4D3E] text-white transition-colors duration-200 group-hover:bg-[#143B2F]">
              <CheckSquare className="w-3.5 h-3.5" />
            </div>
            <h2 className="text-sm font-semibold">Quiz &amp; Analytics</h2>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Take quizzes and track your learning progress.
            </p>
          </div>
        </div>

        {/* Stage 4 — Enter Workspace button (3000-3500ms) */}
        <div
          className={`pt-2 ${animateReady ? 'animate-cta-in' : 'welcome-hidden'}`}
          style={{ animationDelay: '3000ms' }}
        >
          <button
            onClick={handleEnterClick}
            disabled={exiting}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md text-sm font-medium text-white cursor-pointer transition-all duration-200 bg-[#1B4D3E] hover:bg-[#143B2F] hover:shadow-md active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B4D3E]"
          >
            Enter Workspace
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
