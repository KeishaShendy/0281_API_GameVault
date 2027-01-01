# GameVault REST API

Backend REST API berbasis **Node.js**, **Express.js**, dan **MySQL (XAMPP)** untuk aplikasi mobile Android **GameVault: Aplikasi Jurnal dan Manajemen Koleksi Game**.

## Informasi Repositori
- **API Repository:** `0281_API_GameVault`
- **Mobile Repository:** `0281_GameVault`
- **Database:** MySQL XAMPP (`gamevault`) — 4 entitas relasional (`users`, `genres`, `games`, `journals`) + 1 tabel teknis sesi (`user_sessions`)

---

## Status Fitur (Feature Checklist)
- [x] Autentikasi & Otorisasi JWT (`Register`, `Login`, `Refresh Token Rotation`, `Logout`, *Role-Based Access*)
- [x] CRUDS 1 — Manajemen Pengguna & Profil (`users`)
- [x] CRUDS 2 — Manajemen Data Master Genre (`genres`)
- [x] CRUDS 3 — Manajemen Katalog Judul Game (`games`)
- [x] CRUDS 4 — Manajemen Jurnal & Review Bermain (`journals`)

---

## Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan backend **GameVault REST API** berdasarkan riwayat git commit:

### 📅 Pertemuan 10 (Minggu 1 — 26 November 2026)
- **Inisialisasi & Setup Environment** (`13d21ac`): Inisialisasi proyek Node.js dan Express.js, instalasi dependensi (`express`, `pg`, `dotenv`, `cors`), serta konfigurasi `.gitignore` dan `.env.example`.
- **Skema Basis Data Awal** (`932512c`): Pembuatan skema DDL 4 tabel relasional (`users`, `genres`, `games`, `journals`) pada database `gamevault` beserta data awal (*seeder*) master `genres`.
- **Koneksi Server & Database** (`c3a7924`): Implementasi koneksi *pool* database (`config/db.js`) dan *endpoint* pengecekan status server (`index.js`).

### 📅 Pertemuan 11 (Minggu 2 — 3 Desember 2026)
- **Migrasi MySQL XAMPP & Auth Opaque Token**: Migrasi basis data dari PostgreSQL ke MySQL (XAMPP) dengan skema `gamevault` (`users`, `genres`, `games`, `journals`, `user_sessions`), serta implementasi autentikasi REST API dengan Opaque Access Token, Opaque Refresh Token, Refresh Token Rotation, dan Logout (`/api/auth/register`, `/login`, `/refresh`, `/logout`, `/api/users/me`).

### 📅 Pertemuan 12 (Minggu 3 — 10 Desember 2026)
- **Penyelarasan Skema Basis Data & Konfigurasi API** (`e2d84dc`): Penyesuaian `database.sql` menjadi 5 tabel dan 41 atribut sesuai SRS Final v1.3 (penghapusan kolom opaque access token pada `user_sessions`), pembaruan konfigurasi JWT pada `.env.example`, serta penambahan format respons JSON standar `{success, message, data}` pada `utils/responseHelper.js`.
- **Migrasi Autentikasi JWT HS256 & Fondasi Profil** (`a10c85b`): Implementasi JWT Access Token (HS256) dengan pemeriksaan role terkini di tabel `users`, transaksi atomik Refresh Token Rotation beserta reuse detection, kontrak `POST /api/auth/logout` (`Bearer` + `refresh_token`), serta endpoint `GET` dan `PUT /api/users/me`.

### 📅 Pertemuan 13 (Minggu 4 — 16 Desember 2026)
- **CRUDS 1 Manajemen Pengguna Admin** (`309fc4c`): Penambahan endpoint `GET /api/users?search=`, `GET /api/users/:id`, `POST /api/users`, `PUT /api/users/:id`, dan `DELETE /api/users/:id` khusus Admin dengan proteksi penolakan `403` saat Admin menghapus atau menurunkan peran akunnya sendiri serta pencabutan sesi aktif saat kata sandi atau peran diubah.
- **CRUDS 2 Manajemen Data Master Genre** (`010f346`): Implementasi endpoint `GET /api/genres?search=`, `GET /api/genres/:id`, `POST /api/genres`, `PUT /api/genres/:id`, dan `DELETE /api/genres/:id` dengan validasi keunikan nama (`409`) serta proteksi relasi Foreign Key (`409 Conflict`) apabila genre masih digunakan pada katalog game.
- **CRUDS 3 Manajemen Katalog Judul Game** (`6791ffd`): Implementasi endpoint `GET /api/games?search=&genre_id=` (`JOIN genres`), `GET /api/games/:id`, `POST /api/games`, `PUT /api/games/:id`, dan `DELETE /api/games/:id` dengan validasi dinamis tahun rilis (`1970` s.d. tahun berjalan + 1), pencegahan duplikasi `(title, platform)`, serta proteksi relasi Foreign Key (`409 Conflict`) terhadap tabel `journals`.
- **Pembaruan Dokumentasi Pertemuan 13** (`695f191`): Pembaruan status fitur dan progres mingguan pada `README.md`.

### 📅 Pertemuan 14 (Minggu 5 — 24 Desember 2026)
- **CRUDS 4 Manajemen Jurnal & Review Bermain** (`dc03e40`): Implementasi `controllers/journalController.js`, `routes/journalRoutes.js`, dan pendaftaran rute `/api/journals` pada `index.js` untuk endpoint `GET /api/journals?search=&play_status=&rating=&game_id=&user_id=` (`JOIN games` & `users`), `GET /api/journals/:id`, `POST /api/journals`, `PUT /api/journals/:id`, dan `DELETE /api/journals/:id`. Dilengkapi pengisian `user_id` otomatis dari JWT, validasi input (`entry_title` ≤ 120 karakter, `review_content` wajib, `rating` 1–5, `play_status` enum `PLAYING`/`COMPLETED`/`ON_HOLD`/`DROPPED`, `play_hours` ≥ 0, format `played_date` `YYYY-MM-DD`), isolasi kepemilikan data untuk `GAMER`, proteksi `403 Forbidden` saat `ADMIN` mencoba mengedit jurnal pengguna lain, serta hak moderasi hapus (`DELETE`) oleh `ADMIN` yang telah diuji di Postman.
- **Pembaruan Dokumentasi Pertemuan 14** (`0e509c2`): Pembaruan status fitur dan progres mingguan Pertemuan 14 pada `README.md`.
- **Penyelarasan SRS pada           `journals`** (`b538716`): Penambahan middleware `requireRole('GAMER')` pada `POST` dan `PUT /api/journals` agar `ADMIN` ditolak `403 Forbidden`, dukungan parameter query resmi `status` (dengan *fallback* ke `play_status`), serta batas maksimum `play_hours` sebesar `99999.9` sesuai tipe `DECIMAL(6,1)`.

### 📅 Pertemuan 15 (Minggu 6 — 30 Desember 2026)
- **Pengetatan Validasi Token, Autentikasi, Profil & Manajemen User** (`9c663e4`): Penguatan `middleware/authMiddleware.js` (pengecekan tipe header `Authorization` *Bearer* 2 bagian dan `parsePositiveInt` ketat untuk `decoded.sub`), `controllers/authController.js`, dan `controllers/userController.js` — mencakup perlindungan tipe payload JSON non-string, larangan angka pada `full_name` (2–100 karakter, min. 2 huruf), validasi `username` (3–50 karakter, wajib huruf, tanpa `..` atau spasi), `email` (maks. 100 karakter, *lowercase*), batas kata sandi 8–72 karakter sesuai `bcrypt` tanpa spasi awal/akhir, validasi `identifier` saat login, pengecekan duplikasi *case-insensitive* (`LOWER`), validasi format `refresh_token` pada `/refresh` dan `/logout` (maks. 256 karakter tanpa spasi), batas panjang query `search` (maks. 100 karakter), serta penolakan perubahan peran lewat `/api/users/me`.
- **Allowlist Simbol, Validasi Tanggal/Durasi & Escape `LIKE`** (`f5c25ea`): Pembaruan `controllers/genreController.js`, `controllers/gameController.js`, dan `controllers/journalController.js` — mencakup larangan angka dan tanda beruntun (`--`, `//`, `&&`) pada nama genre, *allowlist* tanda baca umum pada `title`, `platform`, `developer`, dan `entry_title`, pemblokiran karakter kontrol serta simbol ``< > { } \ ` ^ ~`` pada `description`, `synopsis`, dan `review_content` (ulasan 10–5.000 karakter, min. 3 huruf), validasi `release_year` wajib 4 digit (`1970` s.d. tahun berjalan + 1), `play_hours` presisi maks. 1 desimal (`0.0–99999.9`), `played_date` tanggal kalender riil `1970-01-01` s.d. hari ini (mengunci masa depan), pengecekan peran eksplisit `GAMER` pada `POST`/`PUT /api/journals`, batas panjang `search` 100 karakter, serta *escape* wildcard `LIKE` (`%`, `_`, `\`) dengan klausa `ESCAPE '\\'`.

### 📅 Pertemuan 16 (Minggu 7 — Finalisasi & Audit SRS Pra-Demo, 1 Januari 2027)
- **Penguatan Server & Kontrak JSON Global** (`067e6a5`): Penambahan validasi wajib `JWT_SECRET` saat startup, pembatasan ukuran body JSON (`100kb`), serta middleware *error handler* global pada `index.js` agar payload JSON rusak atau terlalu besar selalu mengembalikan format JSON standar `{success: false, message, errors}` (`HTTP 400`).
- **Stabilitas Transaksi Refresh & Validasi Auth** (`3c85bdd`): Pemindahan `pool.getConnection()` ke dalam blok `try` untuk mencegah *unhandled rejection* saat database terputus, penyelarasan perhitungan `refresh_expires_at` memakai `DATE_ADD(NOW(), INTERVAL ? DAY)` langsung di MySQL, validasi batas kata sandi 72 byte UTF-8 (`Buffer.byteLength`), pengetatan pola `FULL_NAME`/`EMAIL`, pelonggaran validasi `identifier` saat login agar tetap mengembalikan `401` generik sesuai `REQ-3`, serta penanganan `ER_DUP_ENTRY` (`409`).
- **Transaksi Atomik Pencabutan Sesi & Sanitasi Query Users** (`6bc1f32`): Pembungkusan pembaruan akun dan pencabutan `user_sessions` dalam transaksi atomik pada `updateMyProfile` dan `updateUser` (`REQ-12`), penambahan *escape* wildcard `LIKE` (`ESCAPE '\\'`) dan penolakan query array pada `getAllUsers`, perbaikan `parsePositiveInt` terhadap tipe non-string/number, validasi kata sandi 72 byte UTF-8, serta penanganan `ER_DUP_ENTRY` (`409`).