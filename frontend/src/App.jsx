import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FocusProvider } from './context/FocusContext';
import Layout from './components/Layout';
import WelcomeScreen from './components/WelcomeScreen';
import DashboardPage from './pages/DashboardPage';
import LibraryPage from './pages/LibraryPage';
import WorkspacePage from './pages/WorkspacePage';
import FlashcardsPage from './pages/FlashcardsPage';
import QuizPage from './pages/QuizPage';
import PlannerPage from './pages/PlannerPage';
import FocusPage from './pages/FocusPage';
import AnalyticsPage from './pages/AnalyticsPage';
import BookmarksPage from './pages/BookmarksPage';

export default function App() {
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('study_theme') === 'dark');
  const [showWelcome, setShowWelcome] = useState(() => window.location.pathname === '/');
  const [justEntered, setJustEntered] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('study_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    if (!justEntered) return;
    const t = setTimeout(() => setJustEntered(false), 420);
    return () => clearTimeout(t);
  }, [justEntered]);

  if (showWelcome) {
    return (
      <WelcomeScreen
        onEnter={() => {
          setJustEntered(true);
          setShowWelcome(false);
        }}
      />
    );
  }

  return (
    <div className={justEntered ? 'animate-dashboard-enter' : ''}>
      <BrowserRouter>
        <FocusProvider>
          <Layout darkMode={darkMode} onToggleDark={() => setDarkMode((d) => !d)}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/library" element={<LibraryPage />} />
              <Route path="/workspace/:id" element={<WorkspacePage />} />
              <Route path="/flashcards" element={<FlashcardsPage />} />
              <Route path="/quiz" element={<QuizPage />} />
              <Route path="/planner" element={<PlannerPage />} />
              <Route path="/focus" element={<FocusPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/bookmarks" element={<BookmarksPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
        </FocusProvider>
      </BrowserRouter>
    </div>
  );
}
