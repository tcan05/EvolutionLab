import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { ShortcutsPopover } from './components/ShortcutsPopover.tsx';
import { SandboxPage } from './pages/SandboxPage.tsx';
import { LabPage } from './pages/LabPage.tsx';

export function App() {
  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-[var(--bg-void)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[var(--accent-solid)] focus:px-3 focus:py-1.5 focus:text-sm focus:font-medium focus:text-[var(--accent-fg)]"
      >
        Skip to simulation workspace
      </a>

      <header className="h-12 shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5 text-[var(--accent-text)]"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <path d="M12 3.5c4.6 0 8.5 3.6 8.5 8.2 0 4.8-3.4 8.8-8.3 8.8-4.7 0-8.7-3.4-8.7-8.4C3.5 7.2 7.3 3.5 12 3.5Z" />
              <circle cx="11.5" cy="11.5" r="2.6" fill="currentColor" stroke="none" opacity="0.85" />
              <circle cx="15.8" cy="8.4" r="1.1" fill="currentColor" stroke="none" opacity="0.6" />
            </svg>
            <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              EvoLab
            </span>
          </div>

          <nav aria-label="Primary" className="flex items-center gap-1">
            <NavLink
              to="/sandbox"
              className={({ isActive }) =>
                `evo-pressable rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              Sandbox
            </NavLink>
            <NavLink
              to="/lab"
              className={({ isActive }) =>
                `evo-pressable rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              Experiment Lab
            </NavLink>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline text-xs text-[var(--text-muted)]">
            Evolution &amp; Natural Selection
          </span>
          <ShortcutsPopover />
        </div>
      </header>

      <main id="main-content" className="relative flex-1 min-h-0 overflow-hidden">
        <Routes>
          <Route path="/" element={<Navigate to="/sandbox" replace />} />
          <Route path="/sandbox" element={<SandboxPage />} />
          <Route path="/lab" element={<LabPage />} />
          <Route path="*" element={<Navigate to="/sandbox" replace />} />
        </Routes>
      </main>
    </div>
  );
}
