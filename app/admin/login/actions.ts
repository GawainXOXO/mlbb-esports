"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, ApiError, apiFetch } from "@/lib/admin";

export type LoginState = { error: string; needCode?: boolean; username?: string } | null;

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const username = String(form.get("username") ?? "").slice(0, 64);
  const password = String(form.get("password") ?? "").slice(0, 200);
  const code = String(form.get("code") ?? "").slice(0, 12) || undefined;
  if (!username || !password) return { error: "Isi username dan password." };
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  let needs2fa = false;
  try {
    const res = await apiFetch<{ token: string; expiresAt: string; needs2fa: boolean }>("/auth/login", {
      method: "POST",
      body: { username, password, code },
      headers: { "x-client-ip": ip, "x-client-ua": h.get("user-agent")?.slice(0, 300) ?? "" },
    });
    needs2fa = res.needs2fa;
    (await cookies()).set(ADMIN_COOKIE, res.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      expires: new Date(res.expiresAt),
    });
  } catch (error) {
    if (error instanceof ApiError) {
      const body = error.body as { error?: string; needCode?: boolean };
      return { error: body.error ?? "Login gagal.", needCode: body.needCode, username };
    }
    return { error: "Server admin tidak bisa dihubungi." };
  }
  redirect(needs2fa ? "/admin/2fa" : "/admin");
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(ADMIN_COOKIE)?.value;
  if (token) await apiFetch("/admin/logout", { method: "POST", token }).catch(() => undefined);
  jar.delete(ADMIN_COOKIE);
  redirect("/");
}
