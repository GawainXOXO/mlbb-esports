import type { Pool, PoolClient } from "pg";

// DR-08 (diperbarui): patch per game ditentukan dengan urutan
//   1. sumber atau input admin (patch_origin 'source' / 'manual', tidak pernah disentuh di sini)
//   2. periode week turnamen (patch_period)                -> 'week_default'
//   3. patch tahap                                          -> 'stage_default'
//   4. patch bawaan turnamen                                -> 'tournament_default'
//   5. patch terakhir yang rilis sebelum tanggal game       -> 'guessed_by_date'
// Bila periode diubah atau dihapus, game yang patch-nya berasal dari langkah 2 sampai 5 ikut diperbarui.

const PERIOD_FOR_SERIES = `
  SELECT pp.id, pp.patch_id FROM patch_period pp
  WHERE pp.tournament_id = s.tournament_id AND pp.stage_id = s.stage_id
    AND (pp.week_from IS NULL OR s.week BETWEEN pp.week_from AND pp.week_to)
  ORDER BY (pp.week_from IS NULL), pp.week_to - pp.week_from, pp.id
  LIMIT 1`;

export { PERIOD_FOR_SERIES };

export async function applyPatchDefaults(
  db: Pool | PoolClient,
  scope: { gameIds: (string | number)[] } | { tournamentId: number },
): Promise<number> {
  const where = "gameIds" in scope ? "g2.id = ANY($1::bigint[])" : "s.tournament_id = $1";
  const param = "gameIds" in scope ? scope.gameIds.map(String) : scope.tournamentId;
  const { rowCount } = await db.query(
    `WITH r AS (
       SELECT g2.id,
              COALESCE(pp.patch_id, st.patch_id, t.default_patch_id, gp.id) AS pid,
              CASE WHEN pp.patch_id IS NOT NULL THEN 'week_default'
                   WHEN st.patch_id IS NOT NULL THEN 'stage_default'
                   WHEN t.default_patch_id IS NOT NULL THEN 'tournament_default'
                   WHEN gp.id IS NOT NULL THEN 'guessed_by_date' END AS origin
       FROM game g2
       JOIN series s ON s.id = g2.series_id
       JOIN tournament t ON t.id = s.tournament_id
       LEFT JOIN tournament_stage st ON st.id = s.stage_id
       LEFT JOIN LATERAL (${PERIOD_FOR_SERIES}) pp ON true
       LEFT JOIN LATERAL (
         SELECT p.id FROM patch p WHERE p.server = 'original' AND p.released_on IS NOT NULL
           AND p.released_on <= s.start_at::date ORDER BY p.released_on DESC LIMIT 1) gp ON true
       WHERE ${where})
     UPDATE game g SET patch_id = r.pid, patch_origin = r.origin
     FROM r
     WHERE g.id = r.id
       AND (g.patch_origin IS NULL OR g.patch_origin IN ('week_default','stage_default','tournament_default','guessed_by_date'))
       AND (g.patch_id IS DISTINCT FROM r.pid OR g.patch_origin IS DISTINCT FROM r.origin)`,
    [param],
  );
  return rowCount ?? 0;
}
