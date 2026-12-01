"use client";

import { useActionState } from "react";
import type { GameFormState } from "@/app/admin/game/actions";

type Props = {
  action: (prev: GameFormState, form: FormData) => Promise<GameFormState>;
  gameId: string;
  bansPerTeam: number;
  teams: { id: number; name: string }[];
  players: { player_id: number; team_id: number; nickname: string; hero: string; wp: string; mvp: boolean }[];
  bans: Record<number, string[]>;
  patches: { id: number; label: string }[];
  battlefields: { id: number; name: string }[];
  heroes: string[];
  values: { patch: string; battlefield: string; blue: string; vod: string };
};

const input = "w-full rounded-sm border border-line bg-card px-2 py-1 text-[13px]";
const label = "block text-[11px] font-bold uppercase text-muted";

export function GameFormClient(p: Props) {
  const [state, formAction, pending] = useActionState(p.action, null);
  const err = (key: string) =>
    state?.errors[key] ? <span className="block text-[11px] text-accent">{state.errors[key]}</span> : null;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="gameId" value={p.gameId} />
      <datalist id="heroes">
        {p.heroes.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>

      <section className="grid gap-3 rounded-sm bg-card p-3 shadow-sm sm:grid-cols-4">
        <label>
          <span className={label}>Patch</span>
          <select name="patch" defaultValue={p.values.patch} className={input}>
            <option value="">Belum diisi</option>
            {p.patches.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          {err("patch")}
        </label>
        <label>
          <span className={label}>Battlefield</span>
          <select name="battlefield" defaultValue={p.values.battlefield} className={input}>
            <option value="">Belum diisi</option>
            {p.battlefields.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          {err("battlefield")}
        </label>
        <label>
          <span className={label}>Sisi biru</span>
          <select name="blue" defaultValue={p.values.blue} className={input}>
            <option value="">Belum diketahui</option>
            {p.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {err("blue")}
        </label>
        <label>
          <span className={label}>Tautan VOD</span>
          <input name="vod" type="url" defaultValue={p.values.vod} placeholder="https://" className={input} />
          {err("vod")}
        </label>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {p.teams.map((team) => (
          <div key={team.id} className="rounded-sm bg-card p-3 shadow-sm">
            <p className="mb-2 font-bold">{team.name}</p>
            <p className={label}>Ban ({p.bansPerTeam})</p>
            <div className="mb-3 grid grid-cols-5 gap-1">
              {Array.from({ length: p.bansPerTeam }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: slot ban tetap, dibedakan posisinya.
                <div key={`${team.id}-${i}`}>
                  <input
                    name={`ban-${team.id}-${i}`}
                    list="heroes"
                    defaultValue={p.bans[team.id]?.[i] ?? ""}
                    aria-label={`Ban ${i + 1} ${team.name}`}
                    autoComplete="off"
                    className={input}
                  />
                  {err(`ban-${team.id}-${i}`)}
                </div>
              ))}
            </div>
            <p className={label}>War participation (%) dan MVP</p>
            <table className="w-full text-[12px]">
              <tbody>
                {p.players
                  .filter((x) => x.team_id === team.id)
                  .map((x) => (
                    <tr key={x.player_id}>
                      <td className="py-0.5 pr-2">
                        <b>{x.nickname}</b> <span className="text-muted">{x.hero}</span>
                      </td>
                      <td className="w-20 py-0.5">
                        <input
                          name={`wp-${x.player_id}`}
                          inputMode="decimal"
                          defaultValue={x.wp}
                          aria-label={`War participation ${x.nickname}`}
                          className={input}
                        />
                        {err(`wp-${x.player_id}`)}
                      </td>
                      <td className="w-12 py-0.5 text-center">
                        <input
                          type="radio"
                          name="mvp"
                          value={x.player_id}
                          defaultChecked={x.mvp}
                          aria-label={`MVP ${x.nickname}`}
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-sm bg-accent px-4 py-2 text-xs font-bold uppercase text-white disabled:opacity-50"
        >
          {pending ? "Menyimpan..." : "Simpan"}
        </button>
        {state && <span className={state.ok ? "text-green-600" : "text-accent"}>{state.message}</span>}
      </div>
    </form>
  );
}
