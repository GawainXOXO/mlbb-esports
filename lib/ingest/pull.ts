import type { Pool } from "pg";
import { type League, RONE_ENDPOINTS, RONE_MASTER_ENDPOINTS, roneGet } from "../sources/rone/client";
import { logIngest, sourceId } from "./db";
import { type ImportResult, importPayload } from "./import";
import { describeMaster, normalizeMaster } from "./master";
import type { TournamentRef } from "./normalize-schedule";

// Tarikan manual dari tombol admin. Aturan (spesifikasi 4.4, NFR-11):
// - mati kecuali RONE_MANUAL_PULL=on, dan selalu mati di produksi sampai login admin ada (M3);
// - satu klik = satu permintaan, jeda minimal antarpermintaan ke Rone;
// - endpoint yang sama dalam 5 menit memakai respons yang tersimpan, tanpa memanggil Rone lagi.

export const CACHE_MS = 5 * 60 * 1000;

export function manualPullEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.RONE_MANUAL_PULL === "on" && env.NODE_ENV !== "production";
}

export function minIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.RONE_MIN_INTERVAL_MS ?? 2000);
  return Number.isFinite(value) && value >= 2000 ? value : 2000;
}

export type PullRequest =
  | {
      kind: "schedule" | "playoffs";
      league: League;
      tournament: TournamentRef;
      createUnknownPlayers: boolean;
    }
  | {
      kind: "match";
      league: League;
      matchId: string;
      tournament: TournamentRef;
      createUnknownPlayers: boolean;
    };

export type PullResult = ImportResult & { cached?: boolean };

const MASTER_PAGE_SIZE = 100;
const MASTER_MAX_PAGES = 5;

type MasterBody = { data?: { total?: number; records?: unknown[] } };

/**
 * "Tarik master data": daftar hero, item, talent, dan battle spell, berhalaman, satu permintaan
 * pada satu waktu dengan jeda. Respons disimpan mentah lalu diolah oleh normalizeMaster.
 * Endpoint yang sudah tersimpan dalam 5 menit terakhir tidak dipanggil lagi.
 */
export async function pullMasterRaw(pool: Pool): Promise<string[]> {
  if (!manualPullEnabled()) return ["Tarik data dari Rone sedang dimatikan (RONE_MANUAL_PULL)."];
  const lines: string[] = [];
  const client = await pool.connect();
  let calls = 0;
  try {
    const rone = await sourceId(client, "rone");
    outer: for (const base of RONE_MASTER_ENDPOINTS) {
      let collected = 0;
      let previousFirst: string | null = null;
      for (let page = 1; page <= MASTER_MAX_PAGES; page++) {
        const endpoint = `${base}?size=${MASTER_PAGE_SIZE}&index=${page}`;
        const cached = await client.query<{ payload: MasterBody }>(
          `SELECT payload FROM ingest_log WHERE source_id = $1 AND endpoint = $2 AND status_code = 200
             AND fetched_at > now() - $3::interval ORDER BY fetched_at DESC LIMIT 1`,
          [rone, endpoint, `${CACHE_MS / 1000} seconds`],
        );
        let body: MasterBody;
        if (cached.rows[0]) {
          body = cached.rows[0].payload;
        } else {
          if (calls > 0) await new Promise((r) => setTimeout(r, minIntervalMs() + 500));
          calls++;
          try {
            const res = await roneGet(endpoint);
            await logIngest(client, {
              sourceId: rone,
              endpoint,
              status: res.status,
              payload: res.body,
              error: res.status === 200 ? null : `HTTP ${res.status}`,
            });
            if (res.status !== 200) {
              lines.push(`${base}: gagal (HTTP ${res.status}), berhenti`);
              break outer;
            }
            body = res.body as MasterBody;
          } catch (error) {
            lines.push(`${base}: gagal (${error instanceof Error ? error.message : error}), berhenti`);
            break outer;
          }
        }
        const records = body?.data?.records ?? [];
        const total = body?.data?.total ?? records.length;
        const first = JSON.stringify(records[0] ?? null);
        if (records.length === 0 || first === previousFirst) {
          if (first === previousFirst) lines.push(`${base}: Rone mengabaikan parameter halaman`);
          break;
        }
        previousFirst = first;
        collected += records.length;
        if (collected >= total) break;
      }
      lines.push(`${base}: ${collected} data tersimpan`);
    }
  } finally {
    client.release();
  }
  lines.push(describeMaster(await normalizeMaster(pool)));
  return lines;
}

/** Dipanggil tombol admin. */
export async function pullOnce(pool: Pool, req: PullRequest): Promise<PullResult> {
  if (!manualPullEnabled()) {
    return { ok: false, logId: null, error: "Tarik data dari Rone sedang dimatikan (RONE_MANUAL_PULL)." };
  }
  return fetchAndImport(pool, req);
}

/** Satu permintaan dengan cache 5 menit dan jeda minimal. */
async function fetchAndImport(pool: Pool, req: PullRequest): Promise<PullResult> {
  const endpoint =
    req.kind === "match"
      ? RONE_ENDPOINTS.match(req.league, req.matchId)
      : RONE_ENDPOINTS[req.kind](req.league);

  const recent = await pool.query<{ id: string; payload: unknown; fetched_at: Date }>(
    `SELECT l.id, l.payload, l.fetched_at FROM ingest_log l JOIN data_source d ON d.id = l.source_id
     WHERE d.code = 'rone' AND l.endpoint = $1 AND l.status_code = 200 AND l.fetched_at > now() - $2::interval
     ORDER BY l.fetched_at DESC LIMIT 1`,
    [endpoint, `${CACHE_MS / 1000} seconds`],
  );
  if (recent.rows[0]) {
    const result = await importPayload(pool, {
      endpoint,
      status: 200,
      payload: recent.rows[0].payload,
      tournament: req.tournament,
      createUnknownPlayers: req.createUnknownPlayers,
      existingLogId: Number(recent.rows[0].id),
    });
    return { ...result, cached: true };
  }

  const last = await pool.query<{ age_ms: number }>(
    `SELECT EXTRACT(EPOCH FROM (now() - max(l.fetched_at))) * 1000 AS age_ms
     FROM ingest_log l JOIN data_source d ON d.id = l.source_id
     WHERE d.code = 'rone' AND l.endpoint LIKE '/api/%'`,
  );
  const age = last.rows[0]?.age_ms;
  if (age != null && Number(age) < minIntervalMs()) {
    return { ok: false, logId: null, error: "Terlalu cepat. Tunggu beberapa detik lalu klik lagi." };
  }

  let response: Awaited<ReturnType<typeof roneGet>>;
  try {
    response = await roneGet(endpoint);
  } catch (error) {
    return {
      ok: false,
      logId: null,
      error: `Rone tidak bisa dihubungi: ${error instanceof Error ? error.message : error}`,
    };
  }
  return importPayload(pool, {
    endpoint,
    status: response.status,
    payload: response.body,
    tournament: req.tournament,
    createUnknownPlayers: req.createUnknownPlayers,
  });
}
