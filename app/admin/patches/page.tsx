import type { Metadata } from "next";
import Link from "next/link";
import { MasterForms } from "@/components/admin/MasterForms";
import { PeriodRow } from "@/components/admin/PeriodRow";
import { adminApi, requireAdmin } from "@/lib/admin";
import type { PeriodPage } from "@/lib/admin/patch-periods";
import { addBattlefieldAction, addPatchAction } from "../game/actions";
import { deletePeriodAction, savePeriodAction } from "./actions";

export const metadata: Metadata = { title: "Admin: patch per week", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function AdminPatchesPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const admin = await requireAdmin();
  const t = (await searchParams).t;
  const data = await adminApi<PeriodPage>(`/admin/patch-periods${t ? `?t=${encodeURIComponent(t)}` : ""}`);

  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h1 className="text-lg font-extrabold">Patch per week</h1>
        <p className="text-xs text-muted">
          Atur patch untuk rentang week tiap tahap, misalnya Week 1-2 = 2.1.95, dan Playoffs = 2.2.16a
          (kosongkan kolom week untuk seluruh tahap). Hero yang diisi di kolom disable tidak bisa dipick atau
          diban selama periode itu. Patch setiap game langsung mengikuti periode ini, kecuali game yang
          patch-nya diisi manual.
        </p>
      </div>

      {data.tournaments.length > 1 && (
        <nav className="flex gap-2 text-xs">
          {data.tournaments.map((x) => (
            <Link
              key={x.id}
              href={`/admin/patches?t=${x.id}`}
              className={`rounded-sm px-2 py-1 font-bold ${x.id === data.tournament?.id ? "bg-accent text-white" : "bg-card shadow-sm"}`}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      )}

      {admin.role === "superadmin" && (
        <MasterForms addPatch={addPatchAction} addBattlefield={addBattlefieldAction} />
      )}

      <datalist id="heroes">
        {data.heroes.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>

      {!data.tournament ? (
        <p className="text-muted">Belum ada turnamen. Tarik jadwal dulu di halaman Data Rone.</p>
      ) : data.patches.length === 0 ? (
        <p className="rounded-sm border-l-4 border-accent bg-card px-3 py-2 text-xs">
          Tambahkan patch dulu (misalnya 2.1.95, 2.1.95a, 2.2.16, 2.2.16a) di formulir di atas.
        </p>
      ) : (
        <section className="overflow-hidden rounded-sm bg-card shadow-sm">
          <h2 className="border-b border-line bg-card-alt px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted">
            {data.tournament.name}
          </h2>
          {data.periods.map((p) => (
            <PeriodRow
              key={p.id}
              save={savePeriodAction}
              remove={deletePeriodAction}
              tournamentId={data.tournament?.id ?? 0}
              stages={data.stages}
              patches={data.patches}
              period={p}
            />
          ))}
          <PeriodRow
            key={`new-${data.periods.length}`}
            save={savePeriodAction}
            tournamentId={data.tournament.id}
            stages={data.stages}
            patches={data.patches}
          />
        </section>
      )}
    </div>
  );
}
