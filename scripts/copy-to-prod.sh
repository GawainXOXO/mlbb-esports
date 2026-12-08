#!/bin/sh
# Menyalin isi database lokal (Docker) ke database produksi (Neon), sekali saat rilis pertama.
# Jalankan sendiri, URL Neon diketik di terminal dan tidak disimpan di berkas mana pun:
#
#   docker run --rm -it --network mlbb_default -e PROD_DATABASE_URL -e DATABASE_URL=postgres://mlbb:mlbb@db:5432/mlbb \n#     -v ./scripts:/s:ro postgres:16-alpine sh /s/copy-to-prod.sh
#
# PROD_DATABASE_URL = connection string Neon "direct" (bukan pooler).
# Skema produksi dibuat dulu oleh migrasi. Skrip ini hanya menyalin DATA, lalu menolak
# berjalan bila tabel tujuan sudah berisi, supaya tidak menimpa data produksi.
set -eu
: "${PROD_DATABASE_URL:?PROD_DATABASE_URL belum diisi}"
: "${DATABASE_URL:?DATABASE_URL lokal belum diisi}"

existing=$(psql "$PROD_DATABASE_URL" -Atc "SELECT count(*) FROM series")
if [ "$existing" != "0" ]; then
  echo "Database produksi sudah berisi $existing seri. Dibatalkan supaya tidak ditimpa."
  exit 1
fi

# Akun admin, sesi, dan riwayat perubahan (audit_log) tidak ikut: akun admin produksi dibuat ulang di produksi.
# Migrasi sudah mengisi data acuan (mis. data_source). Isi itu dikosongkan dulu lalu diganti salinan lokal,
# semuanya dalam satu transaksi. Data admin lokal tidak pernah disalin ke produksi.
tables=$(psql "$PROD_DATABASE_URL" -Atc "SELECT string_agg(format('%I', tablename), ', ') FROM pg_tables
  WHERE schemaname = 'public' AND tablename NOT LIKE 'admin\_%' AND tablename <> 'audit_log'")
{
  echo "TRUNCATE $tables RESTART IDENTITY CASCADE;"
  pg_dump --data-only --no-owner --no-privileges \
  --exclude-schema=drizzle --exclude-table-data='admin_*' --exclude-table-data=audit_log \
    "$DATABASE_URL"
} | psql --single-transaction -v ON_ERROR_STOP=1 "$PROD_DATABASE_URL" >/dev/null
echo "Selesai disalin."
