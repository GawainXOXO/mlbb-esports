"use server";

import { revalidatePath } from "next/cache";
import { adminAction } from "@/lib/admin";

export type UserState = { ok: boolean; message: string } | null;

const seasonsFrom = (form: FormData) =>
  form
    .getAll("tournaments")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);

export async function createUserAction(_prev: UserState, form: FormData): Promise<UserState> {
  const res = await adminAction("/admin/users", {
    method: "POST",
    body: {
      username: String(form.get("username") ?? "").trim(),
      password: String(form.get("password") ?? ""),
      role: form.get("role") === "superadmin" ? "superadmin" : "editor",
      tournaments: seasonsFrom(form),
    },
  });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/admin/users");
  return { ok: true, message: "Akun dibuat." };
}

export async function updateUserAction(_prev: UserState, form: FormData): Promise<UserState> {
  const id = Number(form.get("id"));
  if (!Number.isInteger(id)) return { ok: false, message: "Akun tidak valid." };
  const op = String(form.get("op"));
  const body =
    op === "toggle"
      ? { isActive: form.get("active") !== "true" }
      : op === "scope"
        ? { tournaments: seasonsFrom(form) }
        : op === "password"
          ? { newPassword: String(form.get("password") ?? "") }
          : op === "reset2fa"
            ? { reset2fa: true }
            : null;
  if (!body) return { ok: false, message: "Aksi tidak dikenal." };
  const res = await adminAction(`/admin/users/${id}`, { method: "PATCH", body });
  if (!res.ok) return { ok: false, message: res.message };
  revalidatePath("/admin/users");
  return { ok: true, message: "Tersimpan." };
}
