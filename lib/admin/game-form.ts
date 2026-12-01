import type { Pool, PoolClient } from "pg";
import { PERIOD_FOR_SERIES } from "../ingest/patch-defaults";

/** Hero yang dinonaktifkan pada periode week game ini. */
export async function disabledHeroesForGame(
  pool: Pool,
  gameId: string,
): Promise<{ id: number; name: string }[]> {
  const { rows } = await pool.query<{ id: number; name: string }>(
    `SELECT h.id, h.name FROM game g JOIN series s ON s.id = g.series_id
     JOIN LATERAL (${PERIOD_FOR_SERIES}) pp ON true
     JOIN patch_period_disabled_hero d ON d.period_id = pp.id
     JOIN hero h ON h.id = d.hero_id
     WHERE g.id = $1 ORDER BY h.name`,
    [gameId],
  );
  return rows;
}

// Data dan penyimpanan form game admin (FR-12). Setiap kolom yang diubah admin dicatat di
// field_override (supaya sinkronisasi tidak menimpanya, DR-11) dan satu baris audit_log.

export type GameForm = {
  game: {
    id: string;
    game_no: number;
    series_id: string;
    status: string;
    patch_id: number | null;
    patch_origin: string | null;
    battlefield_id: number | null;
    blue_team_id: number | null;
    vod_url: string | null;
    bans_per_team: number;
    tournament: string;
    start_at: Date | null;
  };
  teams: { id: number; name: string }[];
  players: {
    player_id: number;
    team_id: number;
    nickname: string;
    hero: string;
    war_participation_pct: string | null;
    is_mvp: boolean;
  }[];
  bans: { team_id: number; hero: string; order_no: number | null }[];
  patches: { id: number; version: string; server: string }[];
  battlefields: { id: number; name: string }[];
  heroes: { id: number; name: string }[];
  defaults: { patch_id: number | null; battlefield_id: number | null };
};

export async function loadGameForm(pool: Pool, gameId: string): Promise<GameForm | null> {
  if (!/^\d{1,18}$/.test(gameId)) return null;
  const g = await pool.query<
    GameForm["game"] & {
      team_a_id: number;
      team_b_id: number;
      a: string;
      b: string;
      stage_patch: number | null;
      default_patch: number | null;
    }
  >(
    `SELECT g.id, g.game_no, g.series_id, g.status, g.patch_id, g.patch_origin, g.battlefield_id, g.blue_team_id,
            g.vod_url, t.bans_per_team, t.name AS tournament, s.start_at,
            s.team_a_id, s.team_b_id, ta.name AS a, tb.name AS b,
            st.patch_id AS stage_patch, t.default_patch_id AS default_patch
     FROM game g JOIN series s ON s.id = g.series_id
     JOIN tournament t ON t.id = s.tournament_id
     LEFT JOIN tournament_stage st ON st.id = s.stage_id
     JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
     WHERE g.id = $1`,
    [gameId],
  );
  const row = g.rows[0];
  if (!row) return null;

  const [players, bans, patches, battlefields, heroes, previous] = await Promise.all([
    pool.query<GameForm["players"][number]>(
      `SELECT s.player_id, s.team_id, p.nickname, h.name AS hero, s.war_participation_pct, s.is_mvp
       FROM game_player_stat s JOIN player p ON p.id = s.player_id JOIN hero h ON h.id = s.hero_id
       WHERE s.game_id = $1 ORDER BY s.team_id, s.player_id`,
      [gameId],
    ),
    pool.query<GameForm["bans"][number]>(
      `SELECT d.team_id, h.name AS hero, d.order_no FROM draft_action d JOIN hero h ON h.id = d.hero_id
       WHERE d.game_id = $1 AND d.action_type = 'ban' ORDER BY d.team_id, d.order_no NULLS LAST, d.id`,
      [gameId],
    ),
    pool.query<GameForm["patches"][number]>(
      "SELECT id, version, server FROM patch ORDER BY released_on DESC NULLS LAST, id DESC",
    ),
    pool.query<GameForm["battlefields"][number]>(
      "SELECT id, name FROM battlefield WHERE is_active ORDER BY name",
    ),
    pool.query<GameForm["heroes"][number]>("SELECT id, name FROM hero WHERE id > 0 ORDER BY name"),
    // FR-12: patch dan battlefield mengingat nilai game sebelumnya dalam seri yang sama.
    pool.query<{ patch_id: number | null; battlefield_id: number | null }>(
      `SELECT patch_id, battlefield_id FROM game WHERE series_id = $1 AND game_no < $2
       ORDER BY game_no DESC LIMIT 1`,
      [row.series_id, row.game_no],
    ),
  ]);
  const prev = previous.rows[0];
  return {
    game: row,
    teams: [
      { id: row.team_a_id, name: row.a },
      { id: row.team_b_id, name: row.b },
    ],
    players: players.rows,
    bans: bans.rows,
    patches: patches.rows,
    battlefields: battlefields.rows,
    heroes: heroes.rows,
    defaults: {
      patch_id: row.patch_id ?? prev?.patch_id ?? row.stage_patch ?? row.default_patch ?? null,
      battlefield_id: row.battlefield_id ?? prev?.battlefield_id ?? null,
    },
  };
}

export type GameInput = {
  patchId: number | null;
  battlefieldId: number | null;
  blueTeamId: number | null;
  vodUrl: string | null;
  bans: Record<number, string[]>; // team_id -> nama hero, urut sesuai input
  wp: Record<number, number | null>; // player_id -> 0..100
  mvpPlayerId: number | null;
};

export type FieldErrors = Record<string, string>;

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  const s = String(value ?? "").trim();
  if (!s) return null;
  return /^\d+$/.test(s) ? Number(s) : Number.NaN;
}

/** Membaca form mentah. Validasi terhadap database ada di saveGameForm. */
export function parseGameForm(form: FormData, data: GameForm): { input: GameInput; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const patchId = parseOptionalInt(form.get("patch"));
  const battlefieldId = parseOptionalInt(form.get("battlefield"));
  const blueTeamId = parseOptionalInt(form.get("blue"));
  if (Number.isNaN(patchId)) errors.patch = "Pilihan patch tidak valid.";
  if (Number.isNaN(battlefieldId)) errors.battlefield = "Pilihan battlefield tidak valid.";
  if (blueTeamId !== null && !data.teams.some((t) => t.id === blueTeamId))
    errors.blue = "Tim sisi biru tidak valid.";

  const vodRaw = String(form.get("vod") ?? "").trim();
  let vodUrl: string | null = null;
  if (vodRaw) {
    try {
      const u = new URL(vodRaw);
      if (u.protocol !== "https:") throw new Error();
      vodUrl = u.href;
    } catch {
      errors.vod = "Tautan VOD harus berupa URL https.";
    }
  }

  const bans: Record<number, string[]> = {};
  for (const team of data.teams) {
    bans[team.id] = Array.from({ length: data.game.bans_per_team }, (_, i) =>
      String(form.get(`ban-${team.id}-${i}`) ?? "").trim(),
    ).filter(Boolean);
  }

  const wp: Record<number, number | null> = {};
  for (const p of data.players) {
    const raw = String(form.get(`wp-${p.player_id}`) ?? "")
      .trim()
      .replace(",", ".");
    if (!raw) {
      wp[p.player_id] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) errors[`wp-${p.player_id}`] = "Angka 0 sampai 100.";
    else wp[p.player_id] = Math.round(n * 100) / 100;
  }

  const mvp = parseOptionalInt(form.get("mvp"));
  const mvpPlayerId = mvp !== null && data.players.some((p) => p.player_id === mvp) ? mvp : null;

  return {
    input: {
      patchId: Number.isNaN(patchId) ? null : patchId,
      battlefieldId: Number.isNaN(battlefieldId) ? null : battlefieldId,
      blueTeamId,
      vodUrl,
      bans,
      wp,
      mvpPlayerId,
    },
    errors,
  };
}

async function override(
  db: PoolClient,
  table: string,
  rowKey: string,
  column: string,
  value: unknown,
  by: string,
) {
  await db.query(
    `INSERT INTO field_override (table_name, row_key, column_name, value, edited_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (table_name, row_key, column_name)
     DO UPDATE SET value = EXCLUDED.value, edited_by = EXCLUDED.edited_by, edited_at = now()`,
    [table, rowKey, column, JSON.stringify(value), by],
  );
}

/** Menyimpan form dalam satu transaksi. Mengembalikan galat per field bila aturan DR dilanggar. */
export async function saveGameForm(
  pool: Pool,
  data: GameForm,
  input: GameInput,
  adminEmail: string,
): Promise<FieldErrors> {
  const errors: FieldErrors = {};
  const heroByName = new Map(data.heroes.map((h) => [h.name.toLowerCase(), h.id]));
  const picked = new Set(
    (
      await pool.query<{ hero_id: number }>(
        "SELECT hero_id FROM draft_action WHERE game_id = $1 AND action_type = 'pick'",
        [data.game.id],
      )
    ).rows.map((r) => r.hero_id),
  );
  const disabled = new Set((await disabledHeroesForGame(pool, data.game.id)).map((h) => h.id));

  // DR-05: paling banyak bans_per_team per tim, satu hero sekali per game (ban maupun pick).
  const banRows: { teamId: number; heroId: number; order: number }[] = [];
  const used = new Set<number>();
  for (const team of data.teams) {
    for (const [i, name] of input.bans[team.id].entries()) {
      const field = `ban-${team.id}-${i}`;
      const heroId = heroByName.get(name.toLowerCase());
      if (heroId === undefined) errors[field] = `Hero "${name}" tidak dikenal.`;
      else if (picked.has(heroId)) errors[field] = `${name} sudah dipick di game ini.`;
      else if (disabled.has(heroId)) errors[field] = `${name} dinonaktifkan pada week ini.`;
      else if (used.has(heroId)) errors[field] = `${name} sudah diban.`;
      else {
        used.add(heroId);
        banRows.push({ teamId: team.id, heroId, order: i + 1 });
      }
    }
  }
  if (input.patchId !== null && !data.patches.some((p) => p.id === input.patchId))
    errors.patch = "Patch tidak ada.";
  if (input.battlefieldId !== null && !data.battlefields.some((b) => b.id === input.battlefieldId))
    errors.battlefield = "Battlefield tidak ada.";
  if (Object.keys(errors).length) return errors;

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const rowKey = `game:${data.game.id}`;
    const before = {
      patch_id: data.game.patch_id,
      patch_origin: data.game.patch_origin,
      battlefield_id: data.game.battlefield_id,
      blue_team_id: data.game.blue_team_id,
      vod_url: data.game.vod_url,
      bans: data.bans,
      players: data.players.map((p) => ({ id: p.player_id, wp: p.war_participation_pct, mvp: p.is_mvp })),
    };

    const gameChanges: Record<string, unknown> = {};
    // Patch yang sama dengan bawaan week tidak dijadikan manual, supaya tetap ikut bila periode diubah.
    if (input.patchId !== data.game.patch_id) {
      gameChanges.patch_id = input.patchId;
      gameChanges.patch_origin = input.patchId === null ? null : "manual";
    }
    if (input.battlefieldId !== data.game.battlefield_id) gameChanges.battlefield_id = input.battlefieldId;
    if (input.blueTeamId !== data.game.blue_team_id) gameChanges.blue_team_id = input.blueTeamId;
    if (input.vodUrl !== data.game.vod_url) gameChanges.vod_url = input.vodUrl;
    const cols = Object.keys(gameChanges);
    if (cols.length) {
      await db.query(`UPDATE game SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} WHERE id = $1`, [
        data.game.id,
        ...Object.values(gameChanges),
      ]);
      for (const c of cols) await override(db, "game", rowKey, c, gameChanges[c], adminEmail);
    }

    // Ban sepenuhnya milik admin (Rone tidak punya ban), jadi diganti utuh.
    await db.query("DELETE FROM draft_action WHERE game_id = $1 AND action_type = 'ban'", [data.game.id]);
    for (const b of banRows) {
      await db.query(
        `INSERT INTO draft_action (game_id, team_id, action_type, hero_id, source_id)
         SELECT $1, $2, 'ban', $3, id FROM data_source WHERE code = 'manual'`,
        [data.game.id, b.teamId, b.heroId],
      );
    }

    for (const p of data.players) {
      const wp = input.wp[p.player_id] ?? null;
      const mvp = input.mvpPlayerId === p.player_id;
      const statKey = `game_player_stat:${data.game.id}:${p.player_id}`;
      const oldWp = p.war_participation_pct === null ? null : Number(p.war_participation_pct);
      if (wp !== oldWp) {
        await db.query(
          "UPDATE game_player_stat SET war_participation_pct = $3 WHERE game_id = $1 AND player_id = $2",
          [data.game.id, p.player_id, wp],
        );
        await override(db, "game_player_stat", statKey, "war_participation_pct", wp, adminEmail);
      }
      if (mvp !== p.is_mvp) {
        await db.query("UPDATE game_player_stat SET is_mvp = $3 WHERE game_id = $1 AND player_id = $2", [
          data.game.id,
          p.player_id,
          mvp,
        ]);
        await override(db, "game_player_stat", statKey, "is_mvp", mvp, adminEmail);
      }
    }

    await db.query(
      `INSERT INTO audit_log (admin_email, action, table_name, row_key, before, after)
       VALUES ($1, 'update', 'game', $2, $3, $4)`,
      [adminEmail, rowKey, JSON.stringify(before), JSON.stringify({ ...gameChanges, input })],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    db.release();
  }
  return {};
}
