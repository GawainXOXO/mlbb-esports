"use server";

import { revalidatePath } from "next/cache";
import { adminAction } from "@/lib/admin";

export type PeriodState = { ok: boolean; message: string } | null;

export async function savePeriodAction(_prev: PeriodState, form: FormData): Promise<PeriodState> {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries())
    if (typeof v === "string" && !k.startsWith("$")) fields[k] = v.slice(0, 2000);
  const res = await adminAction("/admin/patch-periods", { method: "POST", body: fields });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Tersimpan. Patch game di periode ini sudah diperbarui." };
}

export async function deletePeriodAction(_prev: PeriodState, form: FormData): Promise<PeriodState> {
  const id = Number(form.get("periodId"));
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "Periode tidak valid." };
  const res = await adminAction(`/admin/patch-periods/${id}`, { method: "DELETE" });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/", "layout");
  return { ok: true, message: "Periode dihapus." };
}
