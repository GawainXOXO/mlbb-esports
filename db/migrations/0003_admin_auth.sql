-- Login admin dengan username + password (menggantikan rencana login Google).
-- admin_user dari skema v2 diperluas: password hanya disimpan sebagai hash argon2id.

ALTER TABLE admin_user ALTER COLUMN email DROP NOT NULL;
ALTER TABLE admin_user
  ADD COLUMN username        text,
  ADD COLUMN password_hash   text,
  ADD COLUMN role            text NOT NULL DEFAULT 'editor' CHECK (role IN ('superadmin','editor')),
  ADD COLUMN failed_attempts smallint NOT NULL DEFAULT 0,
  ADD COLUMN locked_until    timestamptz,
  ADD COLUMN totp_secret     text,                      -- 2FA aktif (terenkripsi AES-256-GCM); NULL = belum
  ADD COLUMN totp_pending    text,                      -- rahasia 2FA yang sedang didaftarkan (terenkripsi)
  ADD COLUMN created_at      timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN last_login_at   timestamptz;
CREATE UNIQUE INDEX admin_user_username_uq ON admin_user (lower(username)) WHERE username IS NOT NULL;

-- Sesi login. Tiket (JWT bertanda tangan) menunjuk ke baris ini, jadi logout atau menonaktifkan
-- akun langsung membatalkan tiketnya walaupun tanda tangannya masih sah.
CREATE TABLE admin_session (
  id          uuid PRIMARY KEY,
  admin_id    integer NOT NULL REFERENCES admin_user(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  ip          text,
  user_agent  text,
  needs_2fa   boolean NOT NULL DEFAULT false        -- superadmin tanpa 2FA: sesi hanya boleh mendaftarkan 2FA
);
CREATE INDEX admin_session_admin_idx ON admin_session (admin_id);

-- Isolasi data antar admin: editor hanya boleh mengakses turnamen yang ditugaskan kepadanya.
-- Superadmin melihat semua.
CREATE TABLE admin_scope (
  admin_id      integer NOT NULL REFERENCES admin_user(id) ON DELETE CASCADE,
  tournament_id integer NOT NULL REFERENCES tournament(id) ON DELETE CASCADE,
  PRIMARY KEY (admin_id, tournament_id)
);

-- Jejak siapa yang mengubah: audit_log mencatat id admin (bukan hanya email).
ALTER TABLE audit_log ADD COLUMN admin_id integer REFERENCES admin_user(id);
CREATE INDEX audit_log_admin_idx ON audit_log (admin_id);
