/** Kotak angka bergaya vlr.gg untuk header halaman tim dan pemain. */
export function StatBox({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number | null;
  hint?: string;
}) {
  return (
    <div className="min-w-[88px] rounded bg-stat px-3 py-2 text-center" title={hint}>
      <p className="text-[18px] font-extrabold tabular-nums">{value ?? "–"}</p>
      <p className="text-[10px] uppercase text-muted">{label}</p>
    </div>
  );
}

export const pct = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–";
export const kda = (k: number | null, d: number | null, a: number | null) =>
  k == null || d == null || a == null ? "–" : ((k + a) / Math.max(d, 1)).toFixed(2);
