import type { Metadata } from "next";
import { adminApi, requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin: riwayat", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = { id: string; admin: string; action: string; table_name: string; row_key: string; at: string };

/** Riwayat perubahan. Editor hanya melihat perubahannya sendiri; superadmin melihat semua. */
export default async function HistoryPage() {
  const me = await requireAdmin();
  const { rows } = await adminApi<{ rows: Row[] }>("/admin/audit");
  const fmt = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (
    <div className="max-w-3xl space-y-3">
      <h1 className="text-lg font-extrabold">Riwayat perubahan</h1>
      <p className="text-xs text-muted">
        {me.role === "superadmin"
          ? "Semua admin, 200 terakhir."
          : "Hanya perubahan yang kamu buat, 200 terakhir."}
      </p>
      <ul className="overflow-hidden rounded bg-card text-[12px] shadow-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap gap-x-3 border-b border-line px-3 py-2 last:border-b-0">
            <span className="w-36 text-muted">{fmt.format(new Date(r.at))}</span>
            <b className="w-24">{r.admin}</b>
            <span>{r.action}</span>
            <code className="text-muted">{r.row_key}</code>
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-3 text-muted">Belum ada perubahan.</li>}
      </ul>
    </div>
  );
}
