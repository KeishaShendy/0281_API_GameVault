const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { sendError } = require('../utils/responseHelper');

const JWT_ISSUER = process.env.JWT_ISSUER || 'gamevault-api';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'gamevault-android';

const parsePositiveInt = (value) => {
  if (value === undefined || value === null || typeof value === 'boolean') return null;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
};

const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return sendError(res, 401, 'Token autentikasi tidak ditemukan.');
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || !parts[1]) {
      return sendError(res, 401, 'Format header Authorization tidak valid.');
    }
    const token = parts[1];

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE
      });
    } catch (jwtErr) {
      return sendError(res, 401, 'Access token tidak valid atau sudah kedaluwarsa.');
    }

    const userId = parsePositiveInt(decoded.sub);
    if (!userId) {
      return sendError(res, 401, 'Identitas pengguna pada token tidak valid.');
    }

    // REQ-6: Cek akun aktif & baca role terkini dari tabel users
    const [rows] = await pool.query(
      'SELECT id, full_name, username, email, role, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (rows.length === 0) {
      return sendError(res, 401, 'Akun pengguna tidak ditemukan atau telah dihapus.');
    }

    req.user = rows[0];
    return next();
  } catch (error) {
    console.error('Error middleware verifyToken:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memverifikasi sesi.');
  }
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return sendError(res, 403, 'Akses ditolak. Peran Anda tidak memiliki izin untuk operasi ini.');
    }
    return next();
  };
};

module.exports = { verifyToken, requireRole };