/** Logo tim dari tabel asset (rute /img/team/<slug>). Tanpa logo, tampil kotak inisial. */
export function TeamLogo({ src, name, size = 20 }: { src: string | null; name: string; size?: number }) {
  if (!src) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize: Math.max(8, size / 3) }}
        className="inline-flex shrink-0 items-center justify-center rounded bg-card-alt font-bold text-muted"
      >
        {name.slice(0, 2)}
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: logo kecil dari rute /img sendiri, sudah di-cache.
    <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" />
  );
}
