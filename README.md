# MLBB Esports

Aggregator esports Mobile Legends: Bang Bang bergaya vlr.gg: jadwal, hasil, draft, dan statistik per game.
Dokumen produk dan teknis: `mlbb-prd.md`, `mlbb-spesifikasi-teknis.md`, `mlbb-schema-postgres-v2.sql`.

> Tidak berafiliasi dengan Moonton. Mobile Legends: Bang Bang adalah merek dagang Moonton.

## Menjalankan di laptop

Hanya butuh Docker Desktop.

```bash
docker compose up
```

Perintah itu menyalakan database (PostgreSQL 16, port host 5433), menjalankan migrasi dan seed, lalu web.
Buka <http://localhost:3000>. Hentikan dengan `Ctrl+C`, atau `docker compose down`.

Opsional: `cp .env.example .env` bila ingin mengubah nilai lokal. Tanpa `.env` pun proyek berjalan.

| Perintah                                      | Isi                                       |
| --------------------------------------------- | ----------------------------------------- |
| `docker compose up -d`                        | Jalan di latar belakang                   |
| `docker compose logs -f web`                  | Lihat log web                             |
| `docker compose run --rm test`                | Uji lokal (lihat di bawah)                |
| `docker compose run --rm test pnpm lint`      | Lint dan format (Biome)                   |
| `docker compose run --rm test pnpm typecheck` | Pemeriksaan tipe                          |
| `docker compose run --rm test pnpm db:pull`   | Perbarui `db/schema.ts` dari database     |
| `docker compose down -v`                      | Buang semua, termasuk data database lokal |

Setelah `package.json` berubah: `docker compose build` lalu `docker compose up -d -V`.

Melihat data dengan pgAdmin atau `psql`: sambung ke `localhost:5433`, database `mlbb`, pengguna `mlbb`.
PostgreSQL native di port 5432 tidak dipakai dan tidak disentuh proyek ini.

## Data dari Rone Arena

Sinkronisasi selalu dipicu manual, tidak ada job terjadwal.

1. Masuk sebagai superadmin, lalu buka <http://localhost:3000/admin/rone>.
2. Klik **Tarik jadwal musim reguler** dan **Tarik jadwal playoff**.
3. Klik **Tarik** pada seri yang belum punya detail game. Satu klik satu permintaan.

Aturan tarikan: jeda minimal 2 detik, endpoint yang sama dalam 5 menit memakai respons tersimpan, dan
tombol mati bila `RONE_MANUAL_PULL` bukan `on` serta selalu mati di produksi sampai login admin selesai.
robots.txt Rone melarang akses otomatis ke `/api/`, jadi pemakaian rutin perlu izin pengelola Rone.

Cadangan tanpa tombol: simpan respons dari browser sebagai `.json`, lalu unggah di halaman admin atau
taruh di folder `data/rone/` (diabaikan git) dan jalankan
`docker compose run --rm test pnpm ingest import data/rone --create-unknown-players`.

Setiap respons mentah disimpan di `ingest_log` dan bisa diolah ulang dengan `pnpm ingest replay <id>`.

## Admin

Admin memakai username + password, dengan backend API terpisah (`api/`, layanan `api` di Compose) yang
memutuskan semua login dan izin. Halaman Next.js hanya meneruskan permintaan.

Penyiapan sekali di laptop:

```bash
docker compose run --rm test pnpm admin:keys          # membuat kunci rahasia di .env (tidak ditampilkan)
docker compose run --rm api pnpm admin:create <nama>  # membuat akun superadmin, password diketik tersembunyi
```

Lalu buka <http://localhost:3000/admin/login>. Superadmin wajib mengaktifkan 2FA (aplikasi authenticator)
saat login pertama.

| Lapisan         | Cara kerja                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------- |
| Password        | Disimpan sebagai hash argon2id, minimal 12 karakter                                          |
| Percobaan salah | 5 kali salah mengunci akun 15 menit; maksimal 10 percobaan login per IP per 5 menit          |
| Tiket login     | JWT ditandatangani kunci privat Ed25519 (hanya di backend), diperiksa dengan kunci publik    |
| Sesi            | Tersimpan di database, bisa dicabut (keluar, ganti password, nonaktifkan akun); 8 jam        |
| Cookie          | `httpOnly`, `SameSite=Strict`, `Secure` di produksi; tidak bisa dibaca JavaScript            |
| Antar server    | Backend hanya menerima panggilan yang membawa `INTERNAL_API_KEY`; tidak membuka port ke luar |
| 2FA             | Wajib untuk superadmin; rahasianya disimpan terenkripsi AES-256-GCM (`ADMIN_DATA_KEY`)       |
| Izin            | Superadmin semua; editor hanya season yang ditugaskan dan riwayat perubahannya sendiri       |
| Tersembunyi     | Tanpa login, semua halaman `/admin` menjawab 404 dan tidak diindeks mesin pencari            |

## Uji lokal dan uji server terpisah

|             | Uji lokal                                          | Uji server (CI)                                      |
| ----------- | -------------------------------------------------- | ---------------------------------------------------- |
| Perintah    | `docker compose run --rm test` (`pnpm test:local`) | `pnpm test:ci` di GitHub Actions                     |
| Database    | `mlbb_test` di kontainer laptop                    | Postgres sementara milik CI, dibuang setelah selesai |
| Konfigurasi | `compose.yaml`, `.env`                             | `.github/workflows/ci.yml`                           |

Pengaman di `tests/setup/test-db.ts` menolak menjalankan uji bila database bukan `*_test`, bila host bukan
database uji lokal atau CI, bila sama dengan `DATABASE_URL`, atau bila mode CI dijalankan di luar CI.
Uji tidak pernah menyentuh database `mlbb` lokal maupun produksi.

## Rahasia dan keamanan

1. `.env` dan semua `.env.*` tidak pernah masuk git maupun image Docker (`.gitignore`, `.dockerignore`).
   Hanya `.env.example` berisi nama variabel dan nilai contoh.
2. Rahasia produksi hanya di pengaturan Vercel dan GitHub Actions secrets.
3. Pemindai rahasia gitleaks berjalan sebelum commit (`.githooks/pre-commit`, aktifkan dengan
   `git config core.hooksPath .githooks`) dan di CI. Kredensial `mlbb:mlbb` hanya untuk database lokal
   dan CI yang sekali pakai.
4. Ikon, logo tim, dan aset Moonton tidak boleh masuk repo (`public/img` diabaikan git).

Checklist risiko endpoint dan kunci:

- [x] Endpoint publik (`/api/health`) hanya menjawab ok/gagal, tanpa host, versi, atau pesan galat.
- [x] Akses database hanya di server (`server-only`), kredensial tidak pernah ke browser.
- [x] Header keamanan: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, HSTS di produksi.
- [x] `/admin` wajib login (username + password, 2FA untuk superadmin), izin diperiksa backend API.
- [ ] `POST /api/revalidate` dan endpoint job wajib rahasia di header, bukan di URL (M1).
- [ ] Batas laju untuk endpoint publik yang menulis atau mahal (M1, sebelum rilis).
- [ ] Hanya nilai yang memang publik memakai awalan `NEXT_PUBLIC_`. Kunci API dan URL berisi token tidak.
- [ ] Secret scanning dan push protection aktif di pengaturan repo GitHub.

## Struktur

```
app/            halaman (Next.js App Router)
db/migrations/  migrasi SQL, 0000_init.sql = skema v2
db/schema.ts    tipe Drizzle, dihasilkan dari database
lib/db/         koneksi dan migrasi
api/            backend API admin (login, izin, semua perubahan data admin)
scripts/        migrate, seed, ingest
tests/          unit, integration, e2e
```

## Status

- M0 Fondasi: berjalan lokal lewat Docker, skema v2 termigrasi, CI disiapkan. Deploy ke internet menyusul.
- M1 Data masuk: sinkronisasi manual dari Rone Arena, halaman jadwal, hasil, dan detail match.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript 7, Tailwind CSS 4, PostgreSQL 16, Drizzle, Vitest,
Playwright, Biome, Docker Compose, GitHub Actions.

## Sumber data

Data via Rone Arena API. Data dari Liquipedia, lisensi CC-BY-SA 3.0. Data game milik Moonton.

## Lisensi

Kode berlisensi MIT (lihat `LICENSE`). Lisensi tidak mencakup data game, nama, ikon, atau logo.
