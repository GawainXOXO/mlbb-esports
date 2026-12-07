// Klasemen musim reguler kumulatif: memilih Week N berarti menghitung semua seri selesai dari Week 1
// sampai Week N. Urutan: menang seri, lalu selisih game, lalu game menang, lalu nama tim.

export type StandingSeries = {
  week: number;
  teamA: number;
  teamB: number;
  scoreA: number;
  scoreB: number;
  winner: number | null;
};

export type StandingTeam = { id: number; name: string; logo: string | null; slug?: string };

export type StandingRow = {
  team: StandingTeam;
  rank: number;
  played: number;
  wins: number;
  losses: number;
  gameWins: number;
  gameLosses: number;
  gameDiff: number;
  /** Perubahan peringkat dibanding week sebelumnya (positif = naik). null untuk week pertama. */
  movement: number | null;
};

function table(
  teams: StandingTeam[],
  series: StandingSeries[],
  upToWeek: number,
): Omit<StandingRow, "movement">[] {
  const rows = new Map(
    teams.map((t) => [t.id, { team: t, played: 0, wins: 0, losses: 0, gameWins: 0, gameLosses: 0 }]),
  );
  for (const s of series) {
    if (s.week > upToWeek || s.winner == null) continue;
    const a = rows.get(s.teamA);
    const b = rows.get(s.teamB);
    if (!a || !b) continue;
    a.played++;
    b.played++;
    a.gameWins += s.scoreA;
    a.gameLosses += s.scoreB;
    b.gameWins += s.scoreB;
    b.gameLosses += s.scoreA;
    if (s.winner === s.teamA) {
      a.wins++;
      b.losses++;
    } else {
      b.wins++;
      a.losses++;
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...r, gameDiff: r.gameWins - r.gameLosses }))
    .sort(
      (x, y) =>
        y.wins - x.wins ||
        y.gameDiff - x.gameDiff ||
        y.gameWins - x.gameWins ||
        x.team.name.localeCompare(y.team.name),
    )
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export function standingsUpTo(teams: StandingTeam[], series: StandingSeries[], week: number): StandingRow[] {
  const current = table(teams, series, week);
  if (week <= 1) return current.map((r) => ({ ...r, movement: null }));
  const before = new Map(table(teams, series, week - 1).map((r) => [r.team.id, r.rank]));
  return current.map((r) => ({ ...r, movement: (before.get(r.team.id) ?? r.rank) - r.rank }));
}

/** Week yang sudah punya minimal satu seri selesai, urut naik. */
export function playedWeeks(series: StandingSeries[]): number[] {
  return [...new Set(series.filter((s) => s.winner != null).map((s) => s.week))].sort((a, b) => a - b);
}
