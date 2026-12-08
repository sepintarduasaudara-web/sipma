# SIM-MADRASAH · Tahap 1 · Panduan Instalasi

Cakupan Tahap 1: login 5 peran (dari desain Stitch), dashboard admin, master data Guru & Staf, Siswa, Kelas, Mata Pelajaran, dan Tahun Akademik, lengkap dengan impor dan ekspor Excel serta reset sandi.

## Bagian A · Backend (Google Apps Script)

1. Buka https://script.google.com → **Proyek Baru**. Beri nama `SIM-MADRASAH`.
2. Hapus isi `Code.gs` default. Buat berkas baru dan beri nama persis seperti berikut, lalu tempel isinya:
   - `Kode` (dari `backend/Kode.gs`)
   - `Setup` (dari `backend/Setup.gs`)
   Berkas `appsscript.json` tidak perlu diubah.
3. Pilih fungsi **`setupAppEnvironment`** di dropdown, klik **▶ Run**, lalu berikan izin saat diminta.
4. Buka **Execution log** (Ctrl+Enter). Catat dua hal:
   - Username dan sandi Super Administrator (`admin`). Log ini hanya tampil sekali.
   - Tautan Spreadsheet database.
5. Deploy: **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Klik **Deploy**, lalu salin **URL Web App** (berakhiran `/exec`).

> Setiap kali kode backend diubah, buat **New deployment** baru agar perubahan berlaku.

## Bagian B · Frontend (GitHub Pages)

1. Buka `frontend/js/config.js` dan ganti `GANTI_DENGAN_ID_DEPLOYMENT` dengan URL Web App dari langkah A5.
2. Unggah seluruh isi folder `frontend/` ke repositori GitHub, misalnya `sim-madrasah`.
3. Repositori → **Settings → Pages** → Source: `main` / root. Setelah beberapa menit, aplikasi tersedia di alamat `https://<username>.github.io/sim-madrasah/`.

   Jika berkas berada di dalam folder `frontend/`, pilih folder itu sebagai sumber, atau pindahkan isinya ke root repositori.

## Bagian C · Uji Cepat

1. Masuk dengan peran **Super Administrator**, username `admin`, dan sandi dari log.
2. Simpan sandi tersebut dengan aman. Fitur ganti sandi mandiri belum ada di Tahap 1; untuk sementara, admin dapat membuat sandi baru lewat **Reset sandi** pada data akun.
3. Tambah Tahun Akademik dengan status **Aktif**, lalu tambah Kelas dan Mata Pelajaran.
4. Tambah Guru dan Siswa. Sandi awal akun baru ditampilkan sekali; salin atau catat.
5. Coba impor: unduh berkas Excel dengan tombol **Ekspor Excel**, ubah isinya, lalu impor kembali. Kolom `roles` berisi kode peran dipisah koma, misalnya `GR,WL`.

## Catatan Penting

- **Peran per kartu login:** Super Administrator (SA, KM), Guru & Wali Kelas (GR, WL, BK, PU), Operator / Tata Usaha (OP, TU, AD, WK, PP), Bendahara Madrasah (BN), dan Siswa / Wali Siswa (SW, WS). Pemetaan KM dan AD perlu dikonfirmasi.
- **Keamanan:** sandi di-hash dengan salt, sesi bertoken HMAC berlaku 12 jam, dan akun terkunci 15 menit setelah 5 kali gagal masuk. Rahasia hanya tersimpan di Script Properties.
- **Batas yang belum ada di Tahap 1:** presensi, LMS, CBT, keuangan, BK, BOS, SPMB, CMS, WhatsApp, dan Face ID. Modul-modul ini mengikuti tahap berikutnya sesuai PRD.
