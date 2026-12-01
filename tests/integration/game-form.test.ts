import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadGameForm, parseGameForm, saveGameForm } from "../../lib/admin/game-form";
import { importPayload } from "../../lib/ingest/import";
import { matchFixture, scheduleFixture } from "../fixtures/rone/build";
import { resolveTestDatabase } from "../setup/test-db";

const pool = new Pool({ connectionString: resolveTestDatabase().url, max: 2 });
const tournament = { slug: "uji-form", name: "Turnamen Form", leagueCode: "id" };
let gameId: string;

beforeAll(async () => {
  await pool.query(
    `TRUNCATE ingest_log, field_override, audit_log, draft_action, game_player_item, game_player_talent,
              game_player_stat, game, series_external_id, series, player_alias, roster_membership, player, team,
              tournament_stage, tournament, hero, item, emblem, talent, asset, patch, battlefield RESTART IDENTITY CASCADE`,
  );
  const run = (payload: unknown) =>
    importPayload(pool, { endpoint: "test", status: null, payload, tournament, createUnknownPlayers: true });
  await run(scheduleFixture());
  await run(matchFixture());
  await pool.query(
    "INSERT INTO hero (id, slug, name) VALUES (500, 'ban-a', 'Ban Satu'), (501, 'ban-b', 'Ban Dua')",
  );
  await pool.query("INSERT INTO patch (version, released_on) VALUES ('2.1.40', '2026-08-01')");
  await pool.query("INSERT INTO battlefield (name) VALUES ('Healing Turtle')");
  gameId = (await pool.query<{ id: string }>("SELECT id FROM game WHERE game_no = 1")).rows[0].id;
});
afterAll(() => pool.end());

async function submit(fields: Record<string, string>) {
  const data = await loadGameForm(pool, gameId);
  if (!data) throw new Error("game tidak ada");
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const { input, errors } = parseGameForm(form, data);
  if (Object.keys(errors).length) return { errors, data };
  return { errors: await saveGameForm(pool, data, input, "uji@admin"), data };
}

describe("form game admin", () => {
  it("menyimpan patch, battlefield, sisi, ban, WP, dan MVP dengan override dan audit", async () => {
    const data = await loadGameForm(pool, gameId);
    if (!data) throw new Error();
    const [teamA, teamB] = data.teams;
    const player = data.players[0];
    const patchId = String(data.patches[0].id);
    const { errors } = await submit({
      patch: patchId,
      battlefield: String(data.battlefields[0].id),
      blue: String(teamA.id),
      [`ban-${teamA.id}-0`]: "Ban Satu",
      [`ban-${teamB.id}-0`]: "ban dua",
      [`wp-${player.player_id}`]: "75,5",
      mvp: String(player.player_id),
    });
    expect(errors).toEqual({});

    const g = await pool.query(
      "SELECT patch_id, patch_origin, battlefield_id, blue_team_id FROM game WHERE id = $1",
      [gameId],
    );
    expect(g.rows[0]).toMatchObject({ patch_origin: "manual", blue_team_id: teamA.id });
    const bans = await pool.query(
      "SELECT count(*)::int AS n FROM draft_action WHERE game_id = $1 AND action_type = 'ban'",
      [gameId],
    );
    expect(bans.rows[0].n).toBe(2);
    const stat = await pool.query(
      "SELECT war_participation_pct, is_mvp FROM game_player_stat WHERE game_id = $1 AND player_id = $2",
      [gameId, player.player_id],
    );
    expect(stat.rows[0]).toEqual({ war_participation_pct: "75.50", is_mvp: true });
    const overrides = await pool.query("SELECT column_name FROM field_override ORDER BY column_name");
    expect(overrides.rows.map((r) => r.column_name)).toEqual(
      expect.arrayContaining([
        "patch_id",
        "battlefield_id",
        "blue_team_id",
        "war_participation_pct",
        "is_mvp",
      ]),
    );
    const audit = await pool.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE admin_email = 'uji@admin'",
    );
    expect(audit.rows[0].n).toBe(1);
  });

  it("menolak hero yang sudah dipick sebagai ban (DR-05) dan WP di luar 0-100", async () => {
    const data = await loadGameForm(pool, gameId);
    if (!data) throw new Error();
    const [teamA] = data.teams;
    const picked = data.players[0].hero;
    const { errors } = await submit({ [`ban-${teamA.id}-0`]: picked });
    expect(errors[`ban-${teamA.id}-0`]).toMatch(/sudah dipick/);
    const bad = await submit({ [`wp-${data.players[1].player_id}`]: "150" });
    expect(bad.errors[`wp-${data.players[1].player_id}`]).toMatch(/0 sampai 100/);
  });

  it("sinkronisasi Rone tidak menimpa isian admin (DR-11)", async () => {
    const before = await pool.query("SELECT patch_id, blue_team_id FROM game WHERE id = $1", [gameId]);
    await importPayload(pool, {
      endpoint: "test",
      status: null,
      payload: matchFixture(),
      tournament,
      createUnknownPlayers: true,
    });
    const after = await pool.query("SELECT patch_id, blue_team_id FROM game WHERE id = $1", [gameId]);
    expect(after.rows[0]).toEqual(before.rows[0]);
    const bans = await pool.query(
      "SELECT count(*)::int AS n FROM draft_action WHERE game_id = $1 AND action_type = 'ban'",
      [gameId],
    );
    expect(bans.rows[0].n).toBe(2);
  });
});
