const express = require('express');
require('dotenv').config();
const db = require('./config/db');
const authRoutes = require('./routes/authRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ message: 'GameVault API aktif dan terhubung ke MySQL XAMPP.' });
  } catch (err) {
    res.status(500).json({ message: 'Gagal terhubung ke MySQL.', error: err.message });
  }
});

app.use('/api', authRoutes);

app.listen(PORT, () => {
  console.log(`Server GameVault berjalan di http://localhost:${PORT}`);
});