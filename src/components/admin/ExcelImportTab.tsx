import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  downloadAkunTemplate,
  downloadLegerTemplate,
  parseSpreadsheetFile,
} from '../../lib/excelIO';
import {
  autoDetectAkunMapping,
  autoDetectLegerMapping,
  buildStudentUpsertBatches,
  CLASS_FROM_C3_TOKEN,
  formatSupabaseSyncError,
  mergeAkunWithDbStudents,
  mergeLegerAndAkun,
  selectAmbiguousCandidate,
  type DbStudentLike,
} from '../../lib/excelMerge';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type {
  AkunColumnMapping,
  LegerColumnMapping,
  MergedStudentRow,
  ParsedSpreadsheet,
} from '../../types';
import { LegerOnlyImportSection } from './LegerOnlyImportSection';

interface ExcelImportTabProps {
  /** Jika true, tombol sinkronisasi Supabase diaktifkan; jika false, mode cek & validasi offline sebelum setup */
  allowSync: boolean;
  onSynced?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type ImportMode = 'leger' | 'enrich_akun' | 'both';
type PreviewFilter = 'all' | 'ready' | 'conflicts' | 'unmatched_leger' | 'akun_only';

export function ExcelImportTab({ allowSync, onSynced, onNotify }: ExcelImportTabProps) {
  const [mode, setMode] = useState<ImportMode>('leger');

  const legerInputRef = useRef<HTMLInputElement>(null);
  const akunInputRef = useRef<HTMLInputElement>(null);

  const [legerFile, setLegerFile] = useState<ParsedSpreadsheet | null>(null);
  const [akunFile, setAkunFile] = useState<ParsedSpreadsheet | null>(null);

  const [legerMap, setLegerMap] = useState<LegerColumnMapping>({
    nisn: '',
    nis: '',
    nama_lengkap: '',
    kelas: '',
  });
  const [akunMap, setAkunMap] = useState<AkunColumnMapping>({
    nama_lengkap: '',
    email: '',
    password_awal: '',
    status_akun: '',
  });

  // State khusus mode 2: Lengkapi Akun dari daftar siswa di Supabase (RAM-only)
  const [dbStudents, setDbStudents] = useState<DbStudentLike[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [parseError, setParseError] = useState<string | null>(null);
  const [rowOverrides, setRowOverrides] = useState<
    Record<string, { candidateIndex?: number | null; included?: boolean }>
  >({});
  const [filter, setFilter] = useState<PreviewFilter>('all');
  const [overwriteEmptyPassword, setOverwriteEmptyPassword] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [syncSummary, setSyncSummary] = useState<{
    saved: number;
    failed: number;
    message: string;
    detail?: string;
  } | null>(null);

  const fetchDbStudents = useCallback(async () => {
    if (!allowSync) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setDbLoading(true);
    setDbError(null);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('nisn, nis, nama_lengkap, kelas, email, status_akun')
        .order('kelas', { ascending: true })
        .order('nama_lengkap', { ascending: true });

      if (error) {
        setDbError(formatSupabaseSyncError(error));
        return;
      }
      setDbStudents((data ?? []) as DbStudentLike[]);
    } catch (err) {
      setDbError(err instanceof Error ? err.message : 'Gagal memuat data siswa dari Supabase.');
    } finally {
      setDbLoading(false);
    }
  }, [allowSync]);

  useEffect(() => {
    if (mode === 'enrich_akun' && allowSync) {
      fetchDbStudents();
    }
  }, [mode, allowSync, fetchDbStudents]);

  function handleModeChange(next: ImportMode) {
    setMode(next);
    setParseError(null);
    setSyncSummary(null);
    setRowOverrides({});
    setFilter('all');
  }

  async function handleFileSelect(kind: 'leger' | 'akun', file: File | undefined) {
    if (!file) return;
    setParseError(null);
    setSyncSummary(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (kind === 'leger') {
        setLegerFile(parsed);
        setLegerMap(autoDetectLegerMapping(parsed.headers, parsed.cellC3));
      } else {
        setAkunFile(parsed);
        setAkunMap(autoDetectAkunMapping(parsed.headers));
      }
      setRowOverrides({});
      onNotify('info', `Berhasil membaca ${parsed.rows.length} baris dari "${parsed.fileName}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File tidak dapat dibaca.';
      setParseError(`Gagal membaca file ${kind === 'leger' ? 'Leger' : 'Data Akun Belajar'}: ${msg}`);
    }
  }

  function handleResetFiles() {
    setLegerFile(null);
    setAkunFile(null);
    setRowOverrides({});
    setSyncSummary(null);
    setParseError(null);
    setFilter('all');
    if (legerInputRef.current) legerInputRef.current.value = '';
    if (akunInputRef.current) akunInputRef.current.value = '';
  }

  const baseMerge = useMemo(() => {
    if (mode === 'enrich_akun') {
      if (!akunFile) return null;
      return mergeAkunWithDbStudents(dbStudents, akunFile.rows, akunMap);
    }
    if (mode === 'both') {
      if (!legerFile && !akunFile) return null;
      return mergeLegerAndAkun(
        legerFile?.rows ?? [],
        akunFile?.rows ?? [],
        legerMap,
        akunMap,
        { legerCellC3: legerFile?.cellC3 }
      );
    }
    return null;
  }, [mode, dbStudents, legerFile, akunFile, legerMap, akunMap]);

  const effectiveRows: MergedStudentRow[] = useMemo(() => {
    if (!baseMerge) return [];
    return baseMerge.rows.map((row) => {
      const override = rowOverrides[row.rowKey];
      if (!override) return row;
      let next = row;
      if (override.candidateIndex !== undefined) {
        next = selectAmbiguousCandidate(next, override.candidateIndex);
      }
      if (override.included !== undefined) {
        next = { ...next, included: next.readyToSync ? override.included : false };
      }
      return next;
    });
  }, [baseMerge, rowOverrides]);

  const filteredRows = useMemo(() => {
    switch (filter) {
      case 'ready':
        return effectiveRows.filter((r) => r.readyToSync);
      case 'conflicts':
        return effectiveRows.filter((r) => r.conflicts.length > 0);
      case 'unmatched_leger':
        return effectiveRows.filter((r) => r.conflicts.includes('unmatched_leger'));
      case 'akun_only':
        return effectiveRows.filter((r) => r.source === 'akun_only');
      default:
        return effectiveRows;
    }
  }, [effectiveRows, filter]);

  const selectedForSync = useMemo(
    () => effectiveRows.filter((r) => r.readyToSync && r.included),
    [effectiveRows]
  );

  const summary = baseMerge?.summary;
  const hasAnyWarning =
    summary &&
    (summary.duplicateNameLegerCount > 0 ||
      summary.duplicateNameAkunCount > 0 ||
      summary.ambiguousMatchCount > 0 ||
      summary.unmatchedLegerCount > 0 ||
      summary.unmatchedAkunCount > 0 ||
      summary.duplicateNisnLegerCount > 0 ||
      summary.missingRequiredCount > 0);

  async function handleSyncToSupabase() {
    if (!allowSync) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      onNotify('error', 'Koneksi Supabase belum tersedia.');
      return;
    }
    if (selectedForSync.length === 0) {
      onNotify('error', 'Tidak ada baris valid yang dipilih untuk disimpan.');
      return;
    }

    setSyncing(true);
    setSyncSummary(null);
    const batches = buildStudentUpsertBatches(selectedForSync, overwriteEmptyPassword, 100);
    let saved = 0;
    let failed = 0;
    let processed = 0;
    const errorDetails: string[] = [];
    setSyncProgress({ done: 0, total: selectedForSync.length });

    try {
      for (const payload of batches) {
        const { error } = await supabase
          .from('students')
          .upsert(payload, { onConflict: 'nisn' });

        if (error) {
          failed += payload.length;
          const formatted = formatSupabaseSyncError(error);
          if (!errorDetails.includes(formatted)) {
            errorDetails.push(formatted);
          }
        } else {
          saved += payload.length;
        }
        processed += payload.length;
        setSyncProgress({ done: processed, total: selectedForSync.length });
      }

      if (failed === 0) {
        setSyncSummary({
          saved,
          failed,
          message:
            mode === 'enrich_akun'
              ? `Berhasil melengkapi ${saved} data akun belajar di Supabase.`
              : `Berhasil menyimpan ${saved} data siswa ke Supabase.`,
        });
        onNotify(
          'success',
          mode === 'enrich_akun'
            ? `${saved} akun belajar berhasil dilengkapi.`
            : `${saved} data siswa berhasil disinkronkan.`
        );
        if (mode === 'enrich_akun') {
          await fetchDbStudents();
        }
        onSynced?.();
      } else {
        setSyncSummary({
          saved,
          failed,
          message: `${saved} berhasil disimpan, ${failed} baris gagal disinkronkan.`,
          detail: errorDetails.join(' | '),
        });
        onNotify('error', `${failed} data gagal disimpan ke Supabase.`);
      }
    } catch (err) {
      setSyncSummary({
        saved,
        failed: selectedForSync.length - saved,
        message: 'Terjadi gangguan jaringan saat sinkronisasi.',
        detail: err instanceof Error ? err.message : undefined,
      });
      onNotify('error', 'Gangguan jaringan saat menyimpan ke Supabase.');
    } finally {
      setSyncing(false);
    }
  }

  const missingEmailCount = useMemo(
    () => dbStudents.filter((s) => !s.email.trim()).length,
    [dbStudents]
  );

  return (
    <div className="space-y-6">
      {/* Header row + Template downloads */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Impor Data Excel</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Masukkan daftar siswa dari Leger terlebih dahulu lalu lengkapi email &amp; password dari
            file Akun Belajar, atau gabungkan 2 file sekaligus.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={downloadLegerTemplate}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template Leger</span>
          </button>
          <button
            type="button"
            onClick={downloadAkunTemplate}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template Akun</span>
          </button>
          {mode !== 'leger' && (legerFile || akunFile) && (
            <button
              type="button"
              onClick={handleResetFiles}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* 3-Mode Segmented Control */}
      <div
        role="tablist"
        aria-label="Pilih alur impor Excel"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 w-full sm:w-fit"
      >
        {(
          [
            { id: 'leger', label: '1. Impor Leger' },
            { id: 'enrich_akun', label: '2. Lengkapi Akun Belajar' },
            { id: 'both', label: 'Gabung 2 File' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            onClick={() => handleModeChange(item.id)}
            className={`min-h-[40px] flex-1 sm:flex-none rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              mode === item.id
                ? 'bg-white text-blue-800 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Mode 1: Impor Leger Saja */}
      {mode === 'leger' && (
        <LegerOnlyImportSection
          allowSync={allowSync}
          onSynced={() => {
            onSynced?.();
          }}
          onGoToEnrich={() => handleModeChange('enrich_akun')}
          onNotify={onNotify}
        />
      )}

      {/* Mode 2 & 3 Shared Errors */}
      {mode !== 'leger' && parseError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Mode 2 Offline Notice */}
      {mode === 'enrich_akun' && !allowSync && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-bold">Mode ini membutuhkan koneksi Supabase aktif</p>
              <p className="mt-0.5 text-xs text-amber-900/90">
                Tahap 2 membaca daftar siswa yang sudah tersimpan dari database Supabase untuk
                dicocokkan dengan file Data Akun Belajar. Untuk uji coba offline, gunakan tab Gabung
                2 File.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleModeChange('both')}
            className="min-h-[38px] shrink-0 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100/60 whitespace-nowrap"
          >
            Buka Gabung 2 File
          </button>
        </div>
      )}

      {/* Mode 2: Source DB card + Upload Akun Belajar */}
      {mode === 'enrich_akun' && allowSync && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">1. Data Siswa di Supabase</h3>
                  <p className="text-xs text-slate-500">
                    Referensi pencocokan Nama Lengkap dari hasil Tahap 1
                  </p>
                </div>
                <Database className="h-5 w-5 text-blue-700 shrink-0" aria-hidden="true" />
              </div>

              {dbLoading ? (
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-xs text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memuat daftar siswa dari Supabase...</span>
                </div>
              ) : dbError ? (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 break-words">
                  {dbError}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 divide-x divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                  <div className="px-4 py-3.5">
                    <p className="text-xs text-slate-500">Siswa Tersimpan</p>
                    <p className="mt-0.5 font-display text-2xl font-bold text-slate-900 tabular-nums">
                      {dbStudents.length}
                    </p>
                  </div>
                  <div className="px-4 py-3.5">
                    <p className="text-xs text-slate-500">Belum Ada Email</p>
                    <p className="mt-0.5 font-display text-2xl font-bold text-amber-700 tabular-nums">
                      {missingEmailCount}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-[11px] text-slate-500">
                {dbStudents.length === 0
                  ? 'Belum ada siswa. Impor Leger di Tahap 1 terlebih dahulu.'
                  : 'NIS, Nama, dan Kelas tetap mengikuti data Supabase.'}
              </span>
              <button
                type="button"
                disabled={dbLoading}
                onClick={fetchDbStudents}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${dbLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Muat Ulang</span>
              </button>
            </div>
          </div>

          {/* File Akun Belajar Dropzone */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">2. Excel Data Akun Belajar</h3>
                <p className="text-xs text-slate-500">
                  Header standar: Nama Lengkap, Email, Password Awal, Status Akun
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-slate-400 shrink-0" aria-hidden="true" />
            </div>

            <input
              ref={akunInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              id="upload-akun-file"
              className="sr-only"
              onChange={(e) => handleFileSelect('akun', e.target.files?.[0])}
            />

            <label
              htmlFor="upload-akun-file"
              className={`mt-4 flex min-h-[104px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                akunFile
                  ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50'
                  : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
              }`}
            >
              <Upload
                className={`h-5 w-5 ${akunFile ? 'text-emerald-700' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              {akunFile ? (
                <>
                  <span className="mt-2 text-sm font-semibold text-emerald-900 break-all">
                    {akunFile.fileName}
                  </span>
                  <span className="mt-0.5 text-xs text-emerald-800 tabular-nums">
                    {akunFile.rows.length} baris · klik untuk ganti file
                  </span>
                </>
              ) : (
                <>
                  <span className="mt-2 text-sm font-semibold text-slate-800">
                    Pilih file Data Akun (.xlsx / .xls / .csv)
                  </span>
                  <span className="mt-0.5 text-xs text-slate-500">
                    Hanya baris yang cocok dengan database yang dicentang otomatis
                  </span>
                </>
              )}
            </label>

            {akunFile && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                {(
                  [
                    { key: 'nama_lengkap', label: 'Kolom Nama Lengkap' },
                    { key: 'email', label: 'Kolom Email' },
                    { key: 'password_awal', label: 'Kolom Password Awal' },
                    { key: 'status_akun', label: 'Kolom Status Akun' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key}>
                    <label
                      htmlFor={`akun-map-${key}`}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      {label}
                    </label>
                    <select
                      id={`akun-map-${key}`}
                      value={akunMap[key]}
                      onChange={(e) => {
                        setAkunMap((prev) => ({ ...prev, [key]: e.target.value }));
                        setRowOverrides({});
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="">-- Pilih kolom --</option>
                      {akunFile.headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 3: Dual Upload Dropzones (Gabung 2 File sekaligus) */}
      {mode === 'both' && (
        <div className="grid gap-4 md:grid-cols-2">
          {/* File 1: Leger */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">1. Excel Leger Siswa</h3>
                <p className="text-xs text-slate-500">
                  Header standar: NISN, NIS, Nama Lengkap, Kelas
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-slate-400 shrink-0" aria-hidden="true" />
            </div>

            <input
              ref={legerInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              id="upload-leger-file"
              className="sr-only"
              onChange={(e) => handleFileSelect('leger', e.target.files?.[0])}
            />

            <label
              htmlFor="upload-leger-file"
              className={`mt-4 flex min-h-[104px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                legerFile
                  ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50'
                  : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
              }`}
            >
              <Upload
                className={`h-5 w-5 ${legerFile ? 'text-emerald-700' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              {legerFile ? (
                <>
                  <span className="mt-2 text-sm font-semibold text-emerald-900 break-all">
                    {legerFile.fileName}
                  </span>
                  <span className="mt-0.5 text-xs text-emerald-800 tabular-nums">
                    {legerFile.rows.length} baris · klik untuk ganti file
                  </span>
                </>
              ) : (
                <>
                  <span className="mt-2 text-sm font-semibold text-slate-800">
                    Pilih file Leger (.xlsx / .xls / .csv)
                  </span>
                  <span className="mt-0.5 text-xs text-slate-500">
                    Angka nol di depan NISN/NIS dijaga tetap utuh
                  </span>
                </>
              )}
            </label>

            {legerFile && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                {(
                  [
                    { key: 'nisn', label: 'Kolom NISN' },
                    { key: 'nis', label: 'Kolom NIS' },
                    { key: 'nama_lengkap', label: 'Kolom Nama Lengkap' },
                    { key: 'kelas', label: 'Kolom Kelas' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key}>
                    <label
                      htmlFor={`leger-map-${key}`}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      {label}
                    </label>
                    <select
                      id={`leger-map-${key}`}
                      value={legerMap[key]}
                      onChange={(e) => {
                        setLegerMap((prev) => ({ ...prev, [key]: e.target.value }));
                        setRowOverrides({});
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="">-- Pilih kolom --</option>
                      {key === 'kelas' && (
                        <option value={CLASS_FROM_C3_TOKEN}>
                          {legerFile.cellC3
                            ? `Dari Cell C3 (${legerFile.cellC3})`
                            : 'Dari Cell C3 (kosong)'}
                        </option>
                      )}
                      {legerFile.headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                    {key === 'kelas' && legerMap.kelas === CLASS_FROM_C3_TOKEN && (
                      <p className="mt-1 text-[11px] text-blue-700">
                        {legerFile.cellC3
                          ? `Menggunakan nilai C3: "${legerFile.cellC3}"`
                          : 'Sel C3 pada file Leger masih kosong.'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* File 2: Data Akun Belajar */}
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">2. Excel Data Akun Belajar</h3>
                <p className="text-xs text-slate-500">
                  Header standar: Nama Lengkap, Email, Password Awal, Status Akun
                </p>
              </div>
              <FileSpreadsheet className="h-5 w-5 text-slate-400 shrink-0" aria-hidden="true" />
            </div>

            <input
              ref={akunInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              id="upload-akun-file"
              className="sr-only"
              onChange={(e) => handleFileSelect('akun', e.target.files?.[0])}
            />

            <label
              htmlFor="upload-akun-file"
              className={`mt-4 flex min-h-[104px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
                akunFile
                  ? 'border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50'
                  : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
              }`}
            >
              <Upload
                className={`h-5 w-5 ${akunFile ? 'text-emerald-700' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              {akunFile ? (
                <>
                  <span className="mt-2 text-sm font-semibold text-emerald-900 break-all">
                    {akunFile.fileName}
                  </span>
                  <span className="mt-0.5 text-xs text-emerald-800 tabular-nums">
                    {akunFile.rows.length} baris · klik untuk ganti file
                  </span>
                </>
              ) : (
                <>
                  <span className="mt-2 text-sm font-semibold text-slate-800">
                    Pilih file Data Akun (.xlsx / .xls / .csv)
                  </span>
                  <span className="mt-0.5 text-xs text-slate-500">
                    Aktif / Active / TRUE / 1 otomatis terbaca Aktif
                  </span>
                </>
              )}
            </label>

            {akunFile && (
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                {(
                  [
                    { key: 'nama_lengkap', label: 'Kolom Nama Lengkap' },
                    { key: 'email', label: 'Kolom Email' },
                    { key: 'password_awal', label: 'Kolom Password Awal' },
                    { key: 'status_akun', label: 'Kolom Status Akun' },
                  ] as const
                ).map(({ key, label }) => (
                  <div key={key}>
                    <label
                      htmlFor={`akun-map-${key}`}
                      className="mb-1 block text-xs font-medium text-slate-600"
                    >
                      {label}
                    </label>
                    <select
                      id={`akun-map-${key}`}
                      value={akunMap[key]}
                      onChange={(e) => {
                        setAkunMap((prev) => ({ ...prev, [key]: e.target.value }));
                        setRowOverrides({});
                      }}
                      className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    >
                      <option value="">-- Pilih kolom --</option>
                      {akunFile.headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Summary & Mandatory Duplicate/Conflict Banner (Modes 2 & 3) */}
      {mode !== 'leger' && baseMerge && summary && (
        <div className="space-y-4 animate-fade-in">
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">
                {mode === 'enrich_akun' ? 'Siswa di DB' : 'Baris Leger'}
              </p>
              <p className="mt-0.5 font-display text-xl font-bold text-slate-900 tabular-nums">
                {baseMerge.stats.totalLegerRows}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Baris Akun</p>
              <p className="mt-0.5 font-display text-xl font-bold text-slate-900 tabular-nums">
                {baseMerge.stats.totalAkunRows}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Cocok</p>
              <p className="mt-0.5 font-display text-xl font-bold text-emerald-700 tabular-nums">
                {baseMerge.stats.matchedCount}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Siap Disimpan</p>
              <p className="mt-0.5 font-display text-xl font-bold text-blue-700 tabular-nums">
                {selectedForSync.length}
              </p>
            </div>
          </div>

          {hasAnyWarning ? (
            <div
              role="alert"
              className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold">
                    Terdeteksi {summary.totalAffectedRows} baris dengan duplikat atau konflik data
                  </h3>
                  <p className="mt-0.5 text-xs text-amber-900/90">
                    Periksa rincian di bawah ini sebelum menyimpan data ke Supabase. Baris NISN ganda
                    dan kecocokan ambigu otomatis ditahan sampai Anda memilih/memperbaikinya.
                  </p>

                  <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    {summary.duplicateNameLegerCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-white/80 px-3 py-2">
                        <dt className="text-slate-700">
                          {mode === 'enrich_akun'
                            ? 'Nama duplikat di DB'
                            : 'Nama duplikat di Leger'}
                        </dt>
                        <dd className="font-mono font-bold text-amber-900 tabular-nums">
                          {summary.duplicateNameLegerCount}
                        </dd>
                      </div>
                    )}
                    {summary.duplicateNameAkunCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-white/80 px-3 py-2">
                        <dt className="text-slate-700">Nama duplikat di Akun</dt>
                        <dd className="font-mono font-bold text-amber-900 tabular-nums">
                          {summary.duplicateNameAkunCount}
                        </dd>
                      </div>
                    )}
                    {summary.ambiguousMatchCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-white/90 px-3 py-2">
                        <dt className="text-slate-800 font-medium">Cocok ke 2+ email (Ambigu)</dt>
                        <dd className="font-mono font-bold text-rose-700 tabular-nums">
                          {summary.ambiguousMatchCount}
                        </dd>
                      </div>
                    )}
                    {summary.duplicateNisnLegerCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-white/90 px-3 py-2">
                        <dt className="text-slate-800 font-medium">NISN ganda</dt>
                        <dd className="font-mono font-bold text-rose-700 tabular-nums">
                          {summary.duplicateNisnLegerCount}
                        </dd>
                      </div>
                    )}
                    {summary.unmatchedLegerCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-white/80 px-3 py-2">
                        <dt className="text-slate-700">
                          {mode === 'enrich_akun'
                            ? 'Siswa DB tanpa pasangan Akun'
                            : 'Leger tanpa pasangan Akun'}
                        </dt>
                        <dd className="font-mono font-bold text-amber-900 tabular-nums">
                          {summary.unmatchedLegerCount}
                        </dd>
                      </div>
                    )}
                    {summary.unmatchedAkunCount > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-white/80 px-3 py-2">
                        <dt className="text-slate-700">
                          {mode === 'enrich_akun'
                            ? 'Akun tidak ada di DB'
                            : 'Akun tanpa pasangan Leger'}
                        </dt>
                        <dd className="font-mono font-bold text-amber-900 tabular-nums">
                          {summary.unmatchedAkunCount}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                Semua data cocok bersih tanpa duplikat nama, NISN ganda, maupun konflik pencocokan.
              </span>
            </div>
          )}

          {/* Filter & Action Toolbar */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter hasil penggabungan"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {(
                  [
                    { id: 'all', label: `Semua (${effectiveRows.length})` },
                    { id: 'ready', label: `Siap (${effectiveRows.filter((r) => r.readyToSync).length})` },
                    {
                      id: 'conflicts',
                      label: `Konflik (${effectiveRows.filter((r) => r.conflicts.length > 0).length})`,
                    },
                    {
                      id: 'unmatched_leger',
                      label: `Tanpa Akun (${effectiveRows.filter((r) => r.conflicts.includes('unmatched_leger')).length})`,
                    },
                    {
                      id: 'akun_only',
                      label: `Hanya Akun (${effectiveRows.filter((r) => r.source === 'akun_only').length})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[34px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      filter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {allowSync && (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={overwriteEmptyPassword}
                      onChange={(e) => setOverwriteEmptyPassword(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Timpa password jika kosong</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleSyncToSupabase}
                    disabled={syncing || selectedForSync.length === 0}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {syncing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>
                          Menyimpan {syncProgress?.done ?? 0}/{syncProgress?.total ?? 0}
                        </span>
                      </>
                    ) : (
                      <span>
                        {mode === 'enrich_akun'
                          ? `Lengkapi ${selectedForSync.length} Data Akun ke Supabase`
                          : `Simpan ${selectedForSync.length} Data ke Supabase`}
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>

            {syncSummary && (
              <div
                role={syncSummary.failed === 0 ? 'status' : 'alert'}
                className={`border-b px-4 py-3 text-sm ${
                  syncSummary.failed === 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <p className="font-semibold">{syncSummary.message}</p>
                {syncSummary.detail && (
                  <p className="mt-1 font-mono text-xs leading-relaxed text-rose-800 break-words">
                    {syncSummary.detail}
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-10 px-3 py-3 font-semibold">Pilih</th>
                    <th className="px-3 py-3 font-semibold">NISN / NIS</th>
                    <th className="px-3 py-3 font-semibold">Nama Lengkap &amp; Kelas</th>
                    <th className="px-3 py-3 font-semibold">Email Akun Belajar</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Catatan / Konflik</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                        Tidak ada baris pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.slice(0, 250).map((row) => {
                      const hasCritical =
                        row.conflicts.includes('duplicate_nisn_leger') ||
                        (row.conflicts.includes('ambiguous_match') &&
                          row.selectedCandidateIndex === null);
                      return (
                        <tr
                          key={row.rowKey}
                          className={
                            hasCritical
                              ? 'bg-rose-50/40'
                              : row.conflicts.length > 0
                                ? 'bg-amber-50/35'
                                : 'hover:bg-slate-50/80'
                          }
                        >
                          <td className="px-3 py-3 align-top">
                            <input
                              type="checkbox"
                              aria-label={`Sertakan ${row.nama_lengkap}`}
                              disabled={!row.readyToSync}
                              checked={row.included}
                              onChange={(e) =>
                                setRowOverrides((prev) => ({
                                  ...prev,
                                  [row.rowKey]: {
                                    ...prev[row.rowKey],
                                    included: e.target.checked,
                                  },
                                }))
                              }
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-40"
                            />
                          </td>
                          <td className="px-3 py-3 align-top font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{row.nisn || '-'}</div>
                            <div className="text-slate-500">{row.nis || '-'}</div>
                          </td>
                          <td className="px-3 py-3 align-top min-w-[160px]">
                            <div className="font-semibold text-slate-900">{row.nama_lengkap}</div>
                            <div className="text-slate-500">{row.kelas}</div>
                          </td>
                          <td className="px-3 py-3 align-top min-w-[220px]">
                            {row.conflicts.includes('ambiguous_match') ? (
                              <select
                                aria-label={`Pilih email untuk ${row.nama_lengkap}`}
                                value={
                                  row.selectedCandidateIndex === null
                                    ? ''
                                    : String(row.selectedCandidateIndex)
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setRowOverrides((prev) => ({
                                    ...prev,
                                    [row.rowKey]: {
                                      ...prev[row.rowKey],
                                      candidateIndex: val === '' ? null : Number(val),
                                    },
                                  }));
                                }}
                                className="w-full rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                              >
                                <option value="">-- Pilih email yang benar --</option>
                                {row.candidates.map((cand, idx) => (
                                  <option key={`${cand.email}-${idx}`} value={String(idx)}>
                                    {cand.email} ({cand.status_akun})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-mono text-slate-800 break-all">
                                {row.email || '-'}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap">
                            {row.email ? (
                              <span
                                className={`font-semibold ${
                                  row.status_akun === 'Aktif'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {row.status_akun}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top min-w-[200px]">
                            {row.conflictNotes.length === 0 ? (
                              <span className="text-emerald-700 font-medium">Siap disinkronkan</span>
                            ) : (
                              <ul className="space-y-1 text-slate-700">
                                {row.conflictNotes.map((note, idx) => (
                                  <li
                                    key={idx}
                                    className={
                                      hasCritical ? 'text-rose-800 font-medium' : 'text-amber-900'
                                    }
                                  >
                                    {note}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {filteredRows.length > 250 && (
              <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                Menampilkan 250 baris pertama dari total {filteredRows.length} baris. Seluruh baris
                yang tercentang tetap akan ikut disimpan ke Supabase.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
