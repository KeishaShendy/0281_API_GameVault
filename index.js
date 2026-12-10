require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const { sendSuccess, sendError } = require('./utils/responseHelper');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Cek status server & koneksi database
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

// Penanganan endpoint tidak ditemukan
app.use((req, res) => {
  return sendError(res, 404, 'Endpoint tidak ditemukan.');
});

app.listen(PORT, () => {
  console.log(`GameVault REST API berjalan di http://localhost:${PORT}`);
});