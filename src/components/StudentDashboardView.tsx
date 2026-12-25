import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Flag,
  LogOut,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import type { StudentLoginRecord } from '../types';
import { ReportIssueModal } from './ReportIssueModal';

interface StudentDashboardViewProps {
  student: StudentLoginRecord;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const LOGIN_GUIDE_STEPS = [
  {
    number: '1',
    title: 'Buka Google Mail atau Akun Google',
    detail:
      'Kunjungi mail.google.com melalui browser di HP atau laptop, lalu pilih opsi "Tambahkan akun" atau "Masuk".',
  },
  {
    number: '2',
    title: 'Masukkan Email & Password Awal',
    detail:
      'Salin alamat email akun belajar dan password awal dari kartu di atas, lalu tempelkan dengan teliti tanpa spasi berlebih.',
  },
  {
    number: '3',
    title: 'Buat Password Baru yang Kuat',
    detail:
      'Pada login pertama, Google akan mewajibkan Anda membuat password baru. Gunakan minimal 8 karakter gabungan huruf besar, kecil, angka, dan simbol.',
  },
  {
    number: '4',
    title: 'Catat Password di Tempat Aman',
    detail:
      'Simpan password baru Anda di catatan pribadi yang aman dan jangan bagikan kepada orang lain.',
  },
];

export function StudentDashboardView({
  student,
  onLogout,
  onNotify,
}: StudentDashboardViewProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);

  const isActive = student.status_akun === 'Aktif';
  const hasPassword = Boolean(student.password_awal && student.password_awal.trim().length > 0);

  async function handleCopy(field: 'email' | 'password', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      onNotify('success', 'Tersalin!');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      onNotify('error', 'Gagal menyalin otomatis. Silakan blok dan salin secara manual.');
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10 animate-fade-in">
      {/* Identity Header Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Data Akun Belajar Siswa</p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {student.nama_lengkap}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
              <span className="font-semibold text-slate-800">Kelas {student.kelas}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums">NISN {student.nisn}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums">NIS {student.nis}</span>
            </div>
          </div>

          <div
            className={`inline-flex w-fit items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 ${
              isActive
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {isActive ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            ) : (
              <Clock className="h-4 w-4 text-amber-700" aria-hidden="true" />
            )}
            <span>{student.status_akun}</span>
          </div>
        </div>

        {/* Credentials Section separated by subtle hairline dividers */}
        <div className="mt-7 divide-y divide-slate-200 border-t border-slate-200">
          {/* Email Row */}
          <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Alamat Email Akun Belajar</span>
              </p>
              {student.email.trim().length > 0 ? (
                <p className="mt-1.5 break-all font-mono text-base font-semibold text-slate-900 sm:text-lg">
                  {student.email}
                </p>
              ) : (
                <p className="mt-1.5 text-sm text-amber-800 leading-relaxed">
                  Email akun belajar belum dilengkapi admin sekolah. Silakan cek kembali nanti atau
                  kirim laporan kendala di bawah.
                </p>
              )}
            </div>
            {student.email.trim().length > 0 && (
              <button
                type="button"
                onClick={() => handleCopy('email', student.email)}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedField === 'email' ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    <span>Salin Email</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Password Row */}
          <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">Password Awal</p>
              {hasPassword ? (
                <p className="mt-1.5 font-mono text-base font-semibold text-slate-900 sm:text-lg tracking-wide">
                  {showPassword ? student.password_awal : '••••••••••••'}
                </p>
              ) : (
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  Password awal tidak tersedia — gunakan password Anda saat ini atau lapor ke admin.
                </p>
              )}
            </div>
            {hasPassword && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan password awal' : 'Lihat password awal'}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                      <span>Sembunyikan</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4" aria-hidden="true" />
                      <span>Lihat</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy('password', student.password_awal ?? '')}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap"
                >
                  {copiedField === 'password' ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Optional Admin Note */}
          {student.catatan_admin && (
            <div className="py-5">
              <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <div>
                  <span className="font-semibold text-slate-900">Catatan Admin: </span>
                  <span>{student.catatan_admin}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        <div className="mt-2 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors whitespace-nowrap"
          >
            <Flag className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>Lapor ke Admin jika Data Salah</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </section>

      {/* Accordion Guide: Login & Ganti Password */}
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setGuideOpen((prev) => !prev)}
          aria-expanded={guideOpen}
          className="flex w-full min-h-[56px] items-center justify-between gap-4 px-6 py-4 text-left hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 transition-colors"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Panduan Login &amp; Ganti Password
            </h2>
            <p className="text-xs text-slate-500">4 langkah praktis mengaktifkan akun belajar Anda</p>
          </div>
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-200 ${
              guideOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {guideOpen && (
          <ol className="divide-y divide-slate-100 border-t border-slate-200 px-6">
            {LOGIN_GUIDE_STEPS.map((step) => (
              <li key={step.number} className="flex gap-4 py-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-800 tabular-nums">
                  {step.number}
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <ReportIssueModal
        open={reportOpen}
        student={student}
        onClose={() => setReportOpen(false)}
        onSubmitted={() => {
          setReportOpen(false);
          onNotify('success', 'Laporan kendala berhasil dikirim ke admin sekolah.');
        }}
      />
    </div>
  );
}
