import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import type { Pool } from "pg";
import QRCode from "qrcode";
import { z } from "zod";
import { loadGameForm, parseGameForm, saveGameForm } from "../lib/admin/game-form";
import { deletePeriod, loadPeriodPage, parsePeriodForm, savePeriod } from "../lib/admin/patch-periods";
import {
  addBattlefield,
  addPatch,
  adminMatches,
  gameSiblings,
  roneStatus,
  tournamentOfGame,
  tournamentOfPeriod,
  visibleSeasons,
} from "../lib/admin/queries";
import { collectFromLogs, downloadMissing } from "../lib/ingest/assets";
import { describeResult, importPayload } from "../lib/ingest/import";
import { manualPullEnabled, pullMasterRaw, pullOnce } from "../lib/ingest/pull";
import { isLeague } from "../lib/sources/rone/client";
import { createAdmin, listAdmins, updateAdmin } from "./admin/users";
import {
  type AdminIdentity,
  authenticate,
  canAccessTournament,
  finishTotpEnrollment,
  login,
  logout,
  startTotpEnrollment,
} from "./auth/service";
import { RateLimiter } from "./rate-limit";

// Backend API admin. Semua aturan keamanan admin ada di sini:
//   1. Setiap permintaan wajib membawa kunci internal (hanya server Next.js yang tahu).
//   2. Rute /admin/* wajib tiket login sah (Ed25519) + sesi aktif di database.
//   3. Izin: superadmin semua; editor hanya turnamen yang ditugaskan (admin_scope).
// Halaman publik tidak memakai API ini.

type Env = { Variables: { admin: AdminIdentity } };

const loginLimiter = new RateLimiter(10, 5 * 60_000);

function keyMatches(given: string | undefined, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const asForm = (fields: Record<string, unknown>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v != null) form.set(k, String(v));
  return form;
};

export function createApp(pool: Pool, opts: { internalKey?: string } = {}) {
  const app = new Hono<Env>();
  const internalKey = opts.internalKey ?? process.env.INTERNAL_API_KEY;

  app.use("*", secureHeaders());
  app.use("*", async (c, next) => {
    if (!keyMatches(c.req.header("x-internal-key"), internalKey)) return c.json({ error: "Not found" }, 404);
    await next();
  });

  app.get("/health", (c) => c.json({ status: "ok" }));

  // ---------- Login ----------
  const LoginBody = z.object({
    username: z.string().min(1).max(64),
    password: z.string().min(1).max(200),
    code: z.string().max(12).optional(),
  });
  app.post("/auth/login", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const ip = c.req.header("x-client-ip") ?? "unknown";
    if (!loginLimiter.hit(ip))
      return c.json({ error: "Terlalu banyak percobaan. Tunggu beberapa menit." }, 429);
    const body = LoginBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isi username dan password." }, 400);
    const result = await login(pool, { ...body.data, ip, userAgent: c.req.header("x-client-ua") ?? null });
    if (!result.ok) return c.json({ error: result.error, needCode: result.needCode ?? false }, 401);
    return c.json({
      token: result.token,
      expiresAt: result.expiresAt,
      admin: result.admin,
      needs2fa: result.needs2fa,
    });
  });

  // ---------- Semua rute admin wajib login ----------
  app.use("/admin/*", async (c, next) => {
    const header = c.req.header("authorization");
    const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
    const admin = await authenticate(pool, token);
    if (!admin) return c.json({ error: "Tidak diizinkan." }, 401);
    // Superadmin tanpa 2FA hanya boleh: lihat dirinya, keluar, dan mendaftarkan 2FA.
    const allowed = ["/admin/me", "/admin/logout", "/admin/2fa/setup", "/admin/2fa/verify"];
    if (admin.needs2fa && !allowed.includes(c.req.path)) {
      return c.json({ error: "Aktifkan 2FA dulu.", needs2fa: true }, 403);
    }
    c.set("admin", admin);
    await next();
  });
  const superOnly = (admin: AdminIdentity) => admin.role === "superadmin";
  const forbidden = { error: "Akses ditolak." } as const;

  app.get("/admin/me", (c) => {
    const a = c.get("admin");
    return c.json({
      id: a.id,
      username: a.username,
      role: a.role,
      tournaments: a.tournaments,
      needs2fa: a.needs2fa,
    });
  });

  // ---------- 2FA ----------
  app.post("/admin/2fa/setup", async (c) => {
    const admin = c.get("admin");
    const { secret, uri } = await startTotpEnrollment(pool, admin);
    const qr = await QRCode.toString(uri, { type: "svg", margin: 1, width: 200 });
    return c.json({ secret, uri, qr });
  });
  app.post("/admin/2fa/verify", async (c) => {
    const body = z.object({ code: z.string().max(12) }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isi kode 6 digit." }, 400);
    const problem = await finishTotpEnrollment(pool, c.get("admin"), body.data.code);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });

  // ---------- Riwayat perubahan: editor hanya miliknya sendiri, superadmin semua ----------
  app.get("/admin/audit", async (c) => {
    const admin = c.get("admin");
    const { rows } = await pool.query(
      `SELECT id::text, admin_email AS admin, action, table_name, row_key, at
       FROM audit_log WHERE $1::boolean OR admin_id = $2 OR admin_email = $3
       ORDER BY at DESC, id DESC LIMIT 200`,
      [admin.role === "superadmin", admin.id, admin.username],
    );
    return c.json({ rows });
  });
  app.post("/admin/logout", async (c) => {
    await logout(pool, c.get("admin").sessionId);
    return c.json({ ok: true });
  });

  // ---------- Daftar match per season ----------
  app.get("/admin/matches", async (c) => {
    const admin = c.get("admin");
    const seasons = await visibleSeasons(pool, admin.tournaments);
    const season = seasons.find((s) => String(s.id) === c.req.query("t")) ?? seasons[0] ?? null;
    return c.json({ seasons, season, rows: season ? await adminMatches(pool, season.id) : [] });
  });

  // ---------- Form game ----------
  app.get("/admin/games/:id", async (c) => {
    const admin = c.get("admin");
    const id = c.req.param("id");
    const tid = await tournamentOfGame(pool, id);
    if (tid === null) return c.json({ error: "Game tidak ditemukan." }, 404);
    if (!canAccessTournament(admin, tid)) return c.json(forbidden, 403);
    const data = await loadGameForm(pool, id);
    if (!data) return c.json({ error: "Game tidak ditemukan." }, 404);
    return c.json({ data, siblings: await gameSiblings(pool, data.game.series_id) });
  });
  app.put("/admin/games/:id", bodyLimit({ maxSize: 64 * 1024 }), async (c) => {
    const admin = c.get("admin");
    const id = c.req.param("id");
    const tid = await tournamentOfGame(pool, id);
    if (tid === null) return c.json({ error: "Game tidak ditemukan." }, 404);
    if (!canAccessTournament(admin, tid)) return c.json(forbidden, 403);
    const data = await loadGameForm(pool, id);
    if (!data) return c.json({ error: "Game tidak ditemukan." }, 404);
    const fields = z.record(z.string(), z.string().max(200)).safeParse(await c.req.json().catch(() => null));
    if (!fields.success) return c.json({ error: "Isian tidak valid." }, 400);
    const { input, errors } = parseGameForm(asForm(fields.data), data);
    if (Object.keys(errors).length) return c.json({ errors }, 422);
    const saveErrors = await saveGameForm(pool, data, input, admin.username);
    if (Object.keys(saveErrors).length) return c.json({ errors: saveErrors }, 422);
    return c.json({ ok: true });
  });

  // ---------- Patch per week ----------
  app.get("/admin/patch-periods", async (c) => {
    const admin = c.get("admin");
    const seasons = await visibleSeasons(pool, admin.tournaments);
    const wanted = Number(c.req.query("t"));
    const tid = seasons.find((s) => s.id === wanted)?.id ?? seasons[0]?.id ?? null;
    if (tid === null)
      return c.json({ tournaments: [], tournament: null, stages: [], periods: [], patches: [], heroes: [] });
    const page = await loadPeriodPage(pool, tid);
    return c.json({ ...page, tournaments: page.tournaments.filter((t) => canAccessTournament(admin, t.id)) });
  });
  app.post("/admin/patch-periods", bodyLimit({ maxSize: 16 * 1024 }), async (c) => {
    const admin = c.get("admin");
    const fields = z.record(z.string(), z.string().max(2000)).safeParse(await c.req.json().catch(() => null));
    if (!fields.success) return c.json({ error: "Isian tidak valid." }, 400);
    const { input, error } = parsePeriodForm(asForm(fields.data));
    if (!input) return c.json({ error }, 400);
    if (!canAccessTournament(admin, input.tournamentId)) return c.json(forbidden, 403);
    if (input.id) {
      const owner = await tournamentOfPeriod(pool, input.id);
      if (owner === null || !canAccessTournament(admin, owner)) return c.json(forbidden, 403);
    }
    const problem = await savePeriod(pool, input, admin.username);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });
  app.delete("/admin/patch-periods/:id", async (c) => {
    const admin = c.get("admin");
    const id = Number(c.req.param("id"));
    const owner = Number.isInteger(id) ? await tournamentOfPeriod(pool, id) : null;
    if (owner === null) return c.json({ error: "Periode tidak ditemukan." }, 404);
    if (!canAccessTournament(admin, owner)) return c.json(forbidden, 403);
    await deletePeriod(pool, id, admin.username);
    return c.json({ ok: true });
  });

  // ---------- Master data global (superadmin) ----------
  app.post("/admin/patches", async (c) => {
    const admin = c.get("admin");
    if (!superOnly(admin)) return c.json(forbidden, 403);
    const body = z
      .object({ version: z.string().trim().max(20), server: z.string().default("original") })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isian tidak valid." }, 400);
    const problem = await addPatch(pool, body.data, admin);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });
  app.post("/admin/battlefields", async (c) => {
    const admin = c.get("admin");
    if (!superOnly(admin)) return c.json(forbidden, 403);
    const body = z
      .object({ name: z.string().trim().max(60) })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isian tidak valid." }, 400);
    const problem = await addBattlefield(pool, body.data.name, admin);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });

  // ---------- Data Rone (superadmin) ----------
  app.get("/admin/rone/status", async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    return c.json({ ...(await roneStatus(pool)), enabled: manualPullEnabled() });
  });
  const Tournament = z.object({
    slug: z.string().regex(/^[a-z0-9-]{1,60}$/),
    name: z.string().trim().min(1).max(120),
  });
  const PullBody = z.object({
    kind: z.enum(["schedule", "playoffs", "match"]),
    league: z.string(),
    matchId: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,40}$/)
      .optional(),
    tournament: Tournament,
    createUnknownPlayers: z.boolean().default(false),
  });
  app.post("/admin/rone/pull", async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    const body = PullBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success || !isLeague(body.data.league)) return c.json({ error: "Isian tidak valid." }, 400);
    const { kind, league, matchId, tournament, createUnknownPlayers } = body.data;
    const ref = { ...tournament, leagueCode: league };
    const result =
      kind === "match"
        ? matchId
          ? await pullOnce(pool, { kind, league, matchId, tournament: ref, createUnknownPlayers })
          : null
        : await pullOnce(pool, { kind, league, tournament: ref, createUnknownPlayers });
    if (!result) return c.json({ error: "ID match wajib diisi." }, 400);
    return c.json({
      ok: result.ok,
      message: `${result.cached ? "(dari cache 5 menit) " : ""}${describeResult(result)}`,
    });
  });
  app.post("/admin/rone/import", bodyLimit({ maxSize: 25 * 1024 * 1024 }), async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    const body = z
      .object({
        league: z.string(),
        tournament: Tournament,
        createUnknownPlayers: z.boolean().default(false),
        files: z.array(z.object({ name: z.string().max(200), payload: z.unknown() })).max(50),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success || !isLeague(body.data.league)) return c.json({ error: "Isian tidak valid." }, 400);
    const lines: string[] = [];
    let ok = true;
    // Jadwal dan playoff dulu, supaya seri sudah ada saat detail match diimpor.
    const files = [...body.data.files].sort(
      (a, b) =>
        Number(typeof a.payload === "object" && a.payload !== null && "games" in a.payload) -
        Number(typeof b.payload === "object" && b.payload !== null && "games" in b.payload),
    );
    for (const f of files) {
      const result = await importPayload(pool, {
        endpoint: `upload:${f.name.slice(0, 100)}`,
        status: null,
        payload: f.payload,
        tournament: { ...body.data.tournament, leagueCode: body.data.league },
        createUnknownPlayers: body.data.createUnknownPlayers,
      });
      ok &&= result.ok;
      lines.push(`${f.name}: ${describeResult(result)}`);
    }
    return c.json({ ok, message: lines.join("\n") });
  });
  app.post("/admin/rone/master", async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    const lines = await pullMasterRaw(pool);
    return c.json({ ok: !lines.some((l) => /gagal|dimatikan/.test(l)), message: lines.join("\n") });
  });
  app.post("/admin/rone/icons", async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    await collectFromLogs(pool);
    const s = await downloadMissing(pool, 100);
    return c.json({
      ok: s.failed === 0,
      message: [
        `${s.downloaded} ikon tersimpan, ${s.failed} gagal, ${s.remaining} masih menunggu.`,
        s.remaining > 0 ? "Klik lagi untuk melanjutkan." : "",
        ...s.errors,
      ]
        .filter(Boolean)
        .join("\n"),
    });
  });

  // ---------- Akun admin (superadmin) ----------
  app.get("/admin/users", async (c) => {
    if (!superOnly(c.get("admin"))) return c.json(forbidden, 403);
    return c.json({ users: await listAdmins(pool), seasons: await visibleSeasons(pool, null) });
  });
  app.post("/admin/users", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const admin = c.get("admin");
    if (!superOnly(admin)) return c.json(forbidden, 403);
    const body = z
      .object({
        username: z.string().max(32),
        password: z.string().max(200),
        role: z.enum(["superadmin", "editor"]),
        tournaments: z.array(z.number().int()).max(200).default([]),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isian tidak valid." }, 400);
    const problem = await createAdmin(pool, body.data, admin);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });
  app.patch("/admin/users/:id", bodyLimit({ maxSize: 4 * 1024 }), async (c) => {
    const admin = c.get("admin");
    if (!superOnly(admin)) return c.json(forbidden, 403);
    const body = z
      .object({
        isActive: z.boolean().optional(),
        role: z.enum(["superadmin", "editor"]).optional(),
        tournaments: z.array(z.number().int()).max(200).optional(),
        newPassword: z.string().max(200).optional(),
        reset2fa: z.boolean().optional(),
      })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Isian tidak valid." }, 400);
    const problem = await updateAdmin(pool, Number(c.req.param("id")), body.data, admin);
    return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
  });

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((err, c) => {
    console.error("API error:", err instanceof Error ? err.message : err);
    return c.json({ error: "Terjadi kesalahan di server." }, 500);
  });
  return app;
}
