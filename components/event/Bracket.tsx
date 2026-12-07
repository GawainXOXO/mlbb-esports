"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CARD_H, CARD_W } from "@/lib/rules/bracket";
import { formatDuration } from "@/lib/time";

export type BracketCard = {
  id: string;
  href: string;
  x: number;
  y: number;
  round: string;
  when: string | null;
  bestOf: number;
  teams: { id: number; name: string; logo: string | null; score: number; won: boolean }[];
  games: { no: number; winner: string | null; duration: number | null }[];
};

type Props = {
  cards: BracketCard[];
  edges: { from: string; to: string }[];
  columns: { title: string; x: number; y: number }[];
  width: number;
  height: number;
};

function Logo({ src, name }: { src: string | null; name: string }) {
  if (!src)
    return <span className="w-5 text-center text-[9px] font-bold text-muted">{name.slice(0, 2)}</span>;
  // biome-ignore lint/performance/noImgElement: logo kecil dari rute /img sendiri.
  return <img src={src} alt="" width={20} height={20} className="shrink-0 object-contain" />;
}

/**
 * Bracket playoff. Mouse di atas match menampilkan pratinjau, klik membuka detail match.
 * Bila bracket lebih besar dari tempatnya, area ini bisa di-drag ke samping dan ke bawah.
 */
export function Bracket({ cards, edges, columns, width, height }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const hovered = hover ? byId.get(hover) : undefined;

  const onPointerDown = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) > 5) {
      d.moved = true;
      setDragging(true);
      setHover(null);
    }
    if (d.moved) {
      el.scrollLeft = d.left - dx;
      el.scrollTop = d.top - dy;
    }
  };
  const endDrag = () => {
    // Klik setelah drag tidak membuka match.
    setTimeout(() => {
      drag.current = null;
      setDragging(false);
    }, 0);
  };

  return (
    <div className="relative">
      <div
        ref={box}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        onClickCapture={(e) => {
          if (drag.current?.moved) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`max-h-[640px] overflow-auto overscroll-contain select-none rounded bg-card-alt p-4 ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <div className="relative" style={{ width, height }}>
          <svg
            className="pointer-events-none absolute inset-0"
            width={width}
            height={height}
            aria-hidden="true"
          >
            {edges.map((e) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + CARD_W;
              const y1 = a.y + CARD_H / 2;
              const x2 = b.x;
              const y2 = b.y + CARD_H / 2;
              const mid = x1 + (x2 - x1) / 2;
              return (
                <path
                  key={`${e.from}-${e.to}`}
                  d={`M${x1},${y1} H${mid} V${y2} H${x2}`}
                  fill="none"
                  className="stroke-tab-active"
                  strokeWidth={1.5}
                />
              );
            })}
          </svg>
          {columns.map((c) => (
            <p
              key={`${c.title}-${c.x}-${c.y}`}
              className="absolute text-center text-[12px] font-bold"
              style={{ left: c.x, top: c.y, width: CARD_W }}
            >
              {c.title}
            </p>
          ))}
          {cards.map((c) => (
            <Link
              key={c.id}
              href={c.href}
              draggable={false}
              onMouseEnter={() => !dragging && setHover(c.id)}
              onMouseLeave={() => setHover((h) => (h === c.id ? null : h))}
              onFocus={() => setHover(c.id)}
              onBlur={() => setHover(null)}
              className="absolute block overflow-hidden rounded border border-line bg-card text-[12px] shadow-sm outline-none hover:border-tab-active focus-visible:ring-2 focus-visible:ring-accent"
              style={{ left: c.x, top: c.y, width: CARD_W, height: CARD_H }}
            >
              {c.teams.map((t) => (
                <span
                  key={t.id}
                  className={`flex h-1/2 items-center gap-2 pl-2 ${t.won ? "bg-pos/20 font-bold" : ""}`}
                >
                  <Logo src={t.logo} name={t.name} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span
                    className={`flex h-full w-9 items-center justify-center tabular-nums ${
                      t.won ? "bg-pos/40" : "bg-stat"
                    }`}
                  >
                    {t.score}
                  </span>
                </span>
              ))}
            </Link>
          ))}
          {cards.map((c) =>
            c.when ? (
              <span
                key={`when-${c.id}`}
                className="absolute text-[11px] text-muted"
                style={{ left: c.x + 2, top: c.y + CARD_H + 3 }}
              >
                {c.when}
              </span>
            ) : null,
          )}
          {hovered && (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 w-60 rounded border border-line bg-card p-3 text-[12px] shadow-lg"
              style={{
                left: Math.min(hovered.x + CARD_W + 10, width - 240),
                top: Math.max(0, hovered.y - 10),
              }}
            >
              <p className="font-bold">{hovered.round}</p>
              <p className="mb-2 text-[11px] text-muted">
                {hovered.when ?? "Jadwal belum diketahui"} · BO{hovered.bestOf}
              </p>
              {hovered.teams.map((t) => (
                <p key={t.id} className={`flex items-center gap-2 ${t.won ? "font-bold" : "text-muted"}`}>
                  <Logo src={t.logo} name={t.name} />
                  <span className="flex-1">{t.name}</span>
                  <span className="tabular-nums">{t.score}</span>
                </p>
              ))}
              {hovered.games.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-t border-line pt-2">
                  {hovered.games.map((g) => (
                    <li key={g.no} className="flex justify-between">
                      <span>
                        Game {g.no}: <b>{g.winner ?? "–"}</b>
                      </span>
                      <span className="tabular-nums text-muted">{formatDuration(g.duration) ?? ""}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-accent">Klik untuk detail match</p>
            </div>
          )}
        </div>
      </div>
      <p className="mt-1 text-[11px] text-muted">Geser (drag) area bracket untuk melihat bagian lain.</p>
    </div>
  );
}
