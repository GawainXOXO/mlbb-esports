import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { newKeyPair } from "../backend/auth/crypto";

// Membuat rahasia admin untuk dev LOKAL dan menuliskannya ke .env (yang diabaikan git):
//   ADMIN_JWT_PRIVATE_KEY / ADMIN_JWT_PUBLIC_KEY (Ed25519) dan INTERNAL_API_KEY.
// Nilai yang sudah ada tidak ditimpa. Rahasia tidak pernah dicetak ke layar.
// Untuk produksi, buat set terpisah ke berkas lain lalu salin isinya ke pengaturan Vercel:
//   bun run admin:keys --file .env.production.local
// Berkas itu diabaikan git; hapus setelah nilainya dipindahkan.

const fileArg = process.argv.indexOf("--file");
const path = fileArg >= 0 ? process.argv[fileArg + 1] : ".env";
if (!path || !/^\.env(\.[\w-]+)*$/.test(path)) {
  console.error("Pemakaian: bun run admin:keys [--file .env.<nama>]");
  process.exit(1);
}
const current = existsSync(path) ? readFileSync(path, "utf8") : "";
const has = (key: string) => new RegExp(`^${key}=.+`, "m").test(current);
const lines: string[] = [];

if (!has("ADMIN_JWT_PRIVATE_KEY") || !has("ADMIN_JWT_PUBLIC_KEY")) {
  const pair = await newKeyPair();
  lines.push(`ADMIN_JWT_PRIVATE_KEY=${pair.privateKey}`, `ADMIN_JWT_PUBLIC_KEY=${pair.publicKey}`);
}
if (!has("INTERNAL_API_KEY")) lines.push(`INTERNAL_API_KEY=${randomBytes(32).toString("base64url")}`);
if (!has("ADMIN_DATA_KEY")) lines.push(`ADMIN_DATA_KEY=${randomBytes(32).toString("base64")}`);

if (lines.length === 0) {
  console.log(`Rahasia admin sudah ada di ${path}. Tidak ada yang diubah.`);
} else {
  // Baris kosong dengan nama yang sama dari .env.example diganti, sisanya ditambahkan.
  let next = current;
  for (const line of lines) {
    const key = line.split("=")[0];
    const empty = new RegExp(`^${key}=\\s*$`, "m");
    next = empty.test(next) ? next.replace(empty, line) : `${next.replace(/\n?$/, "\n")}${line}\n`;
  }
  writeFileSync(path, next);
  console.log(
    `Ditulis ke ${path}: ${lines.map((l) => l.split("=")[0]).join(", ")}. Nilainya tidak ditampilkan.`,
  );
}
