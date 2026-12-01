"use client";

import { useActionState } from "react";
import type { MasterState } from "@/app/admin/game/actions";

type Action = (prev: MasterState, form: FormData) => Promise<MasterState>;
const input = "rounded-sm border border-line bg-card px-2 py-1 text-[13px]";
const button = "rounded-sm bg-accent px-3 py-1.5 text-xs font-bold uppercase text-white disabled:opacity-50";

function Result({ state }: { state: MasterState }) {
  if (!state) return null;
  return <span className={`text-xs ${state.ok ? "text-green-600" : "text-accent"}`}>{state.message}</span>;
}

export function MasterForms({ addPatch, addBattlefield }: { addPatch: Action; addBattlefield: Action }) {
  const [patchState, patchAction, patchPending] = useActionState(addPatch, null);
  const [bfState, bfAction, bfPending] = useActionState(addBattlefield, null);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <form
        action={patchAction}
        className="flex flex-wrap items-center gap-2 rounded-sm bg-card p-3 shadow-sm"
      >
        <b className="w-full text-xs uppercase text-muted">Tambah patch</b>
        <input
          name="version"
          required
          placeholder="2.1.40"
          aria-label="Versi patch"
          className={`${input} w-24`}
        />
        <select name="server" defaultValue="original" aria-label="Jenis server" className={input}>
          <option value="original">original</option>
          <option value="advanced">advanced</option>
          <option value="tournament">tournament</option>
        </select>
        <input name="released" type="date" aria-label="Tanggal rilis" className={input} />
        <button type="submit" disabled={patchPending} className={button}>
          Tambah
        </button>
        <Result state={patchState} />
      </form>
      <form action={bfAction} className="flex flex-wrap items-center gap-2 rounded-sm bg-card p-3 shadow-sm">
        <b className="w-full text-xs uppercase text-muted">Tambah battlefield</b>
        <input
          name="name"
          required
          placeholder="Healing Turtle"
          aria-label="Nama battlefield"
          className={input}
        />
        <button type="submit" disabled={bfPending} className={button}>
          Tambah
        </button>
        <Result state={bfState} />
      </form>
    </div>
  );
}
