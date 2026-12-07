import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/LoginForm";
import { getAdmin } from "@/lib/admin";
import { loginAction } from "./actions";

export const metadata: Metadata = { title: "Masuk", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getAdmin()) redirect("/admin");
  return (
    <div className="mx-auto mt-10 max-w-sm rounded bg-card p-6 shadow-sm">
      <h1 className="mb-4 text-lg font-extrabold">Masuk</h1>
      <LoginForm action={loginAction} />
    </div>
  );
}
