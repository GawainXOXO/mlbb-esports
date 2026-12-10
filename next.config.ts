import type { NextConfig } from "next";

// Content-Security-Policy tanpa nonce (halaman tetap bisa di-cache). Semua skrip, gaya, gambar, dan
// font berasal dari situs ini sendiri; ikon disajikan dari database lewat /img. Next.js memakai
// skrip inline kecil untuk hidrasi, jadi 'unsafe-inline' masih dibutuhkan untuk script-src.
const isDev = process.env.NODE_ENV === "development";
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Hanya di Vercel (https). Di Docker lokal situsnya http, jadi tidak boleh dipaksa https.
  ...(process.env.VERCEL ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    // Impor berkas JSON Rone lewat server action. Batas bawaan 1 MB terlalu kecil; Vercel membatasi 4,5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Build produksi tetap memakai Turbopack; konfigurasi webpack di bawah hanya untuk dev di Docker.
  turbopack: {},
  // Dev di Docker dengan repo di drive C: memakai polling. Folder besar yang bukan kode tidak dipantau,
  // supaya pemantau berkas tidak kehabisan memori (ENOMEM) dan kompilasi tidak macet.
  webpack(config, { dev }) {
    if (dev) {
      config.watchOptions = {
        ...config.watchOptions,
        poll: 1000,
        aggregateTimeout: 300,
        ignored: ["**/node_modules/**", "**/.git/**", "**/.next/**", "**/data/**", "**/db/.pull/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
