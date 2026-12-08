/**
 * Alamat publik situs, untuk sitemap, robots.txt, dan URL kanonik.
 * Urutan: APP_BASE_URL (diisi manual), lalu domain produksi Vercel, lalu localhost untuk dev.
 */
export function siteUrl(): string {
  const explicit = process.env.APP_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}
