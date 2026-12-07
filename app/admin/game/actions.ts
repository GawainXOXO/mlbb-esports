"use server";

import { revalidatePath } from "next/cache";
import { adminAction } from "@/lib/admin";

// Server action hanya meneruskan isian ke backend API; izin dan validasi diputuskan di sana.

export type GameFormState = { ok: boolean; message: string; errors: Record<string, string> } | null;

export async function saveGameAction(_prev: GameFormState, form: FormData): Promise<GameFormState> {
  const gameId = String(form.get("gameId") ?? "");
  if (!/^\d{1,18}$/.test(gameId)) return { ok: false, message: "Game tidak valid.", errors: {} };
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries())
    if (typeof v === "string" && !k.startsWith("$")) fields[k] = v.slice(0, 200);
  const res = await adminAction(`/admin/games/${gameId}`, { method: "PUT", body: fields });
  if (!res.ok) return { ok: false, message: res.message, errors: res.errors ?? {} };
  revalidatePath("/", "layout");
  return { ok: true, message: "Tersimpan.", errors: {} };
}

export type MasterState = { ok: boolean; message: string } | null;

export async function addPatchAction(_prev: MasterState, form: FormData): Promise<MasterState> {
  const version = String(form.get("version") ?? "").trim();
  const server = String(form.get("server") ?? "original");
  const res = await adminAction("/admin/patches", { method: "POST", body: { version, server } });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Patch ${version} tersimpan.` };
}

export async function addBattlefieldAction(_prev: MasterState, form: FormData): Promise<MasterState> {
  const name = String(form.get("name") ?? "").trim();
  const res = await adminAction("/admin/battlefields", { method: "POST", body: { name } });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Battlefield ${name} tersimpan.` };
}
