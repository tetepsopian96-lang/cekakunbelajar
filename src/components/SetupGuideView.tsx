import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { SUPABASE_SCHEMA_SQL } from '../lib/supabaseSchemaSql';
import { supabaseEnvStatus } from '../lib/supabaseClient';
import { downloadAkunTemplate, downloadLegerTemplate } from '../lib/excelIO';
import { ExcelImportTab } from './admin/ExcelImportTab';

interface SetupGuideViewProps {
  onOpenStudent: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type SetupTab = 'guide' | 'excel-checker';

export function SetupGuideView({ onOpenStudent, onNotify }: SetupGuideViewProps) {
  const [activeTab, setActiveTab] = useState<SetupTab>('guide');
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);

  const envSnippet = `VITE_SUPABASE_URL="https://YOUR_PROJECT_ID.supabase.co"\nVITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"`;

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      onNotify('success', 'Skema SQL tersalin!');
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin SQL secara otomatis.');
    }
  }

  async function handleCopyEnv() {
    try {
      await navigator.clipboard.writeText(envSnippet);
      setCopiedEnv(true);
      onNotify('success', 'Contoh environment variables tersalin!');
      window.setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin teks.');
    }
  }

  function handleDownloadSql() {
    const blob = new Blob([SUPABASE_SCHEMA_SQL], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'skema_portal_akun_belajar.sql';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('success', 'File SQL berhasil diunduh.');
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-blue-700">Konfigurasi Database Online</p>
          <h1
            className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl"
            style={{ textWrap: 'balance' }}
          >
            {supabaseEnvStatus.configured
              ? 'Panduan & Skema SQL Supabase'
              : 'Hubungkan Supabase untuk Mengaktifkan Portal'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Seluruh data siswa, laporan kendala, dan sesi admin dikelola online di Supabase tanpa
            menyimpan data sensitif di browser (<span className="font-mono text-xs">localStorage</span>,{' '}
            <span className="font-mono text-xs">sessionStorage</span>,{' '}
            <span className="font-mono text-xs">IndexedDB</span>, maupun cookies).
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Menu panduan konfigurasi"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1 w-fit shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'guide'}
            onClick={() => setActiveTab('guide')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
              activeTab === 'guide'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>Panduan &amp; SQL</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'excel-checker'}
            onClick={() => setActiveTab('excel-checker')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
              activeTab === 'excel-checker'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Uji Gabung Excel</span>
          </button>
        </div>
      </div>

      {activeTab === 'guide' ? (
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          {/* Left: Checklist & Steps */}
          <div className="space-y-6 lg:col-span-5">
            {/* Connection summary */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Status Environment Variables</h2>
              <ul className="mt-3.5 divide-y divide-slate-100 text-sm">
                <li className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-mono text-xs text-slate-700">VITE_SUPABASE_URL</span>
                  {supabaseEnvStatus.urlValid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Terpasang</span>
                    </span>
                  ) : supabaseEnvStatus.hasUrl ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Format tidak valid</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Belum diatur</span>
                    </span>
                  )}
                </li>
                <li className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-mono text-xs text-slate-700">VITE_SUPABASE_ANON_KEY</span>
                  {supabaseEnvStatus.anonKeyValid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Terpasang</span>
                    </span>
                  ) : supabaseEnvStatus.hasAnonKey ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Nilai tidak valid</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Belum diatur</span>
                    </span>
                  )}
                </li>
              </ul>

              {supabaseEnvStatus.reason && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                  {supabaseEnvStatus.reason}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={downloadLegerTemplate}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Template Leger</span>
                </button>
                <button
                  type="button"
                  onClick={downloadAkunTemplate}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Template Akun Belajar</span>
                </button>
              </div>
            </section>

            {/* 4 Step Instructions */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-sm font-bold text-slate-900">Langkah Konfigurasi</h2>
              <ol className="mt-4 space-y-5 text-sm">
                <li className="flex gap-3.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white tabular-nums">
                    1
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">Buat Proyek Supabase</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Masuk ke dashboard Supabase dan buat proyek baru. Catat{' '}
                      <span className="font-medium text-slate-800">Project URL</span> dan{' '}
                      <span className="font-medium text-slate-800">anon / public key</span> dari
                      menu Project Settings → API.
                    </p>
                  </div>
                </li>

                <li className="flex gap-3.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white tabular-nums">
                    2
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">Jalankan Skema SQL &amp; RPC</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Salin seluruh skrip SQL di sebelah kanan ke menu SQL Editor di Supabase lalu
                      klik <span className="font-medium text-slate-800">Run</span> untuk membuat
                      tabel <span className="font-mono">students</span>,{' '}
                      <span className="font-mono">issue_reports</span>,{' '}
                      <span className="font-mono">admin_users</span>, RLS, dan fungsi RPC aman.
                    </p>
                  </div>
                </li>

                <li className="flex gap-3.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white tabular-nums">
                    3
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold text-slate-900">Atur Environment Variables</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Tambahkan dua variabel berikut pada pengaturan environment deployment atau file{' '}
                      <span className="font-mono">.env</span>. Jangan pernah memasukkan{' '}
                      <span className="font-mono text-rose-700">service_role</span> key di frontend.
                    </p>
                    <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-800">
                        {envSnippet}
                      </pre>
                      <button
                        type="button"
                        onClick={handleCopyEnv}
                        aria-label="Salin contoh environment variables"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                      >
                        {copiedEnv ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </li>

                <li className="flex gap-3.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 font-mono text-xs font-bold text-white tabular-nums">
                    4
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">Daftarkan Akun Admin Sekolah</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Buat pengguna di Authentication → Users (Email + Password), lalu masukkan{' '}
                      <span className="font-mono">user_id</span>-nya ke tabel{' '}
                      <span className="font-mono">admin_users</span>.
                    </p>
                  </div>
                </li>
              </ol>

              <div className="mt-5 flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  Login siswa wajib memakai RPC <span className="font-mono">verify_student_login</span>{' '}
                  sehingga akses <span className="font-mono">SELECT</span> publik ke tabel siswa
                  tetap tertutup rapat oleh RLS.
                </span>
              </div>
            </section>

            <button
              type="button"
              onClick={onOpenStudent}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
            >
              Lihat Halaman Login Siswa
            </button>
          </div>

          {/* Right: Copyable SQL Script */}
          <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-slate-100 lg:col-span-7 lg:self-start lg:sticky lg:top-20">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
              <div>
                <h2 className="font-mono text-xs font-semibold text-slate-100">
                  skema_portal_akun_belajar.sql
                </h2>
                <p className="text-[11px] text-slate-400">
                  Tabel, indeks, RLS, dan 3 fungsi RPC keamanan
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unduh .sql</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  {copiedSql ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Salin SQL</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="max-h-[580px] overflow-auto p-5">
              <pre className="font-mono text-[11.5px] leading-relaxed text-slate-200 whitespace-pre">
                {SUPABASE_SCHEMA_SQL}
              </pre>
            </div>
          </section>
        </div>
      ) : (
        <div className="mt-6">
          <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
            Alat ini berjalan langsung di memori browser (tanpa mengunggah atau menyimpan file di
            server maupun penyimpanan lokal). Anda bisa menguji penggabungan 2 file Excel dan
            memeriksa konflik nama/NISN sebelum menghubungkan Supabase.
          </div>
          <ExcelImportTab allowSync={false} onNotify={onNotify} />
        </div>
      )}
    </div>
  );
}
