import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createApp } from "./app";

// Server backend API admin. Di Docker hanya bisa dijangkau dari jaringan internal (layanan "api").
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diisi");
if (!process.env.INTERNAL_API_KEY || process.env.INTERNAL_API_KEY.length < 32) {
  throw new Error("INTERNAL_API_KEY belum diisi atau terlalu pendek. Jalankan: pnpm admin:keys");
}

const pool = new Pool({ connectionString: url, max: 5 });
const port = Number(process.env.API_PORT ?? 4000);
serve({ fetch: createApp(pool).fetch, port, hostname: "0.0.0.0" }, () => {
  console.log(`API admin siap di port ${port}`);
});
