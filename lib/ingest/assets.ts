import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { teamSlug } from "../sources/rone/parse";
import type { Db } from "./db";

// Ikon disimpan di tabel asset (bytea), bukan di repo. Alurnya dua langkah:
// 1. collect: setiap respons Rone yang diimpor menyumbang URL ikon terbaru per (jenis, id);
// 2. download: tombol admin mengunduh ikon yang belum ada atau URL-nya lebih baru dari unduhan terakhir.

export type AssetKind = "hero" | "item" | "emblem" | "talent" | "spell" | "team";
type AssetRef = { kind: AssetKind; refId: string; url: string };

const Img = z.string().min(1).nullish();
const IdImg = z.object({ id: z.union([z.string(), z.number()]), image: Img });
const Team = z.object({ name: z.string(), logo: Img }).nullish();
const MatchImages = z.object({
  match_id: z.string(),
  games: z.array(
    z.object({
      teams: z.array(
        z.object({
          team: Team,
          players: z.array(
            z.object({
              hero: z.object({ name: z.string(), image: Img }),
              items: z.array(IdImg).default([]),
              emblem: IdImg.nullish(),
              talents: z.array(IdImg).default([]),
            }),
          ),
        }),
      ),
    }),
  ),
});
const ScheduleMatch = z.object({ team1: Team, team2: Team });
const ScheduleImages = z.union([
  z.object({ weeks: z.array(z.object({ days: z.array(z.object({ matches: z.array(ScheduleMatch) })) })) }),
  z.object({ days: z.array(z.object({ matches: z.array(ScheduleMatch) })) }),
]);

async function extractRefs(db: Db, payload: unknown): Promise<AssetRef[]> {
  const refs: AssetRef[] = [];
  const push = (kind: AssetKind, refId: string | number, url: string | null | undefined) => {
    if (url) refs.push({ kind, refId: String(refId), url });
  };
  const team = (t: z.infer<typeof Team>) => {
    if (t) push("team", teamSlug(t.name), t.logo);
  };

  const match = MatchImages.safeParse(payload);
  if (match.success) {
    const heroNames = new Map<string, string | null | undefined>();
    for (const game of match.data.games) {
      for (const side of game.teams) {
        team(side.team);
        for (const p of side.players) {
          heroNames.set(p.hero.name, p.hero.image);
          for (const i of p.items) push("item", i.id, i.image);
          if (p.emblem) push("emblem", p.emblem.id, p.emblem.image);
          for (const t of p.talents) push("talent", t.id, t.image);
        }
      }
    }
    if (heroNames.size) {
      const { rows } = await db.query<{ id: number; name: string }>(
        "SELECT id, name FROM hero WHERE lower(name) = ANY($1::text[])",
        [[...heroNames.keys()].map((n) => n.toLowerCase())],
      );
      for (const h of rows) {
        const image = [...heroNames].find(([n]) => n.toLowerCase() === h.name.toLowerCase())?.[1];
        push("hero", h.id, image);
      }
    }
    return refs;
  }

  const schedule = ScheduleImages.safeParse(payload);
  if (schedule.success) {
    const days = "weeks" in schedule.data ? schedule.data.weeks.flatMap((w) => w.days) : schedule.data.days;
    for (const m of days.flatMap((d) => d.matches)) {
      team(m.team1);
      team(m.team2);
    }
  }
  return refs;
}

/** Mencatat URL ikon terbaru. Gambar yang sudah tersimpan tidak disentuh di langkah ini. */
export async function collectAssets(db: Db, payload: unknown, seenAt: Date): Promise<number> {
  return collectAssetRefs(db, await extractRefs(db, payload), seenAt);
}

/** Mencatat URL ikon yang sudah diketahui jenis dan ID-nya (dipakai juga oleh master data). */
export async function collectAssetRefs(
  db: Db,
  refs: { kind: AssetKind; refId: string; url: string | null | undefined }[],
  seenAt: Date,
): Promise<number> {
  const unique = new Map(
    refs.filter((r): r is AssetRef => Boolean(r.url)).map((r) => [`${r.kind}:${r.refId}`, r]),
  );
  for (const r of unique.values()) {
    await db.query(
      `INSERT INTO asset (kind, ref_id, source_url, source_seen_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (kind, ref_id) DO UPDATE SET source_url = EXCLUDED.source_url, source_seen_at = EXCLUDED.source_seen_at
       WHERE asset.source_seen_at IS NULL OR EXCLUDED.source_seen_at >= asset.source_seen_at`,
      [r.kind, r.refId, r.url, seenAt],
    );
  }
  return unique.size;
}

/** Mengisi tabel asset dari semua respons Rone yang sudah tersimpan (untuk data lama). */
export async function collectFromLogs(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT l.id FROM ingest_log l JOIN data_source d ON d.id = l.source_id
     WHERE d.code = 'rone' AND (l.status_code = 200 OR l.status_code IS NULL)
     ORDER BY l.fetched_at`,
  );
  let total = 0;
  const db = await pool.connect();
  try {
    for (const { id } of rows) {
      const log = await db.query<{ payload: unknown; fetched_at: Date }>(
        "SELECT payload, fetched_at FROM ingest_log WHERE id = $1",
        [id],
      );
      total += await collectAssets(db, log.rows[0].payload, log.rows[0].fetched_at);
    }
  } finally {
    db.release();
  }
  return total;
}

const ALLOWED_HOSTS = new Set([
  "mlbb-image.scoregg.com",
  "cdn.id-mpl.com",
  "ik.imagekit.io",
  "akmweb.youngjoygame.com",
  "wsrv.nl",
]);

/** URL lewat proksi wsrv.nl dibuka ke URL aslinya. Hanya https dan host yang dikenal. */
export function resolveImageUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
    if (url.hostname === "wsrv.nl") {
      const inner = url.searchParams.get("url");
      if (inner) url = new URL(/^https?:\/\//.test(inner) ? inner : `https://${inner}`);
    }
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname)) return null;
  return url;
}

/** Jenis gambar dari byte awal, bukan dari header server. SVG sengaja tidak diterima. */
export function sniffImage(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  return null;
}

const MAX_BYTES = 1024 * 1024;

export type DownloadSummary = { downloaded: number; failed: number; remaining: number; errors: string[] };

/**
 * Mengunduh paling banyak `limit` ikon yang belum ada atau URL-nya berubah. Gambar datang dari CDN
 * gambar, bukan dari API Rone, jadi boleh beberapa sekaligus (`concurrency`), tetap dengan jeda kecil.
 */
export async function downloadMissing(
  pool: Pool,
  limit = 100,
  concurrency = 4,
  gapMs = 150,
): Promise<DownloadSummary> {
  const pendingSql = `FROM asset WHERE source_url IS NOT NULL
    AND (data IS NULL OR fetched_at IS NULL OR source_seen_at > fetched_at)`;
  const { rows } = await pool.query<{ kind: string; ref_id: string; source_url: string }>(
    `SELECT kind, ref_id, source_url ${pendingSql}
     ORDER BY array_position(ARRAY['item','emblem','hero','talent','spell','team'], kind), ref_id LIMIT $1`,
    [limit],
  );
  const summary: DownloadSummary = { downloaded: 0, failed: 0, remaining: 0, errors: [] };
  const queue = [...rows];
  const worker = async () => {
    for (let row = queue.shift(); row; row = queue.shift()) {
      await downloadOne(row);
      await new Promise((r) => setTimeout(r, gapMs));
    }
  };
  async function downloadOne(row: { kind: string; ref_id: string; source_url: string }): Promise<void> {
    const fail = async (reason: string) => {
      summary.failed++;
      if (summary.errors.length < 5) summary.errors.push(`${row.kind} ${row.ref_id}: ${reason}`);
      await pool.query("UPDATE asset SET error = $3, fetched_at = now() WHERE kind = $1 AND ref_id = $2", [
        row.kind,
        row.ref_id,
        reason,
      ]);
    };
    const url = resolveImageUrl(row.source_url);
    if (!url) {
      await fail("URL tidak diizinkan");
      return;
    }
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: "error" });
      if (!res.ok) {
        await fail(`HTTP ${res.status}`);
        return;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_BYTES) {
        await fail("gambar terlalu besar");
        return;
      }
      const type = sniffImage(bytes);
      if (!type) {
        await fail("bukan PNG, JPEG, atau WebP");
        return;
      }
      const sha = createHash("sha256").update(bytes).digest("hex");
      await pool.query(
        `UPDATE asset SET data = $3, content_type = $4, sha256 = $5, fetched_at = now(), error = NULL
         WHERE kind = $1 AND ref_id = $2`,
        [row.kind, row.ref_id, Buffer.from(bytes), type, sha],
      );
      summary.downloaded++;
    } catch (error) {
      await fail(error instanceof Error ? error.message : String(error));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  const left = await pool.query<{ n: string }>(`SELECT count(*) AS n ${pendingSql} AND error IS NULL`);
  summary.remaining = Number(left.rows[0].n);
  return summary;
}
