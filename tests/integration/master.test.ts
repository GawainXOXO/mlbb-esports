import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { normalizeMaster } from "../../lib/ingest/master";
import { resolveTestDatabase } from "../setup/test-db";

const pool = new Pool({ connectionString: resolveTestDatabase().url, max: 2 });
afterAll(() => pool.end());

async function logMaster(endpoint: string, payload: unknown) {
  await pool.query(
    `INSERT INTO ingest_log (source_id, endpoint, status_code, payload)
     SELECT id, $1, 200, $2 FROM data_source WHERE code = 'rone'`,
    [endpoint, JSON.stringify(payload)],
  );
}

describe("master data Rone", () => {
  it("memberi nama item dan menggabung hero sementara ke ID game", async () => {
    await pool.query("INSERT INTO hero (id, slug, name) VALUES (-901, 'hero-uji-sementara', 'Hero Uji')");
    await pool.query("INSERT INTO item (id, name) VALUES (90001, 'Item 90001') ON CONFLICT DO NOTHING");
    await logMaster("/api/heroes?size=100&index=1", {
      data: {
        total: 1,
        records: [
          { data: { hero_id: 9901, hero: { data: { name: "Hero Uji", head: "https://wsrv.nl/?url=x" } } } },
        ],
      },
    });
    await logMaster("/api/academy/equipment?size=100&index=1", {
      data: { total: 1, records: [{ data: { equipid: 90001, equipname: "Pedang Uji", equipicon: null } }] },
    });

    const summary = await normalizeMaster(pool);
    expect(summary.errors).toEqual([]);
    expect(summary.heroesMerged).toBe(1);

    const hero = await pool.query("SELECT id, name FROM hero WHERE lower(name) = 'hero uji'");
    expect(hero.rows).toEqual([{ id: 9901, name: "Hero Uji" }]);
    const item = await pool.query("SELECT name FROM item WHERE id = 90001");
    expect(item.rows[0].name).toBe("Pedang Uji");
    const icon = await pool.query("SELECT source_url FROM asset WHERE kind = 'hero' AND ref_id = '9901'");
    expect(icon.rowCount).toBe(1);
  });
});
