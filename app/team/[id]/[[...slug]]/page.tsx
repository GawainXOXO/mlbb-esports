import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeriesList } from "@/components/SeriesList";
import { pct, StatBox } from "@/components/StatBox";
import { TeamLogo } from "@/components/TeamLogo";
import { getTeam, teamHeroes, teamRoster } from "@/lib/db/entities";
import { listTeamResults } from "@/lib/db/matches";
import { playerHref, teamHref } from "@/lib/links";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string; slug?: string[] }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const team = await getTeam((await params).id);
  if (!team) return { title: "Tim tidak ditemukan" };
  return {
    title: team.name,
    description: `${team.name}: roster, hasil terbaru, dan hero favorit.`,
    alternates: { canonical: teamHref(team) },
  };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">{title}</h2>
      {children}
    </section>
  );
}

export default async function TeamPage({ params }: { params: Params }) {
  const team = await getTeam((await params).id);
  if (!team) notFound();
  const [roster, heroes, results] = await Promise.all([
    teamRoster(team.id),
    teamHeroes(team.id),
    listTeamResults(team.id, 10),
  ]);
  const starters = roster.filter((p) => p.starter);
  const others = roster.filter((p) => !p.starter);
  const games = team.games_won + team.games_lost;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center gap-5 rounded bg-card p-4 shadow-sm">
        <TeamLogo src={team.logo} name={team.name} size={96} />
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-muted">{team.region ?? "Indonesia"}</p>
          <h1 className="text-2xl font-extrabold">{team.name}</h1>
          {team.full_name && <p className="text-[13px] text-muted">{team.full_name}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <StatBox label="Seri M-K" value={`${team.series_won}-${team.series_lost}`} />
          <StatBox label="Game M-K" value={`${team.games_won}-${team.games_lost}`} />
          <StatBox label="Win rate game" value={pct(team.games_won, games)} />
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-5">
          <Section title="Roster">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
              {starters.map((p) => (
                <Link
                  key={p.id}
                  href={playerHref(p)}
                  className="rounded bg-card p-3 text-center shadow-sm hover:bg-card-alt"
                >
                  {p.hero_icon ? (
                    // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri.
                    <img src={p.hero_icon} alt="" width={48} height={48} className="mx-auto rounded" />
                  ) : (
                    <span className="mx-auto block h-12 w-12 rounded bg-stat" />
                  )}
                  <p className="mt-2 font-bold">{p.nickname}</p>
                  <p className="text-[11px] text-muted">
                    {p.games} game · {pct(p.wins, p.games)}
                  </p>
                </Link>
              ))}
            </div>
            {others.length > 0 && (
              <p className="mt-2 text-[12px] text-muted">
                Pernah main juga:{" "}
                {others.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && ", "}
                    <Link href={playerHref(p)} className="text-ink hover:text-accent">
                      {p.nickname}
                    </Link>{" "}
                    ({p.games} game)
                  </span>
                ))}
              </p>
            )}
            <p className="mt-1 text-[11px] text-muted">
              Starting 5 = pemain dengan game terbanyak di turnamen terbaru tim, ikon = hero favorit.
            </p>
          </Section>

          <Section title="Hasil terbaru">
            <SeriesList series={results} empty="Belum ada hasil." />
          </Section>
        </div>

        <aside>
          <Section title="Hero paling sering dipakai">
            <ul className="overflow-hidden rounded bg-card shadow-sm">
              {heroes.map((h) => (
                <li
                  key={h.id}
                  className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-b-0"
                >
                  {h.icon ? (
                    // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri.
                    <img src={h.icon} alt="" width={28} height={28} className="rounded" />
                  ) : (
                    <span className="h-7 w-7 rounded bg-stat" />
                  )}
                  <span className="flex-1 font-semibold">{h.name}</span>
                  <span className="text-[12px] tabular-nums text-muted">{h.games} game</span>
                  <span className="w-11 text-right text-[12px] font-bold tabular-nums">
                    {pct(h.wins, h.games)}
                  </span>
                </li>
              ))}
              {heroes.length === 0 && <li className="px-3 py-3 text-muted">Belum ada data game.</li>}
            </ul>
          </Section>
        </aside>
      </div>
    </div>
  );
}
