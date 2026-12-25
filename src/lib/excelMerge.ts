import type {
  AccountStatus,
  AkunCandidate,
  AkunColumnMapping,
  ConflictSummary,
  LegerColumnMapping,
  MergeConflictType,
  MergedStudentRow,
  MergeResult,
  RawSpreadsheetRow,
} from '../types';

/**
 * Token penanda khusus agar kolom Kelas pada Leger diisi dari nilai sel C3 file Excel.
 */
export const CLASS_FROM_C3_TOKEN = '__CELL_C3__';

/**
 * Membersihkan nilai kelas yang diambil dari sel C3 (menghapus spasi berlebih & titik dua di depan).
 */
export function normalizeKelasFromCellC3(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/^[:\-]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Membersihkan nilai NISN/NIS agar selalu berupa string angka tanpa spasi,
 * tanpa akhiran ".0", dan tetap mempertahankan angka "0" di depan.
 */
export function sanitizeIdString(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let str = String(raw).trim();
  if (!str) return '';

  // Hapus karakter pemisah spasi dan tanda petik tunggal Excel
  if (str.startsWith("'")) {
    str = str.slice(1);
  }
  str = str.replace(/\s+/g, '');

  // Tangani kasus angka desimal ".0" atau ",0" dari Excel
  if (/^\d+[.,]0+$/.test(str)) {
    str = str.split(/[.,]/)[0];
  }

  // Tangani notasi ilmiah sederhana jika terlanjur tersimpan sebagai float
  if (/^\d+(\.\d+)?[eE][+-]?\d+$/.test(str)) {
    const num = Number(str);
    if (Number.isFinite(num)) {
      str = num.toLocaleString('fullwide', { useGrouping: false, maximumFractionDigits: 0 });
    }
  }

  return str;
}

/**
 * Validasi input NISN/NIS untuk form login siswa.
 */
export function validateNumericId(value: string): { clean: string; valid: boolean } {
  const clean = value.replace(/\s+/g, '');
  if (!clean) {
    return { clean: '', valid: false };
  }
  return { clean, valid: /^[0-9]+$/.test(clean) };
}

/**
 * Normalisasi Nama Lengkap untuk kunci pencocokan:
 * trim, ubah spasi ganda/tab menjadi satu spasi, huruf kecil.
 * Tidak mengubah ejaan nama asli yang disimpan ke database.
 */
export function normalizeNameKey(name: string): string {
  return String(name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Normalisasi Status Akun:
 * Aktif, Active, TRUE, 1 -> 'Aktif'
 * selain itu atau kosong -> 'Belum Aktif'
 */
export function normalizeAccountStatus(raw: unknown): AccountStatus {
  const normalized = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (
    normalized === 'aktif' ||
    normalized === 'active' ||
    normalized === 'true' ||
    normalized === '1' ||
    normalized === 'ya' ||
    normalized === 'yes'
  ) {
    return 'Aktif';
  }
  return 'Belum Aktif';
}

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function findBestHeader(headers: string[], candidates: string[]): string {
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));

  // 1. Exact match
  for (const cand of candidates) {
    const match = normalizedHeaders.find((h) => h.norm === cand);
    if (match) return match.raw;
  }
  // 2. Contains match
  for (const cand of candidates) {
    const match = normalizedHeaders.find((h) => h.norm.includes(cand));
    if (match) return match.raw;
  }
  return '';
}

export function autoDetectLegerMapping(headers: string[], cellC3?: string): LegerColumnMapping {
  const nisn = findBestHeader(headers, ['nisn', 'nomor induk siswa nasional']);
  const remainingForNis = headers.filter((h) => h !== nisn);
  const nis = findBestHeader(remainingForNis, ['nis', 'nipd', 'no induk', 'nomor induk']);
  const nama_lengkap = findBestHeader(headers, [
    'nama lengkap',
    'nama siswa',
    'nama peserta didik',
    'nama',
    'full name',
  ]);
  const cleanC3 = normalizeKelasFromCellC3(cellC3 ?? '');
  const kelas = cleanC3
    ? CLASS_FROM_C3_TOKEN
    : findBestHeader(headers, ['kelas', 'rombel', 'rombongan belajar', 'class', 'tingkat']);

  return { nisn, nis, nama_lengkap, kelas };
}

export function autoDetectAkunMapping(headers: string[]): AkunColumnMapping {
  const nama_lengkap = findBestHeader(headers, [
    'nama lengkap',
    'nama siswa',
    'nama peserta didik',
    'nama akun',
    'nama',
    'full name',
    'name',
  ]);
  const email = findBestHeader(headers, [
    'email belajar',
    'akun belajar',
    'email',
    'e-mail',
    'alamat email',
    'user email',
    'username',
  ]);
  const password_awal = findBestHeader(headers, [
    'password awal',
    'kata sandi awal',
    'password',
    'kata sandi',
    'sandi',
    'pass',
  ]);
  const status_akun = findBestHeader(headers, [
    'status akun',
    'status aktivasi',
    'status',
    'aktif',
    'state',
  ]);

  return { nama_lengkap, email, password_awal, status_akun };
}

function addConflict(row: MergedStudentRow, type: MergeConflictType, note: string): void {
  if (!row.conflicts.includes(type)) {
    row.conflicts.push(type);
  }
  if (!row.conflictNotes.includes(note)) {
    row.conflictNotes.push(note);
  }
}

export function computeRowReadiness(row: MergedStudentRow): boolean {
  const hasRequired =
    row.nisn.length > 0 &&
    /^\d+$/.test(row.nisn) &&
    row.nis.length > 0 &&
    /^\d+$/.test(row.nis) &&
    row.nama_lengkap.trim().length > 0 &&
    row.email.trim().length > 0;

  if (!hasRequired) return false;
  if (row.conflicts.includes('duplicate_nisn_leger')) return false;
  if (row.conflicts.includes('ambiguous_match') && row.selectedCandidateIndex === null) {
    return false;
  }
  return true;
}

/**
 * Menggabungkan data Excel Leger dan Data Akun Belajar berdasarkan Nama Lengkap ternormalisasi.
 * Mendeteksi 5 konflik wajib:
 * 1. Nama Lengkap duplikat di dalam file Leger
 * 2. Nama Lengkap duplikat di dalam file Data Akun Belajar
 * 3. Nama Lengkap di Leger cocok dengan 2+ email di Data Akun Belajar (ambiguous match)
 * 4. Siswa di Leger tidak ditemukan pasangannya di Data Akun Belajar (dan sebaliknya)
 * 5. NISN ganda di dalam file Leger
 */
export function mergeLegerAndAkun(
  legerRows: RawSpreadsheetRow[],
  akunRows: RawSpreadsheetRow[],
  legerMap: LegerColumnMapping,
  akunMap: AkunColumnMapping,
  options?: { legerCellC3?: string }
): MergeResult {
  // 1. Siapkan & indeks baris Akun Belajar
  const akunByName = new Map<string, AkunCandidate[]>();
  const akunNameDisplay = new Map<string, string>();
  const cleanedAkunList: { normalizedName: string; candidate: AkunCandidate }[] = [];

  akunRows.forEach((raw, idx) => {
    const nama = String(akunMap.nama_lengkap ? raw[akunMap.nama_lengkap] ?? '' : '').trim();
    const email = String(akunMap.email ? raw[akunMap.email] ?? '' : '').trim();
    const passwordAwal = String(akunMap.password_awal ? raw[akunMap.password_awal] ?? '' : '').trim();
    const rawStatus = String(akunMap.status_akun ? raw[akunMap.status_akun] ?? '' : '').trim();

    if (!nama && !email) return;

    const normalizedName = normalizeNameKey(nama);
    const candidate: AkunCandidate = {
      rowIndex: idx + 2, // 1-indexed header at row 1
      nama_lengkap: nama,
      email,
      password_awal: passwordAwal,
      status_akun: normalizeAccountStatus(rawStatus),
      rawStatus,
    };

    cleanedAkunList.push({ normalizedName, candidate });

    if (normalizedName) {
      const existing = akunByName.get(normalizedName) ?? [];
      existing.push(candidate);
      akunByName.set(normalizedName, existing);
      if (!akunNameDisplay.has(normalizedName)) {
        akunNameDisplay.set(normalizedName, nama);
      }
    }
  });

  // Hitung duplikat Nama Lengkap di dalam file Akun Belajar
  const duplicateNamesAkunSet = new Set<string>();
  const duplicateNamesAkun: string[] = [];
  akunByName.forEach((candidates, key) => {
    if (candidates.length > 1) {
      duplicateNamesAkunSet.add(key);
      duplicateNamesAkun.push(akunNameDisplay.get(key) ?? key);
    }
  });

  // 2. Siapkan & hitung duplikat di dalam file Leger
  const legerNameCount = new Map<string, number>();
  const legerNameDisplay = new Map<string, string>();
  const legerNisnCount = new Map<string, number>();

  interface CleanLegerEntry {
    rowIndex: number;
    nisn: string;
    nis: string;
    nama_lengkap: string;
    normalizedName: string;
    kelas: string;
  }

  const cleanedLegerList: CleanLegerEntry[] = [];
  const kelasFromC3 = normalizeKelasFromCellC3(options?.legerCellC3 ?? '');

  legerRows.forEach((raw, idx) => {
    const nisn = sanitizeIdString(legerMap.nisn ? raw[legerMap.nisn] : '');
    const nis = sanitizeIdString(legerMap.nis ? raw[legerMap.nis] : '');
    const nama = String(legerMap.nama_lengkap ? raw[legerMap.nama_lengkap] ?? '' : '').trim();
    const kelas =
      legerMap.kelas === CLASS_FROM_C3_TOKEN
        ? kelasFromC3
        : String(legerMap.kelas ? raw[legerMap.kelas] ?? '' : '').trim();

    if (!nisn && !nis && !nama && (legerMap.kelas === CLASS_FROM_C3_TOKEN || !kelas)) return;

    const normalizedName = normalizeNameKey(nama);
    cleanedLegerList.push({
      rowIndex: idx + 2,
      nisn,
      nis,
      nama_lengkap: nama,
      normalizedName,
      kelas,
    });

    if (normalizedName) {
      legerNameCount.set(normalizedName, (legerNameCount.get(normalizedName) ?? 0) + 1);
      if (!legerNameDisplay.has(normalizedName)) {
        legerNameDisplay.set(normalizedName, nama);
      }
    }
    if (nisn) {
      legerNisnCount.set(nisn, (legerNisnCount.get(nisn) ?? 0) + 1);
    }
  });

  const duplicateNamesLegerSet = new Set<string>();
  const duplicateNamesLeger: string[] = [];
  legerNameCount.forEach((count, key) => {
    if (count > 1) {
      duplicateNamesLegerSet.add(key);
      duplicateNamesLeger.push(legerNameDisplay.get(key) ?? key);
    }
  });

  const duplicateNisnSet = new Set<string>();
  const duplicateNisnsLeger: string[] = [];
  legerNisnCount.forEach((count, nisn) => {
    if (count > 1) {
      duplicateNisnSet.add(nisn);
      duplicateNisnsLeger.push(nisn);
    }
  });

  // 3. Gabungkan setiap baris Leger dengan kandidat Akun Belajar
  const matchedAkunNameKeys = new Set<string>();
  const mergedRows: MergedStudentRow[] = [];

  let matchedCount = 0;
  let ambiguousMatchCount = 0;
  let unmatchedLegerCount = 0;
  let missingRequiredCount = 0;

  cleanedLegerList.forEach((leger, index) => {
    const candidates = leger.normalizedName ? (akunByName.get(leger.normalizedName) ?? []) : [];
    const distinctEmails = new Set(
      candidates.map((c) => c.email.trim().toLowerCase()).filter(Boolean)
    );

    const row: MergedStudentRow = {
      rowKey: `leger-${leger.rowIndex}-${index}`,
      source: candidates.length > 0 ? 'matched' : 'leger_only',
      legerRowIndex: leger.rowIndex,
      nisn: leger.nisn,
      nis: leger.nis,
      nama_lengkap: leger.nama_lengkap,
      normalizedName: leger.normalizedName,
      kelas: leger.kelas || '-',
      email: '',
      password_awal: '',
      status_akun: 'Belum Aktif',
      conflicts: [],
      conflictNotes: [],
      candidates,
      selectedCandidateIndex: null,
      included: true,
      readyToSync: false,
    };

    if (candidates.length > 0) {
      matchedAkunNameKeys.add(leger.normalizedName);
      matchedCount += 1;

      if (candidates.length === 1) {
        const chosen = candidates[0];
        row.email = chosen.email;
        row.password_awal = chosen.password_awal;
        row.status_akun = chosen.status_akun;
        row.selectedCandidateIndex = 0;
      } else if (distinctEmails.size >= 2) {
        // Cocok dengan 2+ email berbeda -> ambiguous match (wajib pilih manual)
        ambiguousMatchCount += 1;
        addConflict(
          row,
          'ambiguous_match',
          `Cocok dengan ${distinctEmails.size} email berbeda di Data Akun Belajar. Pilih salah satu secara manual.`
        );
      } else {
        // Duplikat nama di Akun namun email sama -> tetap tandai duplikat agar admin tahu
        const chosen = candidates[0];
        row.email = chosen.email;
        row.password_awal = chosen.password_awal;
        row.status_akun = chosen.status_akun;
        row.selectedCandidateIndex = 0;
      }
    } else {
      unmatchedLegerCount += 1;
      addConflict(
        row,
        'unmatched_leger',
        'Tidak ditemukan nama yang cocok di file Data Akun Belajar.'
      );
    }

    // Duplikat nama di Leger
    if (leger.normalizedName && duplicateNamesLegerSet.has(leger.normalizedName)) {
      addConflict(
        row,
        'duplicate_name_leger',
        `Nama lengkap ganda (${legerNameCount.get(leger.normalizedName)}x) di dalam file Leger.`
      );
    }

    // Duplikat nama di Akun
    if (leger.normalizedName && duplicateNamesAkunSet.has(leger.normalizedName)) {
      addConflict(
        row,
        'duplicate_name_akun',
        `Nama lengkap ganda (${candidates.length}x) di dalam file Data Akun Belajar.`
      );
    }

    // NISN ganda di Leger
    if (leger.nisn && duplicateNisnSet.has(leger.nisn)) {
      addConflict(
        row,
        'duplicate_nisn_leger',
        `NISN "${leger.nisn}" muncul lebih dari sekali di file Leger (${legerNisnCount.get(leger.nisn)}x). Perbaiki sebelum sinkronisasi.`
      );
    }

    // Validasi kolom wajib
    if (!row.nisn || !/^\d+$/.test(row.nisn)) {
      addConflict(row, 'missing_required', 'NISN kosong atau berisi karakter non-angka.');
    }
    if (!row.nis || !/^\d+$/.test(row.nis)) {
      addConflict(row, 'missing_required', 'NIS kosong atau berisi karakter non-angka.');
    }
    if (!row.nama_lengkap) {
      addConflict(row, 'missing_required', 'Nama Lengkap kosong.');
    }
    if (candidates.length > 0 && !row.email && !row.conflicts.includes('ambiguous_match')) {
      addConflict(row, 'missing_required', 'Alamat email pada file Data Akun Belajar kosong.');
    }

    row.readyToSync = computeRowReadiness(row);
    row.included = row.readyToSync;
    if (row.conflicts.includes('missing_required')) {
      missingRequiredCount += 1;
    }

    mergedRows.push(row);
  });

  // 4. Baris Akun Belajar yang tidak memiliki pasangan di Leger
  let unmatchedAkunCount = 0;
  cleanedAkunList.forEach(({ normalizedName, candidate }, idx) => {
    if (!normalizedName || !matchedAkunNameKeys.has(normalizedName)) {
      unmatchedAkunCount += 1;
      const orphanRow: MergedStudentRow = {
        rowKey: `akun-${candidate.rowIndex}-${idx}`,
        source: 'akun_only',
        legerRowIndex: null,
        nisn: '',
        nis: '',
        nama_lengkap: candidate.nama_lengkap || '(Tanpa Nama)',
        normalizedName,
        kelas: '-',
        email: candidate.email,
        password_awal: candidate.password_awal,
        status_akun: candidate.status_akun,
        conflicts: ['unmatched_akun'],
        conflictNotes: ['Hanya ada di file Data Akun Belajar (tidak ditemukan di Leger).'],
        candidates: [candidate],
        selectedCandidateIndex: 0,
        included: false,
        readyToSync: false,
      };
      if (normalizedName && duplicateNamesAkunSet.has(normalizedName)) {
        addConflict(
          orphanRow,
          'duplicate_name_akun',
          'Nama lengkap ganda di dalam file Data Akun Belajar.'
        );
      }
      mergedRows.push(orphanRow);
    }
  });

  const totalAffectedRows = mergedRows.filter((r) => r.conflicts.length > 0).length;
  const readyCount = mergedRows.filter((r) => r.readyToSync).length;

  const summary: ConflictSummary = {
    duplicateNameLegerCount: duplicateNamesLeger.length,
    duplicateNameAkunCount: duplicateNamesAkun.length,
    ambiguousMatchCount,
    unmatchedLegerCount,
    unmatchedAkunCount,
    duplicateNisnLegerCount: duplicateNisnsLeger.length,
    missingRequiredCount,
    duplicateNamesLeger,
    duplicateNamesAkun,
    duplicateNisnsLeger,
    totalAffectedRows,
  };

  return {
    rows: mergedRows,
    summary,
    stats: {
      totalLegerRows: cleanedLegerList.length,
      totalAkunRows: cleanedAkunList.length,
      matchedCount,
      readyCount,
    },
  };
}

/**
 * Memilih kandidat email manual pada baris yang mengalami ambiguous match.
 */
export function selectAmbiguousCandidate(
  row: MergedStudentRow,
  candidateIndex: number | null
): MergedStudentRow {
  if (candidateIndex === null || !row.candidates[candidateIndex]) {
    const updated: MergedStudentRow = {
      ...row,
      selectedCandidateIndex: null,
      email: '',
      password_awal: '',
      status_akun: 'Belum Aktif',
    };
    updated.readyToSync = computeRowReadiness(updated);
    updated.included = false;
    return updated;
  }

  const chosen = row.candidates[candidateIndex];
  const updated: MergedStudentRow = {
    ...row,
    selectedCandidateIndex: candidateIndex,
    email: chosen.email,
    password_awal: chosen.password_awal,
    status_akun: chosen.status_akun,
  };
  updated.readyToSync = computeRowReadiness(updated);
  updated.included = updated.readyToSync;
  return updated;
}

export interface StudentUpsertPayload {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  email: string;
  status_akun: AccountStatus;
  password_awal?: string | null;
}

/**
 * Menyusun batch upsert Supabase dengan key objek yang SERAGAM di setiap batch.
 * Mencegah error PostgREST PGRST102 ("All object keys must match") saat sebagian baris
 * memiliki password_awal dan sebagian lainnya kosong ketika overwriteEmptyPassword = false.
 */
export function buildStudentUpsertBatches(
  rows: MergedStudentRow[],
  overwriteEmptyPassword: boolean,
  batchSize = 100
): StudentUpsertPayload[][] {
  const withPassword: StudentUpsertPayload[] = [];
  const withoutPassword: StudentUpsertPayload[] = [];

  for (const r of rows) {
    const cleanPass = r.password_awal.trim();
    const base: StudentUpsertPayload = {
      nisn: r.nisn,
      nis: r.nis,
      nama_lengkap: r.nama_lengkap,
      kelas: r.kelas === '-' ? '' : r.kelas,
      email: r.email,
      status_akun: r.status_akun,
    };

    if (overwriteEmptyPassword || cleanPass.length > 0) {
      withPassword.push({ ...base, password_awal: cleanPass || null });
    } else {
      withoutPassword.push(base);
    }
  }

  const batches: StudentUpsertPayload[][] = [];
  for (let i = 0; i < withPassword.length; i += batchSize) {
    batches.push(withPassword.slice(i, i + batchSize));
  }
  for (let i = 0; i < withoutPassword.length; i += batchSize) {
    batches.push(withoutPassword.slice(i, i + batchSize));
  }
  return batches;
}

/**
 * Menerjemahkan kode error PostgREST/PostgreSQL menjadi penjelasan Bahasa Indonesia yang jelas.
 */
export function formatSupabaseSyncError(err: {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}): string {
  const code = err.code ?? '';
  const message = err.message ?? 'Kesalahan tidak diketahui';
  const extra = [err.details, err.hint].filter(Boolean).join(' · ');

  let explanation = '';
  switch (code) {
    case 'PGRST102':
      explanation = 'Struktur kolom antar baris dalam batch tidak seragam.';
      break;
    case '42501':
      if (message.toLowerCase().includes('permission denied')) {
        explanation =
          'Role authenticated belum memiliki hak akses (GRANT) ke tabel students. Jalankan GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.students TO authenticated; di SQL Editor Supabase.';
      } else {
        explanation =
          'Ditolak aturan RLS. Pastikan kebijakan admin tabel students aktif dan akun Anda terdaftar di admin_users.';
      }
      break;
    case '42P10':
      explanation =
        'Kolom nisn pada tabel students belum memiliki constraint UNIQUE. Jalankan ulang skema SQL dari Panduan Setup.';
      break;
    case '42P01':
    case 'PGRST205':
      explanation = 'Tabel students belum ada di database Supabase.';
      break;
    case 'PGRST204':
    case '42703':
      explanation =
        'Ada nama kolom yang belum sesuai dengan skema tabel students di Supabase.';
      break;
    case '23502':
      explanation = 'Ada kolom wajib (NOT NULL) yang bernilai kosong.';
      break;
    case '23514':
      explanation = 'Ada nilai yang melanggar aturan CHECK (misalnya kolom status_akun).';
      break;
    default:
      explanation = '';
  }

  const raw = `${code ? `[${code}] ` : ''}${message}${extra ? ` (${extra})` : ''}`;
  return explanation ? `${explanation} Detail: ${raw}` : raw;
}

export type LegerOnlyConflictType =
  | 'duplicate_nisn_leger'
  | 'duplicate_name_leger'
  | 'missing_required';

export interface LegerOnlyRow {
  rowKey: string;
  legerRowIndex: number;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  normalizedName: string;
  kelas: string;
  conflicts: LegerOnlyConflictType[];
  conflictNotes: string[];
  included: boolean;
  readyToSync: boolean;
}

export interface LegerOnlyResult {
  rows: LegerOnlyRow[];
  summary: {
    totalRows: number;
    readyCount: number;
    duplicateNisnCount: number;
    duplicateNameCount: number;
    missingRequiredCount: number;
  };
}

/**
 * Memproses file Leger saja (Tahap 1) untuk langsung diimpor ke tabel students.
 * Mendukung pengambilan nilai Kelas dari sel C3 (CLASS_FROM_C3_TOKEN).
 */
export function parseLegerOnlyRows(
  legerRows: RawSpreadsheetRow[],
  legerMap: LegerColumnMapping,
  options?: { legerCellC3?: string }
): LegerOnlyResult {
  const kelasFromC3 = normalizeKelasFromCellC3(options?.legerCellC3 ?? '');
  const cleaned: Array<{
    rowIndex: number;
    nisn: string;
    nis: string;
    nama_lengkap: string;
    normalizedName: string;
    kelas: string;
  }> = [];

  const nameCount = new Map<string, number>();
  const nisnCount = new Map<string, number>();

  legerRows.forEach((raw, idx) => {
    const nisn = sanitizeIdString(legerMap.nisn ? raw[legerMap.nisn] : '');
    const nis = sanitizeIdString(legerMap.nis ? raw[legerMap.nis] : '');
    const nama = String(legerMap.nama_lengkap ? raw[legerMap.nama_lengkap] ?? '' : '').trim();
    const kelas =
      legerMap.kelas === CLASS_FROM_C3_TOKEN
        ? kelasFromC3
        : String(legerMap.kelas ? raw[legerMap.kelas] ?? '' : '').trim();

    if (!nisn && !nis && !nama && (legerMap.kelas === CLASS_FROM_C3_TOKEN || !kelas)) return;

    const normalizedName = normalizeNameKey(nama);
    cleaned.push({
      rowIndex: idx + 2,
      nisn,
      nis,
      nama_lengkap: nama,
      normalizedName,
      kelas,
    });

    if (normalizedName) {
      nameCount.set(normalizedName, (nameCount.get(normalizedName) ?? 0) + 1);
    }
    if (nisn) {
      nisnCount.set(nisn, (nisnCount.get(nisn) ?? 0) + 1);
    }
  });

  const duplicateNames = new Set<string>();
  nameCount.forEach((count, key) => {
    if (count > 1) duplicateNames.add(key);
  });

  const duplicateNisns = new Set<string>();
  nisnCount.forEach((count, nisn) => {
    if (count > 1) duplicateNisns.add(nisn);
  });

  let missingRequiredCount = 0;

  const rows: LegerOnlyRow[] = cleaned.map((entry, idx) => {
    const conflicts: LegerOnlyConflictType[] = [];
    const conflictNotes: string[] = [];

    if (entry.normalizedName && duplicateNames.has(entry.normalizedName)) {
      conflicts.push('duplicate_name_leger');
      conflictNotes.push(
        `Nama lengkap ganda (${nameCount.get(entry.normalizedName)}x) di dalam file Leger.`
      );
    }
    if (entry.nisn && duplicateNisns.has(entry.nisn)) {
      conflicts.push('duplicate_nisn_leger');
      conflictNotes.push(
        `NISN "${entry.nisn}" muncul lebih dari sekali (${nisnCount.get(entry.nisn)}x). Perbaiki sebelum menyimpan.`
      );
    }
    if (!entry.nisn || !/^\d+$/.test(entry.nisn)) {
      conflicts.push('missing_required');
      conflictNotes.push('NISN kosong atau berisi karakter non-angka.');
    }
    if (!entry.nis || !/^\d+$/.test(entry.nis)) {
      conflicts.push('missing_required');
      conflictNotes.push('NIS kosong atau berisi karakter non-angka.');
    }
    if (!entry.nama_lengkap) {
      conflicts.push('missing_required');
      conflictNotes.push('Nama Lengkap kosong.');
    }

    if (conflicts.includes('missing_required')) {
      missingRequiredCount += 1;
    }

    const readyToSync =
      entry.nisn.length > 0 &&
      /^\d+$/.test(entry.nisn) &&
      entry.nis.length > 0 &&
      /^\d+$/.test(entry.nis) &&
      entry.nama_lengkap.length > 0 &&
      !conflicts.includes('duplicate_nisn_leger');

    return {
      rowKey: `leger-only-${entry.rowIndex}-${idx}`,
      legerRowIndex: entry.rowIndex,
      nisn: entry.nisn,
      nis: entry.nis,
      nama_lengkap: entry.nama_lengkap,
      normalizedName: entry.normalizedName,
      kelas: entry.kelas || '-',
      conflicts,
      conflictNotes,
      included: readyToSync,
      readyToSync,
    };
  });

  return {
    rows,
    summary: {
      totalRows: rows.length,
      readyCount: rows.filter((r) => r.readyToSync).length,
      duplicateNisnCount: duplicateNisns.size,
      duplicateNameCount: duplicateNames.size,
      missingRequiredCount,
    },
  };
}

/**
 * Memisahkan payload simpan Leger menjadi:
 * - toInsert: siswa baru yang NISN-nya belum ada di Supabase (diberi email='' & status='Belum Aktif')
 * - toUpdate: siswa yang sudah ada (hanya memperbarui nis, nama_lengkap, kelas agar email/password tidak terhapus)
 */
export function splitLegerUpsertPayloads(
  rows: LegerOnlyRow[],
  existingNisns: Set<string>,
  batchSize = 100
): {
  insertBatches: Array<Array<{
    nisn: string;
    nis: string;
    nama_lengkap: string;
    kelas: string;
    email: string;
    status_akun: AccountStatus;
  }>>;
  updateRows: Array<{
    nisn: string;
    nis: string;
    nama_lengkap: string;
    kelas: string;
  }>;
} {
  const newEntries: Array<{
    nisn: string;
    nis: string;
    nama_lengkap: string;
    kelas: string;
    email: string;
    status_akun: AccountStatus;
  }> = [];
  const updateRows: Array<{
    nisn: string;
    nis: string;
    nama_lengkap: string;
    kelas: string;
  }> = [];

  for (const r of rows) {
    const cleanKelas = r.kelas === '-' ? '' : r.kelas;
    if (existingNisns.has(r.nisn)) {
      updateRows.push({
        nisn: r.nisn,
        nis: r.nis,
        nama_lengkap: r.nama_lengkap,
        kelas: cleanKelas,
      });
    } else {
      newEntries.push({
        nisn: r.nisn,
        nis: r.nis,
        nama_lengkap: r.nama_lengkap,
        kelas: cleanKelas,
        email: '',
        status_akun: 'Belum Aktif',
      });
    }
  }

  const insertBatches: typeof newEntries[] = [];
  for (let i = 0; i < newEntries.length; i += batchSize) {
    insertBatches.push(newEntries.slice(i, i + batchSize));
  }

  return { insertBatches, updateRows };
}

export interface DbStudentLike {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  email: string;
  status_akun: AccountStatus;
}

/**
 * Menggabungkan data siswa yang sudah tersimpan di Supabase (hasil Tahap 1 Impor Leger)
 * dengan file Excel Data Akun Belajar (Tahap 2) berdasarkan pencocokan Nama Lengkap ternormalisasi.
 */
export function mergeAkunWithDbStudents(
  dbStudents: DbStudentLike[],
  akunRows: RawSpreadsheetRow[],
  akunMap: AkunColumnMapping
): MergeResult {
  const syntheticLegerRows: RawSpreadsheetRow[] = dbStudents.map((s) => ({
    __nisn: s.nisn,
    __nis: s.nis,
    __nama: s.nama_lengkap,
    __kelas: s.kelas,
  }));

  const result = mergeLegerAndAkun(
    syntheticLegerRows,
    akunRows,
    {
      nisn: '__nisn',
      nis: '__nis',
      nama_lengkap: '__nama',
      kelas: '__kelas',
    },
    akunMap
  );

  // Pada mode Lengkapi Akun, hanya baris yang punya pasangan email dari file Akun
  // dan siap disinkronkan yang dicentang otomatis agar siswa tanpa pasangan tidak ditimpa.
  const adjustedRows = result.rows.map((row) => {
    if (row.source === 'matched' && row.readyToSync) {
      return row;
    }
    return { ...row, included: false };
  });

  return {
    ...result,
    rows: adjustedRows,
  };
}


