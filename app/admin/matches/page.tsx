import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MasterForms } from "@/components/admin/MasterForms";
import { isAdmin } from "@/lib/admin";
import { getPool } from "@/lib/db";
import { LEAGUES, type League } from "@/lib/sources/rone/client";
import { wibDateLabel, wibTime } from "@/lib/time";
import { addBattlefieldAction, addPatchAction } from "../game/actions";

export const metadata: Metadata = { title: "Admin: match", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = {
  series_id: string;
  start_at: Date | null;
  a: string;
  b: string;
  stage: string | null;
  week: number | null;
  round_label: string | null;
  games: number;
  complete: number;
  first_open: string | null;
  first_game: string | null;
  game_list: { id: string; no: number; done: boolean; winner: string | null }[];
};

/** Daftar per match (seri), dikelompokkan per tahap dan week. Satu match dibuka untuk mengisi semua game-nya. */
export default async function AdminMatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string; t?: string }>;
}) {
  if (!isAdmin()) notFound();
  const params = await searchParams;
  const showAll = params.all === "1";
  const pool = getPool();
  // Liga (kode liga, misalnya MPL ID) berisi beberapa season (turnamen). Bawaan: season terbaru.
  const seasons = (
    await pool.query<{ id: number; name: string; league_code: string | null }>(
      `SELECT t.id, t.name, t.league_code FROM tournament t
       ORDER BY (SELECT max(start_at) FROM series s WHERE s.tournament_id = t.id) DESC NULLS LAST, t.id DESC`,
    )
  ).rows;
  const season = seasons.find((s) => String(s.id) === params.t) ?? seasons[0];
  const leagues = new Map<string, typeof seasons>();
  for (const s of seasons) {
    const key = s.league_code ?? "lain";
    if (!leagues.has(key)) leagues.set(key, []);
    leagues.get(key)?.push(s);
  }
  const { rows } = await pool.query<Row>(
    `SELECT s.id AS series_id, s.start_at, ta.name AS a, tb.name AS b, st.name AS stage, s.week, s.round_label,
            count(c.game_id)::int AS games,
            count(c.game_id) FILTER (WHERE c.completeness = 'lengkap')::int AS complete,
            (array_agg(c.game_id ORDER BY c.game_no) FILTER (WHERE c.completeness <> 'lengkap'))[1]::text AS first_open,
            (array_agg(c.game_id ORDER BY c.game_no))[1]::text AS first_game,
            json_agg(json_build_object('id', c.game_id::text, 'no', c.game_no,
                                       'done', c.completeness = 'lengkap', 'winner', tw.name)
                     ORDER BY c.game_no) AS game_list
     FROM series s
     JOIN team ta ON ta.id = s.team_a_id JOIN team tb ON tb.id = s.team_b_id
     LEFT JOIN tournament_stage st ON st.id = s.stage_id
     JOIN game g ON g.series_id = s.id AND g.status = 'finished'
     JOIN v_game_completeness c ON c.game_id = g.id
     LEFT JOIN team tw ON tw.id = g.winner_team_id
     WHERE s.tournament_id = $1
     GROUP BY s.id, ta.name, tb.name, st.name, st.stage_order
     ORDER BY st.stage_order NULLS LAST, s.week NULLS LAST, s.start_at`,
    [season?.id ?? 0],
  );
  const q = (all: boolean) => `/admin/matches?t=${season?.id ?? ""}${all ? "&all=1" : ""}`;
  const all = rows;
  const shown = showAll ? all : all.filter((r) => r.complete < r.games);
  const done = all.filter((r) => r.complete === r.games).length;

  const groups = new Map<string, Row[]>();
  for (const r of shown) {
    const key = r.week ? `${r.stage ?? "Regular Season"} · Week ${r.week}` : (r.stage ?? "Lainnya");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)?.push(r);
  }

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <p className="text-xs font-bold uppercase text-muted">
          {season?.league_code ? (LEAGUES[season.league_code as League] ?? season.league_code) : "Liga"}
        </p>
        <h1 className="text-lg font-extrabold">{season?.name ?? "Isi data match"}</h1>
        <p className="text-xs text-muted">
          {done} dari {all.length} match di season ini sudah lengkap. Buka satu match untuk mengisi patch,
          battlefield, sisi biru, ban, dan war participation tiap game-nya.{" "}
          <Link href={q(!showAll)} className="underline">
            {showAll ? "Sembunyikan yang sudah lengkap" : "Tampilkan semua match"}
          </Link>
        </p>
      </div>

      {seasons.length > 1 && (
        <nav className="space-y-1 text-xs" aria-label="Liga dan season">
          {[...leagues].map(([code, items]) => (
            <div key={code} className="flex flex-wrap items-center gap-2">
              <span className="w-16 font-bold uppercase text-muted">{LEAGUES[code as League] ?? code}</span>
              {items.map((s) => (
                <Link
                  key={s.id}
                  href={`/admin/matches?t=${s.id}`}
                  className={`rounded-sm px-2 py-1 font-bold ${s.id === season?.id ? "bg-accent text-white" : "bg-card shadow-sm"}`}
                >
                  {s.name}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      )}

      <MasterForms addPatch={addPatchAction} addBattlefield={addBattlefieldAction} />

      {[...groups].map(([label, items]) => (
        <section key={label} className="overflow-hidden rounded-sm bg-card shadow-sm">
          <h2 className="border-b border-line bg-card-alt px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted">
            {label}
          </h2>
          <ul>
            {items.map((r) => (
              <li
                key={r.series_id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-b-0"
              >
                <span className="w-40 shrink-0 text-xs text-muted">
                  {r.start_at
                    ? `${wibDateLabel(r.start_at).replace(/^\w+, /, "")}, ${wibTime(r.start_at)}`
                    : "TBD"}
                </span>
                <Link
                  href={`/admin/game/${r.first_open ?? r.first_game}`}
                  className="flex-1 font-semibold hover:text-accent"
                >
                  {r.a} vs {r.b}
                  {!r.week && r.round_label ? <span className="text-muted"> · {r.round_label}</span> : null}
                </Link>
                <span className="flex flex-wrap gap-1">
                  {r.game_list.map((g) => (
                    <Link
                      key={g.id}
                      href={`/admin/game/${g.id}`}
                      title={`Game ${g.no}${g.winner ? `, ${g.winner} menang` : ""}${g.done ? ", lengkap" : ", belum lengkap"}`}
                      className={`rounded-sm px-2 py-0.5 text-[11px] font-bold ${
                        g.done
                          ? "bg-green-600 text-white"
                          : "bg-card-alt text-accent hover:bg-accent hover:text-white"
                      }`}
                    >
                      Game {g.no}
                      {g.done ? " ✓" : ""}
                    </Link>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {shown.length === 0 && <p className="text-muted">Semua match sudah lengkap.</p>}
    </div>
  );
}
