"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { GameDetail, PlayerLine, TeamSide } from "@/lib/db/matches";
import { playerHref } from "@/lib/links";
import { compactNumber, formatDuration } from "@/lib/time";

// Halaman match bergaya vlr.gg: tab besar "Semua Game" + tiap game, lalu tabel per tim
// dengan angka di kotak gelap, K / D / A, dan selisih +/- berwarna.

const BADGE = {
  lengkap: { label: "Lengkap", cls: "bg-pos text-white" },
  sebagian: { label: "Sebagian", cls: "bg-amber-500 text-white" },
  menunggu: { label: "Menunggu", cls: "bg-stat text-muted" },
} as const;

const ORIGIN_LABEL: Record<string, string> = {
  stage_default: "bawaan tahap",
  tournament_default: "bawaan turnamen",
  guessed_by_date: "tebakan dari tanggal",
};

/** Ikon dari /img (database). Bila belum diunduh, tampil namanya sebagai teks. */
function Icon({
  src,
  label,
  size = 22,
  round,
}: {
  src: string | null;
  label: string;
  size?: number;
  round?: boolean;
}) {
  if (!src) {
    return (
      <span className="rounded-sm bg-stat px-1 text-[10px] leading-[22px] text-muted" title={label}>
        {label}
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri, sudah di-cache.
    <img
      src={src}
      alt={label}
      title={label}
      width={size}
      height={size}
      loading="lazy"
      className={`${round ? "rounded-full" : "rounded"} shrink-0 bg-stat object-cover`}
    />
  );
}

function Empty() {
  return (
    <span className="text-muted" title="belum tersedia">
      –
    </span>
  );
}

// ---------- Baris tabel: satu game atau gabungan semua game ----------

type BoardRow = {
  id: number;
  player: string;
  href: string;
  team: string;
  heroes: { name: string; icon: string | null; provisional: boolean }[];
  build: {
    emblem: { name: string; icon: string | null } | null;
    items: { key: string; name: string; icon: string | null }[];
  } | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  gold: number | null;
  damage: number | null;
  tower: number | null;
  taken: number | null;
  wp: number | null;
  wpEstimated: boolean;
  mvp: number;
};

type BoardTeam = {
  id: number;
  name: string;
  won: boolean | null;
  side: TeamSide["side"];
  kills: number | null;
  gold: number | null;
  goldIncomplete: boolean;
  rows: BoardRow[];
  wins?: number;
};

const num = (v: unknown) => (v == null ? null : Number(v));

function rowFromGame(p: PlayerLine, team: string): BoardRow {
  return {
    id: p.player_id,
    player: p.player,
    href: playerHref({ id: p.player_id, slug: p.player_slug }),
    team,
    heroes: [{ name: p.hero, icon: p.hero_icon, provisional: p.hero_provisional }],
    build: {
      emblem: p.emblem ? { name: p.emblem, icon: p.emblem_icon } : null,
      items: p.items.map((i) => ({ key: String(i.slot), name: i.name, icon: i.icon })),
    },
    kills: num(p.kills),
    deaths: num(p.deaths),
    assists: num(p.assists),
    gold: num(p.gold),
    damage: num(p.damage_dealt),
    tower: num(p.tower_damage),
    taken: num(p.damage_taken),
    wp: num(p.participation_pct),
    wpEstimated: p.participation_origin === "estimated",
    mvp: p.is_mvp ? 1 : 0,
  };
}

function teamFromGame(game: GameDetail, side: TeamSide): BoardTeam {
  return {
    id: side.team_id,
    name: side.team,
    won: game.winner_team_id == null ? null : game.winner_team_id === side.team_id,
    side: side.side,
    kills: side.kills,
    gold: side.total_gold,
    goldIncomplete: side.gold_rows < 5 && side.players.length > 0,
    rows: side.players.map((p) => rowFromGame(p, side.team)),
  };
}

/** Gabungan semua game: K/D/A dijumlah, angka lain dirata-rata per game yang datanya ada. */
function aggregate(games: GameDetail[]): BoardTeam[] {
  const sides = games[0]?.sides ?? [];
  return sides.map((first) => {
    const byPlayer = new Map<
      number,
      { row: BoardRow; n: Record<string, number>; sums: Record<string, number> }
    >();
    for (const g of games) {
      const side = g.sides.find((s) => s.team_id === first.team_id);
      for (const p of side?.players ?? []) {
        const r = rowFromGame(p, first.team);
        let acc = byPlayer.get(p.player_id);
        if (!acc) {
          acc = {
            row: { ...r, heroes: [], build: null, kills: null, deaths: null, assists: null, mvp: 0 },
            n: {},
            sums: {},
          };
          byPlayer.set(p.player_id, acc);
        }
        const a = acc;
        for (const h of r.heroes) {
          if (!a.row.heroes.some((x) => x.name === h.name)) a.row.heroes.push(h);
        }
        for (const k of ["kills", "deaths", "assists"] as const) {
          if (r[k] != null) a.row[k] = (a.row[k] ?? 0) + (r[k] as number);
        }
        for (const k of ["gold", "damage", "tower", "taken", "wp"] as const) {
          if (r[k] != null) {
            a.sums[k] = (a.sums[k] ?? 0) + (r[k] as number);
            a.n[k] = (a.n[k] ?? 0) + 1;
          }
        }
        a.row.wpEstimated ||= r.wpEstimated;
        a.row.mvp += r.mvp;
      }
    }
    const rows = [...byPlayer.values()].map(({ row, n, sums }) => {
      for (const k of ["gold", "damage", "tower", "taken"] as const)
        row[k] = n[k] ? Math.round(sums[k] / n[k]) : null;
      row.wp = n.wp ? Math.round((sums.wp / n.wp) * 10) / 10 : null;
      return row;
    });
    const won = games.filter((g) => g.winner_team_id === first.team_id).length;
    return {
      id: first.team_id,
      name: first.team,
      won: null,
      side: null,
      kills: rows.reduce<number | null>((t, r) => (r.kills == null ? t : (t ?? 0) + r.kills), null),
      gold: null,
      goldIncomplete: false,
      rows,
      wins: won,
    };
  });
}

// ---------- Tabel bergaya vlr ----------

type Col = { key: keyof BoardRow; label: string; title: string; fmt: (r: BoardRow) => string | null };
const COLS: Col[] = [
  { key: "gold", label: "Gold", title: "Gold", fmt: (r) => compactNumber(r.gold) },
  { key: "damage", label: "DMG", title: "Damage ke hero", fmt: (r) => compactNumber(r.damage) },
  { key: "tower", label: "Turret", title: "Damage ke turret", fmt: (r) => compactNumber(r.tower) },
  { key: "taken", label: "Taken", title: "Damage diterima", fmt: (r) => compactNumber(r.taken) },
  {
    key: "wp",
    label: "WP",
    title: "War participation",
    fmt: (r) => (r.wp == null ? null : `${r.wp}%${r.wpEstimated ? "*" : ""}`),
  },
];

const cell = "inline-flex min-w-[46px] items-center justify-center rounded bg-stat px-2 py-1 tabular-nums";

function Board({ teams, aggregateView }: { teams: BoardTeam[]; aggregateView: boolean }) {
  const [sort, setSort] = useState<{ key: keyof BoardRow | "diff"; desc: boolean } | null>(null);
  const maxima = useMemo(() => {
    const m = new Map<string, number>();
    const rows = teams.flatMap((t) => t.rows);
    for (const k of ["kills", "assists", "gold", "damage", "tower", "taken", "wp"] as const) {
      const vals = rows.map((r) => r[k]).filter((v): v is number => v != null);
      if (vals.length) m.set(k, Math.max(...vals));
    }
    return m;
  }, [teams]);
  const sortValue = (r: BoardRow, key: keyof BoardRow | "diff") =>
    key === "diff"
      ? r.kills == null || r.deaths == null
        ? null
        : r.kills - r.deaths
      : (r[key] as number | null);
  const header = (key: keyof BoardRow | "diff", label: string, title: string) => (
    <th key={key} className="px-1 pb-2 text-center font-semibold" title={title}>
      <button
        type="button"
        className="hover:text-ink"
        onClick={() => setSort((s) => ({ key, desc: s?.key === key ? !s.desc : true }))}
      >
        {label}
      </button>
    </th>
  );
  const top = (key: string, v: number | null) => v != null && maxima.get(key) === v;

  return (
    <div className="space-y-5 overflow-x-auto">
      {teams.map((team) => {
        const rows = sort
          ? [...team.rows].sort((a, b) => {
              const av = sortValue(a, sort.key) ?? -Infinity;
              const bv = sortValue(b, sort.key) ?? -Infinity;
              return sort.desc ? bv - av : av - bv;
            })
          : team.rows;
        const wins = team.wins;
        return (
          <table
            key={team.id}
            className="w-full min-w-[960px] table-fixed border-separate border-spacing-y-1 text-[12px]"
          >
            {/* Lebar kolom tetap, supaya kolom kedua tim sejajar persis. */}
            <colgroup>
              <col className="w-[140px]" />
              <col className={aggregateView ? "w-[230px]" : "w-[300px]"} />
              <col className="w-[120px]" />
              <col className="w-[64px]" />
              {COLS.map((c) => (
                <col key={c.key} className="w-[76px]" />
              ))}
            </colgroup>
            <caption className="pb-1 text-left text-[13px] font-bold">
              <span
                className={`mr-2 inline-block h-3 w-1 align-middle ${
                  team.side === "blue" ? "bg-sky-500" : team.side === "red" ? "bg-rose-500" : "bg-tab-active"
                }`}
              />
              {team.name}
              {team.won != null && (
                <span className={`ml-2 text-[11px] uppercase ${team.won ? "text-pos" : "text-muted"}`}>
                  {team.won ? "Menang" : "Kalah"}
                </span>
              )}
              {aggregateView && wins != null && (
                <span className="ml-2 text-[11px] text-muted">{wins} game menang</span>
              )}
              <span className="ml-3 text-[11px] font-normal text-muted">
                {team.kills ?? "–"} kill
                {!aggregateView && (
                  <>
                    {" "}
                    · gold tim {compactNumber(team.gold) ?? "–"}
                    {team.goldIncomplete ? " (tidak lengkap)" : ""}
                  </>
                )}
              </span>
            </caption>
            <thead>
              <tr className="text-[11px] text-muted">
                <th className="pb-2 text-left font-semibold">Pemain</th>
                <th className="pb-2 text-left font-semibold">{aggregateView ? "Hero" : "Hero & build"}</th>
                <th className="px-1 pb-2 text-center font-semibold" title="Kill / Death / Assist">
                  <button
                    type="button"
                    className="hover:text-ink"
                    onClick={() =>
                      setSort((s) => ({ key: "kills", desc: s?.key === "kills" ? !s.desc : true }))
                    }
                  >
                    K / D / A
                  </button>
                </th>
                {header("diff", "+/–", "Selisih kill dan death")}
                {COLS.map((c) => header(c.key, c.label, c.title))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const diff = r.kills == null || r.deaths == null ? null : r.kills - r.deaths;
                return (
                  <tr key={r.id}>
                    <td className="py-0.5 pr-2">
                      <Link href={r.href} className="block font-bold leading-tight hover:text-accent">
                        {r.player}
                      </Link>
                      <span className="text-[11px] text-muted">
                        {r.team}
                        {r.mvp > 0 && (
                          <span className="ml-1 font-bold text-amber-500">
                            MVP{r.mvp > 1 ? ` ×${r.mvp}` : ""}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-0.5 pr-2">
                      <span className="flex items-center gap-1">
                        {r.heroes.map((h) => (
                          <Icon
                            key={h.name}
                            src={h.icon}
                            label={h.provisional ? `${h.name} (ID sementara)` : h.name}
                            size={30}
                          />
                        ))}
                        {r.build && (
                          <span className="ml-1 flex flex-wrap items-center gap-0.5">
                            {r.build.emblem && (
                              <Icon src={r.build.emblem.icon} label={r.build.emblem.name} size={18} round />
                            )}
                            {r.build.items.map((i) => (
                              <Icon key={i.key} src={i.icon} label={i.name} size={20} />
                            ))}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-1 py-0.5 text-center">
                      <span className={`${cell} gap-1.5 whitespace-nowrap`}>
                        <span className={top("kills", r.kills) ? "font-extrabold text-accent" : ""}>
                          {r.kills ?? "–"}
                        </span>
                        <span className="text-muted">/</span>
                        <span>{r.deaths ?? "–"}</span>
                        <span className="text-muted">/</span>
                        <span className={top("assists", r.assists) ? "font-extrabold text-accent" : ""}>
                          {r.assists ?? "–"}
                        </span>
                      </span>
                    </td>
                    <td className="px-1 py-0.5 text-center">
                      <span
                        className={`${cell} font-bold ${diff == null ? "text-muted" : diff > 0 ? "text-pos" : diff < 0 ? "text-neg" : ""}`}
                      >
                        {diff == null ? "–" : diff > 0 ? `+${diff}` : diff}
                      </span>
                    </td>
                    {COLS.map((c) => {
                      const v = r[c.key] as number | null;
                      const shown = c.fmt(r);
                      return (
                        <td key={c.key} className="px-1 py-0.5 text-center">
                          <span
                            className={`${cell} ${top(c.key, v) ? "font-extrabold text-accent" : ""}`}
                            title={v != null ? v.toLocaleString("id-ID") : "belum tersedia"}
                          >
                            {shown ?? <Empty />}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
      <p className="text-[11px] text-muted">
        {aggregateView
          ? "K / D / A dijumlah dari semua game; Gold, DMG, Turret, Taken, dan WP adalah rata-rata per game. "
          : ""}
        * WP perkiraan dari (kill + assist) / kill tim. Klik judul kolom untuk mengurutkan.
      </p>
    </div>
  );
}

// ---------- Draft dan info game ----------

function Draft({ game }: { game: GameDetail }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {game.sides.map((side) => (
        <div
          key={side.team_id}
          className={`rounded border-l-4 bg-card-alt px-3 py-2 text-xs ${
            side.side === "blue"
              ? "border-sky-500"
              : side.side === "red"
                ? "border-rose-500"
                : "border-tab-active"
          }`}
        >
          <p className="mb-2 flex items-center justify-between font-bold">
            {side.team}
            <span className="text-[10px] uppercase text-muted">
              {side.side === "blue"
                ? "Sisi biru"
                : side.side === "red"
                  ? "Sisi merah"
                  : "Sisi belum diketahui"}
            </span>
          </p>
          <div className="mb-1.5 flex flex-wrap items-center gap-1">
            <span className="w-8 text-muted">Ban</span>
            {Array.from({ length: game.bans_expected / 2 }, (_, i) => {
              const ban = side.bans[i];
              if (!ban) {
                return (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: kotak ban kosong hanya dibedakan posisinya.
                    key={`empty-${i}`}
                    className="flex h-7 w-7 items-center justify-center rounded border border-dashed border-line text-muted"
                    title="Ban belum diisi"
                  >
                    ?
                  </span>
                );
              }
              return (
                <span key={ban.hero} className="opacity-50 grayscale" title={`Ban: ${ban.hero}`}>
                  <Icon src={ban.icon} label={ban.hero} size={28} />
                </span>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="w-8 text-muted">Pick</span>
            {side.players.map((p) => (
              <Icon key={p.player_id} src={p.hero_icon} label={`${p.hero} (${p.player})`} size={28} />
            ))}
            {side.players.length === 0 && <Empty />}
          </div>
        </div>
      ))}
    </div>
  );
}

function GameInfo({ game }: { game: GameDetail }) {
  const b = BADGE[game.completeness];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      <span>
        Durasi <b>{formatDuration(game.duration_sec) ?? "–"}</b>
      </span>
      <span>
        {game.patch ? (
          <>
            Patch <b>{game.patch}</b>
            {game.patch_origin && ORIGIN_LABEL[game.patch_origin] && (
              <span className="ml-1 text-muted">(perkiraan: {ORIGIN_LABEL[game.patch_origin]})</span>
            )}
          </>
        ) : (
          <span className="text-muted">Patch belum dipastikan</span>
        )}
      </span>
      <span>
        {game.battlefield ? (
          <>
            Battlefield <b>{game.battlefield}</b>
          </>
        ) : (
          <span className="text-muted">Battlefield belum diisi</span>
        )}
      </span>
      {game.vod_url && (
        <a
          href={game.vod_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-accent underline"
        >
          VOD
        </a>
      )}
      <span
        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${b.cls}`}
        title={game.missing.length ? `Belum ada: ${game.missing.join(", ")}` : undefined}
      >
        {b.label}
      </span>
      {game.disabled.length > 0 && (
        <span className="flex w-full flex-wrap items-center gap-1 text-muted">
          Hero nonaktif:
          {game.disabled.map((h) => (
            <span key={h.hero} className="opacity-60 grayscale">
              <Icon src={h.icon} label={h.hero} size={20} />
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

// ---------- Tab ----------

export function GameTabs({ games, initialGame }: { games: GameDetail[]; initialGame: number }) {
  const [active, setActive] = useState(initialGame);
  const select = (n: number) => {
    setActive(n);
    const url = new URL(window.location.href);
    if (n === 0) url.searchParams.delete("game");
    else url.searchParams.set("game", String(n));
    window.history.replaceState(null, "", url);
  };
  const all = useMemo(() => aggregate(games), [games]);

  const tab = (n: number, children: React.ReactNode, title?: string) => (
    <button
      key={n}
      type="button"
      role="tab"
      aria-selected={active === n}
      title={title}
      onClick={() => select(n)}
      className={`flex min-w-[110px] flex-1 flex-col items-center justify-center rounded px-3 py-2.5 text-[13px] font-semibold transition-colors ${
        active === n ? "bg-tab-active text-ink" : "bg-tab text-ink/80 hover:bg-tab-active/70"
      }`}
    >
      {children}
    </button>
  );

  return (
    <div className="overflow-hidden rounded bg-card shadow-sm">
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line p-2">
        {tab(0, "Semua Game")}
        {games.map((g) => {
          const winner = g.sides.find((s) => s.team_id === g.winner_team_id);
          return tab(
            g.game_no,
            <>
              <span>
                <sup className="mr-0.5 text-[10px] text-muted">{g.game_no}</sup>
                {winner?.team ?? `Game ${g.game_no}`}
              </span>
              <span className="text-[10px] font-normal text-muted">
                {formatDuration(g.duration_sec) ?? "–"}
              </span>
            </>,
            `Game ${g.game_no}${winner ? `, ${winner.team} menang` : ""}`,
          );
        })}
      </div>

      <div className="p-3">
        <div role="tabpanel" hidden={active !== 0}>
          <Board teams={all} aggregateView />
        </div>
        {games.map((g) => (
          <div key={g.id} role="tabpanel" hidden={active !== g.game_no} className="space-y-4">
            <GameInfo game={g} />
            <Draft game={g} />
            <Board teams={g.sides.map((s) => teamFromGame(g, s))} aggregateView={false} />
          </div>
        ))}
      </div>
    </div>
  );
}
