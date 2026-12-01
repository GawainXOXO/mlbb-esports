import type { Pool } from "pg";
import { applyPatchDefaults } from "../ingest/patch-defaults";

// Periode patch per turnamen: "Week 1-2 = 2.1.95", "Playoffs = 2.2.16a", plus hero yang dinonaktifkan.

export type Period = {
  id: number;
  stage_id: number;
  stage: string;
  week_from: number | null;
  week_to: number | null;
  patch_id: number;
  patch: string;
  disabled: { id: number; name: string; icon: string | null }[];
};

export type PeriodPage = {
  tournaments: { id: number; name: string }[];
  tournament: { id: number; name: string } | null;
  stages: { id: number; name: string; weeks: number[] }[];
  periods: Period[];
  patches: { id: number; label: string }[];
  heroes: string[];
};

export async function loadPeriodPage(pool: Pool, tournamentId: number | null): Promise<PeriodPage> {
  const tournaments = (
    await pool.query<{ id: number; name: string }>(
      `SELECT t.id, t.name FROM tournament t
       ORDER BY (SELECT max(start_at) FROM series s WHERE s.tournament_id = t.id) DESC NULLS LAST, t.id DESC`,
    )
  ).rows;
  const tournament = tournaments.find((t) => t.id === tournamentId) ?? tournaments[0] ?? null;
  const [stages, periods, patches, heroes] = await Promise.all([
    pool.query<{ id: number; name: string; weeks: number[] }>(
      `SELECT st.id, st.name,
              COALESCE(array_agg(DISTINCT s.week ORDER BY s.week) FILTER (WHERE s.week IS NOT NULL), '{}') AS weeks
       FROM tournament_stage st LEFT JOIN series s ON s.stage_id = st.id
       WHERE st.tournament_id = $1 GROUP BY st.id ORDER BY st.stage_order, st.id`,
      [tournament?.id ?? 0],
    ),
    pool.query<Period>(
      `SELECT pp.id, pp.stage_id, st.name AS stage, pp.week_from, pp.week_to, pp.patch_id,
              CASE WHEN p.server = 'original' THEN p.version ELSE p.version || ' (' || p.server || ')' END AS patch,
              COALESCE((SELECT json_agg(json_build_object(
                          'id', h.id, 'name', h.name,
                          'icon', CASE WHEN a.sha256 IS NOT NULL
                                       THEN '/img/hero/' || h.id || '?v=' || left(a.sha256, 10) END)
                          ORDER BY h.name)
                        FROM patch_period_disabled_hero d JOIN hero h ON h.id = d.hero_id
                        LEFT JOIN asset a ON a.kind = 'hero' AND a.ref_id = h.id::text
                        WHERE d.period_id = pp.id), '[]') AS disabled
       FROM patch_period pp JOIN tournament_stage st ON st.id = pp.stage_id JOIN patch p ON p.id = pp.patch_id
       WHERE pp.tournament_id = $1
       ORDER BY st.stage_order, st.id, pp.week_from NULLS LAST`,
      [tournament?.id ?? 0],
    ),
    pool.query<{ id: number; label: string }>(
      `SELECT id, CASE WHEN server = 'original' THEN version ELSE version || ' (' || server || ')' END AS label
       FROM patch ORDER BY string_to_array(regexp_replace(version, '[^0-9.]', '', 'g'), '.')::int[] DESC, version DESC`,
    ),
    pool.query<{ name: string }>("SELECT name FROM hero WHERE id > 0 ORDER BY name"),
  ]);
  return {
    tournaments,
    tournament,
    stages: stages.rows,
    periods: periods.rows,
    patches: patches.rows,
    heroes: heroes.rows.map((h) => h.name),
  };
}

export type PeriodInput = {
  id: number | null;
  tournamentId: number;
  stageId: number;
  weekFrom: number | null;
  weekTo: number | null;
  patchId: number;
  disabledHeroes: string[];
};

function int(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").trim();
  return /^\d{1,6}$/.test(s) ? Number(s) : null;
}

export function parsePeriodForm(form: FormData): { input: PeriodInput | null; error: string | null } {
  const tournamentId = int(form.get("tournamentId"));
  const stageId = int(form.get("stageId"));
  const patchId = int(form.get("patchId"));
  const weekFrom = int(form.get("weekFrom"));
  const weekTo = int(form.get("weekTo")) ?? weekFrom;
  if (!tournamentId || !stageId) return { input: null, error: "Turnamen atau tahap tidak valid." };
  if (!patchId) return { input: null, error: "Pilih patch." };
  if ((weekFrom === null) !== (weekTo === null)) return { input: null, error: "Isi week awal dan akhir." };
  if (weekFrom !== null && weekTo !== null && (weekFrom < 1 || weekFrom > weekTo))
    return { input: null, error: "Week awal harus 1 atau lebih dan tidak melebihi week akhir." };
  const disabledHeroes = String(form.get("disabled") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    input: {
      id: int(form.get("periodId")),
      tournamentId,
      stageId,
      weekFrom,
      weekTo,
      patchId,
      disabledHeroes,
    },
    error: null,
  };
}

/** Menyimpan satu periode, menolak rentang yang bertumpuk, lalu menghitung ulang patch game. */
export async function savePeriod(pool: Pool, input: PeriodInput, adminEmail: string): Promise<string | null> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const stage = await db.query("SELECT 1 FROM tournament_stage WHERE id = $1 AND tournament_id = $2", [
      input.stageId,
      input.tournamentId,
    ]);
    if (!stage.rowCount) {
      await db.query("ROLLBACK");
      return "Tahap tidak ada di turnamen ini.";
    }
    const overlap = await db.query<{ week_from: number | null; week_to: number | null }>(
      `SELECT week_from, week_to FROM patch_period
       WHERE tournament_id = $1 AND stage_id = $2 AND id IS DISTINCT FROM $3
         AND (week_from IS NULL OR $4::smallint IS NULL OR (week_from <= $5 AND $4 <= week_to))`,
      [input.tournamentId, input.stageId, input.id, input.weekFrom, input.weekTo],
    );
    if (overlap.rowCount) {
      await db.query("ROLLBACK");
      const o = overlap.rows[0];
      return `Bertumpuk dengan periode ${o.week_from === null ? "seluruh tahap" : `week ${o.week_from}-${o.week_to}`}.`;
    }

    const heroIds: number[] = [];
    for (const name of input.disabledHeroes) {
      const h = await db.query<{ id: number }>(
        "SELECT id FROM hero WHERE id > 0 AND lower(name) = lower($1)",
        [name],
      );
      if (!h.rows[0]) {
        await db.query("ROLLBACK");
        return `Hero "${name}" tidak dikenal.`;
      }
      heroIds.push(h.rows[0].id);
    }

    let periodId = input.id;
    if (periodId) {
      const upd = await db.query(
        `UPDATE patch_period SET stage_id = $3, week_from = $4, week_to = $5, patch_id = $6
         WHERE id = $1 AND tournament_id = $2`,
        [periodId, input.tournamentId, input.stageId, input.weekFrom, input.weekTo, input.patchId],
      );
      if (!upd.rowCount) {
        await db.query("ROLLBACK");
        return "Periode tidak ditemukan.";
      }
      await db.query("DELETE FROM patch_period_disabled_hero WHERE period_id = $1", [periodId]);
    } else {
      const ins = await db.query<{ id: number }>(
        `INSERT INTO patch_period (tournament_id, stage_id, week_from, week_to, patch_id)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [input.tournamentId, input.stageId, input.weekFrom, input.weekTo, input.patchId],
      );
      periodId = ins.rows[0].id;
    }
    for (const heroId of new Set(heroIds)) {
      await db.query("INSERT INTO patch_period_disabled_hero (period_id, hero_id) VALUES ($1, $2)", [
        periodId,
        heroId,
      ]);
    }
    await applyPatchDefaults(db, { tournamentId: input.tournamentId });
    await db.query(
      `INSERT INTO audit_log (admin_email, action, table_name, row_key, after)
       VALUES ($1, $2, 'patch_period', $3, $4)`,
      [adminEmail, input.id ? "update" : "insert", `patch_period:${periodId}`, JSON.stringify(input)],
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

export async function deletePeriod(pool: Pool, periodId: number, adminEmail: string): Promise<void> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const del = await db.query<{ tournament_id: number }>(
      "DELETE FROM patch_period WHERE id = $1 RETURNING tournament_id",
      [periodId],
    );
    if (del.rows[0]) {
      await applyPatchDefaults(db, { tournamentId: del.rows[0].tournament_id });
      await db.query(
        `INSERT INTO audit_log (admin_email, action, table_name, row_key) VALUES ($1, 'delete', 'patch_period', $2)`,
        [adminEmail, `patch_period:${periodId}`],
      );
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
}
