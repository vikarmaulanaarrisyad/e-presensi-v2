# Panduan Upload & Deploy E-Presensi GTK ke cPanel DomaiNesia

Panduan ini disusun khusus untuk **Shared Hosting cPanel DomaiNesia (Setup Node.js App / Phusion Passenger)**.

> **Penting:** Proses build (`next build`) dilakukan di **laptop/PC lokal**, bukan di cPanel, agar tidak kehabisan RAM (*Out of Memory*) di Shared Hosting.

---

## Prasyarat di cPanel DomaiNesia
1. Pastikan paket hosting Anda memiliki menu **Setup Node.js App** dengan versi **Node.js 20.x atau 22.x** (Next.js 16 membutuhkan Node.js >= 20.9).
2. Pastikan domain/subdomain Anda sudah mengaktifkan **SSL / HTTPS (AutoSSL / Let's Encrypt)** di cPanel.
   > **Wajib HTTPS:** Fitur **GPS (`Geolocation`)** dan **Kamera Selfie** pada portal guru hanya diizinkan oleh browser HP jika website diakses melalui `https://`.
3. Siapkan database **PostgreSQL**:
   - **Opsi A (PostgreSQL di cPanel DomaiNesia):** Buat database + user di menu **PostgreSQL Databases** lalu klik **Add User to Database** (beri semua privileges). Karena Next.js berjalan di server cPanel yang sama, koneksi bisa langsung memakai `127.0.0.1:5432`.
   - **Opsi B (PostgreSQL Cloud — Neon.tech / Supabase):** Cocok jika ingin database terpisah dan juga mudah diakses dari lokal.

---

## Langkah 1 — Kemas File Siap Upload di Laptop
1. Tutup dulu server lokal `npm run dev` jika masih berjalan.
2. Buka PowerShell di folder `web/`, lalu jalankan:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\prepare-cpanel-deploy.ps1
   ```
3. Skrip akan menjalankan `next build` dan menghasilkan file **`web/deploy-domainesia.zip`** (berisi `.next`, `public`, `prisma`, `server.js`, `package.json`, `package-lock.json`, `next.config.ts` — tanpa `node_modules` dan tanpa `.next/cache`).

---

## Langkah 2 — Upload & Ekstrak di cPanel File Manager
1. Login ke **cPanel DomaiNesia** → buka **File Manager**.
2. Buat folder baru di direktori root akun Anda (di luar `public_html`), misalnya:
   ```
   /home/USER_CPANEL/epresensi
   ```
3. Masuk ke folder `epresensi` → klik **Upload** → unggah `deploy-domainesia.zip`.
4. Klik kanan `deploy-domainesia.zip` → pilih **Extract** (ekstrak langsung di dalam folder `epresensi`), lalu hapus file `.zip`-nya agar hemat ruang disk.

---

## Langkah 3 — Buat File `.env` Produksi di cPanel
Di dalam folder `/home/USER_CPANEL/epresensi`, klik **+ File** dan buat file bernama `.env` (aktifkan *Show Hidden Files* di Settings File Manager agar `.env` terlihat), lalu isi:

```env
# --- OPSI A: Jika pakai PostgreSQL cPanel DomaiNesia ---
DATABASE_URL="postgresql://PREFIX_USER:PASSWORD_DB@127.0.0.1:5432/PREFIX_NAMADB?schema=public&sslmode=disable"
DIRECT_URL="postgresql://PREFIX_USER:PASSWORD_DB@127.0.0.1:5432/PREFIX_NAMADB?schema=public&sslmode=disable"

# --- OPSI B: Jika pakai Neon.tech / Supabase ---
# DATABASE_URL="postgresql://..."
# DIRECT_URL="postgresql://..."

# --- Wajib: Rahasia & Domain Produksi (Ganti dengan string acak panjang!) ---
NEXTAUTH_SECRET="ganti-dengan-minimal-32-karakter-acak-rahasia"
NEXTAUTH_URL="https://domainanda.com"
AUTH_TRUST_HOST="true"
JWT_SECRET="ganti-dengan-minimal-32-karakter-acak-lainnya"

# --- Opsional: Email Reset Kata Sandi (Resend API) ---
RESEND_API_KEY=""
MAIL_FROM="E-Presensi GTK <no-reply@domainanda.com>"

# --- Opsional: Integrasi Google Drive Madrasah ---
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
```

> **Tips Password DB:** Jika password database mengandung karakter khusus seperti `@`, `#`, `/`, `%`, atau `!`, ubah ke format URL-encode (misal `@` → `%40`, `#` → `%23`).

---

## Langkah 4 — Konfigurasi "Setup Node.js App" di cPanel
1. Buka menu **Setup Node.js App** di cPanel → klik **Create Application**.
2. Isi pengaturan berikut:
   - **Node.js version:** `20.x` atau `22.x` (pilih yang >= `20.9`)
   - **Application mode:** `Production`
   - **Application root:** `epresensi`
   - **Application URL:** pilih domain atau subdomain Anda (misal `absen.madrasah.sch.id`)
   - **Application startup file:** `server.js`
3. Klik **Create**.
4. Setelah aplikasi terbentuk, klik tombol **Run NPM Install**.
   - Tunggu sampai selesai (proses ini menginstal `node_modules` versi Linux di `nodevenv`). Proses `prisma generate` dijalankan pada Langkah 5 dari folder aplikasi agar `prisma/schema.prisma` terbaca.

---

## Langkah 5 — Buat Tabel Database & Akun Awal
1. Di halaman **Setup Node.js App**, salin perintah **Enter to the virtual environment** yang tampil di kotak paling atas (contoh: `source /home/USER_CPANEL/nodevenv/epresensi/20/bin/activate && cd /home/USER_CPANEL/epresensi`).
2. Buka menu **Terminal** di cPanel, tempel perintah tersebut, lalu tekan Enter.
3. Jalankan perintah berikut untuk membuat seluruh tabel di PostgreSQL:
   ```bash
   npx prisma generate
   npx prisma db push
   ```
4. *(Opsional — untuk data demo & akun awal)* Jalankan seed:
   ```bash
   node prisma/seed.js
   ```
   *(Menggunakan Node.js murni tanpa `tsx`, sehingga bebas error `spawn tsx EACCES` di CloudLinux/cPanel)*
5. Kembali ke menu **Setup Node.js App** → klik tombol **Restart**.

---

## Langkah 6 — Verifikasi Akhir
1. Buka `https://domainanda.com/guru/login` di HP/browser.
2. Pastikan ikon gembok **HTTPS** aktif.
3. Coba login dengan akun guru/admin MI Ikhsaniyah Lebeteng (atau `superadmin@kemenag.go.id` / `Password123!` jika memakai seed) lalu segera ubah kata sandinya dari menu **Profil → Ubah Kata Sandi**.
4. Pastikan izin **Lokasi (GPS)** dan **Kamera** muncul normal di HP.

### Troubleshooting Umum di DomaiNesia
- **Error `503 Service Unavailable` / Aplikasi crash:** Cek log error di file `stderr.log` pada folder `epresensi` (atau cPanel → Metrics → Errors).
- **Error `Could not find Prisma Schema` saat `Run NPM Install`:** Ini terjadi karena cPanel menjalankan `npm install` di dalam folder `nodevenv/.../lib` (bukan di folder aplikasi), sehingga script `"postinstall": "prisma generate"` tidak menemukan `prisma/schema.prisma`. Pastikan `"postinstall"` di `package.json` hanya menjalankan `prisma generate` jika `prisma/schema.prisma` ada (atau hapus sementara baris `postinstall`), lalu jalankan `npx prisma generate` lewat **Terminal** di Langkah 5.
- **Error `PrismaClientInitializationError`:** Pastikan `npx prisma generate` sudah dijalankan di Terminal virtual environment cPanel.
- **Error `Invalid host / untrusted host` saat login:** Pastikan `NEXTAUTH_URL="https://domainanda.com"` (tanpa garis miring `/` di akhir) dan `AUTH_TRUST_HOST="true"` sudah terisi di `.env`, lalu **Restart** Node.js App.
- **Update kode di masa depan:** Cukup jalankan ulang `scripts\prepare-cpanel-deploy.ps1`, upload & ekstrak `deploy-domainesia.zip` menimpa file lama (file `.env` aman karena tidak ikut di dalam zip), lalu klik **Restart** di Setup Node.js App.
