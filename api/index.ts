import { createAppFromEnv } from "./env";

// Titik masuk untuk project Vercel kedua (Root Directory: api). Vercel mendeteksi Hono dari berkas ini.
// Setiap permintaan tetap wajib membawa INTERNAL_API_KEY, jadi alamat publiknya tidak bisa dipakai orang lain.
export default createAppFromEnv();
