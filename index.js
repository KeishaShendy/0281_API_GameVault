require('dotenv').config();
const express = require('express');
const cors = require('cors');
const pool = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const genreRoutes = require('./routes/genreRoutes');
const gameRoutes = require('./routes/gameRoutes');
const journalRoutes = require('./routes/journalRoutes'); // <--- TAMBAHAN 1
const { sendSuccess, sendError } = require('./utils/responseHelper');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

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
app.use('/api/journals', journalRoutes); // <--- TAMBAHAN 2 (sebelum 404)

app.use((req, res) => {
  return sendError(res, 404, 'Endpoint tidak ditemukan.');
});

app.listen(PORT, () => {
  console.log(`GameVault REST API berjalan di http://localhost:${PORT}`);
});