import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, Search, Trash2, UserCog } from 'lucide-react';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { IssueReport, IssueStatus } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface IssueReportsTabProps {
  onFixStudent: (nisn: string) => void;
  onPendingCountChange?: (count: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const STATUS_OPTIONS: IssueStatus[] = ['Baru', 'Diproses', 'Selesai'];

export function IssueReportsTab({
  onFixStudent,
  onPendingCountChange,
  onNotify,
}: IssueReportsTabProps) {
  const [reports, setReports] = useState<IssueReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | IssueStatus>('ALL');
  const [query, setQuery] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<IssueReport | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchReports = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await supabase
        .from('issue_reports')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) {
        setError('Gagal memuat laporan kendala dari Supabase.');
        return;
      }
      const list = (data ?? []) as IssueReport[];
      setReports(list);
      onPendingCountChange?.(list.filter((r) => r.status_laporan === 'Baru').length);
    } catch {
      setError('Gangguan koneksi saat memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'ALL' && r.status_laporan !== statusFilter) return false;
      if (!q) return true;
      return (
        r.nama_lengkap.toLowerCase().includes(q) ||
        r.nisn.toLowerCase().includes(q) ||
        r.jenis_kendala.toLowerCase().includes(q) ||
        r.pesan.toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, query]);

  async function handleStatusChange(report: IssueReport, nextStatus: IssueStatus) {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { error: updateError } = await supabase
      .from('issue_reports')
      .update({ status_laporan: nextStatus })
      .eq('id', report.id);

    if (updateError) {
      onNotify('error', 'Gagal memperbarui status laporan.');
      return;
    }

    setReports((prev) => {
      const updated = prev.map((r) =>
        r.id === report.id ? { ...r, status_laporan: nextStatus } : r
      );
      onPendingCountChange?.(updated.filter((r) => r.status_laporan === 'Baru').length);
      return updated;
    });
    onNotify('success', `Status laporan diubah ke ${nextStatus}.`);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setDeleting(true);
    try {
      const { error: delError } = await supabase
        .from('issue_reports')
        .delete()
        .eq('id', deleteTarget.id);

      if (delError) {
        onNotify('error', 'Gagal menghapus laporan.');
        return;
      }

      setReports((prev) => {
        const updated = prev.filter((r) => r.id !== deleteTarget.id);
        onPendingCountChange?.(updated.filter((r) => r.status_laporan === 'Baru').length);
        return updated;
      });
      onNotify('success', 'Laporan kendala berhasil dihapus.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function formatDate(iso: string): string {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Laporan Kendala Siswa</h2>
          <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
            {reports.filter((r) => r.status_laporan === 'Baru').length} Baru ·{' '}
            {reports.filter((r) => r.status_laporan === 'Diproses').length} Diproses ·{' '}
            {reports.filter((r) => r.status_laporan === 'Selesai').length} Selesai
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReports}
          disabled={loading}
          className="min-h-[40px] w-fit inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Filter status laporan"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit"
        >
          {(['ALL', ...STATUS_OPTIONS] as const).map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={statusFilter === status}
              onClick={() => setStatusFilter(status)}
              className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status === 'ALL' ? 'Semua' : status}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari laporan"
            placeholder="Cari nama, NISN, atau pesan..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-1.5 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
      </div>

      {/* Reports list */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memuat laporan kendala...</span>
          </div>
        ) : error ? (
          <div className="px-6 py-12 text-center text-sm text-rose-700">{error}</div>
        ) : filteredReports.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              {reports.length === 0
                ? 'Belum ada laporan kendala dari siswa.'
                : 'Tidak ada laporan yang cocok dengan filter.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {filteredReports.map((report) => {
              const statusColor =
                report.status_laporan === 'Baru'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : report.status_laporan === 'Diproses'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800';

              return (
                <li key={report.id} className="p-5 hover:bg-slate-50/50 transition-colors">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900 text-sm">
                          {report.nama_lengkap}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">NISN {report.nisn}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">NIS {report.nis}</span>
                      </div>
                      <div className="text-xs font-medium text-slate-700">
                        {report.jenis_kendala}
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-500 font-normal">
                          {formatDate(report.created_at)}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-800">{report.pesan}</p>
                      {report.kontak && (
                        <p className="text-xs text-slate-600">
                          Kontak siswa: <span className="font-mono">{report.kontak}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`Status laporan ${report.nama_lengkap}`}
                        value={report.status_laporan}
                        onChange={(e) => handleStatusChange(report, e.target.value as IssueStatus)}
                        className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-600/30 ${statusColor}`}
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt} className="bg-white text-slate-900">
                            {opt}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => onFixStudent(report.nisn)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <UserCog className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Perbaiki Data</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(report)}
                        aria-label={`Hapus laporan ${report.nama_lengkap}`}
                        className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus laporan kendala?"
        description={`Laporan dari ${deleteTarget?.nama_lengkap ?? ''} akan dihapus permanen dari tabel issue_reports.`}
        confirmLabel="Ya, Hapus"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
