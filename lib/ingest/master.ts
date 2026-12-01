import type { Pool } from "pg";
import { z } from "zod";
import { collectAssetRefs } from "./assets";
import { type Db, uniqueSlug } from "./db";

// Master data dari Rone (bentuk teramati 1 Des 2026). Semua daftar berhalaman: { data: { total, records } }.
//   /api/heroes             -> hero_id, hero.data.name, hero.data.head (ikon)
//   /api/academy/equipment  -> equipid, equipname, equipicon
//   /api/academy/emblems    -> talent: giftid, emblemskill.skillname, emblemskill.skillicon
//   /api/academy/spells     -> battleskillid, __data.skillname, __data.skillicon

const Page = <T extends z.ZodTypeAny>(record: T) =>
  z.object({ data: z.object({ total: z.number().int().nullish(), records: z.array(record) }) });

const HeroRecord = z.object({
  data: z.object({
    hero_id: z.number().int().positive(),
    hero: z.object({ data: z.object({ name: z.string().min(1), head: z.string().nullish() }) }),
  }),
});
const ItemRecord = z.object({
  data: z.object({
    equipid: z.number().int(),
    equipname: z.string().min(1),
    equipicon: z.string().nullish(),
  }),
});
const TalentRecord = z.object({
  data: z.object({
    giftid: z.number().int(),
    emblemskill: z.object({ skillname: z.string().min(1), skillicon: z.string().nullish() }),
  }),
});
const SpellRecord = z.object({
  data: z.object({
    battleskillid: z.number().int(),
    __data: z.object({ skillname: z.string().min(1), skillicon: z.string().nullish() }),
  }),
});

export const MASTER_PARSERS = {
  "/api/heroes": Page(HeroRecord),
  "/api/academy/equipment": Page(ItemRecord),
  "/api/academy/emblems": Page(TalentRecord),
  "/api/academy/spells": Page(SpellRecord),
} as const;
export type MasterEndpoint = keyof typeof MASTER_PARSERS;

export type MasterSummary = {
  heroes: number;
  heroesMerged: number;
  items: number;
  talents: number;
  spells: number;
  icons: number;
  missingPages: string[];
  errors: string[];
};

/** Hero sementara (ID negatif) yang namanya kini dikenal dipindah ke ID game yang benar. */
async function mergeProvisionalHero(db: Db, realId: number, name: string): Promise<boolean> {
  // Nama di data match kadang memuat nama lain dengan garis miring, misalnya "Wu/Zetian" untuk Zetian.
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM hero WHERE id < 0
       AND (lower(name) = lower($1)
            OR lower($1) = ANY (SELECT btrim(p) FROM unnest(string_to_array(lower(name), '/')) AS p))`,
    [name],
  );
  const provisional = rows[0]?.id;
  if (provisional === undefined) return false;
  for (const table of ["game_player_stat", "draft_action", "hero_version"]) {
    await db.query(`UPDATE ${table} SET hero_id = $1 WHERE hero_id = $2`, [realId, provisional]);
  }
  await db.query("DELETE FROM asset WHERE kind = 'hero' AND ref_id = $1", [String(provisional)]);
  await db.query("DELETE FROM hero WHERE id = $1", [provisional]);
  return true;
}

/**
 * Mengolah respons master terbaru dari ingest_log (semua halaman). Nama dari master menggantikan nama
 * sementara ("Item 2009"), hero sementara digabung ke ID game, dan URL ikon dicatat untuk diunduh.
 */
export async function normalizeMaster(pool: Pool): Promise<MasterSummary> {
  const summary: MasterSummary = {
    heroes: 0,
    heroesMerged: 0,
    items: 0,
    talents: 0,
    spells: 0,
    icons: 0,
    missingPages: [],
    errors: [],
  };
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const [base, parser] of Object.entries(MASTER_PARSERS) as [
      MasterEndpoint,
      (typeof MASTER_PARSERS)[MasterEndpoint],
    ][]) {
      // Respons terbaru per endpoint lengkap (termasuk query halaman).
      const { rows } = await db.query<{ endpoint: string; payload: unknown; fetched_at: Date }>(
        `SELECT DISTINCT ON (l.endpoint) l.endpoint, l.payload, l.fetched_at
         FROM ingest_log l JOIN data_source d ON d.id = l.source_id
         WHERE d.code = 'rone' AND l.status_code = 200 AND (l.endpoint = $1 OR l.endpoint LIKE $1 || '?%')
         ORDER BY l.endpoint, l.fetched_at DESC`,
        [base],
      );
      let seen = 0;
      let total: number | null = null;
      for (const row of rows) {
        const parsed = parser.safeParse(row.payload);
        if (!parsed.success) {
          summary.errors.push(`${row.endpoint}: bentuk respons tidak dikenali`);
          continue;
        }
        total = parsed.data.data.total ?? total;
        seen += parsed.data.data.records.length;
        const refs: {
          kind: "hero" | "item" | "talent" | "spell";
          refId: string;
          url: string | null | undefined;
        }[] = [];

        if (base === "/api/heroes") {
          for (const r of parsed.data.data.records as z.infer<typeof HeroRecord>[]) {
            const { hero_id: id } = r.data;
            const { name, head } = r.data.hero.data;
            // Baris hero asli harus ada dulu, baru referensi hero sementara bisa dipindah ke sana.
            const existing = await db.query("SELECT 1 FROM hero WHERE id = $1", [id]);
            if (existing.rowCount) {
              await db.query("UPDATE hero SET name = $2 WHERE id = $1", [id, name]);
            } else {
              await db.query("INSERT INTO hero (id, slug, name) VALUES ($1, $2, $3)", [
                id,
                await uniqueSlug(db, "hero", name),
                name,
              ]);
            }
            if (await mergeProvisionalHero(db, id, name)) {
              summary.heroesMerged++;
              await db.query("UPDATE hero SET slug = $2 WHERE id = $1", [
                id,
                await uniqueSlug(db, "hero", name),
              ]);
            }
            refs.push({ kind: "hero", refId: String(id), url: head });
            summary.heroes++;
          }
        } else if (base === "/api/academy/equipment") {
          for (const r of parsed.data.data.records as z.infer<typeof ItemRecord>[]) {
            await db.query(
              "INSERT INTO item (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name",
              [r.data.equipid, r.data.equipname],
            );
            refs.push({ kind: "item", refId: String(r.data.equipid), url: r.data.equipicon });
            summary.items++;
          }
        } else if (base === "/api/academy/emblems") {
          for (const r of parsed.data.data.records as z.infer<typeof TalentRecord>[]) {
            await db.query(
              "INSERT INTO talent (id, name) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name",
              [r.data.giftid, r.data.emblemskill.skillname],
            );
            refs.push({ kind: "talent", refId: String(r.data.giftid), url: r.data.emblemskill.skillicon });
            summary.talents++;
          }
        } else {
          for (const r of parsed.data.data.records as z.infer<typeof SpellRecord>[]) {
            await db.query(
              `INSERT INTO battle_spell (id, name) VALUES ($1, $2)
               ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
              [r.data.battleskillid, r.data.__data.skillname],
            );
            refs.push({ kind: "spell", refId: String(r.data.battleskillid), url: r.data.__data.skillicon });
            summary.spells++;
          }
        }
        summary.icons += await collectAssetRefs(db, refs, row.fetched_at);
      }
      if (total !== null && seen < total) summary.missingPages.push(`${base}: ${seen} dari ${total}`);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    summary.errors.push(error instanceof Error ? error.message : String(error));
  } finally {
    db.release();
  }
  return summary;
}

export function describeMaster(s: MasterSummary): string {
  return [
    `Master data: ${s.heroes} hero (${s.heroesMerged} hero sementara digabung), ${s.items} item, ${s.talents} talent, ${s.spells} battle spell.`,
    s.missingPages.length ? `Belum lengkap: ${s.missingPages.join(", ")}.` : "",
    ...s.errors,
  ]
    .filter(Boolean)
    .join("\n");
}
