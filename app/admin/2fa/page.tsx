import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TwoFactorSetup } from "@/components/admin/TwoFactorSetup";
import { getAdmin } from "@/lib/admin";
import { startSetupAction, verifyAction } from "./actions";

export const metadata: Metadata = { title: "Aktifkan 2FA", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function TwoFactorPage() {
  const admin = await getAdmin();
  if (!admin) notFound();
  if (!admin.needs2fa) redirect("/admin");
  return (
    <div className="mx-auto max-w-md space-y-3 rounded bg-card p-6 shadow-sm">
      <h1 className="text-lg font-extrabold">Aktifkan verifikasi 2 langkah</h1>
      <p className="text-[13px] text-muted">
        Akun superadmin wajib memakai kode dari aplikasi authenticator (Google Authenticator, Microsoft
        Authenticator, atau Authy). Setelah aktif, setiap login butuh password dan kode 6 digit dari HP.
      </p>
      <TwoFactorSetup start={startSetupAction} verify={verifyAction} />
    </div>
  );
}
