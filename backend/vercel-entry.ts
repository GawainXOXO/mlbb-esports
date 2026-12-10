import { createAppFromEnv } from "./env";

// Titik masuk project Vercel "api" (Root Directory: backend). Saat build, berkas ini dan semua kode yang
// dipakainya digabung menjadi backend/index.mjs (lihat vercel.json), karena Node di Vercel tidak bisa memuat
// impor tanpa ekstensi ("./env"). Vercel lalu mengenali index.mjs sebagai aplikasi Hono.
// Folder ini sengaja tidak bernama "api": berkas di /api pada akar repo otomatis dijadikan fungsi publik
// oleh project Vercel "web".
// Setiap permintaan tetap wajib membawa INTERNAL_API_KEY, jadi alamat publiknya tidak bisa dipakai orang lain.
export default createAppFromEnv();
