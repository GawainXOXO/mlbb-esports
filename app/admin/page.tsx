import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const admin = await requireAdmin();
  const links = [
    {
      href: "/admin/matches",
      title: "Isi data match",
      desc: "Per match: patch, battlefield, sisi biru, ban, war participation, MVP.",
    },
    {
      href: "/admin/patches",
      title: "Patch per week",
      desc: "Atur patch tiap rentang week dan Playoffs, serta hero yang dinonaktifkan.",
    },
    ...(admin.role === "superadmin"
      ? [
          {
            href: "/admin/rone",
            title: "Data Rone",
            desc: "Tarik jadwal, detail match, master data, dan ikon.",
          },
          {
            href: "/admin/users",
            title: "Akun admin",
            desc: "Buat, nonaktifkan, dan atur turnamen tiap admin.",
          },
        ]
      : []),
  ];
  return (
    <div className="max-w-2xl space-y-3">
      <h1 className="text-lg font-extrabold">Admin</h1>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="block rounded-sm bg-card px-4 py-3 shadow-sm hover:bg-card-alt"
        >
          <b>{l.title}</b>
          <span className="block text-xs text-muted">{l.desc}</span>
        </Link>
      ))}
    </div>
  );
}
