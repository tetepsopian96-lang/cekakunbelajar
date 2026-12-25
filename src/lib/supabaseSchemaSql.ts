export const SUPABASE_SCHEMA_SQL = `-- ============================================================
-- Skema SQL Supabase: Portal Cek Akun Belajar Siswa
-- Jalankan seluruh skrip ini di Supabase Dashboard -> SQL Editor
-- ============================================================

-- 1. Tabel utama data siswa & akun belajar
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  nisn text not null unique,
  nis text not null,
  nama_lengkap text not null,
  kelas text not null,
  email text not null default '',
  password_awal text,
  status_akun text not null default 'Belum Aktif'
    check (status_akun in ('Aktif', 'Belum Aktif')),
  catatan_admin text,
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_nisn_nis on public.students (nisn, nis);
create index if not exists idx_students_kelas on public.students (kelas);
create index if not exists idx_students_status on public.students (status_akun);

-- Trigger otomatis memperbarui updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- 2. Tabel laporan kendala dari siswa
create table if not exists public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references public.students(id) on delete set null,
  nisn text not null,
  nis text not null,
  nama_lengkap text not null,
  jenis_kendala text not null,
  pesan text not null,
  kontak text,
  status_laporan text not null default 'Baru'
    check (status_laporan in ('Baru', 'Diproses', 'Selesai')),
  created_at timestamptz not null default now()
);

create index if not exists idx_issue_reports_status on public.issue_reports (status_laporan, created_at desc);

-- 3. Tabel whitelist admin (merujuk auth.users)
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security (RLS) & Hak Akses Tabel (GRANT)
-- ============================================================
alter table public.students enable row level security;
alter table public.issue_reports enable row level security;
alter table public.admin_users enable row level security;

-- Pastikan akses langsung anon ditutup; role authenticated diberikan hak tabel
-- dan tetap dibatasi ketat oleh kebijakan RLS is_admin() di bawah.
grant usage on schema public to anon, authenticated;

revoke all on table public.students from anon;
revoke all on table public.issue_reports from anon;
revoke all on table public.admin_users from anon;

grant select, insert, update, delete on table public.students to authenticated;
grant select, insert, update, delete on table public.issue_reports to authenticated;
grant select on table public.admin_users to authenticated;

-- Helper: cek apakah pengguna yang login terdaftar di admin_users
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Kebijakan tabel admin_users: hanya admin yang bisa melihat daftar admin
drop policy if exists "Admin read own row" on public.admin_users;
create policy "Admin read own row"
  on public.admin_users for select
  to authenticated
  using (user_id = auth.uid());

-- Kebijakan tabel students: BLOKIR akses anon; hanya admin yang boleh CRUD langsung
drop policy if exists "Admin full access students" on public.students;
create policy "Admin full access students"
  on public.students for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Kebijakan tabel issue_reports: hanya admin yang boleh membaca/mengubah/menghapus
drop policy if exists "Admin full access issue_reports" on public.issue_reports;
create policy "Admin full access issue_reports"
  on public.issue_reports for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================
-- RPC Publik (Aman & Terbatas) untuk Portal Siswa
-- ============================================================

-- Login siswa: mengembalikan maksimal 1 baris milik siswa yang cocok NISN + NIS
create or replace function public.verify_student_login(
  p_nisn text,
  p_nis text
)
returns table (
  id uuid,
  nisn text,
  nis text,
  nama_lengkap text,
  kelas text,
  email text,
  password_awal text,
  status_akun text,
  catatan_admin text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nisn text := regexp_replace(coalesce(p_nisn, ''), '\\s+', '', 'g');
  v_nis  text := regexp_replace(coalesce(p_nis, ''), '\\s+', '', 'g');
begin
  if v_nisn = '' or v_nis = '' then
    return;
  end if;

  if v_nisn !~ '^[0-9]+$' or v_nis !~ '^[0-9]+$' then
    return;
  end if;

  return query
  select
    s.id,
    s.nisn,
    s.nis,
    s.nama_lengkap,
    s.kelas,
    s.email,
    s.password_awal,
    s.status_akun,
    s.catatan_admin
  from public.students s
  where s.nisn = v_nisn
    and s.nis = v_nis
  limit 1;
end;
$$;

revoke all on function public.verify_student_login(text, text) from public;
grant execute on function public.verify_student_login(text, text) to anon, authenticated;

-- Kirim laporan kendala siswa: memvalidasi kecocokan NISN + NIS terlebih dahulu
create or replace function public.submit_issue_report(
  p_nisn text,
  p_nis text,
  p_jenis_kendala text,
  p_pesan text,
  p_kontak text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nisn text := regexp_replace(coalesce(p_nisn, ''), '\\s+', '', 'g');
  v_nis  text := regexp_replace(coalesce(p_nis, ''), '\\s+', '', 'g');
  v_jenis text := left(btrim(coalesce(p_jenis_kendala, '')), 100);
  v_pesan text := left(btrim(coalesce(p_pesan, '')), 1000);
  v_kontak text := nullif(left(btrim(coalesce(p_kontak, '')), 100), '');
  v_student record;
  v_report_id uuid;
begin
  if v_nisn = '' or v_nis = '' or v_jenis = '' or v_pesan = '' then
    raise exception 'Data laporan belum lengkap.';
  end if;

  select id, nama_lengkap into v_student
  from public.students
  where nisn = v_nisn and nis = v_nis
  limit 1;

  if not found then
    raise exception 'Verifikasi identitas siswa gagal.';
  end if;

  insert into public.issue_reports (
    student_id,
    nisn,
    nis,
    nama_lengkap,
    jenis_kendala,
    pesan,
    kontak,
    status_laporan
  )
  values (
    v_student.id,
    v_nisn,
    v_nis,
    v_student.nama_lengkap,
    v_jenis,
    v_pesan,
    v_kontak,
    'Baru'
  )
  returning id into v_report_id;

  return jsonb_build_object(
    'ok', true,
    'report_id', v_report_id
  );
end;
$$;

revoke all on function public.submit_issue_report(text, text, text, text, text) from public;
grant execute on function public.submit_issue_report(text, text, text, text, text) to anon, authenticated;

-- ============================================================
-- Langkah Terakhir: Daftarkan akun Admin Anda
-- 1. Buat user di Authentication -> Users (Add user -> Create new user)
-- 2. Salin User UID lalu jalankan query ini (ganti UUID-nya):
--
-- insert into public.admin_users (user_id)
-- values ('PASTE-USER-UID-ADMIN-DI-SINI')
-- on conflict (user_id) do nothing;
-- ============================================================
`;
