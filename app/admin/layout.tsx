import type { Metadata } from "next";
import Link from "next/link";
import { getAdmin } from "@/lib/admin";
import { logoutAction } from "./login/actions";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Bilah admin hanya tampil bila sudah login. Setiap halaman tetap memeriksa izinnya sendiri. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  return (
    <div>
      {admin && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded bg-card px-3 py-2 text-[12px] shadow-sm">
          <Link href="/admin" className="font-bold">
            Admin
          </Link>
          <Link href="/admin/matches" className="text-muted hover:text-ink">
            Match
          </Link>
          <Link href="/admin/patches" className="text-muted hover:text-ink">
            Patch per week
          </Link>
          <Link href="/admin/history" className="text-muted hover:text-ink">
            Riwayat
          </Link>
          {admin.role === "superadmin" && (
            <>
              <Link href="/admin/rone" className="text-muted hover:text-ink">
                Data Rone
              </Link>
              <Link href="/admin/users" className="text-muted hover:text-ink">
                Akun admin
              </Link>
            </>
          )}
          <span className="ml-auto text-muted">
            {admin.username} · {admin.role}
          </span>
          <form action={logoutAction}>
            <button type="submit" className="font-bold text-accent hover:underline">
              Keluar
            </button>
          </form>
        </div>
      )}
      {children}
    </div>
  );
}
