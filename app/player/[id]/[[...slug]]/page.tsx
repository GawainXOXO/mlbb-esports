import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { kda, pct, StatBox } from "@/components/StatBox";
import { TeamLogo } from "@/components/TeamLogo";
import { getPlayer, playerGames, playerHeroes } from "@/lib/db/entities";
import { matchHref, playerHref, teamHref } from "@/lib/links";
import { compactNumber } from "@/lib/time";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string; slug?: string[] }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const player = await getPlayer((await params).id);
  if (!player) return { title: "Pemain tidak ditemukan" };
  return {
    title: player.nickname,
    description: `${player.nickname}${player.team ? ` (${player.team})` : ""}: statistik, hero pool, dan game terbaru.`,
    alternates: { canonical: playerHref(player) },
  };
}

const shortDate = (v: string | null) =>
  v
    ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(
        new Date(v),
      )
    : "?";

function Icon({ src, size = 28 }: { src: string | null; size?: number }) {
  if (!src) return <span className="shrink-0 rounded bg-stat" style={{ width: size, height: size }} />;
  // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri.
  return <img src={src} alt="" width={size} height={size} className="shrink-0 rounded" />;
}

export default async function PlayerPage({ params }: { params: Params }) {
  const player = await getPlayer((await params).id);
  if (!player) notFound();
  const [heroes, games] = await Promise.all([playerHeroes(player.id), playerGames(player.id, 20)]);
  const th = "px-2 py-2 text-[11px] font-semibold uppercase text-muted";

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-5 rounded bg-card p-4 shadow-sm">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold">{player.nickname}</h1>
          {player.real_name && <p className="text-[13px] text-muted">{player.real_name}</p>}
          {player.team_id && player.team_slug && player.team && (
            <Link
              href={teamHref({ id: player.team_id, slug: player.team_slug })}
              className="mt-2 inline-flex items-center gap-2 font-bold hover:text-accent"
            >
              <TeamLogo src={player.team_logo} name={player.team} size={28} />
              {player.team}
            </Link>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <StatBox label="Game" value={player.games} />
          <StatBox label="Win rate" value={pct(player.wins, player.games)} />
          <StatBox
            label="KDA"
            value={kda(player.kills, player.deaths, player.assists)}
            hint="(kill + assist) / death"
          />
          <StatBox label="Gold/game" value={compactNumber(player.avg_gold)} />
          <StatBox label="DMG/game" value={compactNumber(player.avg_damage)} />
          <StatBox label="Taken/game" value={compactNumber(player.avg_taken)} />
          <StatBox label="Turret/game" value={compactNumber(player.avg_tower)} />
          <StatBox label="WP rata-rata" value={player.avg_wp == null ? null : `${player.avg_wp}%`} />
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <section className="min-w-0">
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">20 game terakhir</h2>
          <div className="overflow-x-auto rounded bg-card shadow-sm">
            <table className="w-full min-w-[620px] border-collapse text-[12px]">
              <thead>
                <tr className="bg-card-alt text-left">
                  <th className={th}>Tanggal</th>
                  <th className={th}>Lawan</th>
                  <th className={th}>Hero</th>
                  <th className={`${th} text-center`}>K / D / A</th>
                  <th className={`${th} text-center`}>Hasil</th>
                  <th className={th}>Patch</th>
                </tr>
              </thead>
              <tbody>
                {games.map((g) => (
                  <tr key={`${g.series_id}-${g.game_no}`} className="border-t border-line hover:bg-card-alt">
                    <td className="px-2 py-1.5 text-muted">
                      <Link href={`${matchHref({ id: g.series_id, slug: g.series_slug })}?game=${g.game_no}`}>
                        {shortDate(g.start_at)} · G{g.game_no}
                      </Link>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="flex items-center gap-1.5">
                        <TeamLogo src={g.opponent_logo} name={g.opponent} size={18} />
                        {g.opponent}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="flex items-center gap-1.5">
                        <Icon src={g.hero_icon} size={24} />
                        {g.hero}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums">
                      {g.kills ?? "–"} / {g.deaths ?? "–"} / {g.assists ?? "–"}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      {g.won == null ? (
                        "–"
                      ) : (
                        <span className={`font-bold ${g.won ? "text-pos" : "text-neg"}`}>
                          {g.won ? "Menang" : "Kalah"}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-muted">{g.patch ?? "–"}</td>
                  </tr>
                ))}
                {games.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-2 py-3 text-muted">
                      Belum ada game.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">Hero pool</h2>
          <ul className="overflow-hidden rounded bg-card shadow-sm">
            {heroes.map((h) => (
              <li
                key={h.id}
                className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0"
              >
                <Icon src={h.icon} />
                <span className="flex-1">
                  <span className="block font-semibold">{h.name}</span>
                  <span className="text-[11px] text-muted">KDA {kda(h.kills, h.deaths, h.assists)}</span>
                </span>
                <span className="text-[12px] tabular-nums text-muted">{h.games} game</span>
                <span className="w-11 text-right text-[12px] font-bold tabular-nums">
                  {pct(h.wins, h.games)}
                </span>
              </li>
            ))}
            {heroes.length === 0 && <li className="px-3 py-3 text-muted">Belum ada data.</li>}
          </ul>
        </aside>
      </div>
    </div>
  );
}
