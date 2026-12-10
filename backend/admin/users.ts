import type { Pool } from "pg";
import { hashPassword, passwordProblem } from "../auth/crypto";

// Kelola akun admin (hanya superadmin). Password selalu di-hash di sini; tidak pernah dikembalikan.

export type AdminAccount = {
  id: number;
  username: string;
  role: "superadmin" | "editor";
  is_active: boolean;
  has_2fa: boolean;
  last_login_at: string | null;
  locked_until: string | null;
  tournaments: number[];
};

export async function listAdmins(pool: Pool): Promise<AdminAccount[]> {
  const { rows } = await pool.query<AdminAccount>(
    `SELECT a.id, a.username, a.role, a.is_active, (a.totp_secret IS NOT NULL) AS has_2fa,
            a.last_login_at, a.locked_until,
            COALESCE(array_agg(s.tournament_id) FILTER (WHERE s.tournament_id IS NOT NULL), '{}') AS tournaments
     FROM admin_user a LEFT JOIN admin_scope s ON s.admin_id = a.id
     WHERE a.username IS NOT NULL
     GROUP BY a.id ORDER BY a.role DESC, lower(a.username)`,
  );
  return rows;
}

const USERNAME = /^[a-z0-9_.-]{3,32}$/i;

export async function createAdmin(
  pool: Pool,
  input: { username: string; password: string; role: "superadmin" | "editor"; tournaments: number[] },
  actor: { id: number; username: string } | null,
): Promise<string | null> {
  const username = input.username.trim();
  if (!USERNAME.test(username))
    return "Username 3 sampai 32 karakter: huruf, angka, titik, garis bawah, atau minus.";
  const problem = passwordProblem(username, input.password);
  if (problem) return problem;
  const exists = await pool.query("SELECT 1 FROM admin_user WHERE lower(username) = lower($1)", [username]);
  if (exists.rowCount) return "Username sudah dipakai.";
  const passwordHash = await hashPassword(input.password);
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const { rows } = await db.query<{ id: number }>(
      "INSERT INTO admin_user (username, password_hash, role) VALUES ($1, $2, $3) RETURNING id",
      [username, passwordHash, input.role],
    );
    for (const t of new Set(input.tournaments)) {
      await db.query("INSERT INTO admin_scope (admin_id, tournament_id) VALUES ($1, $2)", [rows[0].id, t]);
    }
    await db.query(
      `INSERT INTO audit_log (admin_email, admin_id, action, table_name, row_key, after)
       VALUES ($1, $2, 'insert', 'admin_user', $3, $4)`,
      [
        actor?.username ?? "cli",
        actor?.id ?? null,
        `admin_user:${rows[0].id}`,
        JSON.stringify({ username, role: input.role, tournaments: input.tournaments }),
      ],
    );
    await db.query("COMMIT");
    return null;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}

/** Mengubah status aktif, peran, atau turnamen. Menonaktifkan akun juga mencabut semua sesinya. */
export async function updateAdmin(
  pool: Pool,
  id: number,
  input: {
    isActive?: boolean;
    role?: "superadmin" | "editor";
    tournaments?: number[];
    newPassword?: string;
    reset2fa?: boolean;
  },
  actor: { id: number; username: string },
): Promise<string | null> {
  if (id === actor.id && (input.isActive === false || input.role === "editor")) {
    return "Tidak bisa menonaktifkan atau menurunkan akun sendiri.";
  }
  const target = await pool.query<{ username: string }>("SELECT username FROM admin_user WHERE id = $1", [
    id,
  ]);
  if (!target.rows[0]) return "Akun tidak ditemukan.";
  if (input.newPassword !== undefined) {
    const problem = passwordProblem(target.rows[0].username, input.newPassword);
    if (problem) return problem;
  }
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    if (input.isActive !== undefined) {
      await db.query("UPDATE admin_user SET is_active = $2 WHERE id = $1", [id, input.isActive]);
      if (!input.isActive) {
        await db.query(
          "UPDATE admin_session SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL",
          [id],
        );
      }
    }
    if (input.role) await db.query("UPDATE admin_user SET role = $2 WHERE id = $1", [id, input.role]);
    if (input.tournaments) {
      await db.query("DELETE FROM admin_scope WHERE admin_id = $1", [id]);
      for (const t of new Set(input.tournaments)) {
        await db.query("INSERT INTO admin_scope (admin_id, tournament_id) VALUES ($1, $2)", [id, t]);
      }
    }
    if (input.newPassword !== undefined) {
      await db.query(
        "UPDATE admin_user SET password_hash = $2, failed_attempts = 0, locked_until = NULL WHERE id = $1",
        [id, await hashPassword(input.newPassword)],
      );
      // Password baru: kuncian karena salah password sebelumnya ikut dibuka.
      await db.query("DELETE FROM admin_login_attempt WHERE admin_id = $1 AND NOT ok", [id]);
      await db.query(
        "UPDATE admin_session SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL",
        [id],
      );
    }
    if (input.reset2fa) {
      // Untuk admin yang kehilangan HP: 2FA dihapus, login berikutnya wajib mendaftar ulang.
      await db.query(
        "UPDATE admin_user SET totp_secret = NULL, totp_pending = NULL, totp_last_step = NULL WHERE id = $1",
        [id],
      );
      await db.query(
        "UPDATE admin_session SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL",
        [id],
      );
    }
    const { newPassword, ...logged } = input;
    await db.query(
      `INSERT INTO audit_log (admin_email, admin_id, action, table_name, row_key, after)
       VALUES ($1, $2, 'update', 'admin_user', $3, $4)`,
      [
        actor.username,
        actor.id,
        `admin_user:${id}`,
        JSON.stringify({ ...logged, passwordReset: newPassword !== undefined }),
      ],
    );
    await db.query("COMMIT");
    return null;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}
