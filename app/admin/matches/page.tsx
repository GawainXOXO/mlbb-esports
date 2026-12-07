import type { Metadata } from "next";
import Link from "next/link";
import { MasterForms } from "@/components/admin/MasterForms";
import { adminApi, requireAdmin } from "@/lib/admin";
import { LEAGUES, type League } from "@/lib/sources/rone/client";
import { wibDateLabel, wibTime } from "@/lib/time";
import { addBattlefieldAction, addPatchAction } from "../game/actions";

export const metadata: Metadata = { title: "Admin: match", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = {
  series_id: string;
  start_at: string | null;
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
  const admin = await requireAdmin();
  const params = await searchParams;
  const showAll = params.all === "1";
  // Hanya season yang boleh diakses admin ini (dari API). Bawaan: season terbaru.
  const { seasons, season, rows } = await adminApi<{
    seasons: { id: number; name: string; league_code: string | null }[];
    season: { id: number; name: string; league_code: string | null } | null;
    rows: Row[];
  }>(`/admin/matches${params.t ? `?t=${encodeURIComponent(params.t)}` : ""}`);
  const leagues = new Map<string, typeof seasons>();
  for (const s of seasons) {
    const key = s.league_code ?? "lain";
    if (!leagues.has(key)) leagues.set(key, []);
    leagues.get(key)?.push(s);
  }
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

      {admin.role === "superadmin" && (
        <MasterForms addPatch={addPatchAction} addBattlefield={addBattlefieldAction} />
      )}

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
                    ? `${wibDateLabel(new Date(r.start_at)).replace(/^\w+, /, "")}, ${wibTime(new Date(r.start_at))}`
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
