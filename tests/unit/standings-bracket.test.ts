import { describe, expect, it } from "vitest";
import { layoutBracket } from "../../lib/rules/bracket";
import { playedWeeks, standingsUpTo } from "../../lib/rules/standings";

const teams = [
  { id: 1, name: "AAA", logo: null },
  { id: 2, name: "BBB", logo: null },
  { id: 3, name: "CCC", logo: null },
];

describe("weekly standings kumulatif", () => {
  const series = [
    { week: 1, teamA: 1, teamB: 2, scoreA: 2, scoreB: 0, winner: 1 },
    { week: 1, teamA: 3, teamB: 2, scoreA: 2, scoreB: 1, winner: 3 },
    { week: 2, teamA: 2, teamB: 1, scoreA: 2, scoreB: 1, winner: 2 },
    { week: 2, teamA: 2, teamB: 3, scoreA: 2, scoreB: 0, winner: 2 },
    { week: 3, teamA: 1, teamB: 3, scoreA: 0, scoreB: 0, winner: null },
  ];

  it("week 1 hanya menghitung week 1, urut menang lalu selisih game", () => {
    const rows = standingsUpTo(teams, series, 1);
    expect(rows.map((r) => [r.team.name, r.wins, r.losses, r.gameDiff])).toEqual([
      ["AAA", 1, 0, 2],
      ["CCC", 1, 0, 1],
      ["BBB", 0, 2, -3],
    ]);
    expect(rows.every((r) => r.movement === null)).toBe(true);
  });

  it("week 2 menjumlah week 1 + week 2 dan mencatat naik-turun peringkat", () => {
    const rows = standingsUpTo(teams, series, 2);
    expect(rows.map((r) => [r.team.name, r.wins, r.losses])).toEqual([
      ["BBB", 2, 2],
      ["AAA", 1, 1],
      ["CCC", 1, 1],
    ]);
    expect(rows.find((r) => r.team.name === "BBB")?.movement).toBe(2);
    expect(rows.find((r) => r.team.name === "CCC")?.movement).toBe(-1);
  });

  it("week tanpa seri selesai tidak dihitung sebagai week yang dimainkan", () => {
    expect(playedWeeks(series)).toEqual([1, 2]);
  });
});

describe("tata letak bracket", () => {
  // Format MPL ID S18: 6 tim, Round 1 -> Round 2 -> Upper Final, kalah Round 2 turun ke Lower.
  const s = (id: string, round: string, day: number, a: number, b: number, w: number) => ({
    id,
    slug: id,
    round,
    startAt: `2026-11-0${day}T07:00:00Z`,
    teamA: a,
    teamB: b,
    winner: w,
  });
  const playoffs = [
    s("r1a", "Round 1 Match 1", 1, 3, 6, 3),
    s("r1b", "Round 1 Match 2", 1, 4, 5, 4),
    s("r2a", "Round 2 Match 1", 2, 2, 3, 2),
    s("r2b", "Round 2 Match 2", 2, 1, 4, 1),
    s("lsf", "Lower Bracket Semi Finals", 3, 3, 4, 4),
    s("ubf", "Upper Bracket Finals", 3, 2, 1, 2),
    s("lbf", "Lower Bracket Finals", 4, 1, 4, 4),
    s("gf", "Grand Finals", 5, 2, 4, 4),
  ];

  it("menempatkan ronde atas, bawah, dan grand final di kolom yang benar", () => {
    const layout = layoutBracket(playoffs);
    const col = (id: string) => layout.nodes.find((n) => n.series.id === id)?.column;
    const lane = (id: string) => layout.nodes.find((n) => n.series.id === id)?.lane;
    expect([col("r1a"), col("r2a"), col("ubf"), col("gf")]).toEqual([0, 1, 2, 3]);
    expect([lane("lsf"), lane("lbf")]).toEqual(["lower", "lower"]);
    expect(col("lsf")).toBe(1);
    expect(col("lbf")).toBe(2);
  });

  it("menarik garis untuk pemenang yang naik dan yang kalah turun ke lower", () => {
    const layout = layoutBracket(playoffs);
    const edges = layout.edges.map((e) => `${e.from}>${e.to}`);
    const drops = layout.drops.map((e) => `${e.from}>${e.to}`);
    expect(edges).toEqual(expect.arrayContaining(["r1a>r2a", "r2a>ubf", "ubf>gf", "lbf>gf"]));
    expect(drops).toEqual(expect.arrayContaining(["r2a>lsf", "ubf>lbf"]));
    expect(edges).not.toContain("r2a>lsf");
  });
});
