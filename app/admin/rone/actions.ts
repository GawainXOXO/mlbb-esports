"use server";

import { revalidatePath } from "next/cache";
import { adminAction } from "@/lib/admin";

// Semua tarikan dan impor Rone dijalankan oleh backend API (khusus superadmin).

export type ActionState = { ok: boolean; message: string } | null;

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function tournamentFrom(form: FormData) {
  return {
    slug: String(form.get("tournament") || process.env.RONE_TOURNAMENT_SLUG || "mpl-id-s18").trim(),
    name: String(form.get("tournamentName") || process.env.RONE_TOURNAMENT_NAME || "MPL ID Season 18")
      .trim()
      .slice(0, 120),
  };
}

type Result = { ok: boolean; message: string };
const toState = (res: Awaited<ReturnType<typeof adminAction<Result>>>): ActionState =>
  res.ok ? res.data : { ok: false, message: res.message };

export async function pullAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const res = await adminAction<Result>("/admin/rone/pull", {
    method: "POST",
    body: {
      kind: String(form.get("kind")),
      league: String(form.get("league") || "id"),
      matchId: form.get("matchId") ? String(form.get("matchId")).trim() : undefined,
      tournament: tournamentFrom(form),
      createUnknownPlayers: form.get("createUnknownPlayers") === "on",
    },
  });
  revalidatePath("/", "layout");
  return toState(res);
}

export async function pullMasterAction(_prev: ActionState, _form: FormData): Promise<ActionState> {
  return toState(await adminAction<Result>("/admin/rone/master", { method: "POST" }));
}

export async function downloadIconsAction(_prev: ActionState, _form: FormData): Promise<ActionState> {
  const res = await adminAction<Result>("/admin/rone/icons", { method: "POST" });
  revalidatePath("/", "layout");
  return toState(res);
}

export async function importFileAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: "Pilih minimal satu berkas JSON." };
  const parsed: { name: string; payload: unknown }[] = [];
  const problems: string[] = [];
  for (const file of files.slice(0, 50)) {
    if (file.size > MAX_UPLOAD_BYTES) {
      problems.push(`${file.name}: terlalu besar (maks 5 MB)`);
      continue;
    }
    try {
      parsed.push({ name: file.name, payload: JSON.parse(await file.text()) });
    } catch {
      problems.push(`${file.name}: bukan JSON yang valid`);
    }
  }
  if (parsed.length === 0) return { ok: false, message: problems.join("\n") };
  const res = await adminAction<Result>("/admin/rone/import", {
    method: "POST",
    body: {
      league: String(form.get("league") || "id"),
      tournament: tournamentFrom(form),
      createUnknownPlayers: form.get("createUnknownPlayers") === "on",
      files: parsed,
    },
  });
  revalidatePath("/", "layout");
  const state = toState(res);
  return state && problems.length ? { ok: false, message: [...problems, state.message].join("\n") } : state;
}
