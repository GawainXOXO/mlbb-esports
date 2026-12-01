"use server";

import { revalidatePath } from "next/cache";
import { adminEmail, isAdmin } from "@/lib/admin";
import { deletePeriod, parsePeriodForm, savePeriod } from "@/lib/admin/patch-periods";
import { getPool } from "@/lib/db";

export type PeriodState = { ok: boolean; message: string } | null;

export async function savePeriodAction(_prev: PeriodState, form: FormData): Promise<PeriodState> {
  if (!isAdmin()) return { ok: false, message: "Tidak diizinkan." };
  const { input, error } = parsePeriodForm(form);
  if (!input) return { ok: false, message: error ?? "Isian tidak valid." };
  try {
    const problem = await savePeriod(getPool(), input, adminEmail());
    if (problem) return { ok: false, message: problem };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Tersimpan. Patch game di periode ini sudah diperbarui." };
}

export async function deletePeriodAction(_prev: PeriodState, form: FormData): Promise<PeriodState> {
  if (!isAdmin()) return { ok: false, message: "Tidak diizinkan." };
  const id = Number(form.get("periodId"));
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "Periode tidak valid." };
  await deletePeriod(getPool(), id, adminEmail());
  revalidatePath("/", "layout");
  return { ok: true, message: "Periode dihapus." };
}
