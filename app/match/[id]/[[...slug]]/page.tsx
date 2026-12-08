import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameTabs } from "@/components/match/GameTabs";
import { TeamLogo } from "@/components/TeamLogo";
import { getGames, getSeries, type SeriesRow } from "@/lib/db/matches";
import { eventHref, matchHref, teamHref } from "@/lib/links";
import { siteUrl } from "@/lib/site";
import { wibDateLabel, wibTime } from "@/lib/time";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string; slug?: string[] }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const series = await getSeries((await params).id);
  if (!series) return { title: "Match tidak ditemukan" };
  return {
    title: `${series.team_a} vs ${series.team_b}`,
    description: `${series.team_a} vs ${series.team_b}, ${series.tournament}: draft, build, dan statistik per game.`,
    alternates: { canonical: `/match/${series.id}/${series.slug}` },
  };
}

/** Data terstruktur schema.org SportsEvent (NFR-06). */
function matchJsonLd(series: SeriesRow): string {
  const base = siteUrl();
  const team = (name: string, slug: string, id: number) => ({
    "@type": "SportsTeam",
    name,
    url: `${base}${teamHref({ id, slug })}`,
  });
  const data = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: `${series.team_a} vs ${series.team_b}`,
    sport: "Mobile Legends: Bang Bang",
    url: `${base}${matchHref(series)}`,
    ...(series.start_at ? { startDate: new Date(series.start_at).toISOString() } : {}),
    eventStatus:
      series.status === "cancelled"
        ? "https://schema.org/EventCancelled"
        : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    location: { "@type": "VirtualLocation", url: `${base}${matchHref(series)}` },
    superEvent: { "@type": "SportsEvent", name: series.tournament },
    competitor: [
      team(series.team_a, series.team_a_slug, series.team_a_id),
      team(series.team_b, series.team_b_slug, series.team_b_id),
    ],
  };
  // "<" di-escape supaya isi teks tidak bisa menutup tag <script>.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ game?: string }>;
}) {
  const series = await getSeries((await params).id);
  if (!series) notFound();
  const games = await getGames(series);
  const requested = Number((await searchParams).game);
  const initialGame = games.some((g) => g.game_no === requested) ? requested : 0;
  const decided = series.status === "finished";

  return (
    <div>
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD dari data sendiri, "<" sudah di-escape
        dangerouslySetInnerHTML={{ __html: matchJsonLd(series) }}
      />
      <header className="mb-4 rounded-sm bg-card px-4 py-4 shadow-sm">
        <p className="text-center text-xs text-muted">
          <Link
            href={eventHref({ id: series.tournament_id, slug: series.tournament_slug })}
            className="hover:text-accent"
          >
            {series.tournament}
          </Link>
          {series.stage ? ` · ${series.stage}` : ""}
          {series.round_label ? ` · ${series.round_label}` : ""}
        </p>
        <p className="text-center text-xs text-muted">
          {series.start_at
            ? `${wibDateLabel(series.start_at)}, ${wibTime(series.start_at)} WIB`
            : "Jadwal belum diketahui"}
        </p>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <p
            className={`text-right text-lg font-extrabold ${decided && series.winner_team_id !== series.team_a_id ? "opacity-60" : ""}`}
          >
            <Link
              href={teamHref({ id: series.team_a_id, slug: series.team_a_slug })}
              className="inline-flex items-center gap-2 hover:text-accent"
            >
              {series.team_a}
              <TeamLogo src={series.team_a_logo} name={series.team_a} size={44} />
            </Link>
          </p>
          <p className="text-center text-2xl font-extrabold tabular-nums">
            {decided || series.score_a + series.score_b > 0 ? `${series.score_a} : ${series.score_b}` : "vs"}
          </p>
          <p
            className={`text-lg font-extrabold ${decided && series.winner_team_id !== series.team_b_id ? "opacity-60" : ""}`}
          >
            <Link
              href={teamHref({ id: series.team_b_id, slug: series.team_b_slug })}
              className="inline-flex items-center gap-2 hover:text-accent"
            >
              <TeamLogo src={series.team_b_logo} name={series.team_b} size={44} />
              {series.team_b}
            </Link>
          </p>
        </div>
        <p className="mt-1 text-center text-xs font-bold uppercase text-muted">BO{series.best_of}</p>
      </header>

      {games.length === 0 ? (
        <p className="rounded-sm bg-card px-3 py-4 text-muted shadow-sm">
          {series.status === "scheduled"
            ? "Match belum dimulai."
            : "Menunggu data, biasanya masuk setelah game selesai."}
        </p>
      ) : (
        <GameTabs games={games} initialGame={initialGame} />
      )}
    </div>
  );
}
