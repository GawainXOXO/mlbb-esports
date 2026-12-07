"use client";

import Link from "next/link";
import { useState } from "react";
import { teamHref } from "@/lib/links";
import { type StandingSeries, type StandingTeam, standingsUpTo } from "@/lib/rules/standings";

type Props = {
  teams: StandingTeam[];
  series: StandingSeries[];
  weeks: number[];
  /** Jumlah tim teratas yang lolos playoff, diberi garis hijau. */
  qualifiers: number;
};

/** Klasemen kumulatif: Week N = hasil Week 1 sampai Week N. Bawaan: week terakhir yang sudah dimainkan. */
export function WeeklyStandings({ teams, series, weeks, qualifiers }: Props) {
  const [week, setWeek] = useState(weeks[weeks.length - 1] ?? 1);
  const rows = standingsUpTo(teams, series, week);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1" role="tablist" aria-label="Pilih week">
        <span className="mr-1 text-[11px] text-muted">Sampai</span>
        {weeks.map((w) => (
          <button
            key={w}
            type="button"
            role="tab"
            aria-selected={w === week}
            onClick={() => setWeek(w)}
            className={`rounded px-3 py-1.5 text-[12px] font-bold ${
              w === week ? "bg-tab-active text-ink" : "bg-tab text-ink/80 hover:bg-tab-active/70"
            }`}
          >
            Week {w}
          </button>
        ))}
      </div>
      <p className="mb-2 text-[11px] text-muted">
        Klasemen gabungan Week 1{week > 1 ? ` sampai Week ${week}` : ""}. Urutan: menang seri, selisih game,
        game menang.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-card-alt text-[11px] uppercase text-muted">
              <th className="w-10 py-2 text-center">#</th>
              <th className="py-2 text-left">Tim</th>
              <th className="w-14 py-2 text-center" title="Seri dimainkan">
                Main
              </th>
              <th className="w-12 py-2 text-center">M</th>
              <th className="w-12 py-2 text-center">K</th>
              <th className="w-20 py-2 text-center" title="Game menang / kalah">
                Game
              </th>
              <th className="w-14 py-2 text-center" title="Selisih game">
                Δ
              </th>
              <th className="w-14 py-2 text-center" title="Perubahan peringkat dari week sebelumnya">
                ±
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team.id} className="border-t border-line">
                <td
                  className={`border-l-4 py-2 text-center font-bold ${
                    r.rank <= qualifiers ? "border-pos" : "border-neg"
                  }`}
                >
                  {r.rank}
                </td>
                <td className="py-2">
                  <span className="flex items-center gap-2 font-semibold">
                    {r.team.logo ? (
                      // biome-ignore lint/performance/noImgElement: logo kecil dari rute /img sendiri.
                      <img src={r.team.logo} alt="" width={26} height={26} className="object-contain" />
                    ) : (
                      <span className="w-[26px]" />
                    )}
                    {r.team.slug ? (
                      <Link
                        href={teamHref({ id: r.team.id, slug: r.team.slug })}
                        className="hover:text-accent"
                      >
                        {r.team.name}
                      </Link>
                    ) : (
                      r.team.name
                    )}
                  </span>
                </td>
                <td className="text-center tabular-nums text-muted">{r.played}</td>
                <td className="text-center font-bold tabular-nums">{r.wins}</td>
                <td className="text-center font-bold tabular-nums">{r.losses}</td>
                <td className="text-center tabular-nums">
                  {r.gameWins} / {r.gameLosses}
                </td>
                <td
                  className={`text-center font-bold tabular-nums ${
                    r.gameDiff > 0 ? "text-pos" : r.gameDiff < 0 ? "text-neg" : "text-muted"
                  }`}
                >
                  {r.gameDiff > 0 ? `+${r.gameDiff}` : r.gameDiff}
                </td>
                <td
                  className={`text-center text-[12px] font-bold ${
                    r.movement == null || r.movement === 0
                      ? "text-muted"
                      : r.movement > 0
                        ? "text-pos"
                        : "text-neg"
                  }`}
                >
                  {r.movement == null || r.movement === 0
                    ? "–"
                    : r.movement > 0
                      ? `▲${r.movement}`
                      : `▼${-r.movement}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {qualifiers > 0 && (
        <p className="mt-2 text-[11px] text-muted">
          <span className="mr-1 inline-block h-2 w-2 bg-pos align-middle" /> zona lolos playoff ({qualifiers}{" "}
          besar)
        </p>
      )}
    </div>
  );
}
