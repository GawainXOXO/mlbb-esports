// URL kanonik. Slug hanya kosmetik; yang menentukan adalah ID (spesifikasi bagian 1).
export const teamHref = (t: { id: number; slug: string }) => `/team/${t.id}/${t.slug}`;
export const playerHref = (p: { id: number; slug: string }) => `/player/${p.id}/${p.slug}`;
export const matchHref = (s: { id: string | number; slug: string }) => `/match/${s.id}/${s.slug}`;
export const eventHref = (e: { id: number; slug: string }) => `/event/${e.id}/${e.slug}`;
