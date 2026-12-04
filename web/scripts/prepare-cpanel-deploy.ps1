# ==============================================================================
# Skrip Packaging Deploy Next.js ke cPanel DomaiNesia
# Menjalankan production build di laptop (hemat RAM hosting), lalu mengemas
# file runtime saja ke dalam deploy-domainesia.zip siap upload ke File Manager.
# ==============================================================================

param(
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"

$WebDir = Split-Path -Parent $PSScriptRoot
Set-Location $WebDir

Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  Persiapan Paket Upload cPanel DomaiNesia" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan

# 1. Jalankan Next.js production build secara lokal (--webpack untuk stabilitas optimal di Windows/cPanel)
if (-not $SkipBuild) {
    Write-Host "`n[1/4] Menjalankan Next.js production build..." -ForegroundColor Yellow
    node .\node_modules\next\dist\bin\next build --webpack
    if ($LASTEXITCODE -ne 0) {
        Write-Host "ERROR: Build gagal! Perbaiki error build terlebih dahulu." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "`n[1/4] Melewati build (menggunakan hasil .next yang sudah selesai)..." -ForegroundColor Yellow
}

# 2. Siapkan folder staging bersih
$StagingDir = Join-Path $WebDir ".deploy-staging"
$ZipPath = Join-Path $WebDir "deploy-domainesia.zip"

Write-Host "`n[2/4] Membersihkan folder staging lama..." -ForegroundColor Yellow
if (Test-Path $StagingDir) { Remove-Item -Recurse -Force $StagingDir }
if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
New-Item -ItemType Directory -Path $StagingDir | Out-Null

# 3. Salin file runtime yang dibutuhkan di cPanel (TANPA node_modules, TANPA .next/cache, TANPA .env lokal)
Write-Host "`n[3/4] Menyalin file produksi..." -ForegroundColor Yellow

$SingleFiles = @(
    "server.js",
    "package.json",
    "package-lock.json",
    "next.config.ts",
    ".env.example"
)

foreach ($file in $SingleFiles) {
    $src = Join-Path $WebDir $file
    if (Test-Path $src) {
        Copy-Item $src -Destination $StagingDir
    }
}

# Salin folder public & prisma
Copy-Item (Join-Path $WebDir "public") -Destination (Join-Path $StagingDir "public") -Recurse
Copy-Item (Join-Path $WebDir "prisma") -Destination (Join-Path $StagingDir "prisma") -Recurse

# Salin .next TANPA cache dan dev (menghemat ratusan MB!)
$NextSrc = Join-Path $WebDir ".next"
$NextDest = Join-Path $StagingDir ".next"
New-Item -ItemType Directory -Path $NextDest | Out-Null

Get-ChildItem -Path $NextSrc | Where-Object {
    $_.Name -notin @("cache", "dev", "trace")
} | ForEach-Object {
    Copy-Item $_.FullName -Destination (Join-Path $NextDest $_.Name) -Recurse
}

# 4. Kompres menjadi ZIP siap upload (.NET ZipFile memastikan folder .next & .env.example ikut terkemas sempurna)
Write-Host "`n[4/4] Mengemas menjadi deploy-domainesia.zip..." -ForegroundColor Yellow
$ProgressPreference = "SilentlyContinue"
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $StagingDir,
    $ZipPath,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

# Hapus staging sementara
Remove-Item -Recurse -Force $StagingDir

$ZipSizeMb = [math]::Round((Get-Item $ZipPath).Length / 1MB, 2)
Write-Host "`nSELESAI!" -ForegroundColor Green
Write-Host "File siap upload: $ZipPath ($ZipSizeMb MB)" -ForegroundColor Green
Write-Host "Ikuti panduan di DEPLOY_DOMAINESIA.md untuk mengupload ke cPanel DomaiNesia." -ForegroundColor Cyan
