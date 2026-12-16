require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('./config/db');

async function seed() {
  try {
    const adminHash = await bcrypt.hash('admin123', 10);
    const gamerHash = await bcrypt.hash('password123', 10);

    await pool.query(
      `INSERT IGNORE INTO users (full_name, username, email, password_hash, role)
       VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)`,
      [
        'Administrator GameVault', 'admin', 'admin@gamevault.com', adminHash, 'ADMIN',
        'Keisha Shendy', 'shendy', 'shendy@gamevault.com', gamerHash, 'GAMER'
      ]
    );

    console.log('Seeding selesai: admin@gamevault.com (admin123) & shendy@gamevault.com (password123)');
    process.exit(0);
  } catch (err) {
    console.error('Gagal seeding:', err.message);
    process.exit(1);
  }
}

seed();