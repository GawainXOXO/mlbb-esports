import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadGameForm, parseGameForm, saveGameForm } from "../../lib/admin/game-form";
import { deletePeriod, savePeriod } from "../../lib/admin/patch-periods";
import { importPayload } from "../../lib/ingest/import";
import { matchFixture, scheduleFixture } from "../fixtures/rone/build";
import { resolveTestDatabase } from "../setup/test-db";

const pool = new Pool({ connectionString: resolveTestDatabase().url, max: 2 });
const tournament = { slug: "uji-patch", name: "Turnamen Patch", leagueCode: "id" };
let tournamentId: number;
let stageId: number;
let patchA: number;
let patchB: number;

const gamePatches = async () =>
  (
    await pool.query<{ game_no: number; patch_id: number | null; patch_origin: string | null }>(
      "SELECT game_no, patch_id, patch_origin FROM game ORDER BY game_no",
    )
  ).rows;

beforeAll(async () => {
  await pool.query(
    `TRUNCATE ingest_log, field_override, audit_log, draft_action, game_player_item, game_player_talent,
              game_player_stat, game, series_external_id, series, player_alias, roster_membership, player, team,
              patch_period_disabled_hero, patch_period, tournament_stage, tournament, hero, item, emblem, talent,
              asset, patch, battlefield RESTART IDENTITY CASCADE`,
  );
  const run = (payload: unknown) =>
    importPayload(pool, { endpoint: "test", status: null, payload, tournament, createUnknownPlayers: true });
  await run(scheduleFixture());
  await run(matchFixture());
  tournamentId = (await pool.query("SELECT id FROM tournament")).rows[0].id;
  stageId = (await pool.query("SELECT id FROM tournament_stage WHERE name = 'Regular Season'")).rows[0].id;
  patchA = (await pool.query("INSERT INTO patch (version) VALUES ('2.1.95') RETURNING id")).rows[0].id;
  patchB = (await pool.query("INSERT INTO patch (version) VALUES ('2.1.95a') RETURNING id")).rows[0].id;
  await pool.query("INSERT INTO hero (id, slug, name) VALUES (700, 'hero-nonaktif', 'Hero Nonaktif')");
});
afterAll(() => pool.end());

describe("patch per week", () => {
  it("seri menyimpan nomor week dari jadwal", async () => {
    const { rows } = await pool.query("SELECT week FROM series");
    expect(rows[0].week).toBe(1);
  });

  it("periode week mengisi patch game dan ikut berubah saat periode diubah", async () => {
    const base = {
      id: null,
      tournamentId,
      stageId,
      weekFrom: 1,
      weekTo: 2,
      disabledHeroes: ["Hero Nonaktif"],
    };
    expect(await savePeriod(pool, { ...base, patchId: patchA }, "uji")).toBeNull();
    expect(
      (await gamePatches()).every((g) => g.patch_id === patchA && g.patch_origin === "week_default"),
    ).toBe(true);

    const periodId = (await pool.query("SELECT id FROM patch_period")).rows[0].id;
    expect(await savePeriod(pool, { ...base, id: periodId, patchId: patchB }, "uji")).toBeNull();
    expect((await gamePatches()).every((g) => g.patch_id === patchB)).toBe(true);
  });

  it("menolak rentang yang bertumpuk", async () => {
    const problem = await savePeriod(
      pool,
      { id: null, tournamentId, stageId, weekFrom: 2, weekTo: 3, patchId: patchA, disabledHeroes: [] },
      "uji",
    );
    expect(problem).toMatch(/Bertumpuk/);
  });

  it("hero nonaktif tidak bisa diban", async () => {
    const gameId = (await pool.query("SELECT id FROM game WHERE game_no = 1")).rows[0].id;
    const data = await loadGameForm(pool, gameId);
    if (!data) throw new Error();
    const form = new FormData();
    form.set(`ban-${data.teams[0].id}-0`, "Hero Nonaktif");
    const { input } = parseGameForm(form, data);
    const errors = await saveGameForm(pool, data, input, "uji");
    expect(errors[`ban-${data.teams[0].id}-0`]).toMatch(/dinonaktifkan/);
  });

  it("patch manual per game tidak ditimpa periode, dan hapus periode mengosongkan patch bawaan", async () => {
    await pool.query("UPDATE game SET patch_id = $1, patch_origin = 'manual' WHERE game_no = 2", [patchA]);
    const periodId = (await pool.query("SELECT id FROM patch_period")).rows[0].id;
    await deletePeriod(pool, periodId, "uji");
    const rows = await gamePatches();
    expect(rows.find((g) => g.game_no === 1)).toMatchObject({ patch_id: null, patch_origin: null });
    expect(rows.find((g) => g.game_no === 2)).toMatchObject({ patch_id: patchA, patch_origin: "manual" });
  });
});
