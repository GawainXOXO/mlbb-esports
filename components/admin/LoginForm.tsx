"use client";

import { useActionState } from "react";
import type { LoginState } from "@/app/admin/login/actions";

const input = "w-full rounded border border-line bg-card-alt px-3 py-2 text-[14px]";

export function LoginForm({ action }: { action: (prev: LoginState, form: FormData) => Promise<LoginState> }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <label className="block text-[12px] font-bold text-muted">
        Username
        <input
          name="username"
          autoComplete="username"
          required
          maxLength={64}
          defaultValue={state?.username}
          className={input}
        />
      </label>
      <label className="block text-[12px] font-bold text-muted">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={200}
          className={input}
        />
      </label>
      <label className="block text-[12px] font-bold text-muted">
        Kode 2FA <span className="font-normal">(khusus superadmin, dari aplikasi authenticator)</span>
        <input
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          placeholder="123456"
          className={input}
        />
      </label>
      {state?.error && (
        <p role="alert" className="text-[13px] text-accent">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded bg-accent py-2 text-[13px] font-bold uppercase text-white disabled:opacity-50"
      >
        {pending ? "Memeriksa..." : "Masuk"}
      </button>
    </form>
  );
}
