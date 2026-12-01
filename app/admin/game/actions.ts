"use server";

import { revalidatePath } from "next/cache";
import { adminEmail, isAdmin } from "@/lib/admin";
import { loadGameForm, parseGameForm, saveGameForm } from "@/lib/admin/game-form";
import { getPool } from "@/lib/db";

export type GameFormState = { ok: boolean; message: string; errors: Record<string, string> } | null;

export async function saveGameAction(_prev: GameFormState, form: FormData): Promise<GameFormState> {
  if (!isAdmin()) return { ok: false, message: "Tidak diizinkan.", errors: {} };
  const gameId = String(form.get("gameId") ?? "");
  const pool = getPool();
  const data = await loadGameForm(pool, gameId);
  if (!data) return { ok: false, message: "Game tidak ditemukan.", errors: {} };
  const { input, errors } = parseGameForm(form, data);
  if (Object.keys(errors).length) return { ok: false, message: "Periksa isian yang ditandai.", errors };
  try {
    const saveErrors = await saveGameForm(pool, data, input, adminEmail());
    if (Object.keys(saveErrors).length) {
      return { ok: false, message: "Periksa isian yang ditandai.", errors: saveErrors };
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), errors: {} };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Tersimpan.", errors: {} };
}

export type MasterState = { ok: boolean; message: string } | null;

export async function addPatchAction(_prev: MasterState, form: FormData): Promise<MasterState> {
  if (!isAdmin()) return { ok: false, message: "Tidak diizinkan." };
  const version = String(form.get("version") ?? "").trim();
  const server = String(form.get("server") ?? "original");
  const released = String(form.get("released") ?? "").trim() || null;
  if (!/^[0-9][0-9A-Za-z.]{0,19}$/.test(version))
    return { ok: false, message: "Versi patch tidak valid, contoh 2.1.40." };
  if (!["original", "advanced", "tournament"].includes(server))
    return { ok: false, message: "Jenis server tidak valid." };
  if (released && !/^\d{4}-\d{2}-\d{2}$/.test(released))
    return { ok: false, message: "Tanggal rilis tidak valid." };
  const res = await getPool().query(
    `INSERT INTO patch (version, server, released_on) VALUES ($1, $2, $3)
     ON CONFLICT (version, server) DO UPDATE SET released_on = COALESCE(EXCLUDED.released_on, patch.released_on)`,
    [version, server, released],
  );
  await getPool().query(
    `INSERT INTO audit_log (admin_email, action, table_name, row_key, after) VALUES ($1, 'insert', 'patch', $2, $3)`,
    [adminEmail(), `patch:${version}:${server}`, JSON.stringify({ version, server, released })],
  );
  revalidatePath("/admin", "layout");
  return { ok: Boolean(res.rowCount), message: `Patch ${version} tersimpan.` };
}

export async function addBattlefieldAction(_prev: MasterState, form: FormData): Promise<MasterState> {
  if (!isAdmin()) return { ok: false, message: "Tidak diizinkan." };
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 60)
    return { ok: false, message: "Nama battlefield 2 sampai 60 huruf." };
  await getPool().query("INSERT INTO battlefield (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  await getPool().query(
    `INSERT INTO audit_log (admin_email, action, table_name, row_key, after) VALUES ($1, 'insert', 'battlefield', $2, $3)`,
    [adminEmail(), `battlefield:${name}`, JSON.stringify({ name })],
  );
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Battlefield ${name} tersimpan.` };
}
