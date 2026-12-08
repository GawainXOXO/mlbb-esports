import { serve } from "@hono/node-server";
import { createAppFromEnv } from "./env";

// Server backend API admin di Docker. Hanya bisa dijangkau dari jaringan internal (layanan "api").
const app = createAppFromEnv();
const port = Number(process.env.API_PORT ?? 4000);
serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, () => {
  console.log(`API admin siap di port ${port}`);
});
