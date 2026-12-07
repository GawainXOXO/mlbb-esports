import "server-only";
import { getPool } from "./index";

// Data halaman tim dan pemain (F-10, F-11). Semua angka dihitung dari game yang selesai.

const logo = (alias: string) =>
  `CASE WHEN ${alias}.sha256 IS NOT NULL THEN '/img/team/' || ${alias}.ref_id || '?v=' || left(${alias}.sha256, 10) END`;
const heroIcon = (heroAlias: string, assetAlias: string) =>
  `CASE WHEN ${assetAlias}.sha256 IS NOT NULL THEN '/img/hero/' || ${heroAlias}.id || '?v=' || left(${assetAlias}.sha256, 10) END`;

const validId = (id: string) => /^\d{1,9}$/.test(id);

// ---------- Tim ----------

export type TeamSummary = {
  id: number;
  slug: string;
  name: string;
  full_name: string | null;
  region: string | null;
  logo: string | null;
  series_won: number;
  series_lost: number;
  games_won: number;
  games_lost: number;
};

const TEAM_SELECT = `
  SELECT t.id, t.slug, t.name, t.full_name, t.region, ${logo("a")} AS logo,
         count(s.id) FILTER (WHERE s.winner_team_id = t.id)::int AS series_won,
         count(s.id) FILTER (WHERE s.winner_team_id IS NOT NULL AND s.winner_team_id <> t.id)::int AS series_lost,
         COALESCE(sum(CASE WHEN s.team_a_id = t.id THEN s.score_a ELSE s.score_b END)
                  FILTER (WHERE s.status = 'finished'), 0)::int AS games_won,
         COALESCE(sum(CASE WHEN s.team_a_id = t.id THEN s.score_b ELSE s.score_a END)
                  FILTER (WHERE s.status = 'finished'), 0)::int AS games_lost
  FROM team t
  LEFT JOIN asset a ON a.kind = 'team' AND a.ref_id = t.slug
  LEFT JOIN series s ON (s.team_a_id = t.id OR s.team_b_id = t.id)`;

export async function listTeams(): Promise<TeamSummary[]> {
  const { rows } = await getPool().query<TeamSummary>(
    `${TEAM_SELECT} GROUP BY t.id, a.ref_id, a.sha256 ORDER BY t.name`,
  );
  return rows;
}

export async function getTeam(id: string): Promise<TeamSummary | null> {
  if (!validId(id)) return null;
  const { rows } = await getPool().query<TeamSummary>(
    `${TEAM_SELECT} WHERE t.id = $1 GROUP BY t.id, a.ref_id, a.sha256`,
    [id],
  );
  return rows[0] ?? null;
}

export type RosterPlayer = {
  id: number;
  slug: string;
  nickname: string;
  games: number;
  wins: number;
  last_played: string | null;
  hero: string | null;
  hero_icon: string | null;
  starter: boolean;
};

/** Pemain yang pernah main untuk tim ini. Starting 5 = lima dengan game terbanyak di turnamen terbaru tim. */
export async function teamRoster(teamId: number): Promise<RosterPlayer[]> {
  const { rows } = await getPool().query<RosterPlayer>(
    `WITH latest AS (
       SELECT s.tournament_id FROM series s
       WHERE (s.team_a_id = $1 OR s.team_b_id = $1) AND s.start_at IS NOT NULL
       ORDER BY s.start_at DESC LIMIT 1),
     played AS (
       SELECT gps.player_id, gps.hero_id, g.winner_team_id = $1 AS won, s.start_at, s.tournament_id
       FROM game_player_stat gps JOIN game g ON g.id = gps.game_id JOIN series s ON s.id = g.series_id
       WHERE gps.team_id = $1 AND g.status = 'finished'),
     per AS (
       SELECT player_id, count(*)::int AS games, count(*) FILTER (WHERE won)::int AS wins,
              max(start_at) AS last_played, mode() WITHIN GROUP (ORDER BY hero_id) AS top_hero,
              count(*) FILTER (WHERE tournament_id = (SELECT tournament_id FROM latest))::int AS latest_games
       FROM played GROUP BY player_id),
     ranked AS (SELECT *, row_number() OVER (ORDER BY latest_games DESC, games DESC) AS rn FROM per)
     SELECT p.id, p.slug, p.nickname, r.games, r.wins, r.last_played, h.name AS hero,
            ${heroIcon("h", "ha")} AS hero_icon, (r.rn <= 5 AND r.latest_games > 0) AS starter
     FROM ranked r JOIN player p ON p.id = r.player_id
     LEFT JOIN hero h ON h.id = r.top_hero
     LEFT JOIN asset ha ON ha.kind = 'hero' AND ha.ref_id = h.id::text
     ORDER BY starter DESC, r.games DESC, p.nickname`,
    [teamId],
  );
  return rows;
}

export type HeroUsage = { id: number; name: string; icon: string | null; games: number; wins: number };

export async function teamHeroes(teamId: number, limit = 12): Promise<HeroUsage[]> {
  const { rows } = await getPool().query<HeroUsage>(
    `SELECT h.id, h.name, ${heroIcon("h", "ha")} AS icon, count(*)::int AS games,
            count(*) FILTER (WHERE g.winner_team_id = $1)::int AS wins
     FROM game_player_stat gps JOIN game g ON g.id = gps.game_id JOIN hero h ON h.id = gps.hero_id
     LEFT JOIN asset ha ON ha.kind = 'hero' AND ha.ref_id = h.id::text
     WHERE gps.team_id = $1 AND g.status = 'finished'
     GROUP BY h.id, ha.sha256 ORDER BY games DESC, h.name LIMIT $2`,
    [teamId, limit],
  );
  return rows;
}

// ---------- Pemain ----------

export type PlayerSummary = {
  id: number;
  slug: string;
  nickname: string;
  real_name: string | null;
  role: string | null;
  team_id: number | null;
  team_slug: string | null;
  team: string | null;
  team_logo: string | null;
  games: number;
  wins: number;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  avg_gold: number | null;
  avg_damage: number | null;
  avg_taken: number | null;
  avg_tower: number | null;
  avg_wp: number | null;
};

const PLAYER_SELECT = `
  SELECT p.id, p.slug, p.nickname, p.real_name, p.role,
         cur.team_id, ct.slug AS team_slug, ct.name AS team, ${logo("ca")} AS team_logo,
         count(gps.game_id)::int AS games,
         count(gps.game_id) FILTER (WHERE g.winner_team_id = gps.team_id)::int AS wins,
         sum(gps.kills)::int AS kills, sum(gps.deaths)::int AS deaths, sum(gps.assists)::int AS assists,
         round(avg(gps.gold))::int AS avg_gold, round(avg(gps.damage_dealt))::int AS avg_damage,
         round(avg(gps.damage_taken))::int AS avg_taken, round(avg(gps.tower_damage))::int AS avg_tower,
         round(avg(vp.participation_pct), 1)::float AS avg_wp
  FROM player p
  LEFT JOIN game_player_stat gps ON gps.player_id = p.id
  LEFT JOIN game g ON g.id = gps.game_id AND g.status = 'finished'
  LEFT JOIN v_game_player_participation vp ON vp.game_id = gps.game_id AND vp.player_id = p.id
  LEFT JOIN LATERAL (
    SELECT gps2.team_id FROM game_player_stat gps2 JOIN game g2 ON g2.id = gps2.game_id
    JOIN series s2 ON s2.id = g2.series_id
    WHERE gps2.player_id = p.id ORDER BY s2.start_at DESC NULLS LAST LIMIT 1) cur ON true
  LEFT JOIN team ct ON ct.id = cur.team_id
  LEFT JOIN asset ca ON ca.kind = 'team' AND ca.ref_id = ct.slug`;
const PLAYER_GROUP = "GROUP BY p.id, cur.team_id, ct.slug, ct.name, ca.ref_id, ca.sha256";

export async function getPlayer(id: string): Promise<PlayerSummary | null> {
  if (!validId(id)) return null;
  const { rows } = await getPool().query<PlayerSummary>(`${PLAYER_SELECT} WHERE p.id = $1 ${PLAYER_GROUP}`, [
    id,
  ]);
  return rows[0] ?? null;
}

export async function listPlayers(query: string | null, limit = 200): Promise<PlayerSummary[]> {
  const q = query?.trim().slice(0, 40) || null;
  const { rows } = await getPool().query<PlayerSummary>(
    `${PLAYER_SELECT} WHERE $1::text IS NULL OR p.nickname ILIKE '%' || $1 || '%'
     ${PLAYER_GROUP} HAVING count(gps.game_id) > 0 ORDER BY ct.name NULLS LAST, p.nickname LIMIT $2`,
    [q, limit],
  );
  return rows;
}

export type PlayerHero = HeroUsage & { kills: number; deaths: number; assists: number };

export async function playerHeroes(playerId: number): Promise<PlayerHero[]> {
  const { rows } = await getPool().query<PlayerHero>(
    `SELECT h.id, h.name, ${heroIcon("h", "ha")} AS icon, count(*)::int AS games,
            count(*) FILTER (WHERE g.winner_team_id = gps.team_id)::int AS wins,
            COALESCE(sum(gps.kills), 0)::int AS kills, COALESCE(sum(gps.deaths), 0)::int AS deaths,
            COALESCE(sum(gps.assists), 0)::int AS assists
     FROM game_player_stat gps JOIN game g ON g.id = gps.game_id AND g.status = 'finished'
     JOIN hero h ON h.id = gps.hero_id
     LEFT JOIN asset ha ON ha.kind = 'hero' AND ha.ref_id = h.id::text
     WHERE gps.player_id = $1
     GROUP BY h.id, ha.sha256 ORDER BY games DESC, h.name`,
    [playerId],
  );
  return rows;
}

export type PlayerGame = {
  series_id: string;
  series_slug: string;
  game_no: number;
  start_at: string | null;
  tournament: string;
  opponent_id: number;
  opponent: string;
  opponent_logo: string | null;
  team: string;
  hero: string;
  hero_icon: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  won: boolean | null;
  patch: string | null;
};

export async function playerGames(playerId: number, limit = 20): Promise<PlayerGame[]> {
  const { rows } = await getPool().query<PlayerGame>(
    `SELECT s.id::text AS series_id, s.slug AS series_slug, g.game_no, s.start_at, t.name AS tournament,
            ot.id AS opponent_id, ot.name AS opponent, ${logo("oa")} AS opponent_logo, mt.name AS team,
            h.name AS hero, ${heroIcon("h", "ha")} AS hero_icon,
            gps.kills, gps.deaths, gps.assists,
            CASE WHEN g.winner_team_id IS NULL THEN NULL ELSE g.winner_team_id = gps.team_id END AS won,
            pa.version AS patch
     FROM game_player_stat gps
     JOIN game g ON g.id = gps.game_id AND g.status = 'finished'
     JOIN series s ON s.id = g.series_id
     JOIN tournament t ON t.id = s.tournament_id
     JOIN team mt ON mt.id = gps.team_id
     JOIN team ot ON ot.id = CASE WHEN s.team_a_id = gps.team_id THEN s.team_b_id ELSE s.team_a_id END
     LEFT JOIN asset oa ON oa.kind = 'team' AND oa.ref_id = ot.slug
     JOIN hero h ON h.id = gps.hero_id
     LEFT JOIN asset ha ON ha.kind = 'hero' AND ha.ref_id = h.id::text
     LEFT JOIN patch pa ON pa.id = g.patch_id
     WHERE gps.player_id = $1
     ORDER BY s.start_at DESC NULLS LAST, g.game_no DESC LIMIT $2`,
    [playerId, limit],
  );
  return rows;
}
