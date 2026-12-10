const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const JWT_ISSUER = process.env.JWT_ISSUER || 'gamevault-api';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'gamevault-android';
const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const REFRESH_TOKEN_DAYS = Number(process.env.REFRESH_TOKEN_DAYS || 7);

const hashToken = (rawToken) => {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
};

const generateAccessToken = (user) => {
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      jti: crypto.randomUUID()
    },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: JWT_ACCESS_EXPIRES_IN
    }
  );
};

const generateOpaqueRefreshToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

const getRefreshExpiryDate = () => {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_DAYS);
  return expiresAt;
};

// POST /api/auth/register (REQ-1, REQ-2)
const register = async (req, res) => {
  try {
    const fullName = (req.body.full_name || '').trim();
    const username = (req.body.username || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password || '';

    const errors = [];
    if (!fullName) errors.push('Nama lengkap wajib diisi.');
    if (!username) errors.push('Username wajib diisi.');
    if (!email || !EMAIL_REGEX.test(email)) errors.push('Format alamat email tidak valid.');
    if (password.length < 8) errors.push('Kata sandi minimal 8 karakter.');

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id, username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
      [username, email]
    );

    if (existing.length > 0) {
      const conflictMsg =
        existing[0].email === email
          ? 'Alamat email sudah terdaftar.'
          : 'Username sudah digunakan.';
      return sendError(res, 409, conflictMsg);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Role ditetapkan paksa sebagai GAMER oleh backend (REQ-1)
    const [result] = await pool.query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES (?, ?, ?, ?, 'GAMER')`,
      [fullName, username, email, passwordHash]
    );

    const newUser = {
      id: result.insertId,
      full_name: fullName,
      username,
      email,
      role: 'GAMER'
    };

    return sendSuccess(res, 201, 'Registrasi berhasil. Silakan masuk dengan akun Anda.', newUser);
  } catch (error) {
    console.error('Error register:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat registrasi.');
  }
};

// POST /api/auth/login (REQ-3, REQ-4)
const login = async (req, res) => {
  try {
    const identifier = (req.body.identifier || '').trim();
    const password = req.body.password || '';

    const errors = [];
    if (!identifier) errors.push('Email atau username wajib diisi.');
    if (!password || password.length < 8) errors.push('Kata sandi minimal 8 karakter.');

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, username, email, password_hash, role
       FROM users
       WHERE email = ? OR username = ?
       LIMIT 1`,
      [identifier.toLowerCase(), identifier]
    );

    if (rows.length === 0) {
      return sendError(res, 401, 'Kredensial tidak valid.');
    }

    const userRow = rows[0];
    const isMatch = await bcrypt.compare(password, userRow.password_hash);
    if (!isMatch) {
      return sendError(res, 401, 'Kredensial tidak valid.');
    }

    const safeUser = {
      id: userRow.id,
      full_name: userRow.full_name,
      username: userRow.username,
      email: userRow.email,
      role: userRow.role
    };

    const accessToken = generateAccessToken(safeUser);
    const refreshToken = generateOpaqueRefreshToken();
    const refreshTokenHash = hashToken(refreshToken);
    const sessionFamilyId = crypto.randomUUID();
    const refreshExpiresAt = getRefreshExpiryDate();

    await pool.query(
      `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, ?)`,
      [safeUser.id, sessionFamilyId, refreshTokenHash, refreshExpiresAt]
    );

    return sendSuccess(res, 200, 'Login berhasil.', {
      access_token: accessToken,
      refresh_token: refreshToken,
      user: safeUser
    });
  } catch (error) {
    console.error('Error login:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat login.');
  }
};

// POST /api/auth/refresh (REQ-7, REQ-8)
const refresh = async (req, res) => {
  const rawRefreshToken = (req.body.refresh_token || '').trim();
  if (!rawRefreshToken) {
    return sendError(res, 400, 'Refresh token wajib disertakan.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    // Transaksi atomik kondisional: tandai used_at tanpa menimpa hash lama (REQ-7)
    const [updateResult] = await conn.query(
      `UPDATE user_sessions
       SET used_at = NOW()
       WHERE refresh_token_hash = ?
         AND used_at IS NULL
         AND revoked_at IS NULL
         AND refresh_expires_at > NOW()`,
      [tokenHash]
    );

    // Jika 0 baris diperbarui -> token tidak sah / kedaluwarsa / dicabut / reuse (REQ-8)
    if (updateResult.affectedRows !== 1) {
      const [existingSessions] = await conn.query(
        'SELECT session_family_id FROM user_sessions WHERE refresh_token_hash = ? LIMIT 1',
        [tokenHash]
      );

      if (existingSessions.length > 0) {
        await conn.query(
          `UPDATE user_sessions
           SET revoked_at = NOW()
           WHERE session_family_id = ? AND revoked_at IS NULL`,
          [existingSessions[0].session_family_id]
        );
      }

      await conn.commit();
      return sendError(
        res,
        401,
        'Sesi tidak valid, kedaluwarsa, atau terdeteksi penggunaan ulang. Silakan login kembali.'
      );
    }

    const [sessionRows] = await conn.query(
      'SELECT user_id, session_family_id FROM user_sessions WHERE refresh_token_hash = ? LIMIT 1',
      [tokenHash]
    );

    const { user_id: userId, session_family_id: sessionFamilyId } = sessionRows[0];

    // Ambil role terkini pengguna dari tabel users (REQ-6, REQ-7)
    const [userRows] = await conn.query(
      'SELECT id, full_name, username, email, role FROM users WHERE id = ? LIMIT 1',
      [userId]
    );

    if (userRows.length === 0) {
      await conn.rollback();
      return sendError(res, 401, 'Akun pengguna tidak ditemukan.');
    }

    const currentUser = userRows[0];
    const newAccessToken = generateAccessToken(currentUser);
    const newRefreshToken = generateOpaqueRefreshToken();
    const newRefreshTokenHash = hashToken(newRefreshToken);
    const newRefreshExpiresAt = getRefreshExpiryDate();

    // Sisipkan baris sesi baru dalam session_family_id yang sama
    await conn.query(
      `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, ?)`,
      [currentUser.id, sessionFamilyId, newRefreshTokenHash, newRefreshExpiresAt]
    );

    await conn.commit();

    return sendSuccess(res, 200, 'Token berhasil diperbarui.', {
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
      user: currentUser
    });
  } catch (error) {
    await conn.rollback();
    console.error('Error refresh token:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui token.');
  } finally {
    conn.release();
  }
};

// POST /api/auth/logout (REQ-11)
const logout = async (req, res) => {
  try {
    const rawRefreshToken = (req.body.refresh_token || '').trim();
    if (!rawRefreshToken) {
      return sendError(res, 400, 'Refresh token wajib disertakan untuk logout.');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const [sessions] = await pool.query(
      'SELECT id, user_id FROM user_sessions WHERE refresh_token_hash = ? LIMIT 1',
      [tokenHash]
    );

    if (sessions.length > 0) {
      // Pastikan sesi milik pengguna pemegang JWT (REQ-11)
      if (sessions[0].user_id !== req.user.id) {
        return sendError(res, 403, 'Anda tidak berwenang mencabut sesi milik akun lain.');
      }

      await pool.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE id = ? AND revoked_at IS NULL',
        [sessions[0].id]
      );
    }

    return sendSuccess(res, 200, 'Logout berhasil. Sesi telah dicabut.', null);
  } catch (error) {
    console.error('Error logout:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat logout.');
  }
};

module.exports = { register, login, refresh, logout };