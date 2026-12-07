import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// Sisi Next.js untuk admin. Next.js tidak memeriksa password atau izin sendiri: ia hanya menyimpan
// tiket login di cookie httpOnly dan meneruskannya ke backend API, yang memutuskan semuanya.

export const ADMIN_COOKIE = "mlbb_admin";

export type AdminSession = {
  id: number;
  username: string;
  role: "superadmin" | "editor";
  tournaments: number[] | null;
  needs2fa: boolean;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; errors?: Record<string, string> },
  ) {
    super(body.error ?? `API ${status}`);
  }
}

function apiBase(): string {
  const url = process.env.API_URL;
  if (!url) throw new Error("API_URL belum diisi");
  return url.replace(/\/$/, "");
}

/** Panggilan server-ke-server ke backend API, dengan kunci internal dan (bila ada) tiket login. */
export async function apiFetch<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string | null; headers?: Record<string, string> } = {},
): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-internal-key": process.env.INTERNAL_API_KEY ?? "",
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

async function token(): Promise<string | null> {
  return (await cookies()).get(ADMIN_COOKIE)?.value ?? null;
}

/** Admin yang sedang login, atau null. Tiket diperiksa backend setiap kali. */
export async function getAdmin(): Promise<AdminSession | null> {
  const t = await token();
  if (!t) return null;
  try {
    return await apiFetch<AdminSession>("/admin/me", { token: t });
  } catch {
    return null;
  }
}

/**
 * Pengunjung tanpa login (atau yang loginnya belum lengkap) dikembalikan ke beranda, tanpa petunjuk
 * bahwa halaman admin ada. Superadmin yang sudah lolos password tapi belum mengaktifkan 2FA diarahkan
 * ke halaman pendaftaran 2FA. Editor yang membuka halaman khusus superadmin kembali ke /admin.
 */
export async function requireAdmin(role?: "superadmin"): Promise<AdminSession> {
  const admin = await getAdmin();
  if (!admin) redirect("/");
  if (admin.needs2fa) redirect("/admin/2fa");
  if (role && admin.role !== role) redirect("/admin");
  return admin;
}

/** Panggilan API atas nama admin yang login. Ditolak API (401/403) berarti kembali ke beranda. */
export async function adminApi<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  try {
    return await apiFetch<T>(path, { ...init, token: await token() });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/");
    if (error instanceof ApiError && error.status === 403) redirect("/admin");
    throw error;
  }
}

/** Untuk server action: kesalahan API menjadi pesan, bukan halaman error. */
export async function adminAction<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<{ ok: true; data: T } | { ok: false; message: string; errors?: Record<string, string> }> {
  try {
    return { ok: true, data: await apiFetch<T>(path, { ...init, token: await token() }) };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        message: error.body.error ?? "Periksa isian yang ditandai.",
        errors: error.body.errors,
      };
    }
    return { ok: false, message: "Server admin tidak bisa dihubungi." };
  }
}
