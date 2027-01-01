require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const genreRoutes = require('./routes/genreRoutes');
const gameRoutes = require('./routes/gameRoutes');
const journalRoutes = require('./routes/journalRoutes');
const { sendSuccess, sendError } = require('./utils/responseHelper');

if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  console.error('Konfigurasi fatal: JWT_SECRET belum diatur pada file .env');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return sendSuccess(res, 200, 'Server GameVault API aktif dan terhubung ke database.', {
      status: 'OK'
    });
  } catch (err) {
    return sendError(res, 500, 'Server aktif tetapi koneksi database gagal.');
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/genres', genreRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/journals', journalRoutes);

app.use((req, res) => {
  return sendError(res, 404, 'Endpoint tidak ditemukan.');
});

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'Format body JSON tidak valid.');
  }
  if (err && err.type === 'entity.too.large') {
    return sendError(res, 400, 'Ukuran payload permintaan melebihi batas maksimum.');
  }
  console.error('Unhandled server error:', err ? err.message : 'Unknown error');
  return sendError(res, 500, 'Terjadi kesalahan pada server.');
});

app.listen(PORT, () => {
  console.log(`GameVault REST API berjalan di http://localhost:${PORT}`);
});