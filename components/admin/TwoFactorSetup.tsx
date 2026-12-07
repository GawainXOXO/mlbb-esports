"use client";

import { useActionState } from "react";
import type { SetupState, VerifyState } from "@/app/admin/2fa/actions";

type Props = {
  start: (prev: SetupState) => Promise<SetupState>;
  verify: (prev: VerifyState, form: FormData) => Promise<VerifyState>;
};

const button = "rounded bg-accent px-4 py-2 text-[13px] font-bold uppercase text-white disabled:opacity-50";

export function TwoFactorSetup({ start, verify }: Props) {
  const [setup, startAction, starting] = useActionState(start, null);
  const [result, verifyAction, verifying] = useActionState(verify, null);

  if (!setup || "error" in setup) {
    return (
      <form action={startAction} className="space-y-2">
        <p className="text-[13px]">1. Pasang aplikasi authenticator di HP, lalu klik tombol di bawah.</p>
        <button type="submit" disabled={starting} className={button}>
          {starting ? "Menyiapkan..." : "Tampilkan kode QR"}
        </button>
        {setup && "error" in setup && <p className="text-[13px] text-accent">{setup.error}</p>}
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[13px]">2. Pindai kode QR ini dengan aplikasi authenticator:</p>
      <div
        className="mx-auto w-fit rounded bg-white p-2"
        // SVG dibuat server kita sendiri dari data yang kita kendalikan (pustaka qrcode).
        // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG kode QR dari backend sendiri.
        dangerouslySetInnerHTML={{ __html: setup.qr }}
      />
      <p className="text-[12px] text-muted">
        Tidak bisa memindai? Masukkan kunci ini secara manual:{" "}
        <code className="break-all">{setup.secret}</code>
      </p>
      <form action={verifyAction} className="space-y-2">
        <label className="block text-[13px]">
          3. Ketik kode 6 digit yang muncul di aplikasi:
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            required
            className="mt-1 w-full rounded border border-line bg-card-alt px-3 py-2 text-[16px] tracking-widest"
          />
        </label>
        {result?.error && <p className="text-[13px] text-accent">{result.error}</p>}
        <button type="submit" disabled={verifying} className={button}>
          {verifying ? "Memeriksa..." : "Aktifkan 2FA"}
        </button>
      </form>
    </div>
  );
}
