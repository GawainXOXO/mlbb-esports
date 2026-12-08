import { hash, verify } from "@node-rs/argon2";
import { exportPKCS8, exportSPKI, generateKeyPair, importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";

// Kriptografi login admin.
// - Password: argon2id (memori 19 MiB, 2 iterasi; rekomendasi OWASP). Password asli tidak pernah disimpan.
// - Tiket sesi: JWT bertanda tangan Ed25519. Kunci privat hanya di backend (ADMIN_JWT_PRIVATE_KEY),
//   kunci publik (ADMIN_JWT_PUBLIC_KEY) cukup untuk memeriksa. Keduanya disimpan di .env / secret store,
//   tidak pernah di repo.

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const ISSUER = "mlbb-api";
const AUDIENCE = "mlbb-admin";
export const SESSION_HOURS = 8;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON);
}

// Hash tiruan supaya username yang tidak ada butuh waktu yang sama dengan password salah.
let dummyHash: Promise<string> | null = null;
export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  if (!stored) {
    dummyHash ??= hash("password-tiruan-untuk-waktu-yang-sama", ARGON);
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  return verify(stored, password).catch(() => false);
}

/** Aturan password: minimal 12 karakter, dan bukan sama dengan username. */
export function passwordProblem(username: string, password: string): string | null {
  if (password.length < 12) return "Password minimal 12 karakter.";
  if (password.length > 200) return "Password terlalu panjang.";
  if (password.toLowerCase().includes(username.toLowerCase())) return "Password tidak boleh memuat username.";
  return null;
}

const fromB64 = (v: string | undefined, name: string) => {
  if (!v) throw new Error(`${name} belum diisi. Jalankan: bun run admin:keys`);
  return Buffer.from(v, "base64").toString("utf8");
};

let privateKey: Promise<CryptoKey> | null = null;
let publicKey: Promise<CryptoKey> | null = null;
const priv = () => {
  privateKey ??= importPKCS8(fromB64(process.env.ADMIN_JWT_PRIVATE_KEY, "ADMIN_JWT_PRIVATE_KEY"), "EdDSA");
  return privateKey;
};
const pub = () => {
  publicKey ??= importSPKI(fromB64(process.env.ADMIN_JWT_PUBLIC_KEY, "ADMIN_JWT_PUBLIC_KEY"), "EdDSA");
  return publicKey;
};

export type TokenClaims = { adminId: number; sessionId: string; role: "superadmin" | "editor" };

export async function signSessionToken(c: TokenClaims): Promise<string> {
  return new SignJWT({ sid: c.sessionId, role: c.role })
    .setProtectedHeader({ alg: "EdDSA" })
    .setSubject(String(c.adminId))
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(await priv());
}

/** Memeriksa tanda tangan, penerbit, audiens, dan masa berlaku. Gagal -> null. */
export async function verifySessionToken(token: string): Promise<TokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, await pub(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["EdDSA"],
    });
    const adminId = Number(payload.sub);
    const role = payload.role;
    if (!Number.isInteger(adminId) || typeof payload.sid !== "string") return null;
    if (role !== "superadmin" && role !== "editor") return null;
    return { adminId, sessionId: payload.sid, role };
  } catch {
    return null;
  }
}

/** Pasangan kunci baru (base64 dari PEM, supaya muat satu baris di .env). */
export async function newKeyPair(): Promise<{ privateKey: string; publicKey: string }> {
  const { privateKey: pk, publicKey: pubk } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
    extractable: true,
  });
  return {
    privateKey: Buffer.from(await exportPKCS8(pk)).toString("base64"),
    publicKey: Buffer.from(await exportSPKI(pubk)).toString("base64"),
  };
}

/** Untuk uji: memakai kunci lain tanpa restart. */
export function resetKeyCache(): void {
  privateKey = null;
  publicKey = null;
}
