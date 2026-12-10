-- Role terbatas untuk produksi (Neon). Jalankan sekali dari folder repo (PowerShell), dengan URL direct:
--   $env:PROD_DATABASE_URL = Read-Host "URL direct Neon"
--   docker run --rm -it -e PROD_DATABASE_URL -v "${PWD}/scripts:/s:ro" postgres:16-alpine sh /s/neon-roles.sh
-- Skrip menanyakan dua password (tidak tampil di layar). Pakai huruf dan angka saja, minimal 24 karakter,
-- supaya aman ditaruh di dalam URL database.
--
-- mlbb_web    : project Vercel "web". Halaman publik hanya membaca; semua perubahan lewat backend API.
--               Tidak bisa membaca akun admin, sesi, percobaan login, atau riwayat perubahan.
-- mlbb_backup : workflow cadangan mingguan (pg_dump). Hanya membaca.
CREATE ROLE mlbb_web LOGIN PASSWORD :'web_password';
CREATE ROLE mlbb_backup LOGIN PASSWORD :'backup_password';

GRANT USAGE ON SCHEMA public TO mlbb_web, mlbb_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mlbb_web, mlbb_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO mlbb_backup;
GRANT USAGE ON SCHEMA drizzle TO mlbb_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA drizzle TO mlbb_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA drizzle TO mlbb_backup;

-- Tabel yang dibuat migrasi berikutnya (oleh role pemilik) ikut terbaca.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO mlbb_web, mlbb_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO mlbb_backup;
ALTER DEFAULT PRIVILEGES IN SCHEMA drizzle GRANT SELECT ON TABLES TO mlbb_backup;

-- Data akun admin hanya untuk backend API.
REVOKE SELECT ON admin_user, admin_session, admin_scope, admin_login_attempt, audit_log FROM mlbb_web;
