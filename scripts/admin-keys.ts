import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { newKeyPair } from "../api/auth/crypto";

// Membuat rahasia admin untuk dev LOKAL dan menuliskannya ke .env (yang diabaikan git):
//   ADMIN_JWT_PRIVATE_KEY / ADMIN_JWT_PUBLIC_KEY (Ed25519) dan INTERNAL_API_KEY.
// Nilai yang sudah ada tidak ditimpa. Rahasia tidak pernah dicetak ke layar.
// Untuk produksi, buat pasangan terpisah dan simpan di secret store hosting, jangan pakai yang lokal.

const path = ".env";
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
  console.log("Rahasia admin sudah ada di .env. Tidak ada yang diubah.");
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
    `Ditulis ke .env: ${lines.map((l) => l.split("=")[0]).join(", ")}. Nilainya tidak ditampilkan.`,
  );
}
