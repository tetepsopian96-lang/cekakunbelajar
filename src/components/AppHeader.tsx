import type { AppView } from '../types';

interface AppHeaderProps {
  currentView: AppView;
  isSupabaseConfigured: boolean;
  isStudentLoggedIn: boolean;
  isAdminLoggedIn: boolean;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
}

export function AppHeader({
  currentView,
  isSupabaseConfigured,
  isStudentLoggedIn,
  isAdminLoggedIn,
  onNavigate,
  onLogout,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(isSupabaseConfigured ? 'student' : 'setup')}
          className="font-display text-base font-bold tracking-tight text-slate-900 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md whitespace-nowrap shrink-0 transition-colors"
        >
          Portal Akun Belajar
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Navigasi utama"
          className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => onNavigate('student')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
              currentView === 'student'
                ? 'text-blue-700 underline decoration-blue-700 decoration-2 underline-offset-8'
                : ''
            }`}
          >
            Portal Siswa
          </button>
          {(!isSupabaseConfigured || isAdminLoggedIn) && (
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm ${
                currentView === 'setup'
                  ? 'text-blue-700 underline decoration-blue-700 decoration-2 underline-offset-8'
                  : ''
              }`}
            >
              Panduan Setup
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {(currentView === 'student' && isStudentLoggedIn) ||
          (currentView === 'admin' && isAdminLoggedIn) ? (
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Keluar
            </button>
          ) : currentView === 'admin' ? (
            <button
              type="button"
              onClick={() => onNavigate('student')}
              className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Cek Akun Siswa
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="min-h-[38px] rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Login Admin
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
