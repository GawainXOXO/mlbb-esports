import type { Metadata } from "next";
import { ActionForm } from "@/components/admin/ActionForm";
import { adminApi, requireAdmin } from "@/lib/admin";
import { createUserAction, updateUserAction } from "./actions";

export const metadata: Metadata = { title: "Admin: akun", robots: { index: false } };
export const dynamic = "force-dynamic";

type User = {
  id: number;
  username: string;
  role: "superadmin" | "editor";
  is_active: boolean;
  has_2fa: boolean;
  last_login_at: string | null;
  locked_until: string | null;
  tournaments: number[];
};

const input = "rounded border border-line bg-card-alt px-2 py-1 text-[13px]";
const when = (v: string | null) =>
  v
    ? new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(v))
    : "belum pernah";

function Seasons({ seasons, selected }: { seasons: { id: number; name: string }[]; selected: number[] }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {seasons.map((s) => (
        <label key={s.id} className="flex items-center gap-1 text-[12px]">
          <input type="checkbox" name="tournaments" value={s.id} defaultChecked={selected.includes(s.id)} />
          {s.name}
        </label>
      ))}
    </span>
  );
}

export default async function AdminUsersPage() {
  const me = await requireAdmin("superadmin");
  const { users, seasons } = await adminApi<{ users: User[]; seasons: { id: number; name: string }[] }>(
    "/admin/users",
  );

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-extrabold">Akun admin</h1>
        <p className="text-xs text-muted">
          Superadmin melihat semua dan wajib 2FA. Editor hanya bisa membuka dan mengubah season yang dicentang
          untuknya, serta hanya melihat riwayat perubahannya sendiri.
        </p>
      </div>

      <section className="rounded bg-card p-3 shadow-sm">
        <h2 className="mb-2 text-xs font-bold uppercase text-muted">Buat akun</h2>
        <ActionForm action={createUserAction} label="Buat akun">
          <div className="flex flex-wrap gap-2">
            <input name="username" required placeholder="username" autoComplete="off" className={input} />
            <input
              name="password"
              type="password"
              required
              minLength={12}
              placeholder="password (min 12 karakter)"
              autoComplete="new-password"
              className={input}
            />
            <select name="role" defaultValue="editor" className={input}>
              <option value="editor">editor</option>
              <option value="superadmin">superadmin</option>
            </select>
          </div>
          <p className="text-[12px] text-muted">Season yang boleh diakses (khusus editor):</p>
          <Seasons seasons={seasons} selected={[]} />
        </ActionForm>
      </section>

      <section className="overflow-hidden rounded bg-card shadow-sm">
        {users.map((u) => (
          <div key={u.id} className="space-y-2 border-b border-line px-3 py-3 last:border-b-0">
            <p className="flex flex-wrap items-center gap-2">
              <b>{u.username}</b>
              <span className="rounded bg-stat px-1.5 text-[11px]">{u.role}</span>
              {!u.is_active && (
                <span className="rounded bg-neg/20 px-1.5 text-[11px] text-neg">nonaktif</span>
              )}
              {u.role === "superadmin" && (
                <span className={`text-[11px] ${u.has_2fa ? "text-pos" : "text-accent"}`}>
                  {u.has_2fa ? "2FA aktif" : "2FA belum aktif"}
                </span>
              )}
              <span className="ml-auto text-[11px] text-muted">login terakhir: {when(u.last_login_at)}</span>
            </p>
            {u.id !== me.id && (
              <div className="flex flex-wrap items-start gap-3">
                <ActionForm
                  action={updateUserAction}
                  label={u.is_active ? "Nonaktifkan" : "Aktifkan"}
                  compact
                >
                  <input type="hidden" name="id" value={u.id} />
                  <input type="hidden" name="op" value="toggle" />
                  <input type="hidden" name="active" value={String(u.is_active)} />
                </ActionForm>
                {u.role === "superadmin" && u.has_2fa && (
                  <ActionForm action={updateUserAction} label="Reset 2FA" compact>
                    <input type="hidden" name="id" value={u.id} />
                    <input type="hidden" name="op" value="reset2fa" />
                  </ActionForm>
                )}
                <ActionForm action={updateUserAction} label="Ganti password" compact>
                  <input type="hidden" name="id" value={u.id} />
                  <input type="hidden" name="op" value="password" />
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    placeholder="password baru"
                    autoComplete="new-password"
                    className={`${input} mr-2`}
                  />
                </ActionForm>
              </div>
            )}
            {u.role === "editor" && (
              <ActionForm action={updateUserAction} label="Simpan season">
                <input type="hidden" name="id" value={u.id} />
                <input type="hidden" name="op" value="scope" />
                <Seasons seasons={seasons} selected={u.tournaments} />
              </ActionForm>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
