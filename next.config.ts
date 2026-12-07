import type { NextConfig } from "next";

const securityHeaders = [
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
