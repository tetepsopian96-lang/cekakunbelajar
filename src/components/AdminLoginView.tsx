import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabaseClient';

interface AdminLoginViewProps {
  isConfigured: boolean;
  onAdminAuthenticated: (email: string) => void;
  onBackToStudent: () => void;
  onOpenSetup: () => void;
}

export function AdminLoginView({
  isConfigured,
  onAdminAuthenticated,
  onBackToStudent,
  onOpenSetup,
}: AdminLoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Email dan password admin wajib diisi.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(
        'Database Supabase belum diatur. Buka Panduan Setup untuk menambahkan konfigurasi.'
      );
      return;
    }

    setLoading(true);
    try {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInError || !signInData.session) {
        setError('Email atau password admin tidak valid.');
        return;
      }

      // Wajib verifikasi hak akses admin melalui RPC is_admin()
      const { data: isAdminResult, error: adminCheckError } = await supabase.rpc('is_admin');

      if (adminCheckError || isAdminResult !== true) {
        await supabase.auth.signOut();
        setError(
          'Akses ditolak. Akun ini tidak terdaftar sebagai admin sekolah di tabel admin_users.'
        );
        return;
      }

      onAdminAuthenticated(signInData.user?.email ?? cleanEmail);
    } catch {
      setError('Tidak dapat terhubung ke server autentikasi. Coba beberapa saat lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col justify-center px-4 py-10 sm:py-16 animate-fade-in">
      <button
        type="button"
        onClick={onBackToStudent}
        className="mb-5 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Kembali ke Portal Siswa</span>
      </button>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </div>

        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900">
          Login Admin Sekolah
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
          Kelola impor Excel, data akun belajar siswa, dan laporan kendala. Sesi login hanya aktif
          di RAM selama tab terbuka.
        </p>

        {!isConfigured && (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
            <p className="font-semibold">Konfigurasi Supabase belum aktif</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-800">
              Atur <span className="font-mono">VITE_SUPABASE_URL</span> dan{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> terlebih dahulu.
            </p>
            <button
              type="button"
              onClick={onOpenSetup}
              className="mt-2 text-xs font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-700"
            >
              Lihat Panduan Setup
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label
              htmlFor="admin-email"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Email Admin
            </label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              placeholder="admin@sekolah.sch.id"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Masukkan password admin"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-4 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <p className="leading-snug">{error}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[46px] w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-colors disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Memverifikasi Akses...</span>
              </>
            ) : (
              <span>Masuk ke Dashboard Admin</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
