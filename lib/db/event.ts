import "server-only";
import { LEAGUES, type League } from "../sources/rone/client";
import { getPool } from "./index";

const teamLogo = (alias: string) =>
  `CASE WHEN ${alias}.sha256 IS NOT NULL THEN '/img/team/' || ${alias}.ref_id || '?v=' || left(${alias}.sha256, 10) END`;

export type EventSummary = {
  id: number;
  slug: string;
  name: string;
  league: string;
  start: Date | null;
  end: Date | null;
  series: number;
  finished: number;
};

const EVENT_SELECT = `
  SELECT t.id, t.slug, t.name, t.league_code,
         min(s.start_at) AS start, max(s.start_at) AS "end",
         count(s.id)::int AS series, count(s.id) FILTER (WHERE s.status = 'finished')::int AS finished
  FROM tournament t LEFT JOIN series s ON s.tournament_id = t.id`;

function toSummary(r: EventSummary & { league_code: string | null }): EventSummary {
  return { ...r, league: r.league_code ? (LEAGUES[r.league_code as League] ?? r.league_code) : "Liga" };
}

export async function listEvents(): Promise<EventSummary[]> {
  const { rows } = await getPool().query<EventSummary & { league_code: string | null }>(
    `${EVENT_SELECT} GROUP BY t.id ORDER BY max(s.start_at) DESC NULLS LAST, t.id DESC`,
  );
  return rows.map(toSummary);
}

export async function getEvent(id: string): Promise<EventSummary | null> {
  if (!/^\d{1,9}$/.test(id)) return null;
  const { rows } = await getPool().query<EventSummary & { league_code: string | null }>(
    `${EVENT_SELECT} WHERE t.id = $1 GROUP BY t.id`,
    [id],
  );
  return rows[0] ? toSummary(rows[0]) : null;
}

export type StarterPlayer = {
  team_id: number;
  player: string;
  games: number;
  hero: string | null;
  hero_icon: string | null;
};

/**
 * Starting 5 per tim di satu turnamen: lima pemain dengan game terbanyak, beserta hero yang paling
 * sering dia pakai. Rone tidak memberi data roster resmi, jadi ini diturunkan dari data game.
 */
export async function eventStarters(tournamentId: number): Promise<StarterPlayer[]> {
  const { rows } = await getPool().query<StarterPlayer>(
    `WITH played AS (
       SELECT gps.team_id, gps.player_id, gps.hero_id
       FROM game_player_stat gps JOIN game g ON g.id = gps.game_id JOIN series s ON s.id = g.series_id
       WHERE s.tournament_id = $1 AND g.status = 'finished'),
     per_player AS (
       SELECT team_id, player_id, count(*)::int AS games,
              mode() WITHIN GROUP (ORDER BY hero_id) AS top_hero,
              row_number() OVER (PARTITION BY team_id ORDER BY count(*) DESC, player_id) AS rn
       FROM played GROUP BY team_id, player_id)
     SELECT pp.team_id, p.nickname AS player, pp.games, h.name AS hero,
            CASE WHEN a.sha256 IS NOT NULL THEN '/img/hero/' || h.id || '?v=' || left(a.sha256, 10) END AS hero_icon
     FROM per_player pp JOIN player p ON p.id = pp.player_id
     LEFT JOIN hero h ON h.id = pp.top_hero
     LEFT JOIN asset a ON a.kind = 'hero' AND a.ref_id = h.id::text
     WHERE pp.rn <= 5
     ORDER BY pp.team_id, pp.games DESC, p.nickname`,
    [tournamentId],
  );
  return rows;
}

export type EventPatch = { stage: string; week_from: number | null; week_to: number | null; patch: string };

/** Patch per tahap dan rentang week (diatur admin di "Patch per week"). */
export async function eventPatches(tournamentId: number): Promise<EventPatch[]> {
  const { rows } = await getPool().query<EventPatch>(
    `SELECT st.name AS stage, pp.week_from, pp.week_to,
            CASE WHEN p.server = 'original' THEN p.version ELSE p.version || ' (' || p.server || ')' END AS patch
     FROM patch_period pp JOIN tournament_stage st ON st.id = pp.stage_id JOIN patch p ON p.id = pp.patch_id
     WHERE pp.tournament_id = $1 ORDER BY st.stage_order, pp.week_from NULLS LAST`,
    [tournamentId],
  );
  return rows;
}

export type EventSeries = {
  id: string;
  slug: string;
  stage: string | null;
  week: number | null;
  round: string | null;
  start_at: Date | null;
  status: string;
  best_of: number;
  team_a: number;
  team_b: number;
  a_name: string;
  a_slug: string;
  b_slug: string;
  b_name: string;
  a_logo: string | null;
  b_logo: string | null;
  score_a: number;
  score_b: number;
  winner: number | null;
  games: { no: number; winner: string | null; duration: number | null }[];
};

/** Semua seri satu turnamen, dengan ringkasan game untuk pratinjau bracket. */
export async function eventSeries(tournamentId: number): Promise<EventSeries[]> {
  const { rows } = await getPool().query<EventSeries>(
    `SELECT s.id::text, s.slug, st.name AS stage, s.week, s.round_label AS round, s.start_at, s.status, s.best_of,
            s.team_a_id AS team_a, s.team_b_id AS team_b, ta.name AS a_name, tb.name AS b_name,
            ta.slug AS a_slug, tb.slug AS b_slug,
            ${teamLogo("la")} AS a_logo, ${teamLogo("lb")} AS b_logo,
            s.score_a, s.score_b, s.winner_team_id AS winner,
            COALESCE((SELECT json_agg(json_build_object('no', g.game_no, 'winner', tw.name, 'duration', g.duration_sec)
                                ORDER BY g.game_no)
                      FROM game g LEFT JOIN team tw ON tw.id = g.winner_team_id
                      WHERE g.series_id = s.id AND g.status = 'finished'), '[]') AS games
     FROM series s
     LEFT JOIN tournament_stage st ON st.id = s.stage_id
     JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
     LEFT JOIN asset la ON la.kind = 'team' AND la.ref_id = ta.slug
     LEFT JOIN asset lb ON lb.kind = 'team' AND lb.ref_id = tb.slug
     WHERE s.tournament_id = $1
     ORDER BY s.start_at NULLS LAST, s.id`,
    [tournamentId],
  );
  return rows;
}
