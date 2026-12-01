# Audit UI, UX, Fungsionalitas & Rencana Perubahan — Relink

Dokumen ini merangkum hasil audit menyeluruh aplikasi **Relink** (Landing Page, Autentikasi, Dashboard UMKM/Perusahaan, Dashboard Mitra/Pekerja, dan integrasi Supabase) berdasarkan pemeriksaan kode sumber aktual serta perbandingannya dengan `prd,deisgn,agent.md/prd.md` dan `prd,deisgn,agent.md/DESIGN.md`.

---

## 1. Ringkasan Status Saat Ini

### Fitur yang Sudah Berjalan Baik
- **Landing Page & Routing (`src/App.jsx`, `src/lib/routes.js`)**: Halaman utama UMKM (`/`), edukasi pekerja (`/pekerja`), halaman masuk/daftar/reset password (`/masuk`, `/daftar`, `/reset-password`), serta rute langsung dashboard sudah berjalan konsisten.
- **Autentikasi & Keamanan Sesi (`src/components/auth/AuthPage.jsx`, `src/hooks/useIdleLogout.js`)**: Registrasi, login, lupa & reset kata sandi via Supabase Auth, validasi 4 kriteria kata sandi secara real-time, login cepat akun demo, serta *auto-logout* setelah 1 jam *idle*.
- **Onboarding & Verifikasi Mitra (`src/components/common/OnboardingScreen.jsx`, `src/components/dashboard-pekerja/WorkerVerification.jsx`)**: Pengenalan fitur tersimpan ke metadata Supabase Auth, dan formulir data diri mitra (nama, domisili, status perkawinan, NIK 16 digit, nama ibu kandung) tersimpan ke tabel `worker_verifications`.
- **Alur Tugas & Konektivitas Lintas Portal (`ClientDashboard.jsx`, `WorkerDashboard.jsx`, `databaseService.js`)**:
  - UMKM memposting tugas → masuk tabel `tasks` & `escrow_transactions` Supabase → otomatis tampil di menu **Peluang Tugas** Mitra lewat Supabase Realtime (`postgres_changes`).
  - Mitra mengambil tugas → status & `worker_id` ter-update di Supabase.
  - Mitra mengunggah bukti kerja → tersimpan ke tabel `proofs_of_work` + status `tasks` berubah ke `review` → muncul di kolom **Tunggu Review** & notifikasi lonceng UMKM.
  - UMKM menyetujui (ACC) bukti kerja → `proofs_of_work` ditandai disetujui, `tasks` menjadi `completed`, `escrow_transactions` menjadi `released`, dan total saldo pekerja otomatis bertambah secara real-time.
- **Pengaturan, Pusat Bantuan, & Ekspor Mutasi**:
  - Simpan profil & preferensi UMKM ke `profiles` & `user_settings`.
  - Kirim tiket bantuan ke `support_tickets`.
  - Unduh rekap mutasi transaksi escrow format `.csv` di `DanaEscrowView.jsx`.
- **Catatan Pengecualian Statis**:
  - Pencairan dana langsung ke rekening/e-wallet pekerja atau integrasi payment gateway riil (`TarikDanaModal.jsx` / `handleWithdrawConfirm`) sengaja tetap dibuat **statis/simulasi**, sedangkan perhitungan **total saldo** dan status transaksi escrow tetap dinamis.

---

## 2. Temuan Audit User Interface (UI)

| No | Area / File | Temuan Masalah | Dampak UI |
|---|---|---|---|
| UI-1 | `src/components/dashboard-pekerja/views/WorkerBerandaView.jsx` | Tombol titik tiga (`CardDots`, `...`) pada 4 kartu statistik & 3 kartu keuangan tidak memiliki `onClick` / menu opsi. | Tombol terlihat interaktif saat *hover*, tetapi tidak melakukan apa pun ketika diklik. |
| UI-2 | `src/components/dashboard-perusahaan/views/PostingTugasView.jsx` & `ClientDashboard.jsx` & `src/lib/databaseService.js` | Kartu Tier di form menampilkan tarif `Rp35.000` / `Rp45.000` / `Rp60.000` dan ringkasan menampilkan **Biaya Layanan Escrow: Rp2.500**, sedangkan kalkulasi `estimatedBudget` tidak berubah saat memilih Tier dan `insertEscrowToDb` memakai `platformFee: 4000` + `guaranteeFee: 1000`. | Angka estimasi tarif di form posting tugas dan di ledger escrow tidak sinkron. |
| UI-3 | `ClientDashboard.jsx` & `WorkerDashboard.jsx` | Lencana pintasan keyboard `⌘ K` di kotak pencarian topbar hanya elemen visual statis tanpa *event listener* keyboard. | Pengguna yang menekan `Ctrl+K` / `Cmd+K` tidak diarahkan ke kolom pencarian. |
| UI-4 | `DataTugasView.jsx`, `EscrowDetailModal.jsx`, `TaskDetailModal.jsx`, `TaskDetailView.jsx` | Masih terdapat dialog `alert()` bawaan browser (validasi edit judul & tombol unduh bukti/dokumen). | Merusak konsistensi desain modern aplikasi yang sudah memakai toast/modal kustom. |

---

## 3. Temuan Audit User Experience (UX)

| No | Area / File | Temuan Masalah | Dampak UX |
|---|---|---|---|
| UX-1 | `src/components/dashboard-perusahaan/ClientDashboard.jsx` (Mobile Bottom Nav) | Navigasi bawah mobile hanya berisi 5 menu (`Beranda`, `Kanban`, `Posting`, `Radar`, `Escrow`). Menu **Data Tugas** tidak memiliki akses di tampilan mobile (`<= 992px` karena sidebar tersembunyi). | Pengguna mobile tidak dapat membuka tabel **Data Tugas**. |
| UX-2 | `src/components/dashboard-perusahaan/ClientDashboard.jsx` | Input pencarian global di topbar (`searchQuery`) baru memfilter daftar kartu di menu **Kanban**, belum memfilter menu **Data Tugas**, **Radar Mitra**, atau **Dana Escrow**. | Pengguna mengira pencarian global rusak saat mengetik di luar halaman Kanban. |
| UX-3 | `src/components/dashboard-pekerja/modals/TarikDanaModal.jsx` | Nilai awal nomor akun (`0812-3456-7890`) dan nama pemilik rekening (`Dimas Prasetyo`) masih *hardcoded*. | Pengguna asli harus menghapus data default demo secara manual tiap ingin mencoba tarik saldo. |
| UX-4 | `src/components/dashboard-perusahaan/views/PostingTugasView.jsx` & `databaseService.js` | Form belum menyediakan input **Alamat Lokasi Tugas** dan **Tenggat Waktu**; `insertTaskToDb` mengisi default `'Toko Kue Bu Rina, Tebet'` dan `'Hari ini, 18:00 WIB'`. | Akun UMKM baru tidak dapat menentukan lokasi toko dan jam tenggat aktual saat memposting tugas. |
| UX-5 | `src/components/dashboard-perusahaan/views/RadarMitraView.jsx` | Tombol **"Pilih Mitra Ini"** hanya mengisi judul tugas menjadi *"Bantuan Jasa bersama ..."* tanpa mengaitkan mitra tersebut pada form posting tugas. | Pengguna mengira mitra sudah di-*assign*, padahal tugas tetap berstatus *"Menunggu Mitra"*. |

---

## 4. Temuan Audit Fungsionalitas & Gap terhadap PRD

### Bug & Kekurangan Fungsional
1. **Bug Filter Tab "Tim Tandem" (`PeluangTugasView.jsx` & `WorkerDashboard.jsx`)**
   - `PeluangTugasView.jsx` menyaring tab `tandem` dengan kondisi `jobTag.includes('Tandem')`, namun `mapTaskToAvailableJob` di `WorkerDashboard.jsx` tidak pernah menyertakan kata `'Tandem'` di properti `tag` (hanya `'Instan (Tier ...)'` atau `'Buka di Tier ...'`). Akibatnya, tugas Tandem dari UMKM tidak muncul di tab **Tim Tandem**.
2. **Check-in Lokasi Belum Tersinkron ke Supabase (`WorkerDashboard.jsx`)**
   - `handleCheckInArrived` hanya memperbarui state lokal pekerja (`currentStepIndex: 2`). UMKM belum mendapatkan pembaruan real-time ketika pekerja sudah tiba di lokasi.
3. **Koordinat GPS Bukti Kerja Masih Statis (`ProofHandoverModal.jsx`)**
   - `gpsLocation` masih *hardcoded* `'-6.1754, 106.8272 (Verified)'`, belum menggunakan `navigator.geolocation` browser (dengan fallback aman jika izin ditolak).
4. **Grafik Jam Kerja & Kepatuhan K3 Akun Non-Demo (`WorkerBerandaView.jsx`)**
   - Untuk akun pekerja terdaftar (`!isDemoAccount`), `dailyWorkload` selalu kosong (`[]`) dan kartu **KEPATUHAN K3** selalu menampilkan `'-'`, bahkan setelah pekerja lulus Micro-Assessment atau menyelesaikan tugas.
5. **Nomor WhatsApp Klien Statis (`WorkerDashboard.jsx`)**
   - Properti `clientPhone` pada tugas aktif masih memakai `'0812-9876-5432'` *hardcoded*, belum mengambil nomor HP asli dari profil UMKM pembuat tugas.
6. **Tombol Unduh Bukti & Dokumen Masih Dummy (`EscrowDetailModal.jsx`, `TaskDetailModal.jsx`, `TaskDetailView.jsx`)**
   - Tombol *"Unduh Bukti Transaksi (PDF)"* dan unduh dokumen SOP masih memicu `alert()`, belum menghasilkan berkas unduhan nyata.

### Gap Fitur MVP di `prd.md`
- **FR-406 — Rating & Ulasan Dua Arah**: Belum ada alur pemberian rating dan ulasan antara UMKM dan Mitra setelah dana dilepas.
- **FR-407 — Kenaikan Tier Otomatis**: Belum ada evaluasi otomatis naik dari Tier 1 → Tier 2 (minimal 5 tugas selesai + rating ≥ 4.7) maupun Tier 2 → Tier 3.
- **FR-204 — Peta Geofencing Interaktif**: Menu Radar Mitra masih berupa grid kartu tanpa peta interaktif atau filter jarak/tier/keahlian.
- **FR-603 — Panel Admin Relink**: Belum ada halaman khusus role `admin` untuk menyetujui status verifikasi KTP mitra (`worker_verifications`: `submitted` → `verified`) serta menengahi sengketa (`support_tickets` & `escrow_transactions`).
- **FR-101 / FR-102 / FR-105 / FR-405**: Login saat ini memakai Email + Password (bukan OTP SMS), verifikasi identitas berupa form teks NIK (bukan unggah foto KTP + kamera *liveness*/video), dan chat mengarah ke WhatsApp eksternal (bukan chat in-app).

---

## 5. Rencana Perubahan (Actionable Plan)

### Fase 1 — Perbaikan Bug & Sinkronisasi Cepat (Prioritas Tinggi) *(Selesai)*
- [x] **Posting Tugas & Sinkronisasi Biaya (`PostingTugasView.jsx`, `ClientDashboard.jsx`, `databaseService.js`)**
  - Tambahkan input **Lokasi Tugas** (auto-fill dari alamat Pengaturan UMKM) dan **Tenggat Waktu** pada formulir posting tugas.
  - Samakan logika tarif per Tier (Tier 1 / 2 / 3) serta biaya layanan escrow (`Rp2.500`) antara tampilan ringkasan biaya dan data yang disimpan ke `escrow_transactions`.
- [x] **Perbaikan Filter Tandem & Data Pekerja (`WorkerDashboard.jsx`, `PeluangTugasView.jsx`, `WorkerBerandaView.jsx`, `TarikDanaModal.jsx`, `ProofHandoverModal.jsx`, `PekerjaanSayaView.jsx`)**
  - Sertakan status `isTandem` / tag `'Tandem'` di `mapTaskToAvailableJob` agar tab **Tim Tandem** berfungsi.
  - Tampilkan alamat tugas aktual dan hapus fallback nomor telepon/PIC hardcoded pada lokasi tugas pekerja.
  - Hitung kartu **Kepatuhan K3** dan data **Statistik Jam Kerja** dari tugas selesai dan kelulusan kuis milik akun non-demo.
  - Isi default `accountNumber` & `accountHolder` pada `TarikDanaModal.jsx` sesuai `workerProfile`.
  - Ambil koordinat GPS asli lewat `navigator.geolocation` saat serah terima bukti kerja (dengan *fallback* aman).
- [x] **Pembersihan UI Mati & `alert()` (`downloadHelper.js`, `EscrowDetailModal.jsx`, `TaskDetailModal.jsx`, `TaskDetailView.jsx`, `EditTaskModal.jsx`, `DataTugasView.jsx`)**
  - Ganti seluruh `alert()` unduhan dokumen/bukti dan validasi dengan file unduhan nyata serta toast/error inline.
  - Aktifkan shortcut keyboard `Ctrl+K` / `Cmd+K` untuk fokus ke input pencarian topbar.
  - Hapus tombol dekoratif `CardDots` (`...`) tanpa aksi di `WorkerBerandaView.jsx`.

### Fase 2 — Penyempurnaan UX & Navigasi Mobile *(Selesai)*
- [x] **Akses Navigasi Mobile Lengkap (`ClientDashboard.jsx`)**
  - Sediakan akses ke **Data Tugas** langsung di `.mobile-bottom-nav` serta dropdown menu profil UMKM.
- [x] **Pencarian Global Lintas Menu (`ClientDashboard.jsx`, `DataTugasView.jsx`, `RadarMitraView.jsx`)**
  - Teruskan `searchQuery` topbar agar memfilter baris pada `DataTugasView`, kartu pada `RadarMitraView`, dan ledger pada `DanaEscrowView`.
- [x] **Filter & Penugasan di Radar Mitra (`RadarMitraView.jsx`, `PostingTugasView.jsx`)**
  - Tambahkan filter berdasarkan Tier, status *Siap Kerja Instan*, serta kotak pencarian; serta pre-select info mitra yang diundang saat tombol **"Pilih Mitra Ini"** diklik.

### Fase 3 — Pemenuhan Fitur PRD Lanjutan (Opsional / Pengembangan Lanjut)
- [ ] **Rating & Ulasan Dua Arah + Auto-Tier (`FR-406`, `FR-407`)**
  - Tambahkan tabel `reviews` di Supabase, modal pemberian rating setelah pekerjaan selesai, serta kalkulasi otomatis kenaikan Tier 1 → Tier 2 → Tier 3.
- [ ] **Panel Admin Relink (`FR-603`)**
  - Buat portal khusus `admin` untuk meninjau `worker_verifications` dan menyelesaikan mediasi sengketa (`support_tickets` & `escrow_transactions`).
