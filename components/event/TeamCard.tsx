"use client";

import Link from "next/link";
import { useState } from "react";
import { TeamLogo } from "@/components/TeamLogo";

type Starter = { player: string; games: number; hero: string | null; hero_icon: string | null };

/** Kartu tim peserta. Mouse di atas kartu menampilkan starting 5. */
export function TeamCard({
  href,
  name,
  logo,
  footer,
  starters,
}: {
  href: string;
  name: string;
  logo: string | null;
  footer: string;
  starters: Starter[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-label={name}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      className="relative rounded bg-card text-center shadow-sm"
    >
      <Link href={href} className="block hover:text-accent">
        <p className="rounded-t bg-card-alt py-2 text-[13px] font-bold">{name}</p>
        <div className="flex h-32 items-center justify-center p-3">
          <TeamLogo src={logo} name={name} size={96} />
        </div>
      </Link>
      <p className="border-t border-line py-2 text-[12px] text-accent">{footer}</p>
      {open && (
        <div
          role="tooltip"
          className="absolute left-1/2 top-10 z-20 w-56 -translate-x-1/2 rounded border border-line bg-card p-3 text-left text-[12px] shadow-lg"
        >
          <p className="mb-2 text-[11px] font-bold uppercase text-muted">Starting 5</p>
          {starters.length === 0 ? (
            <p className="text-muted">Belum ada data game.</p>
          ) : (
            <ul className="space-y-1.5">
              {starters.map((s) => (
                <li key={s.player} className="flex items-center gap-2">
                  {s.hero_icon ? (
                    // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri.
                    <img src={s.hero_icon} alt="" width={24} height={24} className="rounded" />
                  ) : (
                    <span className="h-6 w-6 rounded bg-stat" />
                  )}
                  <span className="flex-1 font-semibold">{s.player}</span>
                  <span
                    className="text-[11px] text-muted"
                    title={s.hero ? `Paling sering: ${s.hero}` : undefined}
                  >
                    {s.games} game
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[10px] text-muted">
            Pemain dengan game terbanyak musim ini, ikon = hero favorit.
          </p>
        </div>
      )}
    </section>
  );
}
