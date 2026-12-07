import "server-only";
import { PERIOD_FOR_SERIES } from "../ingest/patch-defaults";
import { getPool } from "./index";

/** URL ikon dari tabel asset, dengan ?v=<sha> supaya cache berganti saat gambar berubah. NULL bila belum ada. */
function iconUrl(kind: string, id: string, alias: string): string {
  return `CASE WHEN ${alias}.sha256 IS NOT NULL
            THEN '/img/' || ${kind} || '/' || ${id}::text || '?v=' || left(${alias}.sha256, 10) END`;
}

export type SeriesRow = {
  id: string;
  slug: string;
  start_at: Date | null;
  status: "scheduled" | "live" | "finished" | "postponed" | "cancelled";
  best_of: number;
  score_a: number;
  score_b: number;
  round_label: string | null;
  tournament: string;
  stage: string | null;
  team_a: string;
  team_b: string;
  tournament_id: number;
  tournament_slug: string;
  team_a_slug: string;
  team_b_slug: string;
  team_a_logo: string | null;
  team_b_logo: string | null;
  team_a_id: number;
  team_b_id: number;
  winner_team_id: number | null;
  games: number;
};

const SERIES_SELECT = `
  SELECT s.id, s.slug, s.start_at, s.status, s.best_of, s.score_a, s.score_b, s.round_label,
         t.name AS tournament, st.name AS stage, ta.name AS team_a, tb.name AS team_b,
         ta.slug AS team_a_slug, tb.slug AS team_b_slug, t.id AS tournament_id, t.slug AS tournament_slug,
         ${iconUrl("'team'", "ta.slug", "la")} AS team_a_logo, ${iconUrl("'team'", "tb.slug", "lb")} AS team_b_logo,
         s.team_a_id, s.team_b_id, s.winner_team_id,
         (SELECT count(*)::int FROM game g WHERE g.series_id = s.id AND g.status = 'finished') AS games
  FROM series s
  JOIN tournament t ON t.id = s.tournament_id
  LEFT JOIN tournament_stage st ON st.id = s.stage_id
  JOIN team ta ON ta.id = s.team_a_id
  JOIN team tb ON tb.id = s.team_b_id
  LEFT JOIN asset la ON la.kind = 'team' AND la.ref_id = ta.slug
  LEFT JOIN asset lb ON lb.kind = 'team' AND lb.ref_id = tb.slug`;

export async function listUpcoming(limit = 100): Promise<SeriesRow[]> {
  const { rows } = await getPool().query<SeriesRow>(
    `${SERIES_SELECT} WHERE s.status IN ('scheduled', 'live') ORDER BY s.start_at ASC NULLS LAST LIMIT $1`,
    [limit],
  );
  return rows;
}

export async function listResults(
  page: number,
  perPage = 30,
): Promise<{ rows: SeriesRow[]; hasMore: boolean }> {
  const { rows } = await getPool().query<SeriesRow>(
    `${SERIES_SELECT} WHERE s.status = 'finished' ORDER BY s.start_at DESC NULLS LAST, s.id DESC
     LIMIT $1 OFFSET $2`,
    [perPage + 1, (page - 1) * perPage],
  );
  return { rows: rows.slice(0, perPage), hasMore: rows.length > perPage };
}

/** Seri selesai sebuah tim, terbaru dulu. */
export async function listTeamResults(teamId: number, limit = 10): Promise<SeriesRow[]> {
  const { rows } = await getPool().query<SeriesRow>(
    `${SERIES_SELECT} WHERE (s.team_a_id = $1 OR s.team_b_id = $1) AND s.status = 'finished'
     ORDER BY s.start_at DESC NULLS LAST LIMIT $2`,
    [teamId, limit],
  );
  return rows;
}

export async function getSeries(id: string): Promise<SeriesRow | null> {
  if (!/^\d{1,18}$/.test(id)) return null;
  const { rows } = await getPool().query<SeriesRow>(`${SERIES_SELECT} WHERE s.id = $1`, [id]);
  return rows[0] ?? null;
}

export type PlayerLine = {
  player_id: number;
  player: string;
  player_slug: string;
  hero: string;
  hero_provisional: boolean;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  gold: number | null;
  damage_dealt: number | null;
  damage_taken: number | null;
  tower_damage: number | null;
  participation_pct: string | null;
  participation_origin: "official" | "estimated" | null;
  is_mvp: boolean;
  hero_icon: string | null;
  emblem: string | null;
  emblem_icon: string | null;
  items: { slot: number; id: number; name: string; icon: string | null }[];
  talents: { id: number; name: string; icon: string | null }[];
};

export type TeamSide = {
  team_id: number;
  team: string;
  kills: number | null;
  total_gold: number | null;
  total_damage: number | null;
  total_damage_taken: number | null;
  total_tower_damage: number | null;
  gold_rows: number;
  side: "blue" | "red" | null;
  bans: { hero: string; icon: string | null }[];
  players: PlayerLine[];
};

export type GameDetail = {
  id: string;
  game_no: number;
  duration_sec: number | null;
  winner_team_id: number | null;
  patch: string | null;
  patch_origin: string | null;
  battlefield: string | null;
  blue_team_id: number | null;
  disabled: { hero: string; icon: string | null }[];
  bans_expected: number;
  vod_url: string | null;
  completeness: "menunggu" | "sebagian" | "lengkap";
  missing: string[];
  sides: TeamSide[];
};

export async function getGames(series: SeriesRow): Promise<GameDetail[]> {
  const pool = getPool();
  const games = await pool.query<
    Omit<GameDetail, "sides" | "missing"> & {
      has_patch: boolean;
      has_battlefield: boolean;
      bans: number;
      bans_expected: number;
      player_rows_with_wp: number;
      player_rows_full_stats: number;
    }
  >(
    `SELECT g.id, g.game_no, g.duration_sec, g.winner_team_id, p.version AS patch, g.patch_origin,
            b.name AS battlefield, g.blue_team_id, g.vod_url,
            c.completeness, c.has_patch, c.has_battlefield, c.bans::int, c.bans_expected::int,
            c.player_rows_with_wp::int, c.player_rows_full_stats::int
     FROM game g
     LEFT JOIN patch p ON p.id = g.patch_id
     LEFT JOIN battlefield b ON b.id = g.battlefield_id
     JOIN v_game_completeness c ON c.game_id = g.id
     WHERE g.series_id = $1 ORDER BY g.game_no`,
    [series.id],
  );
  if (games.rows.length === 0) return [];
  const gameIds = games.rows.map((g) => g.id);

  const [stats, totals] = await Promise.all([
    pool.query<PlayerLine & { game_id: string; team_id: number }>(
      `SELECT s.game_id, s.team_id, s.player_id, pl.nickname AS player, pl.slug AS player_slug,
              h.name AS hero, (h.id < 0) AS hero_provisional, ${iconUrl("'hero'", "h.id", "ah")} AS hero_icon,
              s.kills, s.deaths, s.assists, s.gold, s.damage_dealt, s.damage_taken, s.tower_damage,
              vp.participation_pct, vp.participation_origin, s.is_mvp, e.name AS emblem,
              ${iconUrl("'emblem'", "e.id", "ae")} AS emblem_icon,
              COALESCE((SELECT json_agg(json_build_object('slot', i.slot_no, 'id', i.item_id, 'name', it.name,
                                                          'icon', ${iconUrl("'item'", "i.item_id", "ai")})
                                 ORDER BY i.slot_no)
                        FROM game_player_item i JOIN item it ON it.id = i.item_id
                        LEFT JOIN asset ai ON ai.kind = 'item' AND ai.ref_id = i.item_id::text
                        WHERE i.game_id = s.game_id AND i.player_id = s.player_id), '[]') AS items,
              COALESCE((SELECT json_agg(json_build_object('id', gt.talent_id, 'name', t.name,
                                                          'icon', ${iconUrl("'talent'", "gt.talent_id", "atl")})
                                 ORDER BY gt.talent_id)
                        FROM game_player_talent gt JOIN talent t ON t.id = gt.talent_id
                        LEFT JOIN asset atl ON atl.kind = 'talent' AND atl.ref_id = gt.talent_id::text
                        WHERE gt.game_id = s.game_id AND gt.player_id = s.player_id), '[]') AS talents
       FROM game_player_stat s
       JOIN player pl ON pl.id = s.player_id
       JOIN hero h ON h.id = s.hero_id
       LEFT JOIN asset ah ON ah.kind = 'hero' AND ah.ref_id = h.id::text
       LEFT JOIN emblem e ON e.id = s.emblem_id
       LEFT JOIN asset ae ON ae.kind = 'emblem' AND ae.ref_id = e.id::text
       LEFT JOIN v_game_player_participation vp ON vp.game_id = s.game_id AND vp.player_id = s.player_id
       WHERE s.game_id = ANY($1::bigint[])
       ORDER BY s.game_id, s.team_id, s.player_id`,
      [gameIds],
    ),
    pool.query<{
      game_id: string;
      team_id: number;
      kills: string | null;
      total_gold: string | null;
      total_damage: string | null;
      total_damage_taken: string | null;
      total_tower_damage: string | null;
      gold_rows: string;
    }>("SELECT * FROM v_game_team_totals WHERE game_id = ANY($1::bigint[])", [gameIds]),
  ]);
  const bans = await pool.query<{ game_id: string; team_id: number; hero: string; icon: string | null }>(
    `SELECT d.game_id, d.team_id, h.name AS hero, ${iconUrl("'hero'", "h.id", "ah")} AS icon
     FROM draft_action d JOIN hero h ON h.id = d.hero_id
     LEFT JOIN asset ah ON ah.kind = 'hero' AND ah.ref_id = h.id::text
     WHERE d.game_id = ANY($1::bigint[]) AND d.action_type = 'ban'
     ORDER BY d.game_id, d.team_id, d.order_no NULLS LAST, d.id`,
    [gameIds],
  );
  // Hero yang dinonaktifkan pada periode week seri ini (sama untuk semua game di seri).
  const disabled = await pool.query<{ hero: string; icon: string | null }>(
    `SELECT h.name AS hero, ${iconUrl("'hero'", "h.id", "ah")} AS icon
     FROM series s JOIN LATERAL (${PERIOD_FOR_SERIES}) pp ON true
     JOIN patch_period_disabled_hero d ON d.period_id = pp.id
     JOIN hero h ON h.id = d.hero_id
     LEFT JOIN asset ah ON ah.kind = 'hero' AND ah.ref_id = h.id::text
     WHERE s.id = $1 ORDER BY h.name`,
    [series.id],
  );

  const num = (v: string | null) => (v == null ? null : Number(v));
  return games.rows.map((g) => {
    const missing: string[] = [];
    if (!g.has_patch) missing.push("patch");
    if (!g.has_battlefield) missing.push("battlefield");
    if (g.bans < g.bans_expected) missing.push("ban");
    if (g.player_rows_with_wp < 10) missing.push("war participation");
    if (g.player_rows_full_stats < 10) missing.push("statistik pemain");
    const sides: TeamSide[] = [
      [series.team_a_id, series.team_a],
      [series.team_b_id, series.team_b],
    ].map(([teamId, name]) => {
      const t = totals.rows.find((r) => r.game_id === g.id && r.team_id === teamId);
      return {
        team_id: teamId as number,
        team: name as string,
        kills: num(t?.kills ?? null),
        total_gold: num(t?.total_gold ?? null),
        total_damage: num(t?.total_damage ?? null),
        total_damage_taken: num(t?.total_damage_taken ?? null),
        total_tower_damage: num(t?.total_tower_damage ?? null),
        gold_rows: Number(t?.gold_rows ?? 0),
        side: g.blue_team_id == null ? null : g.blue_team_id === teamId ? "blue" : "red",
        bans: bans.rows
          .filter((b) => b.game_id === g.id && b.team_id === teamId)
          .map((b) => ({ hero: b.hero, icon: b.icon })),
        players: stats.rows.filter((s) => s.game_id === g.id && s.team_id === teamId),
      };
    });
    return {
      id: g.id,
      game_no: g.game_no,
      duration_sec: g.duration_sec,
      winner_team_id: g.winner_team_id,
      patch: g.patch,
      patch_origin: g.patch_origin,
      battlefield: g.battlefield,
      blue_team_id: g.blue_team_id,
      disabled: disabled.rows,
      bans_expected: g.bans_expected,
      vod_url: g.vod_url,
      completeness: g.completeness,
      missing,
      sides,
    };
  });
}
