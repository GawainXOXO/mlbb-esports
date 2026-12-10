import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { SESSION_HOURS, signSessionToken, verifyPassword, verifySessionToken } from "./crypto";
import { checkTotp, newTotpSecret, open, seal } from "./totp";

/** Salah password dari satu IP untuk satu akun sebelum IP itu dikunci untuk akun tersebut. */
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;
/** Salah password untuk satu akun dari semua IP sekaligus sebelum akunnya dikunci (serangan tersebar). */
export const MAX_FAILED_ALL_IPS = 50;
/** Percobaan login dari satu IP dalam IP_WINDOW_MINUTES, berhasil atau tidak. */
export const MAX_PER_IP = 10;
export const IP_WINDOW_MINUTES = 5;

export type AdminIdentity = {
  id: number;
  username: string;
  role: "superadmin" | "editor";
  sessionId: string;
  /** Turnamen yang boleh diakses. null = semua (superadmin). */
  tournaments: number[] | null;
  /** Superadmin yang belum mengaktifkan 2FA: sesi hanya boleh dipakai untuk mendaftarkan 2FA. */
  needs2fa: boolean;
};

type AdminRow = {
  id: number;
  username: string;
  password_hash: string | null;
  role: "superadmin" | "editor";
  is_active: boolean;
  locked_until: Date | null;
  totp_secret: string | null;
};

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; admin: { username: string; role: string }; needs2fa: boolean }
  | { ok: false; error: string; needCode?: boolean };

// Satu pesan untuk semua kegagalan, supaya tidak membocorkan username mana yang ada.
const GENERIC = "Username atau password salah.";

/**
 * Kunci untuk pembatas per IP. Alamat IPv6 dipotong ke /64, karena satu pelanggan biasanya
 * mendapat satu blok /64 utuh dan bisa berganti alamat di dalamnya sesuka hati.
 */
export function ipKey(ip: string): string {
  let v = ip.trim().toLowerCase();
  // IPv4 yang ditulis dalam bentuk IPv6 (::ffff:1.2.3.4) tetap dihitung sebagai IPv4.
  if (v.includes(".")) v = v.slice(v.lastIndexOf(":") + 1);
  if (!v.includes(":")) return v.slice(0, 64);
  const [head, tail = ""] = v.split("::");
  const left = head ? head.split(":") : [];
  const right = v.includes("::") && tail ? tail.split(":") : [];
  const groups = v.includes("::")
    ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, "") || "0")
    .join(":")}::/64`;
}

/** true bila IP ini sudah mencapai batas percobaan login. Dicek sebelum password diperiksa. */
export async function ipBlocked(pool: Pool, ip: string): Promise<boolean> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM admin_login_attempt
     WHERE ip = $1 AND at > now() - make_interval(mins => $2)`,
    [ipKey(ip), IP_WINDOW_MINUTES],
  );
  return rows[0].n >= MAX_PER_IP;
}

async function record(pool: Pool, ip: string, adminId: number | null, ok: boolean): Promise<void> {
  await pool.query("INSERT INTO admin_login_attempt (ip, admin_id, ok) VALUES ($1, $2, $3)", [
    ipKey(ip),
    adminId,
    ok,
  ]);
  // Catatan lama tidak dibutuhkan lagi; dibersihkan sambil jalan supaya tabelnya tetap kecil.
  await pool.query("DELETE FROM admin_login_attempt WHERE at < now() - interval '1 day'");
}

/** Akun ini sudah terlalu sering salah dari IP ini (sejak login terakhir yang berhasil dari IP ini). */
async function lockedForIp(pool: Pool, adminId: number, ip: string): Promise<boolean> {
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM admin_login_attempt f
     WHERE f.admin_id = $1 AND f.ip = $2 AND NOT f.ok AND f.at > now() - make_interval(mins => $3)
       AND f.at > COALESCE((SELECT max(at) FROM admin_login_attempt
                            WHERE admin_id = $1 AND ip = $2 AND ok), '-infinity')`,
    [adminId, ipKey(ip), LOCK_MINUTES],
  );
  return rows[0].n >= MAX_FAILED;
}

async function registerFailure(
  pool: Pool,
  admin: AdminRow,
  ip: string,
): Promise<{ ok: false; error: string }> {
  await record(pool, ip, admin.id, false);
  if (await lockedForIp(pool, admin.id, ip)) {
    return {
      ok: false,
      error: `Login dari jaringan ini dikunci ${LOCK_MINUTES} menit karena ${MAX_FAILED} kali salah.`,
    };
  }
  // Serangan dari banyak IP sekaligus: baru di titik ini seluruh akun dikunci.
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM admin_login_attempt
     WHERE admin_id = $1 AND NOT ok AND at > now() - make_interval(mins => $2)`,
    [admin.id, LOCK_MINUTES],
  );
  if (rows[0].n >= MAX_FAILED_ALL_IPS) {
    await pool.query("UPDATE admin_user SET locked_until = now() + make_interval(mins => $2) WHERE id = $1", [
      admin.id,
      LOCK_MINUTES,
    ]);
  }
  return { ok: false, error: GENERIC };
}

/** Langkah waktu kode 2FA yang cocok, atau null. */
function totpStepFor(secret: string, code: string): number | null {
  const delta = checkTotp(secret, code);
  return delta === null ? null : Math.floor(Date.now() / 30_000) + delta;
}

/**
 * Menandai langkah 2FA sebagai terpakai. Gagal (false) bila langkah ini atau yang lebih baru sudah
 * pernah dipakai, termasuk bila dua permintaan dengan kode yang sama datang bersamaan.
 */
async function claimTotpStep(pool: Pool, adminId: number, step: number): Promise<boolean> {
  const { rowCount } = await pool.query(
    "UPDATE admin_user SET totp_last_step = $2 WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)",
    [adminId, step],
  );
  return rowCount === 1;
}

export async function login(
  pool: Pool,
  input: { username: string; password: string; code?: string; ip: string | null; userAgent: string | null },
): Promise<LoginResult> {
  const username = input.username.trim();
  const ip = input.ip ?? "unknown";
  const { rows } = await pool.query<AdminRow>(
    `SELECT id, username, password_hash, role, is_active, locked_until, totp_secret
     FROM admin_user WHERE lower(username) = lower($1)`,
    [username],
  );
  const admin = rows[0];
  const passwordOk = await verifyPassword(admin?.password_hash ?? null, input.password);

  if (!admin?.is_active) {
    await record(pool, ip, null, false);
    return { ok: false, error: GENERIC };
  }
  if ((admin.locked_until && admin.locked_until > new Date()) || (await lockedForIp(pool, admin.id, ip))) {
    await record(pool, ip, admin.id, false);
    return { ok: false, error: "Akun dikunci sementara karena terlalu banyak percobaan. Coba lagi nanti." };
  }
  if (!passwordOk) return registerFailure(pool, admin, ip);

  // 2FA wajib untuk superadmin. Yang sudah aktif harus memasukkan kode; yang belum, sesinya
  // hanya boleh dipakai untuk mendaftarkan 2FA.
  let needs2fa = false;
  if (admin.role === "superadmin") {
    if (admin.totp_secret) {
      const code = input.code?.replace(/\s/g, "") ?? "";
      if (!code) {
        // Langkah biasa (password benar, kode belum diisi): hanya dihitung untuk batas per IP.
        await record(pool, ip, null, false);
        return { ok: false, error: "Masukkan kode 2FA dari aplikasi authenticator.", needCode: true };
      }
      const step = totpStepFor(open(admin.totp_secret), code);
      if (step === null || !(await claimTotpStep(pool, admin.id, step))) {
        const failure = await registerFailure(pool, admin, ip);
        if (failure.error !== GENERIC) return { ...failure, needCode: true };
        const error =
          step === null ? "Kode 2FA salah." : "Kode 2FA ini sudah dipakai. Tunggu kode berikutnya.";
        return { ok: false, error, needCode: true };
      }
    } else {
      needs2fa = true;
    }
  }

  await record(pool, ip, admin.id, true);
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await pool.query(
    `INSERT INTO admin_session (id, admin_id, expires_at, ip, user_agent, needs_2fa) VALUES ($1, $2, $3, $4, $5, $6)`,
    [sessionId, admin.id, expiresAt, input.ip, input.userAgent?.slice(0, 300) ?? null, needs2fa],
  );
  await pool.query(
    "UPDATE admin_user SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = $1",
    [admin.id],
  );
  const token = await signSessionToken({ adminId: admin.id, sessionId, role: admin.role });
  return { ok: true, token, expiresAt, admin: { username: admin.username, role: admin.role }, needs2fa };
}

/**
 * Tiket sah bila: tanda tangan cocok dengan kunci publik, belum kedaluwarsa, sesi belum dicabut,
 * dan akun masih aktif. Peran diambil dari database (bukan dari tiket), jadi perubahan peran langsung berlaku.
 */
export async function authenticate(pool: Pool, token: string | null): Promise<AdminIdentity | null> {
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  const { rows } = await pool.query<{
    id: number;
    username: string;
    role: "superadmin" | "editor";
    needs_2fa: boolean;
    has_totp: boolean;
  }>(
    `SELECT a.id, a.username, a.role, s.needs_2fa, (a.totp_secret IS NOT NULL) AS has_totp
     FROM admin_session s JOIN admin_user a ON a.id = s.admin_id
     WHERE s.id = $1 AND s.admin_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.is_active`,
    [claims.sessionId, claims.adminId],
  );
  const admin = rows[0];
  if (!admin) return null;
  let tournaments: number[] | null = null;
  if (admin.role !== "superadmin") {
    const scope = await pool.query<{ tournament_id: number }>(
      "SELECT tournament_id FROM admin_scope WHERE admin_id = $1",
      [admin.id],
    );
    tournaments = scope.rows.map((r) => r.tournament_id);
  }
  return {
    id: admin.id,
    username: admin.username,
    role: admin.role,
    sessionId: claims.sessionId,
    tournaments,
    // Akun yang baru dijadikan superadmin tanpa 2FA juga dibatasi sampai 2FA aktif.
    needs2fa: admin.role === "superadmin" && (admin.needs_2fa || !admin.has_totp),
  };
}

export async function logout(pool: Pool, sessionId: string): Promise<void> {
  await pool.query("UPDATE admin_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [
    sessionId,
  ]);
}

export function canAccessTournament(admin: AdminIdentity, tournamentId: number): boolean {
  return admin.tournaments === null || admin.tournaments.includes(tournamentId);
}

/** Langkah 1 pendaftaran 2FA: buat rahasia baru (disimpan terenkripsi sebagai "pending"). */
export async function startTotpEnrollment(
  pool: Pool,
  admin: AdminIdentity,
): Promise<{ secret: string; uri: string }> {
  const { base32, uri } = newTotpSecret(admin.username);
  await pool.query("UPDATE admin_user SET totp_pending = $2 WHERE id = $1", [admin.id, seal(base32)]);
  return { secret: base32, uri };
}

/** Langkah 2: kode dari aplikasi cocok -> 2FA aktif, sesi ini dilepas dari batasan. */
export async function finishTotpEnrollment(
  pool: Pool,
  admin: AdminIdentity,
  code: string,
): Promise<string | null> {
  const { rows } = await pool.query<{ totp_pending: string | null }>(
    "SELECT totp_pending FROM admin_user WHERE id = $1",
    [admin.id],
  );
  const pending = rows[0]?.totp_pending;
  if (!pending) return "Mulai pendaftaran 2FA dulu.";
  const step = totpStepFor(open(pending), code.replace(/\s/g, ""));
  if (step === null) return "Kode salah. Pastikan jam HP tepat, lalu coba lagi.";
  // Kode pendaftaran juga dihitung terpakai, supaya tidak bisa langsung dipakai lagi untuk login.
  await pool.query(
    "UPDATE admin_user SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = $2 WHERE id = $1",
    [admin.id, step],
  );
  await pool.query("UPDATE admin_session SET needs_2fa = false WHERE id = $1", [admin.sessionId]);
  await pool.query(
    `INSERT INTO audit_log (admin_email, admin_id, action, table_name, row_key) VALUES ($1, $2, 'enable_2fa', 'admin_user', $3)`,
    [admin.username, admin.id, `admin_user:${admin.id}`],
  );
  return null;
}
