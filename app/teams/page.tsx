import type { Metadata } from "next";
import Link from "next/link";
import { TeamLogo } from "@/components/TeamLogo";
import { listTeams } from "@/lib/db/entities";
import { teamHref } from "@/lib/links";

export const metadata: Metadata = { title: "Tim" };
export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const teams = await listTeams();
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-extrabold">Tim</h1>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
        {teams.map((t) => (
          <Link
            key={t.id}
            href={teamHref(t)}
            className="rounded bg-card text-center shadow-sm hover:bg-card-alt"
          >
            <div className="flex h-28 items-center justify-center p-3">
              <TeamLogo src={t.logo} name={t.name} size={80} />
            </div>
            <p className="border-t border-line py-2 font-bold">{t.name}</p>
            <p className="pb-2 text-[11px] text-muted">
              Seri {t.series_won}-{t.series_lost}
            </p>
          </Link>
        ))}
      </div>
      {teams.length === 0 && <p className="text-muted">Belum ada tim.</p>}
    </div>
  );
}
