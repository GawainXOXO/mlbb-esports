# MLBB Esports

Aggregator esports Mobile Legends: Bang Bang bergaya vlr.gg: jadwal, hasil, draft, dan statistik per game.
Dokumen produk dan teknis: `mlbb-prd.md`, `mlbb-spesifikasi-teknis.md`, `mlbb-schema-postgres-v2.sql`.

> Tidak berafiliasi dengan Moonton. Mobile Legends: Bang Bang adalah merek dagang Moonton.

## Menjalankan di laptop

Hanya butuh Docker Desktop.

```bash
docker compose up
```

Perintah itu menyalakan database (PostgreSQL 16, port host 5433, hanya dari laptop ini), menjalankan migrasi dan seed, lalu web.
Buka <http://localhost:3000>. Hentikan dengan `Ctrl+C`, atau `docker compose down`.

Opsional: `cp .env.example .env` bila ingin mengubah nilai lokal. Tanpa `.env` pun proyek berjalan.

| Perintah                                         | Isi                                       |
| ------------------------------------------------ | ----------------------------------------- |
| `docker compose up -d`                           | Jalan di latar belakang                   |
| `docker compose logs -f web`                     | Lihat log web                             |
| `docker compose run --rm test`                   | Uji lokal (lihat di bawah)                |
| `docker compose run --rm test bun run lint`      | Lint dan format (Biome)                   |
| `docker compose run --rm test bun run typecheck` | Pemeriksaan tipe                          |
| `docker compose run --rm test bun run db:pull`   | Perbarui `db/schema.ts` dari database     |
| `docker compose down -v`                         | Buang semua, termasuk data database lokal |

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
`docker compose run --rm test bun run ingest import data/rone --create-unknown-players`.

Setiap respons mentah disimpan di `ingest_log` dan bisa diolah ulang dengan `bun run ingest replay <id>`.

## Admin

Admin memakai username + password, dengan backend API terpisah (`backend/`, layanan `api` di Compose) yang
memutuskan semua login dan izin. Halaman Next.js hanya meneruskan permintaan.

Penyiapan sekali di laptop:

```bash
docker compose run --rm test bun run admin:keys          # membuat kunci rahasia di .env (tidak ditampilkan)
docker compose run --rm api bun run admin:create <nama>  # membuat akun superadmin, password diketik tersembunyi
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

|             | Uji lokal                                             | Uji server (CI)                                      |
| ----------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Perintah    | `docker compose run --rm test` (`bun run test:local`) | `bun run test:ci` di GitHub Actions                  |
| Database    | `mlbb_test` di kontainer laptop                       | Postgres sementara milik CI, dibuang setelah selesai |
| Konfigurasi | `compose.yaml`, `.env`                                | `.github/workflows/ci.yml`                           |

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
- [x] Header keamanan: `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`,
      `Referrer-Policy`, HSTS di produksi.
- [x] `/admin` wajib login (username + password, 2FA untuk superadmin), izin diperiksa backend API.
- [x] Batas login dicatat di database: 10 percobaan per IP per 5 menit; 5 kali salah mengunci akun hanya
      untuk IP itu, 50 kali salah dari banyak IP mengunci akun 15 menit. Kode 2FA hanya berlaku sekali.
- [ ] `POST /api/revalidate` dan endpoint job wajib rahasia di header, bukan di URL (M1).
- [ ] Batas laju untuk endpoint publik yang menulis atau mahal (M1, sebelum rilis).
- [x] Hanya nilai yang memang publik memakai awalan `NEXT_PUBLIC_`. Kunci API dan URL berisi token tidak.
- [ ] Secret scanning dan push protection aktif di pengaturan repo GitHub.

## Rilis ke Vercel dan Neon

Situs online memakai dua project Vercel dari repo yang sama, dan satu database Neon (Postgres 16).

| Project Vercel | Root Directory      | Isi                                                                         |
| -------------- | ------------------- | --------------------------------------------------------------------------- |
| web            | (kosong, akar repo) | Next.js, halaman publik dan admin                                           |
| api            | `backend`           | Backend API admin (Hono). Setiap panggilan wajib membawa `INTERNAL_API_KEY` |

Bun hanya dipakai untuk memasang paket dan menjalankan skrip. Keduanya tetap berjalan di Node 24.

Langkah pertama kali. Semua rahasia diketik sendiri di terminal atau di pengaturan Vercel, tidak pernah
disimpan di repo. Contoh di bawah untuk PowerShell.

1. **Neon:** project dan branch `production` dikelola lewat `neon.ts` (Postgres 16, Singapore).
   Ambil URL-nya ke berkas terpisah yang diabaikan git dan tidak dibaca Next.js:

   ```powershell
   neon env pull --file .env.neon -e DATABASE_URL,DATABASE_URL_UNPOOLED
   ```

   `DATABASE_URL` = pooled (untuk aplikasi), `DATABASE_URL_UNPOOLED` = direct (untuk migrasi dan salin data).
2. **Skema:** jalankan migrasi ke Neon dengan URL direct.

   ```powershell
   $env:PROD_DATABASE_URL = Read-Host "URL direct Neon"
   docker compose run --rm -e DATABASE_URL_DIRECT=$env:PROD_DATABASE_URL test bun run db:migrate
   ```

3. **Data:** salin isi database lokal ke Neon (sekali saja; skrip menolak bila Neon sudah berisi).

   ```powershell
   docker run --rm --network mlbb_default -e PROD_DATABASE_URL -e DATABASE_URL=postgres://mlbb:mlbb@db:5432/mlbb -v ./scripts:/s:ro postgres:16-alpine sh /s/copy-to-prod.sh
   ```

4. **Kunci produksi:** buat set kunci baru, terpisah dari yang lokal.

   ```powershell
   docker compose run --rm test bun run admin:keys --file .env.production.local
   ```

5. **Role database terbatas:** buat role `mlbb_web` (hanya baca, tanpa data admin) dan `mlbb_backup`
   (hanya baca) dengan `scripts/neon-roles.sh`. Cara menjalankannya ada di awal `scripts/neon-roles.sql`. URL untuk kedua role sama dengan URL Neon, hanya nama pengguna dan passwordnya diganti.
6. **Akun admin produksi:** `docker compose run --rm -e DATABASE_URL=$env:PROD_DATABASE_URL api bun run admin:create <nama>`.
   2FA disiapkan saat login pertama di situs online.
7. **Vercel:** daftar dengan akun GitHub, lalu _Add New Project_ dua kali dari repo ini.
   - Project **api**, Root Directory `backend`. Environment Variables: `DATABASE_URL` (URL pooled),
     `INTERNAL_API_KEY`, `ADMIN_JWT_PRIVATE_KEY`, `ADMIN_JWT_PUBLIC_KEY`, `ADMIN_DATA_KEY`
     (empat terakhir dari `.env.production.local`). Untuk tombol "Tarik data" di `/admin/rone`, tambahkan
     juga `RONE_MANUAL_PULL=on` dan `RONE_API_BASE_URL`. Bila Rone menolak permintaan dari Vercel,
     pakai upload file JSON di halaman yang sama.
   - Project **web**, Root Directory kosong. Environment Variables: `DATABASE_URL` (URL pooled dengan
     role `mlbb_web`),
     `INTERNAL_API_KEY` (sama dengan project api), `API_URL` (alamat project api, misalnya
     `https://nama-api.vercel.app`).
   - Semua variabel di atas hanya dicentang untuk environment **Production**, bukan Preview atau
     Development, supaya deployment percobaan dari branch lain tidak memegang kunci dan database produksi.
   - Di kedua project, _Settings > Deployment Protection_: aktifkan Vercel Authentication untuk Preview.
   - Di project **web**, _Firewall > Rules_: tambahkan aturan Rate Limit untuk path `/admin/login`,
     metode POST, misalnya 20 permintaan per menit per IP, aksi Deny. Ini lapisan tambahan di depan
     batas login yang sudah ada di backend.
   - Setelah nilainya dipindahkan, hapus `.env.production.local`.
8. **Cadangan:** di GitHub, _Settings > Secrets and variables > Actions_, isi `BACKUP_DATABASE_URL`
   (URL direct dengan role `mlbb_backup`) dan `BACKUP_PASSPHRASE` (acak, minimal 32 karakter, misalnya
   dari pengelola sandi; simpan juga di sana).
   Jalankan workflow `backup` sekali dari tab Actions.

### Merilis perubahan

Push ke `main` hanya menjalankan CI; situs online tidak berubah. Untuk merilis, buka tab _Actions_ di GitHub,
pilih `deploy`, lalu _Run workflow_ dari branch `main`. Workflow menunggu CI lulus, menjalankan migrasi Neon,
memasang backend lalu web di Vercel, dan mengecek situsnya. Migrasi berjalan sebelum kode baru terpasang, jadi
setiap migrasi harus tetap cocok dengan kode yang sedang online.

Sekali saja, buat Deploy Hook untuk branch `main` di kedua project Vercel (_Settings > Git > Deploy Hooks_),
lalu isi secret GitHub Actions berikut. Alamat hook sama rahasianya dengan password.

| Secret              | Isi                            |
| ------------------- | ------------------------------ |
| `VERCEL_HOOK_API`   | Deploy Hook project backend    |
| `VERCEL_HOOK_WEB`   | Deploy Hook project web        |
| `PROD_DATABASE_URL` | URL direct Neon, untuk migrasi |

Untuk membatalkan rilis, pakai _Instant Rollback_ di Vercel. Migrasi database tidak ikut dibatalkan.

Untuk memulihkan cadangan:

```sh
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in mlbb.dump.enc | pg_restore --no-owner -d <URL>
```

## Struktur

```
app/            halaman (Next.js App Router)
db/migrations/  migrasi SQL, 0000_init.sql = skema v2
db/schema.ts    tipe Drizzle, dihasilkan dari database
lib/db/         koneksi dan migrasi
backend/        backend API admin (login, izin, semua perubahan data admin)
scripts/        migrate, seed, ingest, copy-to-prod
tests/          unit, integration, e2e
```

## Status

- M0 Fondasi: berjalan lokal lewat Docker, skema v2 termigrasi, CI disiapkan.
- M1 Data masuk: sinkronisasi manual dari Rone Arena, halaman jadwal, hasil, dan detail match.
- M2 Halaman match lengkap, patch per week, form admin per game.
- M3 Admin aman: login, 2FA superadmin, backend API terpisah.
- M4 Halaman tim, pemain, liga, dan tentang data.
- M5 Rilis: sitemap, data terstruktur, Bun, konfigurasi Vercel dan Neon, cadangan mingguan.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript 7, Tailwind CSS 4, PostgreSQL 16, Drizzle, Vitest,
Playwright, Biome, Bun (pemasang paket), Hono (backend API), Docker Compose, GitHub Actions,
Vercel, Neon.

## Sumber data

Data via Rone Arena API. Data dari Liquipedia, lisensi CC-BY-SA 3.0. Data game milik Moonton.

## Lisensi

Kode berlisensi MIT (lihat `LICENSE`). Lisensi tidak mencakup data game, nama, ikon, atau logo.
