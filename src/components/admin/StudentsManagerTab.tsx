import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { exportStudentsToExcel } from '../../lib/excelIO';
import { sanitizeIdString } from '../../lib/excelMerge';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { AccountStatus, Student } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface StudentsManagerTabProps {
  refreshToken: number;
  editStudentByNisn?: string | null;
  onClearEditRequest?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

interface StudentFormState {
  id: string | null;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  email: string;
  password_awal: string;
  status_akun: AccountStatus;
  catatan_admin: string;
}

const EMPTY_FORM: StudentFormState = {
  id: null,
  nisn: '',
  nis: '',
  nama_lengkap: '',
  kelas: '',
  email: '',
  password_awal: '',
  status_akun: 'Belum Aktif',
  catatan_admin: '',
};

export function StudentsManagerTab({
  refreshToken,
  editStudentByNisn,
  onClearEditRequest,
  onNotify,
}: StudentsManagerTabProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [kelasFilter, setKelasFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus | 'NO_EMAIL'>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<StudentFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchStudents = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .order('kelas', { ascending: true })
        .order('nama_lengkap', { ascending: true });

      if (error) {
        setLoadError('Gagal memuat data siswa. Pastikan hak akses admin aktif.');
        return;
      }
      setStudents((data ?? []) as Student[]);
    } catch {
      setLoadError('Gangguan jaringan saat memuat data siswa.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents, refreshToken]);

  useEffect(() => {
    if (!editStudentByNisn || loading) return;
    const target = students.find((s) => s.nisn === editStudentByNisn);
    if (target) {
      openEditModal(target);
    } else {
      setQuery(editStudentByNisn);
      onNotify('info', `Mencari siswa dengan NISN ${editStudentByNisn}...`);
    }
    onClearEditRequest?.();
  }, [editStudentByNisn, loading, students, onClearEditRequest, onNotify]);

  const classList = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.kelas) set.add(s.kelas);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      if (kelasFilter !== 'ALL' && s.kelas !== kelasFilter) return false;
      if (statusFilter === 'NO_EMAIL' && s.email.trim().length > 0) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'NO_EMAIL' && s.status_akun !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.nama_lengkap.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [students, query, kelasFilter, statusFilter]);

  function openAddModal() {
    setFormState(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(student: Student) {
    setFormState({
      id: student.id,
      nisn: student.nisn,
      nis: student.nis,
      nama_lengkap: student.nama_lengkap,
      kelas: student.kelas,
      email: student.email,
      password_awal: student.password_awal ?? '',
      status_akun: student.status_akun,
      catatan_admin: student.catatan_admin ?? '',
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cleanNisn = sanitizeIdString(formState.nisn);
    const cleanNis = sanitizeIdString(formState.nis);

    if (!cleanNisn || !/^\d+$/.test(cleanNisn)) {
      setFormError('NISN wajib berupa angka.');
      return;
    }
    if (!cleanNis || !/^\d+$/.test(cleanNis)) {
      setFormError('NIS wajib berupa angka.');
      return;
    }
    if (!formState.nama_lengkap.trim()) {
      setFormError('Nama Lengkap wajib diisi.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const payload = {
        nisn: cleanNisn,
        nis: cleanNis,
        nama_lengkap: formState.nama_lengkap.trim(),
        kelas: formState.kelas.trim(),
        email: formState.email.trim(),
        password_awal: formState.password_awal.trim() || null,
        status_akun: formState.status_akun,
        catatan_admin: formState.catatan_admin.trim() || null,
      };

      const { error } = formState.id
        ? await supabase.from('students').update(payload).eq('id', formState.id)
        : await supabase.from('students').insert(payload);

      if (error) {
        setFormError(
          error.code === '23505'
            ? 'NISN tersebut sudah digunakan oleh siswa lain.'
            : 'Gagal menyimpan data siswa. Periksa kembali isian Anda.'
        );
        return;
      }

      setFormOpen(false);
      onNotify(
        'success',
        formState.id ? 'Data siswa berhasil diperbarui.' : 'Siswa baru berhasil ditambahkan.'
      );
      await fetchStudents();
    } catch {
      setFormError('Gangguan koneksi saat menyimpan data.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(student: Student) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextStatus: AccountStatus = student.status_akun === 'Aktif' ? 'Belum Aktif' : 'Aktif';
    const { error } = await supabase
      .from('students')
      .update({ status_akun: nextStatus })
      .eq('id', student.id);

    if (error) {
      onNotify('error', 'Gagal memperbarui status akun.');
      return;
    }
    setStudents((prev) =>
      prev.map((s) => (s.id === student.id ? { ...s, status_akun: nextStatus } : s))
    );
    onNotify('success', `Status ${student.nama_lengkap} diubah menjadi ${nextStatus}.`);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setDeleting(true);
    try {
      const { error } = await supabase.from('students').delete().eq('id', deleteTarget.id);
      if (error) {
        onNotify('error', 'Gagal menghapus data siswa.');
        return;
      }
      setStudents((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      onNotify('success', `Data ${deleteTarget.nama_lengkap} telah dihapus.`);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Kelola Data Siswa</h2>
          <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
            Total {students.length} siswa · {students.filter((s) => s.status_akun === 'Aktif').length}{' '}
            Aktif · {students.filter((s) => s.status_akun === 'Belum Aktif').length} Belum Aktif ·{' '}
            {students.filter((s) => !s.email.trim()).length} belum punya email
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={students.length === 0}
            onClick={() => exportStudentsToExcel(filteredStudents)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ekspor Excel</span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Siswa</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-12">
        <div className="relative sm:col-span-6">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cari siswa"
            placeholder="Cari Nama, NISN, NIS, atau Email..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <select
          aria-label="Filter kelas"
          value={kelasFilter}
          onChange={(e) => setKelasFilter(e.target.value)}
          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:col-span-3"
        >
          <option value="ALL">Semua Kelas</option>
          {classList.map((kls) => (
            <option key={kls} value={kls}>
              {kls}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter status akun"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AccountStatus | 'NO_EMAIL')}
          className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:col-span-3"
        >
          <option value="ALL">Semua Status</option>
          <option value="Aktif">Aktif</option>
          <option value="Belum Aktif">Belum Aktif</option>
          <option value="NO_EMAIL">Belum Ada Email</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memuat data siswa dari Supabase...</span>
          </div>
        ) : loadError ? (
          <div className="px-6 py-12 text-center text-sm text-rose-700">{loadError}</div>
        ) : filteredStudents.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              {students.length === 0
                ? 'Belum ada data siswa di Supabase.'
                : 'Tidak ada siswa yang cocok dengan filter pencarian.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {students.length === 0
                ? 'Impor file Leger di Tab 1 terlebih dahulu atau klik "Tambah Siswa" untuk mulai.'
                : 'Ubah kata kunci pencarian atau filter kelas/status.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">NISN / NIS</th>
                  <th className="px-4 py-3 font-semibold">Nama Lengkap</th>
                  <th className="px-4 py-3 font-semibold">Kelas</th>
                  <th className="px-4 py-3 font-semibold">Email Akun Belajar</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredStudents.map((s) => {
                  const isActive = s.status_akun === 'Aktif';
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{s.nisn}</div>
                        <div className="text-slate-500">{s.nis}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{s.nama_lengkap}</div>
                        {s.catatan_admin && (
                          <div className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">
                            {s.catatan_admin}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">{s.kelas}</td>
                      <td className="px-4 py-3 font-mono text-slate-800 break-all">
                        {s.email.trim() ? (
                          s.email
                        ) : (
                          <span className="font-sans italic text-slate-400">Belum diisi</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(s)}
                          aria-label={`Ubah status ${s.nama_lengkap}`}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            isActive
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {isActive ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>{s.status_akun}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            aria-label={`Edit ${s.nama_lengkap}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            aria-label={`Hapus ${s.nama_lengkap}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl animate-fade-in max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <h3 id="student-form-title" className="font-display text-lg font-bold text-slate-900">
                {formState.id ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Tutup form siswa"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveStudent} className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-nisn" className="mb-1 block text-xs font-semibold text-slate-700">
                    NISN
                  </label>
                  <input
                    id="f-nisn"
                    type="text"
                    value={formState.nisn}
                    onChange={(e) => setFormState((p) => ({ ...p, nisn: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="f-nis" className="mb-1 block text-xs font-semibold text-slate-700">
                    NIS
                  </label>
                  <input
                    id="f-nis"
                    type="text"
                    value={formState.nis}
                    onChange={(e) => setFormState((p) => ({ ...p, nis: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="f-nama" className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap
                  </label>
                  <input
                    id="f-nama"
                    type="text"
                    value={formState.nama_lengkap}
                    onChange={(e) => setFormState((p) => ({ ...p, nama_lengkap: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="f-kelas" className="mb-1 block text-xs font-semibold text-slate-700">
                    Kelas
                  </label>
                  <input
                    id="f-kelas"
                    type="text"
                    value={formState.kelas}
                    onChange={(e) => setFormState((p) => ({ ...p, kelas: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="f-email" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Akun Belajar (opsional jika belum tersedia)
                </label>
                <input
                  id="f-email"
                  type="email"
                  value={formState.email}
                  onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
                  placeholder="Kosongkan bila akan dilengkapi dari file Akun Belajar"
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="f-pass" className="mb-1 block text-xs font-semibold text-slate-700">
                    Password Awal (opsional)
                  </label>
                  <input
                    id="f-pass"
                    type="text"
                    value={formState.password_awal}
                    onChange={(e) => setFormState((p) => ({ ...p, password_awal: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
                <div>
                  <label htmlFor="f-status" className="mb-1 block text-xs font-semibold text-slate-700">
                    Status Akun
                  </label>
                  <select
                    id="f-status"
                    value={formState.status_akun}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        status_akun: e.target.value as AccountStatus,
                      }))
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Belum Aktif">Belum Aktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="f-note" className="mb-1 block text-xs font-semibold text-slate-700">
                  Catatan Admin (opsional)
                </label>
                <textarea
                  id="f-note"
                  rows={2}
                  value={formState.catatan_admin}
                  onChange={(e) => setFormState((p) => ({ ...p, catatan_admin: e.target.value }))}
                  placeholder="Ditampilkan kepada siswa saat login..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                  {formError}
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] rounded-xl bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus data siswa?"
        description={`Data akun belajar milik ${deleteTarget?.nama_lengkap ?? ''} (NISN ${deleteTarget?.nisn ?? ''}) akan dihapus permanen dari Supabase.`}
        confirmLabel="Ya, Hapus"
        destructive
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
