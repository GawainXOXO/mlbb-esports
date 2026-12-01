"use client";

import { useActionState } from "react";
import type { PeriodState } from "@/app/admin/patches/actions";

type Action = (prev: PeriodState, form: FormData) => Promise<PeriodState>;

type Props = {
  save: Action;
  remove?: Action;
  tournamentId: number;
  stages: { id: number; name: string; weeks: number[] }[];
  patches: { id: number; label: string }[];
  period?: {
    id: number;
    stage_id: number;
    week_from: number | null;
    week_to: number | null;
    patch_id: number;
    disabled: { id: number; name: string; icon: string | null }[];
  };
};

const input = "rounded-sm border border-line bg-card px-2 py-1 text-[13px]";

/** Satu baris tabel periode: tahap, rentang week, patch, hero dinonaktifkan. Kosongkan week untuk seluruh tahap. */
export function PeriodRow({ save, remove, tournamentId, stages, patches, period }: Props) {
  const [state, saveAction, saving] = useActionState(save, null);
  const [delState, deleteAction, deleting] = useActionState(remove ?? (async () => null), null);
  const shown = delState ?? state;
  return (
    <div className="border-b border-line px-3 py-2 last:border-b-0">
      <form action={saveAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="tournamentId" value={tournamentId} />
        {period && <input type="hidden" name="periodId" value={period.id} />}
        <select
          name="stageId"
          defaultValue={period?.stage_id ?? stages[0]?.id}
          aria-label="Tahap"
          className={input}
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.weeks.length ? ` (week ${s.weeks[0]}-${s.weeks[s.weeks.length - 1]})` : ""}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">Week</span>
        <input
          name="weekFrom"
          inputMode="numeric"
          defaultValue={period?.week_from ?? ""}
          placeholder="semua"
          aria-label="Week awal"
          className={`${input} w-16`}
        />
        <span className="text-xs text-muted">sampai</span>
        <input
          name="weekTo"
          inputMode="numeric"
          defaultValue={period?.week_to ?? ""}
          placeholder="semua"
          aria-label="Week akhir"
          className={`${input} w-16`}
        />
        <select
          name="patchId"
          defaultValue={period?.patch_id ?? ""}
          aria-label="Patch"
          required
          className={input}
        >
          <option value="" disabled>
            Patch...
          </option>
          {patches.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <input
          name="disabled"
          list="heroes"
          defaultValue={period?.disabled.map((h) => h.name).join(", ") ?? ""}
          placeholder="Hero disable, pisahkan koma"
          aria-label="Hero yang dinonaktifkan"
          className={`${input} min-w-48 flex-1`}
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-sm bg-accent px-3 py-1.5 text-xs font-bold uppercase text-white disabled:opacity-50"
        >
          {period ? "Simpan" : "Tambah"}
        </button>
      </form>
      {period && remove && (
        <form action={deleteAction} className="mt-1 inline">
          <input type="hidden" name="periodId" value={period.id} />
          <button
            type="submit"
            disabled={deleting}
            className="text-[11px] text-muted underline hover:text-accent"
          >
            Hapus periode
          </button>
        </form>
      )}
      {period && period.disabled.length > 0 && (
        <span className="ml-3 inline-flex items-center gap-1 align-middle">
          {period.disabled.map((h) =>
            h.icon ? (
              // biome-ignore lint/performance/noImgElement: ikon kecil dari rute /img sendiri.
              <img
                key={h.id}
                src={h.icon}
                alt={h.name}
                title={h.name}
                width={22}
                height={22}
                className="rounded-sm"
              />
            ) : (
              <span key={h.id} className="text-[11px] text-muted">
                {h.name}
              </span>
            ),
          )}
        </span>
      )}
      {shown && <p className={`text-xs ${shown.ok ? "text-green-600" : "text-accent"}`}>{shown.message}</p>}
    </div>
  );
}
