import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bracket, type BracketCard } from "@/components/event/Bracket";
import { TeamCard } from "@/components/event/TeamCard";
import { WeeklyStandings } from "@/components/event/WeeklyStandings";
import { TeamLogo } from "@/components/TeamLogo";
import {
  type EventPatch,
  type EventSeries,
  eventPatches,
  eventSeries,
  eventStarters,
  getEvent,
  type StarterPlayer,
} from "@/lib/db/event";
import { matchHref, teamHref } from "@/lib/links";
import { layoutBracket } from "@/lib/rules/bracket";
import { playedWeeks, type StandingSeries, type StandingTeam } from "@/lib/rules/standings";
import { wibDateLabel, wibTime } from "@/lib/time";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string; slug?: string[] }>;

const REGION: Record<string, string> = {
  "MPL ID": "Indonesia",
  "MPL PH": "Filipina",
  "MPL MY": "Malaysia",
  "MPL KH": "Kamboja",
};

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const event = await getEvent((await params).id);
  if (!event) return { title: "Liga tidak ditemukan" };
  return {
    title: event.name,
    description: `${event.name}: bracket playoff, klasemen mingguan, hasil, dan tim peserta.`,
    alternates: { canonical: `/event/${event.id}/${event.slug}` },
  };
}

const shortDate = (d: Date | null) =>
  d
    ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(d)
    : "?";

function record(series: EventSeries[], teamId: number) {
  let w = 0;
  let l = 0;
  for (const s of series) {
    if (s.winner == null || (s.team_a !== teamId && s.team_b !== teamId)) continue;
    if (s.winner === teamId) w++;
    else l++;
  }
  return `${w}-${l}`;
}

function TeamsGrid({
  title,
  teams,
  series,
  stageLabel,
  starters,
}: {
  title: string;
  teams: StandingTeam[];
  series: EventSeries[];
  stageLabel: string;
  starters: StarterPlayer[];
}) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">{title}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {teams.map((t) => (
          <TeamCard
            key={t.id}
            href={teamHref({ id: t.id, slug: t.slug ?? "" })}
            name={t.name}
            logo={t.logo}
            footer={`${stageLabel} (${record(series, t.id)})`}
            starters={starters.filter((s) => s.team_id === t.id)}
          />
        ))}
      </div>
    </section>
  );
}

/** Patch yang dipakai di tahap ini, per rentang week (FR-09). */
function PatchLine({ items }: { items: EventPatch[] }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="font-bold uppercase text-muted">Patch</span>
      {items.length === 0 ? (
        <span className="text-muted">belum diisi admin</span>
      ) : (
        items.map((p) => (
          <span key={`${p.week_from}-${p.patch}`} className="rounded bg-stat px-2 py-0.5">
            {p.week_from == null
              ? ""
              : `Week ${p.week_from}${p.week_to !== p.week_from ? `–${p.week_to}` : ""}: `}
            <b>{p.patch}</b>
          </span>
        ))
      )}
    </p>
  );
}

/** Semua seri musim reguler, dilipat per week. */
function WeeklyMatches({ series }: { series: EventSeries[] }) {
  const weeks = new Map<number, EventSeries[]>();
  for (const s of series) {
    const w = s.week as number;
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w)?.push(s);
  }
  return (
    <section>
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">Semua match</h2>
      <div className="overflow-hidden rounded bg-card shadow-sm">
        {[...weeks].map(([week, list]) => (
          <details key={week} className="border-b border-line last:border-b-0">
            <summary className="cursor-pointer px-3 py-2 text-[12px] font-bold hover:bg-card-alt">
              Week {week} <span className="font-normal text-muted">({list.length} match)</span>
            </summary>
            <ul className="pb-1">
              {list.map((s) => (
                <li key={s.id}>
                  <Link
                    href={matchHref(s)}
                    className="flex items-center gap-2 px-3 py-1.5 text-[12px] hover:bg-card-alt"
                  >
                    <span className="w-24 text-muted">{s.start_at ? shortDate(s.start_at) : "?"}</span>
                    <span
                      className={`flex flex-1 items-center justify-end gap-1.5 ${s.winner === s.team_a ? "font-bold" : ""}`}
                    >
                      {s.a_name}
                      <TeamLogo src={s.a_logo} name={s.a_name} size={18} />
                    </span>
                    <span className="w-12 text-center tabular-nums">
                      {s.status === "finished" ? `${s.score_a} : ${s.score_b}` : "vs"}
                    </span>
                    <span
                      className={`flex flex-1 items-center gap-1.5 ${s.winner === s.team_b ? "font-bold" : ""}`}
                    >
                      <TeamLogo src={s.b_logo} name={s.b_name} size={18} />
                      {s.b_name}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </section>
  );
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<{ tab?: string }>;
}) {
  const event = await getEvent((await params).id);
  if (!event) notFound();
  const [all, starters, patches] = await Promise.all([
    eventSeries(event.id),
    eventStarters(event.id),
    eventPatches(event.id),
  ]);
  const patchesFor = (stage: string) => patches.filter((p) => p.stage === stage);
  const playoffs = all.filter((s) => s.stage === "Playoffs");
  const regular = all.filter((s) => s.stage !== "Playoffs" && s.week != null);
  const requested = (await searchParams).tab;
  const tab =
    requested === "standings" || requested === "playoffs"
      ? requested
      : playoffs.length
        ? "playoffs"
        : "standings";

  const teamMap = new Map<number, StandingTeam>();
  for (const s of all) {
    teamMap.set(s.team_a, { id: s.team_a, name: s.a_name, logo: s.a_logo, slug: s.a_slug });
    teamMap.set(s.team_b, { id: s.team_b, name: s.b_name, logo: s.b_logo, slug: s.b_slug });
  }
  const byName = (a: StandingTeam, b: StandingTeam) => a.name.localeCompare(b.name);
  const regularTeams = [...new Set(regular.flatMap((s) => [s.team_a, s.team_b]))]
    .map((id) => teamMap.get(id) as StandingTeam)
    .sort(byName);
  const playoffTeams = [...new Set(playoffs.flatMap((s) => [s.team_a, s.team_b]))]
    .map((id) => teamMap.get(id) as StandingTeam)
    .sort(byName);

  const standingSeries: StandingSeries[] = regular.map((s) => ({
    week: s.week as number,
    teamA: s.team_a,
    teamB: s.team_b,
    scoreA: s.score_a,
    scoreB: s.score_b,
    winner: s.status === "finished" ? s.winner : null,
  }));
  const weeks = playedWeeks(standingSeries);

  const layout = layoutBracket(
    playoffs.map((s) => ({
      ...s,
      round: s.round ?? "Playoffs",
      startAt: s.start_at ? s.start_at.toISOString() : null,
      teamA: s.team_a,
      teamB: s.team_b,
    })),
  );
  const cards: BracketCard[] = layout.nodes.map(({ series: s, x, y }) => ({
    id: s.id,
    href: `/match/${s.id}/${s.slug}`,
    x,
    y,
    round: s.round,
    when: s.start_at ? `${shortDate(s.start_at)}, ${wibTime(s.start_at)} WIB` : null,
    bestOf: s.best_of,
    teams: [
      { id: s.team_a, name: s.a_name, logo: s.a_logo, score: s.score_a, won: s.winner === s.team_a },
      { id: s.team_b, name: s.b_name, logo: s.b_logo, score: s.score_b, won: s.winner === s.team_b },
    ],
    games: s.games,
  }));

  const latest = all
    .filter((s) => s.status === "finished")
    .sort((a, b) => (b.start_at?.getTime() ?? 0) - (a.start_at?.getTime() ?? 0))
    .slice(0, 5);
  const range = (list: EventSeries[]) =>
    list.length ? `${shortDate(list[0].start_at)} – ${shortDate(list[list.length - 1].start_at)}` : "";

  const stageTab = (key: "playoffs" | "standings", label: string, sub: string) => (
    <Link
      href={`/event/${event.id}/${event.slug}?tab=${key}`}
      scroll={false}
      className={`border-b-2 px-4 py-3 ${tab === key ? "border-accent" : "border-transparent hover:border-tab-active"}`}
    >
      <span className="block text-[11px] text-muted">{sub}</span>
      <span className={`font-bold ${tab === key ? "" : "text-accent"}`}>{label}</span>
    </Link>
  );

  return (
    <div className="space-y-5">
      <header className="flex gap-4 rounded bg-card p-4 shadow-sm">
        <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded bg-card-alt text-2xl font-extrabold text-accent sm:flex">
          {event.league.split(" ")[0]}
        </div>
        <div className="min-w-0">
          <p className="text-[12px] text-accent">{event.league}</p>
          <h1 className="text-2xl font-extrabold">{event.name}</h1>
          <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-[12px]">
            <div>
              <dt className="text-[11px] uppercase text-muted">Tanggal</dt>
              <dd>
                {shortDate(event.start)} – {event.end ? wibDateLabel(event.end).replace(/^\w+, /, "") : "?"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase text-muted">Region</dt>
              <dd>{REGION[event.league] ?? "–"}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase text-muted">Match</dt>
              <dd>
                {event.finished} / {event.series} selesai
              </dd>
            </div>
          </dl>
        </div>
      </header>

      <nav className="flex gap-1 overflow-x-auto rounded bg-card shadow-sm" aria-label="Tahap">
        {playoffs.length > 0 && stageTab("playoffs", "Playoffs", range(playoffs))}
        {regular.length > 0 &&
          stageTab(
            "standings",
            "Weekly Standings",
            weeks.length ? `Week ${weeks[0]}–${weeks[weeks.length - 1]}` : "",
          )}
      </nav>

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0 space-y-6">
          {tab === "playoffs" ? (
            <>
              <PatchLine items={patchesFor("Playoffs")} />
              <section>
                <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">Bracket</h2>
                {cards.length ? (
                  <Bracket
                    cards={cards}
                    edges={layout.edges}
                    columns={layout.columns}
                    width={layout.width}
                    height={layout.height}
                  />
                ) : (
                  <p className="text-muted">Belum ada match playoff.</p>
                )}
              </section>
              <TeamsGrid
                title="Tim peserta playoff"
                teams={playoffTeams}
                series={playoffs}
                stageLabel="Playoffs"
                starters={starters}
              />
            </>
          ) : (
            <>
              <section>
                <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">
                  Weekly Standings
                </h2>
                <div className="rounded bg-card p-3 shadow-sm">
                  <WeeklyStandings
                    teams={regularTeams}
                    series={standingSeries}
                    weeks={weeks}
                    qualifiers={playoffTeams.length}
                  />
                </div>
              </section>
              <PatchLine items={patchesFor("Regular Season")} />
              <WeeklyMatches series={regular} />
              <TeamsGrid
                title="Tim peserta"
                teams={regularTeams}
                series={regular}
                stageLabel="Musim reguler"
                starters={starters}
              />
            </>
          )}
        </div>

        <aside>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">Hasil terbaru</h2>
          <ul className="overflow-hidden rounded bg-card shadow-sm">
            {latest.map((s) => (
              <li key={s.id} className="border-b border-line last:border-b-0">
                <Link
                  href={`/match/${s.id}/${s.slug}`}
                  className="block px-3 py-2 text-[12px] hover:bg-card-alt"
                >
                  <span className="block text-[11px] text-muted">
                    {s.stage ?? ""}
                    {s.round ? ` – ${s.round}` : s.week ? ` – Week ${s.week}` : ""}
                  </span>
                  {[
                    [s.team_a, s.a_name, s.a_logo, s.score_a],
                    [s.team_b, s.b_name, s.b_logo, s.score_b],
                  ].map(([id, name, logo, score]) => (
                    <span
                      key={id as number}
                      className={`flex items-center gap-2 ${s.winner === id ? "font-bold" : "text-muted"}`}
                    >
                      <TeamLogo src={logo as string | null} name={name as string} size={16} />
                      <span className="flex-1">{name as string}</span>
                      <span className="tabular-nums">{score as number}</span>
                    </span>
                  ))}
                </Link>
              </li>
            ))}
            {latest.length === 0 && <li className="px-3 py-3 text-muted">Belum ada hasil.</li>}
          </ul>
        </aside>
      </div>
    </div>
  );
}
