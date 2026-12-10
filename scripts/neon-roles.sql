-- Role terbatas untuk produksi (Neon). Jalankan sekali dengan role pemilik database, misalnya:
--   docker run --rm -it postgres:16-alpine psql "<URL direct Neon>" -f - < scripts/neon-roles.sql
-- Lalu, masih di psql, atur password masing-masing (diketik, tidak tampil di layar):
--   \password mlbb_web
--   \password mlbb_backup
--
-- mlbb_web    : project Vercel "web". Halaman publik hanya membaca; semua perubahan lewat backend API.
--               Tidak bisa membaca akun admin, sesi, percobaan login, atau riwayat perubahan.
-- mlbb_backup : workflow cadangan mingguan (pg_dump). Hanya membaca.
CREATE ROLE mlbb_web LOGIN;
CREATE ROLE mlbb_backup LOGIN;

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
