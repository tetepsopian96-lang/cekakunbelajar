import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Loader2, Lock } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { validateNumericId } from '../lib/excelMerge';
import type { StudentLoginRecord } from '../types';

interface StudentLoginViewProps {
  isConfigured: boolean;
  onLoginSuccess: (student: StudentLoginRecord) => void;
  onOpenAdmin: () => void;
  onOpenSetup: () => void;
}

const GENERIC_LOGIN_ERROR =
  'NISN atau NIS tidak ditemukan / tidak cocok. Pastikan data sudah benar atau hubungi admin sekolah.';

export function StudentLoginView({
  isConfigured,
  onLoginSuccess,
  onOpenAdmin,
  onOpenSetup,
}: StudentLoginViewProps) {
  const [nisn, setNisn] = useState('');
  const [nis, setNis] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const checkNisn = validateNumericId(nisn);
    const checkNis = validateNumericId(nis);

    if (!checkNisn.valid) {
      setError('NISN wajib diisi dan hanya boleh berisi angka (tanpa huruf atau tanda baca).');
      return;
    }
    if (!checkNis.valid) {
      setError('NIS wajib diisi dan hanya boleh berisi angka (tanpa huruf atau tanda baca).');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError(
        'Koneksi database Supabase belum diatur. Buka halaman Panduan Setup untuk menghubungkan aplikasi.'
      );
      return;
    }

    setLoading(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('verify_student_login', {
        p_nisn: checkNisn.clean,
        p_nis: checkNis.clean,
      });

      if (rpcError) {
        setError(GENERIC_LOGIN_ERROR);
        return;
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row || !row.nisn) {
        setError(GENERIC_LOGIN_ERROR);
        return;
      }

      onLoginSuccess({
        id: row.id,
        nisn: String(row.nisn),
        nis: String(row.nis),
        nama_lengkap: String(row.nama_lengkap),
        kelas: String(row.kelas),
        email: String(row.email),
        password_awal: row.password_awal ? String(row.password_awal) : null,
        status_akun: row.status_akun === 'Aktif' ? 'Aktif' : 'Belum Aktif',
        catatan_admin: row.catatan_admin ? String(row.catatan_admin) : null,
      });
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-14">
      <div className="grid items-stretch gap-6 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Introduction (splits compact heading above form on mobile) */}
        <section className="flex flex-col justify-center lg:col-span-6 lg:order-1">
          <h1
            className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Portal Cek Akun Belajar Siswa
          </h1>
          <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-600 sm:mt-4 sm:text-base">
            Temukan alamat email dan informasi awal akun belajar Anda secara mandiri menggunakan
            kombinasi NISN dan NIS resmi dari sekolah.
          </p>

          <dl className="mt-8 hidden divide-y divide-slate-200 border-t border-b border-slate-200 text-sm lg:block">
            <div className="grid grid-cols-3 gap-4 py-3.5">
              <dt className="font-semibold text-slate-900">01. Masuk Cepat</dt>
              <dd className="col-span-2 text-slate-600">
                Masukkan NISN dan NIS tanpa spasi. Angka nol di depan tetap terbaca utuh.
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-4 py-3.5">
              <dt className="font-semibold text-slate-900">02. Data Pribadi Aman</dt>
              <dd className="col-span-2 text-slate-600">
                Sesi hanya tampil di layar saat ini dan tidak disimpan di memori browser.
              </dd>
            </div>
            <div className="grid grid-cols-3 gap-4 py-3.5">
              <dt className="font-semibold text-slate-900">03. Laporkan Kendala</dt>
              <dd className="col-span-2 text-slate-600">
                Jika email atau data diri keliru, kirim laporan langsung ke admin sekolah.
              </dd>
            </div>
          </dl>
        </section>

        {/* Right Primary Login Card */}
        <section className="flex flex-col justify-center lg:col-span-6 lg:order-2">
          <div className="w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <div className="mb-5 sm:mb-6">
              <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl">
                Masuk dengan NISN &amp; NIS
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Pastikan data sesuai dengan buku leger atau kartu pelajar Anda.
              </p>
            </div>

            {!isConfigured && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 sm:mb-5 sm:p-4 sm:text-sm">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">Database Supabase belum dihubungkan</p>
                    <p className="mt-0.5 text-amber-800 sm:mt-1">
                      Tambahkan <span className="font-mono text-[11px] sm:text-xs">VITE_SUPABASE_URL</span> dan{' '}
                      <span className="font-mono text-[11px] sm:text-xs">VITE_SUPABASE_ANON_KEY</span> agar siswa
                      dapat memeriksa akun belajar.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenSetup}
                      className="mt-2 text-xs font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-700"
                    >
                      Buka Panduan Konfigurasi
                    </button>
                  </div>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="student-nisn"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
                >
                  NISN
                </label>
                <input
                  id="student-nisn"
                  name="nisn"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Contoh: 0051234567"
                  value={nisn}
                  onChange={(e) => {
                    setNisn(e.target.value);
                    if (error) setError(null);
                  }}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-base text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 tabular-nums transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="student-nis"
                  className="mb-1.5 block text-sm font-semibold text-slate-800"
                >
                  NIS
                </label>
                <input
                  id="student-nis"
                  name="nis"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Contoh: 2401001"
                  value={nis}
                  onChange={(e) => {
                    setNis(e.target.value);
                    if (error) setError(null);
                  }}
                  className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-base text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 tabular-nums transition-colors"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 animate-fade-in"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <p className="leading-snug">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="min-h-[48px] w-full flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 active:scale-[0.99] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Memeriksa Data...</span>
                  </>
                ) : (
                  <>
                    <span>Cek Akun Belajar</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Tanpa penyimpanan lokal</span>
              </span>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="font-semibold text-slate-700 hover:text-blue-700 underline-offset-4 hover:underline"
              >
                Login Admin
              </button>
            </div>
          </div>
        </section>

        {/* Mobile-only summary list below the primary login card */}
        <dl className="divide-y divide-slate-200 border-t border-b border-slate-200 text-sm lg:hidden">
          <div className="py-3">
            <dt className="font-semibold text-slate-900">01. Masuk Cepat</dt>
            <dd className="mt-0.5 text-xs text-slate-600">
              Masukkan NISN dan NIS tanpa spasi. Angka nol di depan tetap terbaca utuh.
            </dd>
          </div>
          <div className="py-3">
            <dt className="font-semibold text-slate-900">02. Data Pribadi Aman</dt>
            <dd className="mt-0.5 text-xs text-slate-600">
              Sesi hanya tampil di layar saat ini dan tidak disimpan di memori browser.
            </dd>
          </div>
          <div className="py-3">
            <dt className="font-semibold text-slate-900">03. Laporkan Kendala</dt>
            <dd className="mt-0.5 text-xs text-slate-600">
              Jika email atau data diri keliru, kirim laporan langsung ke admin sekolah.
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
