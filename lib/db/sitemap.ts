import "server-only";
import { getPool } from "@/lib/db";

export type SitemapEntry = {
  kind: "match" | "team" | "player" | "event";
  id: number;
  slug: string;
  at: Date | null;
};

/** Semua halaman publik yang berdiri sendiri, untuk sitemap.xml. */
export async function sitemapEntries(): Promise<SitemapEntry[]> {
  const { rows } = await getPool().query<SitemapEntry>(
    `SELECT 'match' AS kind, id::int AS id, slug, start_at AS at FROM series
     UNION ALL SELECT 'event', id, slug, start_date::timestamptz FROM tournament
     UNION ALL SELECT 'team', id, slug, NULL FROM team
     UNION ALL SELECT 'player', id, slug, NULL FROM player`,
  );
  return rows;
}
