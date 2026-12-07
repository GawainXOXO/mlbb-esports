# Mengganti kontainer web tanpa situs lokal mati (misalnya setelah package.json berubah).
# 1. Bangun image baru, kontainer lama tetap jalan.
# 2. Nyalakan kontainer baru di sampingnya dan tunggu sampai sehat.
# 3. Baru hentikan kontainer lama. Proxy di port 3000 selalu meneruskan ke kontainer yang hidup.
# Bila kontainer baru gagal sehat, kontainer baru dibuang dan yang lama tetap melayani.
#
# Pemakaian (dari folder repo):  powershell -ExecutionPolicy Bypass -File scripts/swap-web.ps1

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

function Web-Ids { @(docker compose ps -q web) | Where-Object { $_ } }

$old = Web-Ids
Write-Host "Membangun image web baru (situs tetap jalan)..."
docker compose build web
if ($LASTEXITCODE -ne 0) { throw "Build gagal; kontainer lama tidak diubah." }

Write-Host "Menyalakan kontainer web baru di samping yang lama..."
docker compose up -d --no-deps --no-recreate --scale "web=$($old.Count + 1)" web
if ($LASTEXITCODE -ne 0) { throw "Kontainer baru gagal dinyalakan." }
$new = Web-Ids | Where-Object { $old -notcontains $_ }
if (-not $new) { throw "Kontainer baru tidak ditemukan." }

Write-Host "Menunggu kontainer baru sehat..."
$deadline = (Get-Date).AddMinutes(5)
do {
  Start-Sleep -Seconds 3
  $status = docker inspect --format "{{.State.Health.Status}}" $new
} while ($status -ne "healthy" -and $status -ne "unhealthy" -and (Get-Date) -lt $deadline)

if ($status -ne "healthy") {
  Write-Host "Kontainer baru tidak sehat ($status). Dibuang; yang lama tetap melayani."
  docker rm -f $new | Out-Null
  exit 1
}

# Pemanasan: kompilasi halaman utama di kontainer baru sebelum kontainer lama dilepas.
docker exec $new wget -qO- http://127.0.0.1:3000/ | Out-Null

if ($old) {
  Write-Host "Kontainer baru siap. Menghentikan kontainer lama..."
  docker stop $old | Out-Null
  docker rm $old | Out-Null
}
docker compose up -d --no-deps --no-recreate --scale web=1 web | Out-Null
Write-Host "Selesai. Situs di http://localhost:3000 tidak pernah mati selama penggantian."
