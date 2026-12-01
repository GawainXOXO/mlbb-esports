import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MasterForms } from "@/components/admin/MasterForms";
import { isAdmin } from "@/lib/admin";
import { getPool } from "@/lib/db";
import { wibDateLabel } from "@/lib/time";
import { addBattlefieldAction, addPatchAction } from "../game/actions";

export const metadata: Metadata = { title: "Admin: antrean game", robots: { index: false } };
export const dynamic = "force-dynamic";

const PER_PAGE = 50;

export default async function AdminGamesPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!isAdmin()) notFound();
  const raw = Number((await searchParams).page ?? 1);
  const page = Number.isInteger(raw) && raw > 0 ? raw : 1;
  const pool = getPool();
  const [queue, totals, patches, battlefields] = await Promise.all([
    pool.query<{
      game_id: string;
      game_no: number;
      start_at: Date | null;
      a: string;
      b: string;
      completeness: string;
      has_patch: boolean;
      has_battlefield: boolean;
      bans: number;
      bans_expected: number;
      wp: number;
    }>(
      `SELECT c.game_id, c.game_no, s.start_at, ta.name AS a, tb.name AS b, c.completeness,
              c.has_patch, c.has_battlefield, c.bans::int, c.bans_expected::int, c.player_rows_with_wp::int AS wp
       FROM v_game_completeness c
       JOIN game g ON g.id = c.game_id AND g.status = 'finished'
       JOIN series s ON s.id = c.series_id
       JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
       WHERE c.completeness <> 'lengkap'
       ORDER BY s.start_at DESC NULLS LAST, c.game_no
       LIMIT $1 OFFSET $2`,
      [PER_PAGE + 1, (page - 1) * PER_PAGE],
    ),
    pool.query<{ total: number; done: number }>(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE completeness = 'lengkap')::int AS done
       FROM v_game_completeness c JOIN game g ON g.id = c.game_id AND g.status = 'finished'`,
    ),
    pool.query<{ version: string; server: string }>(
      "SELECT version, server FROM patch ORDER BY released_on DESC NULLS LAST, id DESC",
    ),
    pool.query<{ name: string }>("SELECT name FROM battlefield WHERE is_active ORDER BY name"),
  ]);
  const rows = queue.rows.slice(0, PER_PAGE);

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h1 className="text-lg font-extrabold">Antrean game</h1>
        <p className="text-xs text-muted">
          {totals.rows[0].done} dari {totals.rows[0].total} game selesai sudah lengkap. Klik game untuk
          mengisi patch, battlefield, sisi biru, ban, dan war participation.
        </p>
      </div>

      <MasterForms addPatch={addPatchAction} addBattlefield={addBattlefieldAction} />
      <p className="text-xs text-muted">
        Patch:{" "}
        {patches.rows
          .map((p) => (p.server === "original" ? p.version : `${p.version} (${p.server})`))
          .join(", ") || "belum ada"}
        . Battlefield: {battlefields.rows.map((b) => b.name).join(", ") || "belum ada"}.
      </p>

      <ul className="overflow-hidden rounded-sm bg-card shadow-sm">
        {rows.map((g) => {
          const missing = [
            !g.has_patch && "patch",
            !g.has_battlefield && "battlefield",
            g.bans < g.bans_expected && `ban ${g.bans}/${g.bans_expected}`,
            g.wp < 10 && `WP ${g.wp}/10`,
          ].filter(Boolean);
          return (
            <li key={g.game_id} className="border-b border-line last:border-b-0">
              <Link
                href={`/admin/game/${g.game_id}`}
                className="flex items-center gap-3 px-3 py-2 hover:bg-card-alt"
              >
                <span className="w-32 shrink-0 text-xs text-muted">
                  {g.start_at ? wibDateLabel(g.start_at).replace(/^\w+, /, "") : "TBD"}
                </span>
                <span className="flex-1 font-semibold">
                  {g.a} vs {g.b} <span className="text-muted">· game {g.game_no}</span>
                </span>
                <span className="text-right text-[11px] text-accent">{missing.join(", ")}</span>
              </Link>
            </li>
          );
        })}
        {rows.length === 0 && <li className="px-3 py-3 text-muted">Semua game sudah lengkap.</li>}
      </ul>
      <nav className="flex justify-between text-xs font-bold">
        {page > 1 ? <Link href={`/admin/games?page=${page - 1}`}>← Sebelumnya</Link> : <span />}
        {queue.rows.length > PER_PAGE && <Link href={`/admin/games?page=${page + 1}`}>Berikutnya →</Link>}
      </nav>
    </div>
  );
}
