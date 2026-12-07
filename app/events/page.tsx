import type { Metadata } from "next";
import Link from "next/link";
import { listEvents } from "@/lib/db/event";

export const metadata: Metadata = { title: "Liga" };
export const dynamic = "force-dynamic";

const fmt = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }).format(d) : "?";

/** Daftar liga dan season-nya. */
export default async function EventsPage() {
  const events = await listEvents();
  const leagues = new Map<string, typeof events>();
  for (const e of events) {
    if (!leagues.has(e.league)) leagues.set(e.league, []);
    leagues.get(e.league)?.push(e);
  }
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-extrabold">Liga</h1>
      {[...leagues].map(([league, items]) => (
        <section key={league} className="overflow-hidden rounded bg-card shadow-sm">
          <h2 className="border-b border-line bg-card-alt px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted">
            {league}
          </h2>
          <ul>
            {items.map((e) => (
              <li key={e.id} className="border-b border-line last:border-b-0">
                <Link
                  href={`/event/${e.id}/${e.slug}`}
                  className="flex items-center gap-3 px-3 py-3 hover:bg-card-alt"
                >
                  <span className="flex-1 font-bold">{e.name}</span>
                  <span className="text-xs text-muted">
                    {fmt(e.start)} – {fmt(e.end)}
                  </span>
                  <span className="w-28 text-right text-xs text-muted">
                    {e.finished}/{e.series} match selesai
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {events.length === 0 && <p className="text-muted">Belum ada liga.</p>}
    </div>
  );
}
