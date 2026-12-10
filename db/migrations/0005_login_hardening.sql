-- Pengaman login yang tetap berlaku walau backend berjalan di banyak instans (Vercel).
-- Setiap percobaan login dicatat di database, bukan di memori server, sehingga:
--   * batas percobaan per IP berlaku di semua instans sekaligus;
--   * penguncian akun dihitung per IP, jadi orang lain tidak bisa mengunci pemilik akun dengan
--     sengaja salah password dari IP mereka sendiri.
-- Nama tabel berawalan admin_ supaya tidak ikut disalin ke produksi (scripts/copy-to-prod.sh).
CREATE TABLE admin_login_attempt (
  id        bigserial PRIMARY KEY,
  at        timestamptz NOT NULL DEFAULT now(),
  ip        text NOT NULL,
  admin_id  integer REFERENCES admin_user(id) ON DELETE CASCADE,
  ok        boolean NOT NULL
);
CREATE INDEX admin_login_attempt_ip_idx ON admin_login_attempt (ip, at);
CREATE INDEX admin_login_attempt_admin_idx ON admin_login_attempt (admin_id, at) WHERE admin_id IS NOT NULL;
CREATE INDEX admin_login_attempt_at_idx ON admin_login_attempt (at);

-- Langkah waktu (30 detik) kode 2FA terakhir yang diterima. Kode yang sama atau lebih lama ditolak,
-- jadi kode yang sempat terlihat orang lain tidak bisa dipakai ulang.
ALTER TABLE admin_user ADD COLUMN totp_last_step bigint;
