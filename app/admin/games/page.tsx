import { redirect } from "next/navigation";

// Antrean per game diganti daftar per match.
export default function AdminGamesRedirect() {
  redirect("/admin/matches");
}
