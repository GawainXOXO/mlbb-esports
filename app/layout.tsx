import type { Metadata } from "next";
import Link from "next/link";
import { getAdmin } from "@/lib/admin";
import { siteUrl } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "MLBB Esports", template: "%s | MLBB Esports" },
  description: "Jadwal, hasil, draft, dan statistik per game esports Mobile Legends: Bang Bang.",
};

const NAV: { label: string; href?: string }[] = [
  { label: "Match", href: "/matches" },
  { label: "Hasil", href: "/matches/results" },
  { label: "Liga", href: "/events" },
  { label: "Tim", href: "/teams" },
  { label: "Pemain", href: "/players" },
];

/** Pojok kanan navbar: "Masuk" untuk pengunjung, "Admin" bila sudah login. */
async function AccountLink() {
  const admin = await getAdmin();
  return (
    <Link
      href={admin ? "/admin" : "/admin/login"}
      className="ml-auto rounded border border-white/20 px-3 py-1 text-[12px] font-semibold uppercase hover:bg-white/10 hover:text-white"
    >
      {admin ? "Admin" : "Masuk"}
    </Link>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body className="min-h-screen font-sans text-[13px] antialiased">
        <header className="bg-head text-head-ink">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 sm:h-12 sm:flex-nowrap sm:py-0">
            <Link href="/" className="text-base font-extrabold tracking-tight text-white">
              <span className="text-accent">MLBB</span>.esports
            </Link>
            <nav
              aria-label="Menu utama"
              className="order-last flex w-full gap-4 overflow-x-auto whitespace-nowrap font-semibold uppercase sm:order-none sm:w-auto sm:gap-5"
            >
              {NAV.map((item) =>
                item.href ? (
                  <Link key={item.label} href={item.href} className="hover:text-white">
                    {item.label}
                  </Link>
                ) : (
                  <span
                    key={item.label}
                    className="hidden cursor-default opacity-50 sm:inline"
                    title="Segera hadir"
                  >
                    {item.label}
                  </span>
                ),
              )}
            </nav>
            <AccountLink />
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-4">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-8 pt-4 text-xs text-muted">
          Tidak berafiliasi dengan Moonton. Mobile Legends: Bang Bang adalah merek dagang Moonton. Data dari
          Rone Arena dan input admin.{" "}
          <Link href="/tentang" className="underline hover:text-ink">
            Tentang data
          </Link>
        </footer>
      </body>
    </html>
  );
}
