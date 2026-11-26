const express = require('express');
const cors = require('cors');
require('dotenv').config();
const db = require('./config/db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get('/', async (req, res) => {
  try {
    const result = await db.query('SELECT NOW()');
    res.json({
      status: 'success',
      message: 'GameVault REST API berjalan dan terhubung ke PostgreSQL',
      server_time: result.rows[0].now
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Gagal terhubung ke database PostgreSQL',
      error: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`Server GameVault API berjalan di http://localhost:${PORT}`);
});