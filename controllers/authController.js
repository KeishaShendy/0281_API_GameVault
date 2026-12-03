const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../config/db');
const { hashToken } = require('../middleware/authMiddleware');

const ACCESS_MINUTES = Number(process.env.ACCESS_TOKEN_MINUTES) || 30;
const REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS) || 7;

function generateOpaqueToken() {
  return crypto.randomBytes(32).toString('hex');
}

function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

exports.register = async (req, res) => {
  try {
    const { full_name, username, email, password } = req.body || {};

    if (!full_name || !username || !email || !password) {
      return res.status(400).json({ message: 'Semua field wajib diisi.' });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return res.status(400).json({ message: 'Format email tidak valid.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Kata sandi minimal 6 karakter.' });
    }

    const [existing] = await db.query(
      'SELECT id FROM users WHERE username = ? OR email = ?',
      [username.trim(), email.trim().toLowerCase()]
    );
    if (existing.length > 0) {
      return res.status(409).json({ message: 'Username atau email sudah terdaftar.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      'INSERT INTO users (full_name, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [full_name.trim(), username.trim(), email.trim().toLowerCase(), passwordHash, 'GAMER']
    );

    return res.status(201).json({
      message: 'Registrasi berhasil.',
      user: {
        id: result.insertId,
        full_name: full_name.trim(),
        username: username.trim(),
        email: email.trim().toLowerCase(),
        role: 'GAMER',
      },
    });
  } catch (err) {
    console.error('register error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

exports.login = async (req, res) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ message: 'Email/username dan kata sandi wajib diisi.' });
    }

    const cleanId = identifier.trim();
    const [users] = await db.query(
      'SELECT id, full_name, username, email, password_hash, role FROM users WHERE email = ? OR username = ?',
      [cleanId.toLowerCase(), cleanId]
    );

    if (users.length === 0) {
      return res.status(401).json({ message: 'Kredensial tidak valid.' });
    }

    const user = users[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Kredensial tidak valid.' });
    }

    const accessToken = generateOpaqueToken();
    const refreshToken = generateOpaqueToken();
    const sessionFamilyId = crypto.randomUUID();
    const now = new Date();

    await db.query(
      `INSERT INTO user_sessions
       (user_id, session_family_id, access_token_hash, access_expires_at, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        sessionFamilyId,
        hashToken(accessToken),
        addMinutes(now, ACCESS_MINUTES),
        hashToken(refreshToken),
        addDays(now, REFRESH_DAYS),
      ]
    );

    return res.status(200).json({
      message: 'Login berhasil.',
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user.id,
        full_name: user.full_name,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('login error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

exports.refresh = async (req, res) => {
  try {
    const { refresh_token } = req.body || {};
    if (!refresh_token) {
      return res.status(400).json({ message: 'Refresh token wajib dikirim.' });
    }

    const refreshHash = hashToken(refresh_token.trim());
    const [rows] = await db.query(
      `SELECT s.*, u.full_name, u.username, u.email, u.role
       FROM user_sessions s
       JOIN users u ON s.user_id = u.id
       WHERE s.refresh_token_hash = ?`,
      [refreshHash]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Refresh token tidak valid.' });
    }

    const session = rows[0];

    // Deteksi reuse atau sesi yang sudah dicabut -> cabut seluruh session_family_id
    if (session.used_at !== null || session.revoked_at !== null) {
      await db.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE session_family_id = ? AND revoked_at IS NULL',
        [session.session_family_id]
      );
      return res.status(401).json({ message: 'Sesi dicabut karena token sudah tidak berlaku. Silakan login kembali.' });
    }

    if (new Date(session.refresh_expires_at) < new Date()) {
      await db.query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = ?', [session.id]);
      return res.status(401).json({ message: 'Refresh token kedaluwarsa. Silakan login kembali.' });
    }

    // Refresh Token Rotation: tandai token lama dipakai, terbitkan pasangan token baru
    const newAccessToken = generateOpaqueToken();
    const newRefreshToken = generateOpaqueToken();
    const now = new Date();

    await db.query('UPDATE user_sessions SET used_at = NOW() WHERE id = ?', [session.id]);
    await db.query(
      `INSERT INTO user_sessions
       (user_id, session_family_id, access_token_hash, access_expires_at, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        session.user_id,
        session.session_family_id,
        hashToken(newAccessToken),
        addMinutes(now, ACCESS_MINUTES),
        hashToken(newRefreshToken),
        addDays(now, REFRESH_DAYS),
      ]
    );

    return res.status(200).json({
      message: 'Token berhasil diperbarui.',
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
      user: {
        id: session.user_id,
        full_name: session.full_name,
        username: session.username,
        email: session.email,
        role: session.role,
      },
    });
  } catch (err) {
    console.error('refresh error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

exports.logout = async (req, res) => {
  try {
    await db.query(
      'UPDATE user_sessions SET revoked_at = NOW() WHERE session_family_id = ? AND revoked_at IS NULL',
      [req.user.session_family_id]
    );
    return res.status(200).json({ message: 'Logout berhasil.' });
  } catch (err) {
    console.error('logout error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
};

exports.me = async (req, res) => {
  return res.status(200).json({
    user: {
      id: req.user.id,
      full_name: req.user.full_name,
      username: req.user.username,
      email: req.user.email,
      role: req.user.role,
    },
  });
};