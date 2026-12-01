import { getPool } from "@/lib/db";

// Ikon dari tabel asset. ?v=<sha> di URL membuat cache browser otomatis berganti saat gambar berubah.
const KINDS = new Set(["hero", "item", "emblem", "talent", "spell", "team"]);

export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; ref: string }> }) {
  const { kind, ref } = await params;
  if (!KINDS.has(kind) || !/^[A-Za-z0-9-]{1,60}$/.test(ref))
    return new Response("Not found", { status: 404 });
  const { rows } = await getPool().query<{ content_type: string; data: Buffer; sha256: string }>(
    "SELECT content_type, data, sha256 FROM asset WHERE kind = $1 AND ref_id = $2 AND data IS NOT NULL",
    [kind, ref],
  );
  const asset = rows[0];
  if (!asset) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.content_type,
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      ETag: `"${asset.sha256}"`,
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
