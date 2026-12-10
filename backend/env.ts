import { Pool } from "pg";
import { createApp } from "./create-app";

/**
 * Membuat aplikasi API dari variabel lingkungan. Dipakai oleh server Docker (docker-server.ts)
 * dan oleh fungsi Vercel (vercel-entry.ts), supaya pemeriksaan env dan ukuran pool sama di keduanya.
 */
export function createAppFromEnv() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum diisi");
  if (!process.env.INTERNAL_API_KEY || process.env.INTERNAL_API_KEY.length < 32) {
    throw new Error("INTERNAL_API_KEY belum diisi atau terlalu pendek. Jalankan: bun run admin:keys");
  }
  // max kecil: aman untuk pooler Neon dan untuk banyak instans fungsi sekaligus.
  return createApp(new Pool({ connectionString: url, max: 5 }));
}
