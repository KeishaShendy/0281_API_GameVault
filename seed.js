const bcrypt = require('bcrypt');
const db = require('./config/db');

async function seedAdmin() {
  try {
    const [existing] = await db.query('SELECT id FROM users WHERE email = ?', ['admin@gamevault.com']);
    if (existing.length > 0) {
      console.log('Akun admin sudah ada.');
      process.exit(0);
    }

    const passwordHash = await bcrypt.hash('admin123', 10);
    await db.query(
      'INSERT INTO users (full_name, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      ['Administrator GameVault', 'admin', 'admin@gamevault.com', passwordHash, 'ADMIN']
    );
    console.log('Seed admin berhasil: admin@gamevault.com / admin123');
    process.exit(0);
  } catch (err) {
    console.error('Gagal seed admin:', err.message);
    process.exit(1);
  }
}

seedAdmin();