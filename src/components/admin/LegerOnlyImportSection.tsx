import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { parseSpreadsheetFile } from '../../lib/excelIO';
import {
  autoDetectLegerMapping,
  CLASS_FROM_C3_TOKEN,
  formatSupabaseSyncError,
  parseLegerOnlyRows,
  splitLegerUpsertPayloads,
} from '../../lib/excelMerge';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { LegerColumnMapping, ParsedSpreadsheet } from '../../types';

interface LegerOnlyImportSectionProps {
  allowSync: boolean;
  onSynced?: () => void;
  onGoToEnrich?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type LegerFilter = 'all' | 'ready' | 'conflicts';

export function LegerOnlyImportSection({
  allowSync,
  onSynced,
  onGoToEnrich,
  onNotify,
}: LegerOnlyImportSectionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [legerFile, setLegerFile] = useState<ParsedSpreadsheet | null>(null);
  const [legerMap, setLegerMap] = useState<LegerColumnMapping>({
    nisn: '',
    nis: '',
    nama_lengkap: '',
    kelas: '',
  });
  const [parseError, setParseError] = useState<string | null>(null);
  const [rowIncludedOverrides, setRowIncludedOverrides] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<LegerFilter>('all');

  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [syncSummary, setSyncSummary] = useState<{
    inserted: number;
    updated: number;
    failed: number;
    message: string;
    detail?: string;
  } | null>(null);

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setParseError(null);
    setSyncSummary(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      setLegerFile(parsed);
      setLegerMap(autoDetectLegerMapping(parsed.headers, parsed.cellC3));
      setRowIncludedOverrides({});
      onNotify('info', `Berhasil membaca ${parsed.rows.length} baris dari "${parsed.fileName}".`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File tidak dapat dibaca.';
      setParseError(`Gagal membaca file Leger: ${msg}`);
    }
  }

  function handleReset() {
    setLegerFile(null);
    setRowIncludedOverrides({});
    setSyncSummary(null);
    setParseError(null);
    setFilter('all');
    if (inputRef.current) inputRef.current.value = '';
  }

  const parsedResult = useMemo(() => {
    if (!legerFile) return null;
    return parseLegerOnlyRows(legerFile.rows, legerMap, { legerCellC3: legerFile.cellC3 });
  }, [legerFile, legerMap]);

  const effectiveRows = useMemo(() => {
    if (!parsedResult) return [];
    return parsedResult.rows.map((row) => {
      const override = rowIncludedOverrides[row.rowKey];
      if (override === undefined) return row;
      return { ...row, included: row.readyToSync ? override : false };
    });
  }, [parsedResult, rowIncludedOverrides]);

  const filteredRows = useMemo(() => {
    if (filter === 'ready') return effectiveRows.filter((r) => r.readyToSync);
    if (filter === 'conflicts') return effectiveRows.filter((r) => r.conflicts.length > 0);
    return effectiveRows;
  }, [effectiveRows, filter]);

  const selectedRows = useMemo(
    () => effectiveRows.filter((r) => r.readyToSync && r.included),
    [effectiveRows]
  );

  const summary = parsedResult?.summary;
  const hasWarning =
    summary &&
    (summary.duplicateNisnCount > 0 ||
      summary.duplicateNameCount > 0 ||
      summary.missingRequiredCount > 0);

  async function handleSyncLeger() {
    if (!allowSync) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      onNotify('error', 'Koneksi Supabase belum tersedia.');
      return;
    }
    if (selectedRows.length === 0) {
      onNotify('error', 'Tidak ada baris siswa valid yang dipilih untuk disimpan.');
      return;
    }

    setSyncing(true);
    setSyncSummary(null);
    setSyncProgress({ done: 0, total: selectedRows.length });

    let inserted = 0;
    let updated = 0;
    let failed = 0;
    let processed = 0;
    const errorDetails: string[] = [];

    const recordError = (err: {
      code?: string;
      message?: string;
      details?: string | null;
      hint?: string | null;
    }) => {
      const formatted = formatSupabaseSyncError(err);
      if (!errorDetails.includes(formatted)) {
        errorDetails.push(formatted);
      }
    };

    try {
      // Ambil daftar NISN yang sudah ada agar email/password siswa lama tidak tertimpa
      const targetNisns = Array.from(new Set(selectedRows.map((r) => r.nisn)));
      const existingNisns = new Set<string>();
      for (let i = 0; i < targetNisns.length; i += 200) {
        const chunk = targetNisns.slice(i, i + 200);
        const { data: existingData, error: fetchErr } = await supabase
          .from('students')
          .select('nisn')
          .in('nisn', chunk);

        if (fetchErr) {
          recordError(fetchErr);
          setSyncSummary({
            inserted: 0,
            updated: 0,
            failed: selectedRows.length,
            message: 'Gagal memeriksa data siswa yang sudah ada di Supabase.',
            detail: errorDetails.join(' | '),
          });
          onNotify('error', 'Gagal membaca daftar NISN dari Supabase.');
          return;
        }
        (existingData ?? []).forEach((row: { nisn: string }) => {
          existingNisns.add(row.nisn);
        });
      }

      const { insertBatches, updateRows } = splitLegerUpsertPayloads(
        selectedRows,
        existingNisns,
        100
      );

      // 1. Insert siswa baru (email='' & status='Belum Aktif')
      for (const batch of insertBatches) {
        const { error } = await supabase.from('students').insert(batch);
        if (error) {
          failed += batch.length;
          recordError(error);
        } else {
          inserted += batch.length;
        }
        processed += batch.length;
        setSyncProgress({ done: processed, total: selectedRows.length });
      }

      // 2. Update hanya nis, nama_lengkap, kelas untuk siswa lama (jaga email/password/status)
      const updateConcurrency = 8;
      for (let i = 0; i < updateRows.length; i += updateConcurrency) {
        const chunk = updateRows.slice(i, i + updateConcurrency);
        const results = await Promise.all(
          chunk.map((row) =>
            supabase
              .from('students')
              .update({
                nis: row.nis,
                nama_lengkap: row.nama_lengkap,
                kelas: row.kelas,
              })
              .eq('nisn', row.nisn)
          )
        );
        results.forEach(({ error }) => {
          if (error) {
            failed += 1;
            recordError(error);
          } else {
            updated += 1;
          }
          processed += 1;
        });
        setSyncProgress({ done: processed, total: selectedRows.length });
      }

      if (failed === 0) {
        setSyncSummary({
          inserted,
          updated,
          failed: 0,
          message: `Berhasil menyimpan ${inserted + updated} siswa (${inserted} baru, ${updated} diperbarui tanpa mengubah email/password).`,
        });
        onNotify('success', `${inserted + updated} daftar siswa berhasil disimpan ke Supabase.`);
        onSynced?.();
      } else {
        setSyncSummary({
          inserted,
          updated,
          failed,
          message: `${inserted + updated} berhasil (${inserted} baru, ${updated} diperbarui), ${failed} gagal disimpan.`,
          detail: errorDetails.join(' | '),
        });
        onNotify('error', `${failed} baris daftar siswa gagal disimpan.`);
      }
    } catch (err) {
      setSyncSummary({
        inserted,
        updated,
        failed: selectedRows.length - inserted - updated,
        message: 'Terjadi gangguan jaringan saat menyimpan daftar siswa.',
        detail: err instanceof Error ? err.message : undefined,
      });
      onNotify('error', 'Gangguan jaringan saat menyimpan ke Supabase.');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-5">
      {parseError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Single Leger Upload Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Unggah File Excel Leger Siswa</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Siswa baru masuk dengan email kosong dan status Belum Aktif. Siswa yang NISN-nya sudah
              ada hanya diperbarui NIS, Nama, dan Kelas tanpa menghapus email/password.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {legerFile && (
              <button
                type="button"
                onClick={handleReset}
                className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
            <FileSpreadsheet className="h-5 w-5 text-slate-400" aria-hidden="true" />
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          id="upload-leger-only-file"
          className="sr-only"
          onChange={(e) => handleFileSelect(e.target.files?.[0])}
        />

        <label
          htmlFor="upload-leger-only-file"
          className={`mt-4 flex min-h-[112px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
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
                {legerFile.rows.length} baris
                {legerFile.cellC3 ? ` · Kelas C3: "${legerFile.cellC3}"` : ''} · klik untuk ganti
              </span>
            </>
          ) : (
            <>
              <span className="mt-2 text-sm font-semibold text-slate-800">
                Pilih file Leger (.xlsx / .xls / .csv)
              </span>
              <span className="mt-0.5 text-xs text-slate-500">
                Kolom Kelas otomatis terbaca dari sel C3 jika terisi
              </span>
            </>
          )}
        </label>

        {legerFile && (
          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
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
                  htmlFor={`leger-only-map-${key}`}
                  className="mb-1 block text-xs font-medium text-slate-600"
                >
                  {label}
                </label>
                <select
                  id={`leger-only-map-${key}`}
                  value={legerMap[key]}
                  onChange={(e) => {
                    setLegerMap((prev) => ({ ...prev, [key]: e.target.value }));
                    setRowIncludedOverrides({});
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

      {/* Preview & Validation */}
      {parsedResult && summary && (
        <div className="space-y-4 animate-fade-in">
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Total Baris</p>
              <p className="mt-0.5 font-display text-xl font-bold text-slate-900 tabular-nums">
                {summary.totalRows}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">NISN Ganda</p>
              <p className="mt-0.5 font-display text-xl font-bold text-rose-700 tabular-nums">
                {summary.duplicateNisnCount}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Nama Ganda</p>
              <p className="mt-0.5 font-display text-xl font-bold text-amber-700 tabular-nums">
                {summary.duplicateNameCount}
              </p>
            </div>
            <div className="px-4 py-3.5">
              <p className="text-xs text-slate-500">Siap Disimpan</p>
              <p className="mt-0.5 font-display text-xl font-bold text-blue-700 tabular-nums">
                {selectedRows.length}
              </p>
            </div>
          </div>

          {hasWarning ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 text-xs text-amber-950"
            >
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold">Ada baris yang perlu dicek pada file Leger</p>
                <p className="mt-0.5 text-amber-900/90">
                  {summary.duplicateNisnCount > 0 && `${summary.duplicateNisnCount} NISN ganda. `}
                  {summary.duplicateNameCount > 0 &&
                    `${summary.duplicateNameCount} nama ganda (periksa agar pencocokan Akun Belajar nanti akurat). `}
                  {summary.missingRequiredCount > 0 &&
                    `${summary.missingRequiredCount} baris kurang NISN/NIS/Nama wajib.`}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                Seluruh daftar siswa valid dan siap disimpan ke database. Lanjutkan ke tahap 2 untuk
                melengkapi email dan password belajar.
              </span>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filter baris Leger"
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
                <button
                  type="button"
                  onClick={handleSyncLeger}
                  disabled={syncing || selectedRows.length === 0}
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
                    <span>Simpan {selectedRows.length} Daftar Siswa ke Supabase</span>
                  )}
                </button>
              )}
            </div>

            {syncSummary && (
              <div
                role={syncSummary.failed === 0 ? 'status' : 'alert'}
                className={`flex flex-col gap-2 border-b px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
                  syncSummary.failed === 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold">{syncSummary.message}</p>
                  {syncSummary.detail && (
                    <p className="mt-1 font-mono text-xs leading-relaxed text-rose-800 break-words">
                      {syncSummary.detail}
                    </p>
                  )}
                </div>
                {syncSummary.failed === 0 && onGoToEnrich && (
                  <button
                    type="button"
                    onClick={onGoToEnrich}
                    className="min-h-[36px] shrink-0 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/60 whitespace-nowrap"
                  >
                    Lanjut ke Tahap 2: Lengkapi Akun
                  </button>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-10 px-3 py-3 font-semibold">Pilih</th>
                    <th className="px-3 py-3 font-semibold">NISN / NIS</th>
                    <th className="px-3 py-3 font-semibold">Nama Lengkap</th>
                    <th className="px-3 py-3 font-semibold">Kelas</th>
                    <th className="px-3 py-3 font-semibold">Catatan / Konflik</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                        Tidak ada baris pada filter ini.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.slice(0, 250).map((row) => {
                      const hasCritical =
                        row.conflicts.includes('duplicate_nisn_leger') ||
                        row.conflicts.includes('missing_required');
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
                                setRowIncludedOverrides((prev) => ({
                                  ...prev,
                                  [row.rowKey]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600 disabled:opacity-40"
                            />
                          </td>
                          <td className="px-3 py-3 align-top font-mono tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-slate-900">{row.nisn || '-'}</div>
                            <div className="text-slate-500">{row.nis || '-'}</div>
                          </td>
                          <td className="px-3 py-3 align-top font-semibold text-slate-900 min-w-[180px]">
                            {row.nama_lengkap || '-'}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap text-slate-700">
                            {row.kelas}
                          </td>
                          <td className="px-3 py-3 align-top min-w-[200px]">
                            {row.conflictNotes.length === 0 ? (
                              <span className="font-medium text-emerald-700">Siap disimpan</span>
                            ) : (
                              <ul className="space-y-1">
                                {row.conflictNotes.map((note, idx) => (
                                  <li
                                    key={idx}
                                    className={
                                      hasCritical ? 'font-medium text-rose-800' : 'text-amber-900'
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
