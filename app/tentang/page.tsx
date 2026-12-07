import type { Metadata } from "next";
import { getPool } from "@/lib/db";

export const metadata: Metadata = {
  title: "Tentang data",
  description: "Sumber data, atribusi, status tidak resmi, dan cara membaca penanda kelengkapan.",
};
export const dynamic = "force-dynamic";

async function sources(): Promise<{ code: string; attribution: string }[]> {
  try {
    const { rows } = await getPool().query<{ code: string; attribution: string }>(
      "SELECT code, attribution FROM data_source WHERE attribution IS NOT NULL ORDER BY id",
    );
    return rows;
  } catch {
    return [];
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded bg-card p-4 shadow-sm">
      <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-accent">{title}</h2>
      <div className="space-y-2 text-[13px] leading-relaxed">{children}</div>
    </section>
  );
}

const BADGES = [
  {
    label: "Lengkap",
    cls: "bg-pos text-white",
    text: "Patch, battlefield, pemenang, 10 pemain dengan statistik lengkap, emblem, item, war participation resmi, 10 pick, dan semua ban sudah ada.",
  },
  {
    label: "Sebagian",
    cls: "bg-amber-500 text-white",
    text: "Game selesai dan statistik pemain sudah masuk, tetapi ada yang belum diisi (biasanya ban, battlefield, patch, atau war participation).",
  },
  {
    label: "Menunggu",
    cls: "bg-stat text-muted",
    text: "Game belum selesai atau datanya belum masuk. Biasanya muncul tidak lama setelah game selesai.",
  },
];

export default async function AboutPage() {
  const list = await sources();
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-extrabold">Tentang data</h1>

      <Section title="Status">
        <p>
          Situs ini adalah proyek penggemar yang tidak resmi. Situs ini <b>tidak berafiliasi</b> dengan
          Moonton, MPL, maupun penyelenggara turnamen. Mobile Legends: Bang Bang, nama hero, item, dan logo
          adalah milik pemiliknya masing-masing.
        </p>
      </Section>

      <Section title="Sumber data">
        <ul className="list-disc space-y-1 pl-5">
          {list.map((s) => (
            <li key={s.code}>{s.attribution}</li>
          ))}
          <li>Ban, sisi biru/merah, patch, battlefield, dan war participation resmi diisi oleh admin.</li>
        </ul>
        <p className="text-muted">
          Data dari Rone Arena diambil secara manual oleh admin, tidak oleh bot terjadwal. Ikon dan logo
          disimpan di database situs ini, tidak dimuat langsung dari situs lain.
        </p>
      </Section>

      <Section title="Penanda kelengkapan">
        <ul className="space-y-2">
          {BADGES.map((b) => (
            <li key={b.label} className="flex gap-3">
              <span className={`h-fit rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${b.cls}`}>
                {b.label}
              </span>
              <span>{b.text}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Cara hitung">
        <p>
          <b>War participation (WP)</b>: bila angka resmi dari layar hasil sudah diisi admin, itu yang tampil.
          Bila belum, ditampilkan perkiraan (kill + assist) dibagi kill tim, maksimal 100%, dan diberi tanda
          bintang (*).
        </p>
        <p>
          <b>Gold tim dan total damage</b> dijumlah dari lima pemain. Bila ada pemain yang gold-nya kosong,
          gold tim ditandai &quot;tidak lengkap&quot;.
        </p>
        <p>
          <b>Klasemen mingguan</b> bersifat kumulatif: Week N berarti semua seri dari Week 1 sampai Week N.
          Urutan: menang seri, selisih game, lalu game menang.
        </p>
        <p>
          <b>Starting 5</b> diambil dari lima pemain dengan game terbanyak, karena sumber tidak memberi roster
          resmi.
        </p>
        <p>Semua waktu ditampilkan dalam WIB.</p>
      </Section>

      <Section title="Koreksi dan penghapusan">
        <p>
          Menemukan data yang salah, atau ingin data tentang kamu dihapus? Laporkan lewat halaman Issues di
          repo GitHub proyek ini: <code>github.com/GawainXOXO/mlbb-esports</code>.
        </p>
      </Section>
    </div>
  );
}
