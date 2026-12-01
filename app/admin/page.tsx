import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
export const dynamic = "force-dynamic";

const LINKS = [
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
  { href: "/admin/rone", title: "Data Rone", desc: "Tarik jadwal, detail match, master data, dan ikon." },
];

export default function AdminHome() {
  if (!isAdmin()) notFound();
  return (
    <div className="max-w-2xl space-y-3">
      <h1 className="text-lg font-extrabold">Admin</h1>
      {LINKS.map((l) => (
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
