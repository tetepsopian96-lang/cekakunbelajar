import { useCallback, useEffect, useState } from 'react';
import { AppHeader } from './components/AppHeader';
import { StudentLoginView } from './components/StudentLoginView';
import { StudentDashboardView } from './components/StudentDashboardView';
import { AdminLoginView } from './components/AdminLoginView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { SetupGuideView } from './components/SetupGuideView';
import { Toast, type ToastMessage } from './components/ui/Toast';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabaseClient';
import { clearInMemoryStorage } from './lib/inMemoryStorage';
import type { AppView, StudentLoginRecord } from './types';

export default function App() {
  // Jika env vars Supabase belum diatur, langsung tampilkan panduan konfigurasi
  const [view, setView] = useState<AppView>(isSupabaseConfigured ? 'student' : 'setup');

  // Data login siswa murni disimpan di React state (RAM saja)
  const [studentSession, setStudentSession] = useState<StudentLoginRecord | null>(null);

  // Status sesi admin (hanya hidup di RAM lewat inMemoryStorage Supabase Auth)
  const [adminEmail, setAdminEmail] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setAdminEmail(null);
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  async function handleLogout() {
    if (view === 'admin' || adminEmail) {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
      clearInMemoryStorage();
      setAdminEmail(null);
      showToast('info', 'Sesi admin telah ditutup dan dihapus dari memori.');
      setView('student');
      return;
    }

    setStudentSession(null);
    showToast('info', 'Anda telah keluar. Data login siswa telah dihapus dari layar.');
  }

  function handleStudentLogout() {
    setStudentSession(null);
    showToast('info', 'Anda telah keluar.');
  }

  const showSetupMenu = !isSupabaseConfigured || Boolean(adminEmail);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9FC] text-slate-900">
      <AppHeader
        currentView={view}
        isSupabaseConfigured={isSupabaseConfigured}
        isStudentLoggedIn={Boolean(studentSession)}
        isAdminLoggedIn={Boolean(adminEmail)}
        onNavigate={(nextView) => setView(nextView)}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {view === 'setup' && showSetupMenu && (
          <SetupGuideView
            onOpenStudent={() => setView('student')}
            onNotify={showToast}
          />
        )}

        {view === 'student' &&
          (studentSession ? (
            <StudentDashboardView
              student={studentSession}
              onLogout={handleStudentLogout}
              onNotify={showToast}
            />
          ) : (
            <StudentLoginView
              isConfigured={isSupabaseConfigured}
              onLoginSuccess={(student) => {
                setStudentSession(student);
                showToast('success', `Selamat datang, ${student.nama_lengkap}.`);
              }}
              onOpenAdmin={() => setView('admin')}
              onOpenSetup={() => setView('setup')}
            />
          ))}

        {view === 'admin' &&
          (adminEmail ? (
            <AdminDashboardView adminEmail={adminEmail} onNotify={showToast} />
          ) : (
            <AdminLoginView
              isConfigured={isSupabaseConfigured}
              onAdminAuthenticated={(email) => {
                setAdminEmail(email);
                showToast('success', 'Berhasil masuk sebagai admin sekolah.');
              }}
              onBackToStudent={() => setView('student')}
              onOpenSetup={() => setView('setup')}
            />
          ))}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>Portal Cek Akun Belajar Siswa</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => setView('student')}
              className="hover:text-slate-900 transition-colors"
            >
              Portal Siswa
            </button>
            <button
              type="button"
              onClick={() => setView('admin')}
              className="hover:text-slate-900 transition-colors"
            >
              Login Admin
            </button>
            {showSetupMenu && (
              <button
                type="button"
                onClick={() => setView('setup')}
                className="hover:text-slate-900 transition-colors"
              >
                Panduan Setup
              </button>
            )}
          </div>
        </div>
      </footer>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
