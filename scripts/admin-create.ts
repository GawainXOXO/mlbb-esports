import { Pool } from "pg";
import { createAdmin } from "../backend/admin/users";

// Membuat akun admin dari terminal. Password diketik tersembunyi dan tidak pernah dicetak.
//   docker compose run --rm api bun run admin:create <username> [superadmin|editor]

const [username, roleArg] = process.argv.slice(2);
const role = roleArg === "editor" ? "editor" : "superadmin";
if (!username) {
  console.error("Pemakaian: bun run admin:create <username> [superadmin|editor]");
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error(
    "Jalankan di terminal interaktif (docker compose run --rm api ...), supaya password bisa diketik.",
  );
  process.exit(1);
}

/** Membaca satu baris tanpa menampilkan karakternya (mode raw terminal). */
function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") process.exit(130); // Ctrl+C
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const password = await askHidden("Password (min 12 karakter): ");
const again = await askHidden("Ulangi password: ");
if (password !== again) {
  console.error("Password tidak sama.");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
try {
  const problem = await createAdmin(pool, { username, password, role, tournaments: [] }, null);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  } else {
    console.log(`Akun ${role} "${username}" dibuat.`);
  }
} finally {
  await pool.end();
}
