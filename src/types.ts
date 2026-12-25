export type AccountStatus = 'Aktif' | 'Belum Aktif';

export type IssueStatus = 'Baru' | 'Diproses' | 'Selesai';

export type IssueCategory =
  | 'Email salah'
  | 'Password tidak bisa digunakan'
  | 'Nama atau Kelas keliru'
  | 'Status akun tidak sesuai'
  | 'Lainnya';

export const ISSUE_CATEGORIES: IssueCategory[] = [
  'Email salah',
  'Password tidak bisa digunakan',
  'Nama atau Kelas keliru',
  'Status akun tidak sesuai',
  'Lainnya',
];

export interface Student {
  id: string;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  email: string;
  password_awal: string | null;
  status_akun: AccountStatus;
  catatan_admin: string | null;
  updated_at: string;
}

export interface StudentLoginRecord {
  id?: string;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  email: string;
  password_awal: string | null;
  status_akun: AccountStatus;
  catatan_admin?: string | null;
}

export interface IssueReport {
  id: string;
  student_id: string | null;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  jenis_kendala: IssueCategory | string;
  pesan: string;
  kontak: string | null;
  status_laporan: IssueStatus;
  created_at: string;
}

export type RawSpreadsheetRow = Record<string, string>;

export interface ParsedSpreadsheet {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: RawSpreadsheetRow[];
  cellC3?: string;
}

export interface LegerColumnMapping {
  nisn: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
}

export interface AkunColumnMapping {
  nama_lengkap: string;
  email: string;
  password_awal: string;
  status_akun: string;
}

export interface AkunCandidate {
  rowIndex: number;
  nama_lengkap: string;
  email: string;
  password_awal: string;
  status_akun: AccountStatus;
  rawStatus: string;
}

export type MergeConflictType =
  | 'duplicate_name_leger'
  | 'duplicate_name_akun'
  | 'ambiguous_match'
  | 'unmatched_leger'
  | 'unmatched_akun'
  | 'duplicate_nisn_leger'
  | 'missing_required';

export interface MergedStudentRow {
  rowKey: string;
  source: 'matched' | 'leger_only' | 'akun_only';
  legerRowIndex: number | null;
  nisn: string;
  nis: string;
  nama_lengkap: string;
  normalizedName: string;
  kelas: string;
  email: string;
  password_awal: string;
  status_akun: AccountStatus;
  conflicts: MergeConflictType[];
  conflictNotes: string[];
  candidates: AkunCandidate[];
  selectedCandidateIndex: number | null;
  included: boolean;
  readyToSync: boolean;
}

export interface ConflictSummary {
  duplicateNameLegerCount: number;
  duplicateNameAkunCount: number;
  ambiguousMatchCount: number;
  unmatchedLegerCount: number;
  unmatchedAkunCount: number;
  duplicateNisnLegerCount: number;
  missingRequiredCount: number;
  duplicateNamesLeger: string[];
  duplicateNamesAkun: string[];
  duplicateNisnsLeger: string[];
  totalAffectedRows: number;
}

export interface MergeResult {
  rows: MergedStudentRow[];
  summary: ConflictSummary;
  stats: {
    totalLegerRows: number;
    totalAkunRows: number;
    matchedCount: number;
    readyCount: number;
  };
}

export type AppView = 'student' | 'admin' | 'setup';
