import type { MetadataRoute } from "next";
import { sitemapEntries } from "@/lib/db/sitemap";
import { eventHref, matchHref, playerHref, teamHref } from "@/lib/links";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const HREF = { match: matchHref, event: eventHref, team: teamHref, player: playerHref };

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const fixed = ["/", "/matches", "/matches/results", "/events", "/teams", "/players", "/tentang"].map(
    (path) => ({ url: `${base}${path === "/" ? "" : path}` }),
  );
  const entries = (await sitemapEntries()).map((e) => ({
    url: `${base}${HREF[e.kind](e)}`,
    ...(e.at ? { lastModified: e.at } : {}),
  }));
  return [...fixed, ...entries];
}
