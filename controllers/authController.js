const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const FULL_NAME_REGEX = /^[\p{L}](?:[\p{L} '.-]*[\p{L}.])?$/u;
const USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._]{1,48}[a-zA-Z0-9])$/;
const EMAIL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]*[a-zA-Z0-9])?@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

const JWT_ISSUER = process.env.JWT_ISSUER || 'gamevault-api';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || 'gamevault-android';
const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const PARSED_REFRESH_DAYS = Number(process.env.REFRESH_TOKEN_DAYS);
const REFRESH_TOKEN_DAYS =
  Number.isInteger(PARSED_REFRESH_DAYS) && PARSED_REFRESH_DAYS > 0 ? PARSED_REFRESH_DAYS : 7;

const asString = (value) => (typeof value === 'string' ? value : '');
const normalizeSpaces = (raw) => asString(raw).trim().replace(/\s+/g, ' ');
const countLetters = (value) => (value.match(/\p{L}/gu) || []).length;
const hasControlChars = (value) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
};

const validateFullName = (raw) => {
  const value = normalizeSpaces(raw);
  if (!value) return { error: 'Nama lengkap wajib diisi.', value };
  if (value.length < 2 || value.length > 100) {
    return { error: 'Nama lengkap harus terdiri dari 2 sampai 100 karakter.', value };
  }
  if (
    hasControlChars(value) ||
    /\d/.test(value) ||
    value.includes('--') ||
    value.includes("''") ||
    value.includes('..') ||
    countLetters(value) < 2 ||
    !FULL_NAME_REGEX.test(value)
  ) {
    return {
      error: "Nama lengkap hanya boleh berisi huruf, spasi, apostrof ('), tanda hubung (-), atau titik gelar (.), tanpa angka.",
      value
    };
  }
  return { error: null, value };
};

const validateUsername = (raw) => {
  const value = asString(raw).trim();
  if (!value) return { error: 'Username wajib diisi.', value };
  if (value.length < 3 || value.length > 50) {
    return { error: 'Username harus terdiri dari 3 sampai 50 karakter.', value };
  }
  if (hasControlChars(value) || value.includes('..') || countLetters(value) < 1 || !USERNAME_REGEX.test(value)) {
    return {
      error: 'Username hanya boleh berisi huruf, angka, titik (.), atau garis bawah (_), tanpa spasi dan wajib mengandung huruf.',
      value
    };
  }
  return { error: null, value };
};

const validateEmail = (raw) => {
  const value = asString(raw).trim().toLowerCase();
  if (!value) return { error: 'Alamat email wajib diisi.', value };
  if (value.length > 100) return { error: 'Alamat email maksimal 100 karakter.', value };
  if (hasControlChars(value) || value.includes('..') || !EMAIL_REGEX.test(value)) {
    return { error: 'Format alamat email tidak valid.', value };
  }
  return { error: null, value };
};

const validatePassword = (raw) => {
  if (typeof raw !== 'string') return { error: 'Format kata sandi tidak valid.', value: '' };
  if (!raw.trim() || raw !== raw.trim() || hasControlChars(raw)) {
    return { error: 'Kata sandi tidak boleh hanya berisi spasi atau diawali/diakhiri spasi.', value: '' };
  }
  if (raw.length < 8) return { error: 'Kata sandi minimal 8 karakter.', value: '' };
  if (Buffer.byteLength(raw, 'utf8') > 72) {
    return { error: 'Kata sandi maksimal 72 byte (72 karakter standar).', value: '' };
  }
  return { error: null, value: raw };
};

const validateLoginIdentifier = (raw) => {
  const value = asString(raw).trim();
  if (!value) return { error: 'Email atau username wajib diisi.', value };
  if (value.length > 100 || /\s/.test(value) || hasControlChars(value)) {
    return { error: 'Format email atau username tidak valid.', value };
  }
  return { error: null, value };
};

const hashToken = (rawToken) =>
  crypto.createHash('sha256').update(rawToken).digest('hex');

const generateAccessToken = (user) =>
  jwt.sign(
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

const generateOpaqueRefreshToken = () => crypto.randomBytes(32).toString('hex');

// POST /api/auth/register (REQ-1, REQ-2)
const register = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const fullNameCheck = validateFullName(body.full_name);
    const usernameCheck = validateUsername(body.username);
    const emailCheck = validateEmail(body.email);
    const passwordCheck = validatePassword(body.password);

    const errors = [
      fullNameCheck.error,
      usernameCheck.error,
      emailCheck.error,
      passwordCheck.error
    ].filter(Boolean);

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id, username, email FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1',
      [usernameCheck.value, emailCheck.value]
    );

    if (existing.length > 0) {
      const conflictMsg =
        existing[0].email.toLowerCase() === emailCheck.value
          ? 'Alamat email sudah terdaftar.'
          : 'Username sudah digunakan.';
      return sendError(res, 409, conflictMsg);
    }

    const passwordHash = await bcrypt.hash(passwordCheck.value, 10);

    const [result] = await pool.query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES (?, ?, ?, ?, 'GAMER')`,
      [fullNameCheck.value, usernameCheck.value, emailCheck.value, passwordHash]
    );

    const newUser = {
      id: result.insertId,
      full_name: fullNameCheck.value,
      username: usernameCheck.value,
      email: emailCheck.value,
      role: 'GAMER'
    };

    return sendSuccess(res, 201, 'Registrasi berhasil. Silakan masuk dengan akun Anda.', newUser);
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      return sendError(res, 409, 'Username atau alamat email sudah terdaftar.');
    }
    console.error('Error register:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat registrasi.');
  }
};

// POST /api/auth/login (REQ-3, REQ-4)
const login = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const idCheck = validateLoginIdentifier(body.identifier);
    const passCheck = validatePassword(body.password);

    const errors = [idCheck.error, passCheck.error].filter(Boolean);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, username, email, password_hash, role
       FROM users
       WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)
       LIMIT 1`,
      [idCheck.value, idCheck.value]
    );

    if (rows.length === 0) {
      return sendError(res, 401, 'Kredensial tidak valid.');
    }

    const userRow = rows[0];
    const isMatch = await bcrypt.compare(passCheck.value, userRow.password_hash);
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

    await pool.query(
      `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [safeUser.id, sessionFamilyId, refreshTokenHash, REFRESH_TOKEN_DAYS]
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
  const rawRefreshToken = asString(req.body?.refresh_token).trim();
  if (!rawRefreshToken || rawRefreshToken.length > 256 || /\s/.test(rawRefreshToken) || hasControlChars(rawRefreshToken)) {
    return sendError(res, 400, 'Refresh token wajib disertakan dengan format yang valid.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  let conn = null;

  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [updateResult] = await conn.query(
      `UPDATE user_sessions
       SET used_at = NOW()
       WHERE refresh_token_hash = ?
         AND used_at IS NULL
         AND revoked_at IS NULL
         AND refresh_expires_at > NOW()`,
      [tokenHash]
    );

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

    await conn.query(
      `INSERT INTO user_sessions (user_id, session_family_id, refresh_token_hash, refresh_expires_at)
       VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))`,
      [currentUser.id, sessionFamilyId, newRefreshTokenHash, REFRESH_TOKEN_DAYS]
    );

    await conn.commit();

    return sendSuccess(res, 200, 'Token berhasil diperbarui.', {
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
      user: currentUser
    });
  } catch (error) {
    if (conn) {
      try {
        await conn.rollback();
      } catch (_) {}
    }
    console.error('Error refresh token:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui token.');
  } finally {
    if (conn) conn.release();
  }
};

// POST /api/auth/logout (REQ-11)
const logout = async (req, res) => {
  try {
    const rawRefreshToken = asString(req.body?.refresh_token).trim();
    if (!rawRefreshToken || rawRefreshToken.length > 256 || /\s/.test(rawRefreshToken) || hasControlChars(rawRefreshToken)) {
      return sendError(res, 400, 'Refresh token wajib disertakan untuk logout.');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const [sessions] = await pool.query(
      'SELECT id, user_id FROM user_sessions WHERE refresh_token_hash = ? LIMIT 1',
      [tokenHash]
    );

    if (sessions.length > 0) {
      if (Number(sessions[0].user_id) !== Number(req.user.id)) {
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