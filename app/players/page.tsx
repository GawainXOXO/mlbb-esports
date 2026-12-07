import type { Metadata } from "next";
import Link from "next/link";
import { kda, pct } from "@/components/StatBox";
import { TeamLogo } from "@/components/TeamLogo";
import { listPlayers } from "@/lib/db/entities";
import { playerHref } from "@/lib/links";

export const metadata: Metadata = { title: "Pemain" };
export const dynamic = "force-dynamic";

export default async function PlayersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q?.trim().slice(0, 40) ?? "";
  const players = await listPlayers(q || null);
  const th = "px-2 py-2 text-[11px] font-semibold uppercase text-muted";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-extrabold">Pemain</h1>
        <form className="flex gap-2">
          <input
            name="q"
            defaultValue={q}
            placeholder="Cari nama pemain"
            aria-label="Cari nama pemain"
            className="rounded border border-line bg-card px-3 py-1.5 text-[13px]"
          />
          <button
            type="submit"
            className="rounded bg-accent px-3 py-1.5 text-[12px] font-bold uppercase text-white"
          >
            Cari
          </button>
        </form>
      </div>
      <div className="overflow-x-auto rounded bg-card shadow-sm">
        <table className="w-full min-w-[520px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-card-alt text-left">
              <th className={th}>Pemain</th>
              <th className={th}>Tim</th>
              <th className={`${th} text-center`}>Game</th>
              <th className={`${th} text-center`}>Win rate</th>
              <th className={`${th} text-center`}>KDA</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id} className="border-t border-line hover:bg-card-alt">
                <td className="px-2 py-1.5 font-bold">
                  <Link href={playerHref(p)} className="hover:text-accent">
                    {p.nickname}
                  </Link>
                </td>
                <td className="px-2 py-1.5">
                  {p.team && (
                    <span className="flex items-center gap-1.5">
                      <TeamLogo src={p.team_logo} name={p.team} size={18} />
                      {p.team}
                    </span>
                  )}
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums">{p.games}</td>
                <td className="px-2 py-1.5 text-center tabular-nums">{pct(p.wins, p.games)}</td>
                <td className="px-2 py-1.5 text-center tabular-nums">{kda(p.kills, p.deaths, p.assists)}</td>
              </tr>
            ))}
            {players.length === 0 && (
              <tr>
                <td colSpan={5} className="px-2 py-3 text-muted">
                  Tidak ada pemain yang cocok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
