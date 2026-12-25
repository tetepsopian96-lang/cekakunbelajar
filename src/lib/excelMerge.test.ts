import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoDetectAkunMapping,
  autoDetectLegerMapping,
  buildStudentUpsertBatches,
  CLASS_FROM_C3_TOKEN,
  formatSupabaseSyncError,
  mergeAkunWithDbStudents,
  mergeLegerAndAkun,
  normalizeAccountStatus,
  normalizeKelasFromCellC3,
  normalizeNameKey,
  parseLegerOnlyRows,
  sanitizeIdString,
  selectAmbiguousCandidate,
  splitLegerUpsertPayloads,
  validateNumericId,
} from './excelMerge';

test('sanitizeIdString preserves leading zeros and removes .0 suffix and spaces', () => {
  assert.equal(sanitizeIdString('0056789012'), '0056789012');
  assert.equal(sanitizeIdString(' 005 678 9012 '), '0056789012');
  assert.equal(sanitizeIdString('2401001.0'), '2401001');
  assert.equal(sanitizeIdString('2401001,00'), '2401001');
  assert.equal(sanitizeIdString("'0012345678"), '0012345678');
  assert.equal(sanitizeIdString(''), '');
  assert.equal(sanitizeIdString(null), '');
});

test('validateNumericId validates digits only after trimming spaces', () => {
  assert.deepEqual(validateNumericId(' 0051234567 '), { clean: '0051234567', valid: true });
  assert.deepEqual(validateNumericId('1234A5'), { clean: '1234A5', valid: false });
  assert.deepEqual(validateNumericId('   '), { clean: '', valid: false });
});

test('normalizeNameKey trims, collapses spaces, and lowercases without altering input string', () => {
  const original = '  Budi   Santoso  Putra ';
  assert.equal(normalizeNameKey(original), 'budi santoso putra');
  assert.equal(original, '  Budi   Santoso  Putra ');
});

test('normalizeAccountStatus maps valid active strings and defaults others to Belum Aktif', () => {
  assert.equal(normalizeAccountStatus('Aktif'), 'Aktif');
  assert.equal(normalizeAccountStatus(' active '), 'Aktif');
  assert.equal(normalizeAccountStatus('TRUE'), 'Aktif');
  assert.equal(normalizeAccountStatus('1'), 'Aktif');
  assert.equal(normalizeAccountStatus('Belum Aktif'), 'Belum Aktif');
  assert.equal(normalizeAccountStatus('FALSE'), 'Belum Aktif');
  assert.equal(normalizeAccountStatus('0'), 'Belum Aktif');
  assert.equal(normalizeAccountStatus(''), 'Belum Aktif');
});

test('autoDetectLegerMapping and autoDetectAkunMapping recognize standard Indonesian headers', () => {
  const legerMap = autoDetectLegerMapping(['NISN', 'NIS', 'Nama Lengkap', 'Kelas']);
  assert.deepEqual(legerMap, {
    nisn: 'NISN',
    nis: 'NIS',
    nama_lengkap: 'Nama Lengkap',
    kelas: 'Kelas',
  });

  const akunMap = autoDetectAkunMapping(['Nama Siswa', 'Email Belajar', 'Password Awal', 'Status']);
  assert.deepEqual(akunMap, {
    nama_lengkap: 'Nama Siswa',
    email: 'Email Belajar',
    password_awal: 'Password Awal',
    status_akun: 'Status',
  });
});

test('mergeLegerAndAkun detects all 5 duplicate/conflict types and preserves original name spelling', () => {
  const legerRows = [
    // Normal match with extra spacing and casing difference
    { NISN: '0051112223', NIS: '24001', 'Nama Lengkap': 'Aisyah   Rahma', Kelas: 'X IPA 1' },
    // Ambiguous match: fits 2 different emails in Akun
    { NISN: '0051112224', NIS: '24002', 'Nama Lengkap': 'Budi Santoso', Kelas: 'X IPA 1' },
    // Duplicate name inside Leger + duplicate NISN
    { NISN: '0051112225', NIS: '24003', 'Nama Lengkap': 'Citra Lestari', Kelas: 'X IPA 2' },
    { NISN: '0051112225', NIS: '24004', 'Nama Lengkap': 'citra lestari', Kelas: 'X IPA 3' },
    // Unmatched in Akun
    { NISN: '0051112226', NIS: '24005', 'Nama Lengkap': 'Dedi Kurniawan', Kelas: 'X IPS 1' },
  ];

  const akunRows = [
    {
      'Nama Lengkap': 'aisyah rahma',
      Email: 'aisyah.rahma@sma.belajar.id',
      'Password Awal': 'Sma@2026',
      'Status Akun': 'Aktif',
    },
    {
      'Nama Lengkap': 'Budi Santoso',
      Email: 'budi.santoso1@sma.belajar.id',
      'Password Awal': 'Pass1',
      'Status Akun': 'TRUE',
    },
    {
      'Nama Lengkap': 'budi   santoso',
      Email: 'budi.santoso2@sma.belajar.id',
      'Password Awal': 'Pass2',
      'Status Akun': '0',
    },
    {
      'Nama Lengkap': 'Citra Lestari',
      Email: 'citra.lestari@sma.belajar.id',
      'Password Awal': '',
      'Status Akun': 'Belum Aktif',
    },
    // Unmatched Akun row (only in Akun)
    {
      'Nama Lengkap': 'Eka Wijaya',
      Email: 'eka.wijaya@sma.belajar.id',
      'Password Awal': 'Eka123',
      'Status Akun': '1',
    },
  ];

  const result = mergeLegerAndAkun(
    legerRows,
    akunRows,
    { nisn: 'NISN', nis: 'NIS', nama_lengkap: 'Nama Lengkap', kelas: 'Kelas' },
    {
      nama_lengkap: 'Nama Lengkap',
      email: 'Email',
      password_awal: 'Password Awal',
      status_akun: 'Status Akun',
    }
  );

  // Check summary counts for all 5 mandatory conditions
  assert.equal(result.summary.duplicateNameLegerCount, 1);
  assert.equal(result.summary.duplicateNameAkunCount, 1);
  assert.equal(result.summary.ambiguousMatchCount, 1);
  assert.equal(result.summary.unmatchedLegerCount, 1);
  assert.equal(result.summary.unmatchedAkunCount, 1);
  assert.equal(result.summary.duplicateNisnLegerCount, 1);

  // Check Aisyah preserves original Leger name & leading zero NISN
  const aisyah = result.rows.find((r) => r.nisn === '0051112223');
  assert.ok(aisyah);
  assert.equal(aisyah.nama_lengkap, 'Aisyah   Rahma');
  assert.equal(aisyah.email, 'aisyah.rahma@sma.belajar.id');
  assert.equal(aisyah.status_akun, 'Aktif');
  assert.equal(aisyah.readyToSync, true);

  // Check ambiguous match starts unready until admin picks one candidate
  const budi = result.rows.find((r) => r.nisn === '0051112224');
  assert.ok(budi);
  assert.equal(budi.conflicts.includes('ambiguous_match'), true);
  assert.equal(budi.readyToSync, false);

  // Resolve Budi manually
  const resolvedBudi = selectAmbiguousCandidate(budi, 1);
  assert.equal(resolvedBudi.email, 'budi.santoso2@sma.belajar.id');
  assert.equal(resolvedBudi.status_akun, 'Belum Aktif');
  assert.equal(resolvedBudi.readyToSync, true);

  // Check duplicate NISN rows are blocked from syncing
  const citras = result.rows.filter((r) => r.nisn === '0051112225');
  assert.equal(citras.length, 2);
  assert.equal(citras[0].readyToSync, false);
  assert.equal(citras[1].readyToSync, false);
});

test('normalizeKelasFromCellC3 cleans leading separator and extra whitespace', () => {
  assert.equal(normalizeKelasFromCellC3(':  X   IPA 1 '), 'X IPA 1');
  assert.equal(normalizeKelasFromCellC3('- XI MIPA 2'), 'XI MIPA 2');
  assert.equal(normalizeKelasFromCellC3('  XII IPS 3  '), 'XII IPS 3');
  assert.equal(normalizeKelasFromCellC3(''), '');
});

test('autoDetectLegerMapping prefers cell C3 when non-empty and mergeLegerAndAkun populates kelas from C3', () => {
  const legerMap = autoDetectLegerMapping(['NISN', 'NIS', 'Nama Lengkap', 'Kelas'], ': X IPA 1');
  assert.equal(legerMap.kelas, CLASS_FROM_C3_TOKEN);

  const fallbackMap = autoDetectLegerMapping(['NISN', 'NIS', 'Nama Lengkap', 'Kelas'], '   ');
  assert.equal(fallbackMap.kelas, 'Kelas');

  const result = mergeLegerAndAkun(
    [
      { NISN: '0051112223', NIS: '24001', 'Nama Lengkap': 'Aisyah Rahma' },
      { NISN: '0051112224', NIS: '24002', 'Nama Lengkap': 'Budi Santoso' },
    ],
    [
      {
        'Nama Lengkap': 'Aisyah Rahma',
        Email: 'aisyah@sma.belajar.id',
        'Password Awal': 'Sma@2026',
        'Status Akun': 'Aktif',
      },
      {
        'Nama Lengkap': 'Budi Santoso',
        Email: 'budi@sma.belajar.id',
        'Password Awal': 'Sma@2026',
        'Status Akun': 'Aktif',
      },
    ],
    legerMap,
    {
      nama_lengkap: 'Nama Lengkap',
      email: 'Email',
      password_awal: 'Password Awal',
      status_akun: 'Status Akun',
    },
    { legerCellC3: ': X IPA 1' }
  );

  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].kelas, 'X IPA 1');
  assert.equal(result.rows[1].kelas, 'X IPA 1');
  assert.equal(result.rows[0].readyToSync, true);
  assert.equal(result.rows[1].readyToSync, true);
});

test('buildStudentUpsertBatches splits rows with and without password_awal so every batch has identical keys', () => {
  const mixedRows = [
    {
      rowKey: '1',
      source: 'matched' as const,
      legerRowIndex: 2,
      nisn: '0051112223',
      nis: '24001',
      nama_lengkap: 'Aisyah',
      normalizedName: 'aisyah',
      kelas: 'XI MIPA 2',
      email: 'aisyah@sma.belajar.id',
      password_awal: 'Pass123',
      status_akun: 'Aktif' as const,
      conflicts: [],
      conflictNotes: [],
      candidates: [],
      selectedCandidateIndex: 0,
      included: true,
      readyToSync: true,
    },
    {
      rowKey: '2',
      source: 'matched' as const,
      legerRowIndex: 3,
      nisn: '0051112224',
      nis: '24002',
      nama_lengkap: 'Budi',
      normalizedName: 'budi',
      kelas: 'XI MIPA 2',
      email: 'budi@sma.belajar.id',
      password_awal: '',
      status_akun: 'Belum Aktif' as const,
      conflicts: [],
      conflictNotes: [],
      candidates: [],
      selectedCandidateIndex: 0,
      included: true,
      readyToSync: true,
    },
  ];

  // When overwriteEmptyPassword = false, split into 2 uniform batches (prevents PostgREST PGRST102)
  const splitBatches = buildStudentUpsertBatches(mixedRows, false);
  assert.equal(splitBatches.length, 2);
  assert.equal('password_awal' in splitBatches[0][0], true);
  assert.equal('password_awal' in splitBatches[1][0], false);

  // When overwriteEmptyPassword = true, combine into 1 uniform batch with password_awal: null
  const unifiedBatches = buildStudentUpsertBatches(mixedRows, true);
  assert.equal(unifiedBatches.length, 1);
  assert.equal(unifiedBatches[0].length, 2);
  assert.equal(unifiedBatches[0][0].password_awal, 'Pass123');
  assert.equal(unifiedBatches[0][1].password_awal, null);
});

test('formatSupabaseSyncError explains common PostgREST/Postgres error codes clearly', () => {
  const rlsMsg = formatSupabaseSyncError({ code: '42501', message: 'new row violates row-level security policy' });
  assert.match(rlsMsg, /RLS/);
  assert.match(rlsMsg, /42501/);

  const grantMsg = formatSupabaseSyncError({ code: '42501', message: 'permission denied for table students' });
  assert.match(grantMsg, /GRANT/);
  assert.match(grantMsg, /authenticated/);

  const uniqueMsg = formatSupabaseSyncError({ code: '42P10', message: 'no unique constraint' });
  assert.match(uniqueMsg, /UNIQUE/);
});

test('parseLegerOnlyRows reads class from C3, blocks duplicate NISN and missing required, flags duplicate name', () => {
  const legerRows = [
    { NISN: '0051112223', NIS: '24001', 'Nama Lengkap': 'Aisyah Rahma' },
    { NISN: '0051112224', NIS: '24002', 'Nama Lengkap': 'Budi Santoso' },
    { NISN: '0051112224', NIS: '24003', 'Nama Lengkap': 'budi santoso' },
    { NISN: 'ABC', NIS: '24004', 'Nama Lengkap': 'Citra' },
  ];

  const result = parseLegerOnlyRows(
    legerRows,
    { nisn: 'NISN', nis: 'NIS', nama_lengkap: 'Nama Lengkap', kelas: CLASS_FROM_C3_TOKEN },
    { legerCellC3: ': XI MIPA 2' }
  );

  assert.equal(result.summary.totalRows, 4);
  assert.equal(result.summary.duplicateNisnCount, 1);
  assert.equal(result.summary.duplicateNameCount, 1);
  assert.equal(result.summary.missingRequiredCount, 1);
  assert.equal(result.summary.readyCount, 1);

  assert.equal(result.rows[0].kelas, 'XI MIPA 2');
  assert.equal(result.rows[0].readyToSync, true);
  assert.equal(result.rows[1].readyToSync, false);
  assert.equal(result.rows[2].readyToSync, false);
  assert.equal(result.rows[3].readyToSync, false);
});

test('splitLegerUpsertPayloads separates new inserts (empty email) from existing updates (preserving account fields)', () => {
  const parsed = parseLegerOnlyRows(
    [
      { NISN: '0051112223', NIS: '24001', 'Nama Lengkap': 'Aisyah Rahma', Kelas: 'X IPA 1' },
      { NISN: '0051112224', NIS: '24002', 'Nama Lengkap': 'Budi Santoso', Kelas: 'X IPA 1' },
    ],
    { nisn: 'NISN', nis: 'NIS', nama_lengkap: 'Nama Lengkap', kelas: 'Kelas' }
  );

  const existing = new Set(['0051112223']);
  const { insertBatches, updateRows } = splitLegerUpsertPayloads(parsed.rows, existing, 100);

  assert.equal(insertBatches.length, 1);
  assert.equal(insertBatches[0].length, 1);
  assert.deepEqual(insertBatches[0][0], {
    nisn: '0051112224',
    nis: '24002',
    nama_lengkap: 'Budi Santoso',
    kelas: 'X IPA 1',
    email: '',
    status_akun: 'Belum Aktif',
  });

  assert.equal(updateRows.length, 1);
  assert.deepEqual(updateRows[0], {
    nisn: '0051112223',
    nis: '24001',
    nama_lengkap: 'Aisyah Rahma',
    kelas: 'X IPA 1',
  });
  assert.equal('email' in updateRows[0], false);
  assert.equal('password_awal' in updateRows[0], false);
  assert.equal('status_akun' in updateRows[0], false);
});

test('mergeAkunWithDbStudents matches existing DB students, handles ambiguity, and leaves unmatched rows unchecked', () => {
  const dbStudents = [
    {
      nisn: '0051112223',
      nis: '24001',
      nama_lengkap: 'Aisyah Rahma',
      kelas: 'XI MIPA 2',
      email: '',
      status_akun: 'Belum Aktif' as const,
    },
    {
      nisn: '0051112224',
      nis: '24002',
      nama_lengkap: 'Budi Santoso',
      kelas: 'XI MIPA 2',
      email: '',
      status_akun: 'Belum Aktif' as const,
    },
    {
      nisn: '0051112225',
      nis: '24003',
      nama_lengkap: 'Dedi Kurniawan',
      kelas: 'XI MIPA 2',
      email: '',
      status_akun: 'Belum Aktif' as const,
    },
  ];

  const akunRows = [
    {
      'Nama Lengkap': '  aisyah   rahma ',
      Email: 'aisyah@sma.belajar.id',
      'Password Awal': 'Sma@2026',
      'Status Akun': 'Aktif',
    },
    {
      'Nama Lengkap': 'Budi Santoso',
      Email: 'budi1@sma.belajar.id',
      'Password Awal': 'P1',
      'Status Akun': 'Aktif',
    },
    {
      'Nama Lengkap': 'budi santoso',
      Email: 'budi2@sma.belajar.id',
      'Password Awal': 'P2',
      'Status Akun': 'Belum Aktif',
    },
    {
      'Nama Lengkap': 'Eka Wijaya',
      Email: 'eka@sma.belajar.id',
      'Password Awal': 'E1',
      'Status Akun': 'Aktif',
    },
  ];

  const result = mergeAkunWithDbStudents(dbStudents, akunRows, {
    nama_lengkap: 'Nama Lengkap',
    email: 'Email',
    password_awal: 'Password Awal',
    status_akun: 'Status Akun',
  });

  const aisyah = result.rows.find((r) => r.nisn === '0051112223');
  assert.ok(aisyah);
  assert.equal(aisyah.email, 'aisyah@sma.belajar.id');
  assert.equal(aisyah.kelas, 'XI MIPA 2');
  assert.equal(aisyah.readyToSync, true);
  assert.equal(aisyah.included, true);

  const budi = result.rows.find((r) => r.nisn === '0051112224');
  assert.ok(budi);
  assert.equal(budi.conflicts.includes('ambiguous_match'), true);
  assert.equal(budi.included, false);
  const resolvedBudi = selectAmbiguousCandidate(budi, 0);
  assert.equal(resolvedBudi.email, 'budi1@sma.belajar.id');
  assert.equal(resolvedBudi.included, true);

  const dedi = result.rows.find((r) => r.nisn === '0051112225');
  assert.ok(dedi);
  assert.equal(dedi.conflicts.includes('unmatched_leger'), true);
  assert.equal(dedi.included, false);

  const eka = result.rows.find((r) => r.source === 'akun_only');
  assert.ok(eka);
  assert.equal(eka.included, false);
});



