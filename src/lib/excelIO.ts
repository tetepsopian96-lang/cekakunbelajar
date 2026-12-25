import * as XLSX from 'xlsx';
import type { ParsedSpreadsheet, RawSpreadsheetRow, Student } from '../types';

/**
 * Membaca file Excel/CSV sepenuhnya di memori browser menggunakan SheetJS.
 * Semua sel dibaca sebagai teks (raw: false) agar angka 0 di depan NISN/NIS tetap utuh
 * dan menghindari akhiran ".0".
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedSpreadsheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    raw: false,
    cellText: true,
    cellDates: false,
  });

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('File tidak memiliki sheet yang dapat dibaca.');
  }

  const sheet = workbook.Sheets[sheetName];

  // Baca langsung nilai sel C3 dari worksheet (tidak terpengaruh blankrows: false)
  const rawC3Cell = sheet['C3'] as { w?: string; v?: unknown } | undefined;
  const rawC3Text = rawC3Cell?.w ?? (rawC3Cell?.v !== undefined && rawC3Cell?.v !== null ? String(rawC3Cell.v) : '');
  const cellC3 = rawC3Text.trim().replace(/^[:\-]\s*/, '').replace(/\s+/g, ' ').trim();

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('File Excel/CSV kosong.');
  }

  // Deteksi baris header tabel (mendukung file Leger dengan blok judul/kelas di baris atas)
  let headerRowIdx = 0;
  const headerKeywords = ['nisn', 'nis', 'nama lengkap', 'nama siswa', 'nama peserta didik', 'nama', 'email', 'nipd'];
  const scanLimit = Math.min(matrix.length, 15);
  let bestScore = -1;

  for (let i = 0; i < scanLimit; i++) {
    const line = matrix[i] ?? [];
    let score = 0;
    for (const cell of line) {
      const normalized = String(cell ?? '')
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ');
      if (!normalized) continue;
      if (headerKeywords.some((kw) => normalized === kw || normalized.includes(kw))) {
        score += 1;
      }
    }
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const headerRowRaw = matrix[headerRowIdx] ?? [];
  const headers: string[] = [];
  const seenHeaders = new Map<string, number>();

  headerRowRaw.forEach((cell, idx) => {
    const base = String(cell ?? '').trim() || `Kolom ${idx + 1}`;
    const count = seenHeaders.get(base) ?? 0;
    seenHeaders.set(base, count + 1);
    headers.push(count === 0 ? base : `${base} (${count + 1})`);
  });

  const rows: RawSpreadsheetRow[] = [];
  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const line = matrix[i] ?? [];
    const obj: RawSpreadsheetRow = {};
    let hasAnyValue = false;

    headers.forEach((header, colIdx) => {
      const value = line[colIdx] === null || line[colIdx] === undefined ? '' : String(line[colIdx]).trim();
      if (value !== '') hasAnyValue = true;
      obj[header] = value;
    });

    if (hasAnyValue) {
      rows.push(obj);
    }
  }

  return {
    fileName: file.name,
    sheetName,
    headers,
    rows,
    cellC3,
  };
}

/**
 * Mengunduh template Excel (.xlsx) kosong dengan header standar.
 */
export function downloadLegerTemplate(): void {
  const headers = [['NISN', 'NIS', 'Nama Lengkap', 'Kelas']];
  const ws = XLSX.utils.aoa_to_sheet(headers);
  ws['!cols'] = [{ wch: 16 }, { wch: 14 }, { wch: 32 }, { wch: 14 }];
  // Format kolom NISN & NIS sebagai teks agar angka 0 di depan aman saat diisi admin
  ws['A1'].z = '@';
  ws['B1'].z = '@';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Leger');
  XLSX.writeFile(wb, 'Template_Leger_Siswa.xlsx');
}

export function downloadAkunTemplate(): void {
  const headers = [['Nama Lengkap', 'Email', 'Password Awal', 'Status Akun']];
  const ws = XLSX.utils.aoa_to_sheet(headers);
  ws['!cols'] = [{ wch: 32 }, { wch: 36 }, { wch: 20 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Akun Belajar');
  XLSX.writeFile(wb, 'Template_Data_Akun_Belajar.xlsx');
}

/**
 * Mengekspor daftar siswa dari Supabase ke file Excel (.xlsx).
 */
export function exportStudentsToExcel(students: Student[]): void {
  const data = students.map((s) => ({
    NISN: s.nisn,
    NIS: s.nis,
    'Nama Lengkap': s.nama_lengkap,
    Kelas: s.kelas,
    Email: s.email,
    'Password Awal': s.password_awal ?? '',
    'Status Akun': s.status_akun,
    'Catatan Admin': s.catatan_admin ?? '',
  }));

  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    { wch: 16 },
    { wch: 14 },
    { wch: 30 },
    { wch: 14 },
    { wch: 36 },
    { wch: 18 },
    { wch: 15 },
    { wch: 28 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Data_Akun_Belajar_Siswa_${dateStamp}.xlsx`);
}
