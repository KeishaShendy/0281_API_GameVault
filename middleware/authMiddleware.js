const crypto = require('crypto');
const db = require('../config/db');

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function verifyToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Access token tidak ditemukan.' });
    }

    const rawToken = authHeader.slice(7).trim();
    if (!rawToken) {
      return res.status(401).json({ message: 'Access token kosong.' });
    }

    const tokenHash = hashToken(rawToken);
    const [rows] = await db.query(
      `SELECT s.id AS session_id, s.session_family_id, s.access_expires_at, s.used_at, s.revoked_at,
              u.id AS user_id, u.full_name, u.username, u.email, u.role
       FROM user_sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.access_token_hash = ?`,
      [tokenHash]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Access token tidak valid.' });
    }

    const session = rows[0];
    if (session.revoked_at !== null || session.used_at !== null) {
      return res.status(401).json({ message: 'Sesi sudah tidak aktif. Silakan login kembali.' });
    }

    if (new Date(session.access_expires_at) < new Date()) {
      return res.status(401).json({ message: 'Access token kedaluwarsa.' });
    }

    req.user = {
      id: session.user_id,
      full_name: session.full_name,
      username: session.username,
      email: session.email,
      role: session.role,
      session_id: session.session_id,
      session_family_id: session.session_family_id,
    };
    next();
  } catch (err) {
    console.error('verifyToken error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Anda tidak memiliki hak akses untuk fitur ini.' });
    }
    next();
  };
}

module.exports = { verifyToken, requireRole, hashToken };