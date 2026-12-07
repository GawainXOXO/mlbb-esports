// Tata letak bracket playoff dari label ronde sumber ("Round 1 Match 2", "Upper Bracket Finals",
// "Lower Bracket Semi Finals", "Grand Finals"). Tidak ada data struktur bracket dari sumber, jadi:
//   - jalur (lane): label berisi "Lower" -> bawah, selain itu atas; "Grand" ditaruh paling kanan;
//   - kolom: nama ronde tanpa "Match N", diurutkan menurut jadwal paling awal di ronde itu;
//   - garis: dari seri A ke seri B berikutnya bila pemenang (atau, ke jalur bawah, yang kalah) A main di B.

export type BracketSeries = {
  id: string;
  slug: string;
  round: string;
  startAt: string | null;
  teamA: number;
  teamB: number;
  winner: number | null;
};

export type BracketNode<T extends BracketSeries = BracketSeries> = {
  series: T;
  lane: "upper" | "lower";
  column: number;
  x: number;
  y: number;
};

export type BracketLayout<T extends BracketSeries = BracketSeries> = {
  nodes: BracketNode<T>[];
  /** Garis yang digambar: pemenang yang naik. */
  edges: { from: string; to: string }[];
  /** Yang kalah turun ke jalur bawah. Dipakai untuk posisi, tidak digambar (seperti vlr.gg). */
  drops: { from: string; to: string }[];
  columns: { title: string; x: number; y: number }[];
  width: number;
  height: number;
};

export const CARD_W = 200;
export const CARD_H = 62;
const COL_GAP = 70;
const ROW_GAP = 34;
const TITLE_H = 28;
const LANE_GAP = 40;

function roundName(label: string): string {
  return label.replace(/\s*Match\s*\d+$/i, "").trim() || label;
}

function laneOf(label: string): "upper" | "lower" {
  return /lower/i.test(label) ? "lower" : "upper";
}

export function layoutBracket<T extends BracketSeries>(series: T[]): BracketLayout<T> {
  const time = (s: BracketSeries) => (s.startAt ? Date.parse(s.startAt) : Number.MAX_SAFE_INTEGER);
  const sorted = [...series].sort((a, b) => time(a) - time(b));

  // Kolom per jalur, urut jadwal. Grand Final paling kanan setelah semua kolom lain.
  const isGrand = (s: BracketSeries) => /grand/i.test(s.round);
  const lanes = { upper: [] as string[], lower: [] as string[] };
  for (const s of sorted) {
    if (isGrand(s)) continue;
    const lane = lanes[laneOf(s.round)];
    const name = roundName(s.round);
    if (!lane.includes(name)) lane.push(name);
  }
  // Jalur bawah dimulai sejajar dengan kolom atas kedua (seperti bracket double elimination).
  const lowerOffset = lanes.lower.length && lanes.upper.length > 1 ? 1 : 0;
  const lastCol = Math.max(lanes.upper.length, lanes.lower.length + lowerOffset);

  const edges: { from: string; to: string }[] = [];
  const drops: { from: string; to: string }[] = [];
  for (const a of sorted) {
    if (a.winner == null) continue;
    const loser = a.winner === a.teamA ? a.teamB : a.teamA;
    const later = sorted.filter((b) => time(b) > time(a) && b.id !== a.id);
    const plays = (b: BracketSeries, team: number) => b.teamA === team || b.teamB === team;
    const next = later.find((b) => plays(b, a.winner as number));
    if (next) edges.push({ from: a.id, to: next.id });
    if (laneOf(a.round) === "upper" && !isGrand(a)) {
      const drop = later.find((b) => laneOf(b.round) === "lower" && plays(b, loser));
      if (drop && drop.id !== next?.id) drops.push({ from: a.id, to: drop.id });
    }
  }

  const columnOf = (s: BracketSeries) =>
    isGrand(s)
      ? lastCol
      : laneOf(s.round) === "upper"
        ? lanes.upper.indexOf(roundName(s.round))
        : lanes.lower.indexOf(roundName(s.round)) + lowerOffset;

  // Posisi vertikal: kolom pertama ditumpuk rapat; kolom berikutnya di tengah seri yang memasukinya.
  const nodes: BracketNode<T>[] = [];
  const pos = new Map<string, number>();
  const place = (lane: "upper" | "lower", top: number): number => {
    let bottom = top;
    const inLane = sorted.filter((s) => !isGrand(s) && laneOf(s.round) === lane);
    for (let col = 0; col <= lastCol; col++) {
      const inCol = inLane.filter((s) => columnOf(s) === col);
      let cursor = top;
      for (const s of inCol) {
        const feeders = [...edges, ...drops]
          .filter((e) => e.to === s.id && pos.has(e.from))
          .map((e) => pos.get(e.from) as number);
        const ideal = feeders.length ? feeders.reduce((x, y) => x + y, 0) / feeders.length : cursor;
        const y = Math.max(ideal, cursor);
        pos.set(s.id, y);
        nodes.push({ series: s, lane, column: col, x: col * (CARD_W + COL_GAP), y });
        cursor = y + CARD_H + ROW_GAP;
        bottom = Math.max(bottom, y + CARD_H);
      }
    }
    return bottom;
  };
  const upperBottom = place("upper", TITLE_H);
  const lowerTop = lanes.lower.length ? upperBottom + LANE_GAP + TITLE_H : upperBottom;
  const lowerBottom = lanes.lower.length ? place("lower", lowerTop) : upperBottom;

  for (const s of sorted.filter(isGrand)) {
    const feeders = edges
      .filter((e) => e.to === s.id && pos.has(e.from))
      .map((e) => pos.get(e.from) as number);
    const y = feeders.length ? feeders.reduce((x, z) => x + z, 0) / feeders.length : TITLE_H;
    pos.set(s.id, y);
    nodes.push({ series: s, lane: "upper", column: lastCol, x: lastCol * (CARD_W + COL_GAP), y });
  }

  const columns: { title: string; x: number; y: number }[] = [];
  const seen = new Set<string>();
  for (const n of nodes) {
    const title = isGrand(n.series) ? "Grand Final" : roundName(n.series.round);
    const key = `${n.lane}:${n.column}:${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const top = Math.min(...nodes.filter((m) => m.lane === n.lane && m.column === n.column).map((m) => m.y));
    columns.push({ title, x: n.x, y: top - TITLE_H + 4 });
  }

  return {
    nodes,
    edges,
    drops,
    columns,
    width: (lastCol + 1) * (CARD_W + COL_GAP) - COL_GAP,
    height: Math.max(lowerBottom, ...nodes.map((n) => n.y + CARD_H)) + 26,
  };
}
