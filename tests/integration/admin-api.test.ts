import { randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdmin } from "../../backend/admin/users";
import { newKeyPair, resetKeyCache } from "../../backend/auth/crypto";
import { createApp } from "../../backend/create-app";
import { importPayload } from "../../lib/ingest/import";
import { matchFixture, scheduleFixture } from "../fixtures/rone/build";
import { resolveTestDatabase } from "../setup/test-db";

// Uji keamanan backend admin lewat HTTP (tanpa server sungguhan): kunci internal, login, penguncian,
// tiket palsu, izin per season, 2FA superadmin, logout, dan riwayat milik sendiri.

const pool = new Pool({ connectionString: resolveTestDatabase().url, max: 3 });
const KEY = randomBytes(32).toString("base64url");
const app = createApp(pool, { internalKey: KEY });
const PASS = "kata-sandi-uji-yang-panjang";
let gameId: string;
let tournamentId: number;

async function call(
  path: string,
  init: { method?: string; body?: unknown; token?: string; key?: string; ip?: string } = {},
) {
  const res = await app.request(path, {
    method: init.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-internal-key": init.key ?? KEY,
      "x-client-ip": init.ip ?? "10.0.0.1",
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const loginAs = async (username: string, password = PASS, code?: string, ip?: string) =>
  call("/auth/login", { method: "POST", body: { username, password, code }, ip });

beforeAll(async () => {
  const pair = await newKeyPair();
  process.env.ADMIN_JWT_PRIVATE_KEY = pair.privateKey;
  process.env.ADMIN_JWT_PUBLIC_KEY = pair.publicKey;
  process.env.ADMIN_DATA_KEY = randomBytes(32).toString("base64");
  resetKeyCache();
  await pool.query(
    `TRUNCATE admin_login_attempt, admin_session, admin_scope, admin_user, audit_log, ingest_log, field_override, draft_action,
              game_player_item, game_player_talent, game_player_stat, game, series_external_id, series,
              player_alias, roster_membership, player, team, patch_period_disabled_hero, patch_period,
              tournament_stage, tournament, hero, item, emblem, talent, asset RESTART IDENTITY CASCADE`,
  );
  const tournament = { slug: "uji-admin", name: "Turnamen Admin", leagueCode: "id" };
  const run = (payload: unknown) =>
    importPayload(pool, { endpoint: "test", status: null, payload, tournament, createUnknownPlayers: true });
  await run(scheduleFixture());
  await run(matchFixture());
  gameId = (await pool.query("SELECT id::text FROM game WHERE game_no = 1")).rows[0].id;
  tournamentId = (await pool.query("SELECT id FROM tournament")).rows[0].id;
  await createAdmin(pool, { username: "editor1", password: PASS, role: "editor", tournaments: [] }, null);
  await createAdmin(pool, { username: "bos", password: PASS, role: "superadmin", tournaments: [] }, null);
});
afterAll(() => pool.end());

describe("backend admin", () => {
  it("tanpa kunci internal semua rute menjawab 404", async () => {
    expect((await call("/health", { key: "salah" })).status).toBe(404);
    expect((await call("/auth/login", { method: "POST", key: "", body: {} })).status).toBe(404);
  });

  it("tanpa tiket login rute admin ditolak", async () => {
    expect((await call("/admin/me")).status).toBe(401);
  });

  it("password salah memberi pesan yang sama dengan username yang tidak ada", async () => {
    const wrong = await loginAs("editor1", "salah-salah-salah");
    const ghost = await loginAs("tidak-ada", "salah-salah-salah");
    expect(wrong.status).toBe(401);
    expect(wrong.body.error).toBe(ghost.body.error);
  });

  it("tiket yang diubah atau ditandatangani kunci lain ditolak", async () => {
    const ok = await loginAs("editor1");
    const token = ok.body.token as string;
    expect((await call("/admin/me", { token })).status).toBe(200);
    const tampered = `${token.slice(0, -2)}${token.endsWith("A") ? "B" : "A"}A`;
    expect((await call("/admin/me", { token: tampered })).status).toBe(401);
    const { privateKey, publicKey } = await newKeyPair();
    const saved = [process.env.ADMIN_JWT_PRIVATE_KEY, process.env.ADMIN_JWT_PUBLIC_KEY];
    process.env.ADMIN_JWT_PRIVATE_KEY = privateKey;
    resetKeyCache();
    const forged = await loginAs("editor1");
    process.env.ADMIN_JWT_PRIVATE_KEY = saved[0];
    process.env.ADMIN_JWT_PUBLIC_KEY = saved[1];
    resetKeyCache();
    expect((await call("/admin/me", { token: forged.body.token as string })).status).toBe(401);
    void publicKey;
  });

  it("editor hanya bisa membuka season yang ditugaskan, dan tidak bisa mengelola akun", async () => {
    const token = (await loginAs("editor1")).body.token as string;
    expect((await call(`/admin/games/${gameId}`, { token })).status).toBe(403);
    expect(((await call("/admin/matches", { token })).body.seasons as unknown[]).length).toBe(0);
    expect((await call("/admin/users", { token })).status).toBe(403);
    expect((await call("/admin/rone/status", { token })).status).toBe(403);

    const editorId = (await pool.query("SELECT id FROM admin_user WHERE username = 'editor1'")).rows[0].id;
    await pool.query("INSERT INTO admin_scope (admin_id, tournament_id) VALUES ($1, $2)", [
      editorId,
      tournamentId,
    ]);
    expect((await call(`/admin/games/${gameId}`, { token })).status).toBe(200);
    const save = await call(`/admin/games/${gameId}`, {
      method: "PUT",
      token,
      body: { gameId, vod: "https://example.test/v" },
    });
    expect(save.status).toBe(200);
  });

  it("riwayat editor hanya berisi perubahannya sendiri", async () => {
    await pool.query(
      "INSERT INTO audit_log (admin_email, action, table_name, row_key) VALUES ('orang-lain', 'update', 'game', 'game:x')",
    );
    const token = (await loginAs("editor1")).body.token as string;
    const rows = (await call("/admin/audit", { token })).body.rows as { admin: string }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.admin === "editor1")).toBe(true);
  });

  it("superadmin wajib 2FA: tanpa 2FA hanya bisa mendaftar, setelahnya login butuh kode", async () => {
    const first = await loginAs("bos");
    expect(first.body.needs2fa).toBe(true);
    const token = first.body.token as string;
    expect((await call("/admin/users", { token })).status).toBe(403);

    const setup = await call("/admin/2fa/setup", { method: "POST", token });
    const totp = new TOTP({ secret: Secret.fromBase32(setup.body.secret as string), digits: 6, period: 30 });
    const enrollCode = totp.generate();
    expect(
      (await call("/admin/2fa/verify", { method: "POST", token, body: { code: "000000" } })).status,
    ).toBe(422);
    expect(
      (await call("/admin/2fa/verify", { method: "POST", token, body: { code: enrollCode } })).status,
    ).toBe(200);
    expect((await call("/admin/users", { token })).status).toBe(200);

    const noCode = await loginAs("bos");
    expect(noCode.status).toBe(401);
    expect(noCode.body.needCode).toBe(true);
    // Kode yang dipakai saat pendaftaran tidak bisa dipakai lagi; kode jendela berikutnya bisa.
    const reused = await loginAs("bos", PASS, enrollCode);
    expect(reused.status).toBe(401);
    expect(String(reused.body.error)).toMatch(/sudah dipakai/);
    const next = totp.generate({ timestamp: Date.now() + 30_000 });
    const withCode = await loginAs("bos", PASS, next);
    expect(withCode.status).toBe(200);
    expect(withCode.body.needs2fa).toBe(false);
    // Kode yang sama ditolak bila dipakai ulang, walau masih dalam jendela waktunya.
    const replay = await loginAs("bos", PASS, next, "10.0.0.2");
    expect(replay.status).toBe(401);
    expect(String(replay.body.error)).toMatch(/sudah dipakai/);
  });

  it("logout mencabut tiket", async () => {
    const token = (await loginAs("editor1", PASS, undefined, "10.0.0.3")).body.token as string;
    expect((await call("/admin/logout", { method: "POST", token })).status).toBe(200);
    expect((await call("/admin/me", { token })).status).toBe(401);
  });

  it("5 kali password salah mengunci akun dari IP itu, tapi pemilik dari IP lain tetap bisa masuk", async () => {
    await createAdmin(pool, { username: "korban", password: PASS, role: "editor", tournaments: [] }, null);
    for (let i = 0; i < 5; i++) await loginAs("korban", "salah-salah-salah", undefined, "10.0.0.9");
    const locked = await loginAs("korban", PASS, undefined, "10.0.0.9");
    expect(locked.status).toBe(401);
    expect(String(locked.body.error)).toMatch(/dikunci/);
    expect((await loginAs("korban", PASS, undefined, "10.0.0.10")).status).toBe(200);
  });

  it("salah password dari banyak IP sekaligus mengunci seluruh akun", async () => {
    await createAdmin(pool, { username: "target", password: PASS, role: "editor", tournaments: [] }, null);
    for (let i = 0; i < 50; i++) await loginAs("target", "salah-salah-salah", undefined, `10.1.${i}.1`);
    const locked = await loginAs("target", PASS, undefined, "10.2.0.1");
    expect(locked.status).toBe(401);
    expect(String(locked.body.error)).toMatch(/dikunci/);
  });

  it("lebih dari 10 percobaan login dari satu IP dalam 5 menit ditolak", async () => {
    const results = [];
    for (let i = 0; i < 11; i++)
      results.push((await loginAs("tidak-ada", "x", undefined, "10.0.0.50")).status);
    expect(results.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(results[10]).toBe(429);
  });

  it("batas per IP tercatat di database, jadi berlaku juga untuk instans backend lain", async () => {
    const other = createApp(pool, { internalKey: KEY });
    const res = await other.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-key": KEY, "x-client-ip": "10.0.0.50" },
      body: JSON.stringify({ username: "tidak-ada", password: "x" }),
    });
    expect(res.status).toBe(429);
  });

  it("alamat IPv6 dalam satu blok /64 dihitung sebagai satu IP", async () => {
    const results = [];
    for (let i = 0; i < 11; i++)
      results.push(
        (await loginAs("tidak-ada", "x", undefined, `2001:db8:1:2::${(i + 1).toString(16)}`)).status,
      );
    expect(results[10]).toBe(429);
  });
});
