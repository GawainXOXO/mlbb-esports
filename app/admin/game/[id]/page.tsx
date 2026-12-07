import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GameFormClient } from "@/components/admin/GameFormClient";
import { ApiError, adminApi, requireAdmin } from "@/lib/admin";
import type { GameForm } from "@/lib/admin/game-form";
import { saveGameAction } from "../actions";

export const metadata: Metadata = { title: "Admin: isi game", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminGamePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = (await params).id;
  if (!/^\d{1,18}$/.test(id)) notFound();
  // API memeriksa apakah game ini milik season yang boleh diakses admin; bila tidak, halaman 404.
  const { data, siblings } = await adminApi<{ data: GameForm; siblings: { id: string; game_no: number }[] }>(
    `/admin/games/${id}`,
  ).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  const { game, teams } = data;
  const bansByTeam: Record<number, string[]> = {};
  for (const t of teams) bansByTeam[t.id] = data.bans.filter((b) => b.team_id === t.id).map((b) => b.hero);

  return (
    <div className="max-w-4xl">
      <p className="mb-1 text-xs text-muted">
        <Link href="/admin/matches" className="hover:text-accent">
          ← Daftar match
        </Link>{" "}
        · {game.tournament}
      </p>
      <h1 className="mb-1 text-lg font-extrabold">
        {teams[0].name} vs {teams[1].name}, game {game.game_no}
      </h1>
      <p className="mb-3 flex gap-2 text-xs">
        {siblings.map((s) => (
          <Link
            key={s.id}
            href={`/admin/game/${s.id}`}
            className={`rounded-sm px-2 py-0.5 font-bold ${s.id === game.id ? "bg-accent text-white" : "bg-card shadow-sm"}`}
          >
            Game {s.game_no}
          </Link>
        ))}
        <Link
          href={`/match/${game.series_id}?game=${game.game_no}`}
          className="ml-auto text-muted hover:text-accent"
        >
          Lihat halaman publik →
        </Link>
      </p>
      {data.patches.length === 0 || data.battlefields.length === 0 ? (
        <p className="mb-3 rounded-sm border-l-4 border-accent bg-card px-3 py-2 text-xs">
          Daftar {data.patches.length === 0 ? "patch" : ""}
          {data.patches.length === 0 && data.battlefields.length === 0 ? " dan " : ""}
          {data.battlefields.length === 0 ? "battlefield" : ""} masih kosong. Tambahkan dulu di{" "}
          <Link href="/admin/matches" className="underline">
            halaman daftar match
          </Link>
          .
        </p>
      ) : null}
      <GameFormClient
        action={saveGameAction}
        gameId={game.id}
        bansPerTeam={game.bans_per_team}
        teams={teams}
        players={data.players.map((p) => ({
          player_id: p.player_id,
          team_id: p.team_id,
          nickname: p.nickname,
          hero: p.hero,
          wp: p.war_participation_pct === null ? "" : String(Number(p.war_participation_pct)),
          mvp: p.is_mvp,
        }))}
        bans={bansByTeam}
        patches={data.patches.map((p) => ({
          id: p.id,
          label: p.server === "original" ? p.version : `${p.version} (${p.server})`,
        }))}
        battlefields={data.battlefields}
        heroes={data.heroes.map((h) => h.name)}
        values={{
          patch: data.defaults.patch_id ? String(data.defaults.patch_id) : "",
          battlefield: data.defaults.battlefield_id ? String(data.defaults.battlefield_id) : "",
          blue: game.blue_team_id ? String(game.blue_team_id) : "",
          vod: game.vod_url ?? "",
        }}
      />
    </div>
  );
}
