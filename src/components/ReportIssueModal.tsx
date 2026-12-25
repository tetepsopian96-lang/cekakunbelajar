import { useState, type FormEvent } from 'react';
import { AlertCircle, Loader2, Send, X } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabaseClient';
import { ISSUE_CATEGORIES, type IssueCategory, type StudentLoginRecord } from '../types';

interface ReportIssueModalProps {
  open: boolean;
  student: StudentLoginRecord;
  onClose: () => void;
  onSubmitted: () => void;
}

export function ReportIssueModal({
  open,
  student,
  onClose,
  onSubmitted,
}: ReportIssueModalProps) {
  const [jenisKendala, setJenisKendala] = useState<IssueCategory>('Email salah');
  const [pesan, setPesan] = useState('');
  const [kontak, setKontak] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!pesan.trim()) {
      setError('Mohon tuliskan keterangan masalah yang Anda alami.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Koneksi database Supabase belum tersedia.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: rpcError } = await supabase.rpc('submit_issue_report', {
        p_nisn: student.nisn,
        p_nis: student.nis,
        p_jenis_kendala: jenisKendala,
        p_pesan: pesan.trim(),
        p_kontak: kontak.trim() || null,
      });

      if (rpcError) {
        setError('Laporan gagal dikirim. Pastikan data Anda valid lalu coba lagi.');
        return;
      }

      setPesan('');
      setKontak('');
      setJenisKendala('Email salah');
      onSubmitted();
    } catch {
      setError('Terjadi gangguan koneksi saat mengirim laporan.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-issue-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="w-full max-w-lg rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-2xl animate-fade-in max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="report-issue-title" className="font-display text-lg font-bold text-slate-900">
              Lapor Kendala ke Admin
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {student.nama_lengkap} · NISN <span className="font-mono">{student.nisn}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form laporan"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="issue-category"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Jenis Kendala
            </label>
            <select
              id="issue-category"
              value={jenisKendala}
              onChange={(e) => setJenisKendala(e.target.value as IssueCategory)}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            >
              {ISSUE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="issue-message"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Keterangan Masalah
            </label>
            <textarea
              id="issue-message"
              rows={4}
              maxLength={1000}
              placeholder="Jelaskan bagian data yang salah atau kendala saat login..."
              value={pesan}
              onChange={(e) => {
                setPesan(e.target.value);
                if (error) setError(null);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="issue-contact"
              className="mb-1.5 block text-sm font-semibold text-slate-800"
            >
              Kontak yang Bisa Dihubungi <span className="font-normal text-slate-500">(opsional)</span>
            </label>
            <input
              id="issue-contact"
              type="text"
              maxLength={100}
              placeholder="Contoh: No. WhatsApp 0812xxxxxxxx"
              value={kontak}
              onChange={(e) => setKontak(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 transition-colors disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Mengirim...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Kirim Laporan</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
