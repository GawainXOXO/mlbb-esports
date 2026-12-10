#!/bin/sh
# Membuat role mlbb_web dan mlbb_backup di Neon. Cara menjalankan ada di awal neon-roles.sql.
set -eu
: "${PROD_DATABASE_URL:?PROD_DATABASE_URL belum diisi}"

ask() {
  printf '%s' "$1" >&2
  [ -t 0 ] && stty -echo
  IFS= read -r value
  [ -t 0 ] && stty echo
  printf '\n' >&2
  case "$value" in
    *[!A-Za-z0-9]* | "") echo "Password hanya boleh huruf dan angka." >&2; exit 1 ;;
  esac
  [ "${#value}" -ge 24 ] || { echo "Password minimal 24 karakter." >&2; exit 1; }
}

ask "Password untuk mlbb_web: "
web=$value
ask "Password untuk mlbb_backup: "
backup=$value

# Password dikirim lewat stdin, bukan argumen, supaya tidak terlihat di daftar proses.
{
  printf "\\set web_password '%s'\n\\set backup_password '%s'\n" "$web" "$backup"
  cat "$(dirname "$0")/neon-roles.sql"
} | psql --single-transaction -q -v ON_ERROR_STOP=1 "$PROD_DATABASE_URL"
echo "Role mlbb_web dan mlbb_backup sudah dibuat."
