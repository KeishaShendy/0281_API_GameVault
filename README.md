# GameVault REST API

Backend REST API berbasis **Node.js**, **Express.js**, dan **PostgreSQL** untuk aplikasi mobile Android **GameVault: Aplikasi Jurnal dan Manajemen Koleksi Game**.

## Informasi Repositori
- **API Repository:** `0281_API_GameVault`
- **Mobile Repository:** `0281_GameVault`
- **Database:** PostgreSQL (`gamevault`) — 4 entitas relasional (`users`, `genres`, `games`, `journals`)

---

## Status Fitur (Feature Checklist)
- [ ] Autentikasi & Otorisasi JWT (`Register`, `Login`, `Refresh Token`, `Logout`, *Role-Based Access*)
- [ ] CRUDS 1 — Manajemen Pengguna & Profil (`users`)
- [ ] CRUDS 2 — Manajemen Data Master Genre (`genres`)
- [ ] CRUDS 3 — Manajemen Katalog Judul Game (`games`)
- [ ] CRUDS 4 — Manajemen Jurnal & Review Bermain (`journals`)

---

## Progress Mingguan (Weekly Progress)

Berikut adalah linimasa pengembangan backend **GameVault REST API** berdasarkan riwayat git commit:

### 📅 Pertemuan 10 (Minggu 1 — 26 November 2026)
- **Inisialisasi & Setup Environment** (`13d21ac`): Inisialisasi proyek Node.js dan Express.js, instalasi dependensi (`express`, `pg`, `dotenv`, `cors`), serta konfigurasi `.gitignore` dan `.env.example`.
- **Skema Basis Data PostgreSQL** (`932512c`): Pembuatan skema DDL 4 tabel relasional (`users`, `genres`, `games`, `journals`) pada database `gamevault` beserta data awal (*seeder*) master `genres`.
- **Koneksi Server & Database** (`c3a7924`): Implementasi koneksi *pool* PostgreSQL (`config/db.js`) dan *endpoint* pengecekan status server (`index.js`).