"use server";

import { redirect } from "next/navigation";
import { adminAction } from "@/lib/admin";

export type SetupState = { secret: string; qr: string } | { error: string } | null;
export type VerifyState = { error: string } | null;

export async function startSetupAction(_prev: SetupState): Promise<SetupState> {
  const res = await adminAction<{ secret: string; qr: string }>("/admin/2fa/setup", { method: "POST" });
  return res.ok ? { secret: res.data.secret, qr: res.data.qr } : { error: res.message };
}

export async function verifyAction(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  const code = String(form.get("code") ?? "").slice(0, 12);
  const res = await adminAction("/admin/2fa/verify", { method: "POST", body: { code } });
  if (!res.ok) return { error: res.message };
  redirect("/admin");
}
