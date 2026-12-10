import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";

// 2FA dengan kode 6 digit dari aplikasi authenticator (Google Authenticator, Authy, dll.).
// Rahasia 2FA disimpan terenkripsi AES-256-GCM dengan ADMIN_DATA_KEY, supaya salinan database saja
// tidak cukup untuk membuat kode.

function dataKey(): Buffer {
  const raw = process.env.ADMIN_DATA_KEY;
  if (!raw) throw new Error("ADMIN_DATA_KEY belum diisi. Jalankan: bun run admin:keys");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("ADMIN_DATA_KEY harus 32 byte (base64).");
  return key;
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64")).join(".");
}

export function open(sealed: string): string {
  const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

const totpFor = (secretBase32: string, label = "admin") =>
  new TOTP({
    issuer: "MLBB Esports Admin",
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secretBase32),
  });

export function newTotpSecret(username: string): { base32: string; uri: string } {
  const secret = new Secret({ size: 20 });
  return { base32: secret.base32, uri: totpFor(secret.base32, username).toString() };
}

/**
 * Kode berlaku untuk jendela 30 detik sekarang, satu sebelum, dan satu sesudah (selisih jam HP).
 * Mengembalikan selisih jendela (-1, 0, atau 1) bila cocok, atau null bila salah.
 */
export function checkTotp(secretBase32: string, code: string): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  return totpFor(secretBase32).validate({ token: code, window: 1 });
}
