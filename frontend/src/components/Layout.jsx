import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderOpen,
  Layers,
  CheckSquare,
  Calendar,
  Timer,
  BarChart2,
  Bookmark,
  Sun,
  Moon,
  Menu,
  X,
  BookOpen,
} from 'lucide-react';
import { useFocus } from '../context/FocusContext';
import GlobalChatDrawer from './GlobalChatDrawer';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/library', label: 'Document Library', icon: FolderOpen },
  { to: '/flashcards', label: 'Flashcards', icon: Layers },
  { to: '/quiz', label: 'Quiz Engine', icon: CheckSquare },
  { to: '/planner', label: 'Study Planner', icon: Calendar },
  { to: '/focus', label: 'Focus Mode', icon: Timer },
  { to: '/analytics', label: 'Analytics', icon: BarChart2 },
  { to: '/bookmarks', label: 'Bookmarks', icon: Bookmark },
];

export default function Layout({ children, darkMode, onToggleDark }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { secondsLeft, isRunning, mode } = useFocus();
  const navigate = useNavigate();
  const location = useLocation();
  const isWorkspace = location.pathname.startsWith('/workspace/');

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between py-6 px-4">
      <div>
        <div className="flex items-center justify-between px-2 mb-8">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent)', color: '#FFFFFF' }}
            >
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="flex flex-col justify-center">
              <span className="font-serif-editorial text-lg font-semibold tracking-tight block leading-tight">
                AssistIQ
              </span>
              <span className="text-[11px] uppercase tracking-wider block leading-tight" style={{ color: 'var(--text-muted)' }}>
                Learning Workspace
              </span>
            </div>
          </div>
          <button
            className="lg:hidden p-1.5 rounded-md"
            style={{ color: 'var(--text-secondary)' }}
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  isActive ? '' : 'hover:opacity-90'
                }`
              }
              style={({ isActive }) => ({
                backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
              })}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        {isRunning && (
          <button
            onClick={() => {
              setMobileOpen(false);
              navigate('/focus');
            }}
            className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium border transition-colors"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent-text)',
            }}
          >
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
              {mode === 'focus' ? 'Focus' : 'Break'} active
            </span>
            <span className="font-mono-num font-semibold">
              {mins}:{secs}
            </span>
          </button>
        )}

        <button
          onClick={onToggleDark}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md text-sm transition-colors border"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="flex items-center gap-2">
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {darkMode ? 'Light Paper' : 'Dark Slate'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--bg-page)', color: 'var(--text-primary)' }}>
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:block w-64 shrink-0 border-r sticky top-0 h-screen"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside
            className="relative w-64 max-w-[80vw] h-full border-r z-10"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className="lg:hidden flex items-center justify-between px-4 py-3 border-b sticky top-0 z-30"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-md border"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-serif-editorial text-base font-semibold">AssistIQ</span>
          <div className="w-8" />
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">{children}</main>
      </div>

      {!isWorkspace && <GlobalChatDrawer />}
    </div>
  );
}
