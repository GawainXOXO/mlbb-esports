#!/usr/bin/env bash
# Dipakai .github/workflows/deploy.yml.
#   deploy-wait.sh ci               menunggu CI commit ini lulus
#   deploy-wait.sh vercel <project> memanggil Deploy Hook ($HOOK), lalu menunggu Vercel selesai memasangnya
set -euo pipefail

commit="repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA"

fail() {
  echo "::error::$1"
  exit 1
}

# Kedua job ci.yml harus ada dan lulus. Yang dibaca hanya hasil terakhir tiap job.
ci_state() {
  gh api "$commit/check-runs?filter=latest&per_page=100" --jq '
    [.check_runs[] | select(.app.slug == "github-actions" and (.name == "check" or .name == "secrets"))] |
    if any(.status == "completed" and .conclusion != "success") then "gagal"
    elif (map(.name) | unique | length) == 2 and all(.status == "completed") then "lulus"
    else "menunggu" end'
}

# Status Vercel terbaru untuk satu project: "<id> <state>", atau "0 belum".
vercel_status() {
  PROJECT="$1" gh api "$commit/statuses?per_page=100" --jq '
    [.[] | select((.context | startswith("Vercel")) and (.context | endswith(" " + env.PROJECT)))] |
    max_by(.id) | "\(.id // 0) \(.state // "belum")"'
}

case "${1:-}" in
  ci)
    for _ in $(seq 60); do
      case "$(ci_state)" in
        lulus) echo "CI lulus."; exit 0 ;;
        gagal) fail "CI commit ini gagal, jadi tidak dirilis." ;;
      esac
      sleep 15
    done
    fail "CI belum selesai setelah 15 menit."
    ;;
  vercel)
    project="${2:?nama project Vercel}"
    read -r before _ <<<"$(vercel_status "$project")"
    # Alamat hook adalah rahasia: dikirim lewat stdin, jawabannya tidak ditampilkan.
    printf 'url = "%s"\n' "$HOOK" | curl -fsS -m 30 -X POST -o /dev/null -K - || fail "Deploy Hook $project ditolak Vercel."
    for _ in $(seq 90); do
      sleep 10
      read -r id state <<<"$(vercel_status "$project")"
      # Status dengan id lama berasal dari rilis sebelumnya.
      [ "$id" -gt "$before" ] || continue
      case "$state" in
        success) echo "$project terpasang."; exit 0 ;;
        failure | error) fail "Vercel gagal memasang $project. Lihat tab Deployments di Vercel." ;;
      esac
    done
    fail "$project belum selesai setelah 15 menit."
    ;;
  *) fail "Pemakaian: deploy-wait.sh ci | vercel <project>" ;;
esac
