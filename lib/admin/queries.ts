import type { Pool } from "pg";

// Kueri admin yang dijalankan oleh backend API. Halaman admin Next.js tidak lagi membaca database
// secara langsung; semua lewat API supaya login dan izin selalu diperiksa di satu tempat.

export type Season = { id: number; name: string; league_code: string | null };

/** Turnamen yang boleh dilihat admin ini (null = semua). Urut dari yang terbaru. */
export async function visibleSeasons(pool: Pool, allowed: number[] | null): Promise<Season[]> {
  const { rows } = await pool.query<Season>(
    `SELECT t.id, t.name, t.league_code FROM tournament t
     WHERE $1::int[] IS NULL OR t.id = ANY($1::int[])
     ORDER BY (SELECT max(start_at) FROM series s WHERE s.tournament_id = t.id) DESC NULLS LAST, t.id DESC`,
    [allowed],
  );
  return rows;
}

export type MatchRow = {
  series_id: string;
  start_at: string | null;
  a: string;
  b: string;
  stage: string | null;
  week: number | null;
  round_label: string | null;
  games: number;
  complete: number;
  first_open: string | null;
  first_game: string | null;
  game_list: { id: string; no: number; done: boolean; winner: string | null }[];
};

export async function adminMatches(pool: Pool, tournamentId: number): Promise<MatchRow[]> {
  const { rows } = await pool.query<MatchRow>(
    `SELECT s.id::text AS series_id, s.start_at, ta.name AS a, tb.name AS b, st.name AS stage, s.week, s.round_label,
            count(c.game_id)::int AS games,
            count(c.game_id) FILTER (WHERE c.completeness = 'lengkap')::int AS complete,
            (array_agg(c.game_id ORDER BY c.game_no) FILTER (WHERE c.completeness <> 'lengkap'))[1]::text AS first_open,
            (array_agg(c.game_id ORDER BY c.game_no))[1]::text AS first_game,
            json_agg(json_build_object('id', c.game_id::text, 'no', c.game_no,
                                       'done', c.completeness = 'lengkap', 'winner', tw.name)
                     ORDER BY c.game_no) AS game_list
     FROM series s
     JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
     LEFT JOIN tournament_stage st ON st.id = s.stage_id
     JOIN game g ON g.series_id = s.id AND g.status = 'finished'
     JOIN v_game_completeness c ON c.game_id = g.id
     LEFT JOIN team tw ON tw.id = g.winner_team_id
     WHERE s.tournament_id = $1
     GROUP BY s.id, ta.name, tb.name, st.name, st.stage_order
     ORDER BY st.stage_order NULLS LAST, s.week NULLS LAST, s.start_at`,
    [tournamentId],
  );
  return rows;
}

/** Turnamen pemilik sebuah game atau periode, untuk pemeriksaan izin. */
export async function tournamentOfGame(pool: Pool, gameId: string): Promise<number | null> {
  if (!/^\d{1,18}$/.test(gameId)) return null;
  const { rows } = await pool.query<{ id: number }>(
    "SELECT s.tournament_id AS id FROM game g JOIN series s ON s.id = g.series_id WHERE g.id = $1",
    [gameId],
  );
  return rows[0]?.id ?? null;
}

export async function tournamentOfPeriod(pool: Pool, periodId: number): Promise<number | null> {
  const { rows } = await pool.query<{ id: number }>(
    "SELECT tournament_id AS id FROM patch_period WHERE id = $1",
    [periodId],
  );
  return rows[0]?.id ?? null;
}

export async function gameSiblings(pool: Pool, seriesId: string): Promise<{ id: string; game_no: number }[]> {
  const { rows } = await pool.query<{ id: string; game_no: number }>(
    "SELECT id::text, game_no FROM game WHERE series_id = $1 ORDER BY game_no",
    [seriesId],
  );
  return rows;
}

export async function roneStatus(pool: Pool) {
  const [pending, logs] = await Promise.all([
    pool.query<{ external_id: string; label: string; start_at: string | null }>(
      `SELECT e.external_id, ta.name || ' vs ' || tb.name AS label, s.start_at
       FROM series s
       JOIN series_external_id e ON e.series_id = s.id
       JOIN data_source d ON d.id = e.source_id AND d.code = 'rone'
       JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
       WHERE s.status = 'finished' AND NOT EXISTS (SELECT 1 FROM game g WHERE g.series_id = s.id)
       ORDER BY s.start_at DESC LIMIT 200`,
    ),
    pool.query<{ id: string; endpoint: string; status_code: number | null; error: string | null }>(
      "SELECT id::text, endpoint, status_code, error FROM ingest_log ORDER BY id DESC LIMIT 10",
    ),
  ]);
  return { pending: pending.rows, logs: logs.rows };
}

export async function addPatch(
  pool: Pool,
  input: { version: string; server: string },
  actor: { id: number; username: string },
): Promise<string | null> {
  if (!/^[0-9][0-9A-Za-z.]{0,19}$/.test(input.version)) return "Versi patch tidak valid, contoh 2.1.40.";
  if (!["original", "advanced", "tournament"].includes(input.server)) return "Jenis server tidak valid.";
  await pool.query(
    "INSERT INTO patch (version, server) VALUES ($1, $2) ON CONFLICT (version, server) DO NOTHING",
    [input.version, input.server],
  );
  await pool.query(
    `INSERT INTO audit_log (admin_email, admin_id, action, table_name, row_key, after)
     VALUES ($1, $2, 'insert', 'patch', $3, $4)`,
    [actor.username, actor.id, `patch:${input.version}:${input.server}`, JSON.stringify(input)],
  );
  return null;
}

export async function addBattlefield(
  pool: Pool,
  name: string,
  actor: { id: number; username: string },
): Promise<string | null> {
  if (name.length < 2 || name.length > 60) return "Nama battlefield 2 sampai 60 huruf.";
  await pool.query("INSERT INTO battlefield (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  await pool.query(
    `INSERT INTO audit_log (admin_email, admin_id, action, table_name, row_key, after)
     VALUES ($1, $2, 'insert', 'battlefield', $3, $4)`,
    [actor.username, actor.id, `battlefield:${name}`, JSON.stringify({ name })],
  );
  return null;
}
