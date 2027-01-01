const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const VALID_ROLES = ['ADMIN', 'GAMER'];
const FULL_NAME_REGEX = /^[\p{L}](?:[\p{L} '.-]*[\p{L}.])?$/u;
const USERNAME_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._]{1,48}[a-zA-Z0-9])$/;
const EMAIL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]*[a-zA-Z0-9])?@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

const asString = (value) => (typeof value === 'string' ? value : '');
const normalizeSpaces = (raw) => asString(raw).trim().replace(/\s+/g, ' ');
const countLetters = (value) => (value.match(/\p{L}/gu) || []).length;
const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');
const hasControlChars = (value) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
};

const parsePositiveInt = (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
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

const validatePassword = (raw, { required = true, isNew = false } = {}) => {
  if (!required && (raw === undefined || raw === null || raw === '')) {
    return { error: null, value: '' };
  }
  if (typeof raw !== 'string') return { error: 'Format kata sandi tidak valid.', value: '' };
  if (!raw.trim() || raw !== raw.trim() || hasControlChars(raw)) {
    return { error: 'Kata sandi tidak boleh hanya berisi spasi atau diawali/diakhiri spasi.', value: '' };
  }
  if (raw.length < 8) {
    return { error: isNew ? 'Kata sandi baru minimal 8 karakter.' : 'Kata sandi minimal 8 karakter.', value: '' };
  }
  if (Buffer.byteLength(raw, 'utf8') > 72) {
    return { error: 'Kata sandi maksimal 72 byte (72 karakter standar).', value: '' };
  }
  return { error: null, value: raw };
};

// GET /api/users/me (REQ-5, REQ-6, REQ-14)
const getMyProfile = async (req, res) => {
  return sendSuccess(res, 200, 'Data profil berhasil diambil.', {
    id: req.user.id,
    full_name: req.user.full_name,
    username: req.user.username,
    email: req.user.email,
    role: req.user.role
  });
};

// PUT /api/users/me (REQ-12, REQ-15)
const updateMyProfile = async (req, res) => {
  let conn = null;
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.role !== undefined && String(body.role).trim().toUpperCase() !== req.user.role) {
      return sendError(res, 403, 'Pengguna tidak diizinkan mengubah peran akun melalui profil.');
    }

    const fullNameCheck = validateFullName(body.full_name);
    const usernameCheck = validateUsername(body.username);
    const passwordCheck = validatePassword(body.password, { required: false, isNew: true });

    const errors = [fullNameCheck.error, usernameCheck.error, passwordCheck.error].filter(Boolean);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ? LIMIT 1',
      [usernameCheck.value, req.user.id]
    );

    if (existing.length > 0) {
      return sendError(res, 409, 'Username sudah digunakan oleh pengguna lain.');
    }

    const passwordChanged = passwordCheck.value.length >= 8;
    const passwordHash = passwordChanged ? await bcrypt.hash(passwordCheck.value, 10) : null;

    conn = await pool.getConnection();
    await conn.beginTransaction();

    if (passwordChanged) {
      await conn.query(
        'UPDATE users SET full_name = ?, username = ?, password_hash = ? WHERE id = ?',
        [fullNameCheck.value, usernameCheck.value, passwordHash, req.user.id]
      );
      await conn.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
        [req.user.id]
      );
    } else {
      await conn.query(
        'UPDATE users SET full_name = ?, username = ? WHERE id = ?',
        [fullNameCheck.value, usernameCheck.value, req.user.id]
      );
    }

    const [updatedRows] = await conn.query(
      'SELECT id, full_name, username, email, role FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );

    await conn.commit();

    const message = passwordChanged
      ? 'Profil dan kata sandi diperbarui. Silakan login kembali.'
      : 'Profil berhasil diperbarui.';

    return sendSuccess(res, 200, message, {
      user: updatedRows[0],
      relogin: passwordChanged
    });
  } catch (error) {
    if (conn) {
      try {
        await conn.rollback();
      } catch (_) {}
    }
    if (error && error.code === 'ER_DUP_ENTRY') {
      return sendError(res, 409, 'Username sudah digunakan oleh pengguna lain.');
    }
    console.error('Error updateMyProfile:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui profil.');
  } finally {
    if (conn) conn.release();
  }
};

// GET /api/users?search= (Admin — REQ-14, REQ-17)
const getAllUsers = async (req, res) => {
  try {
    if (req.query.search !== undefined && typeof req.query.search !== 'string') {
      return sendError(res, 400, 'Parameter pencarian tidak valid.');
    }
    const search = asString(req.query.search).trim();
    if (search.length > 100 || hasControlChars(search)) {
      return sendError(res, 400, 'Kata kunci pencarian maksimal 100 karakter.');
    }

    let sql = `SELECT id, full_name, username, email, role, created_at, updated_at
               FROM users`;
    const params = [];

    if (search) {
      sql += " WHERE full_name LIKE ? ESCAPE '\\\\' OR username LIKE ? ESCAPE '\\\\' OR email LIKE ? ESCAPE '\\\\'";
      const keyword = `%${escapeLike(search)}%`;
      params.push(keyword, keyword, keyword);
    }

    sql += ' ORDER BY id DESC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, 200, 'Daftar pengguna berhasil diambil.', rows);
  } catch (error) {
    console.error('Error getAllUsers:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil daftar pengguna.');
  }
};

// GET /api/users/:id (Admin — REQ-14, REQ-17)
const getUserById = async (req, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return sendError(res, 400, 'ID pengguna tidak valid.');
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, username, email, role, created_at, updated_at
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [targetId]
    );

    if (rows.length === 0) {
      return sendError(res, 404, 'Pengguna tidak ditemukan.');
    }

    return sendSuccess(res, 200, 'Detail pengguna berhasil diambil.', rows[0]);
  } catch (error) {
    console.error('Error getUserById:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil detail pengguna.');
  }
};

// POST /api/users (Admin — REQ-13, REQ-17)
const createUser = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const fullNameCheck = validateFullName(body.full_name);
    const usernameCheck = validateUsername(body.username);
    const emailCheck = validateEmail(body.email);
    const passwordCheck = validatePassword(body.password, { required: true });
    const role = asString(body.role).trim().toUpperCase();

    const errors = [
      fullNameCheck.error,
      usernameCheck.error,
      emailCheck.error,
      passwordCheck.error
    ].filter(Boolean);
    if (!VALID_ROLES.includes(role)) errors.push('Peran harus bernilai ADMIN atau GAMER.');

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id, username, email FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1',
      [usernameCheck.value, emailCheck.value]
    );

    if (existing.length > 0) {
      const msg =
        existing[0].email.toLowerCase() === emailCheck.value
          ? 'Alamat email sudah terdaftar.'
          : 'Username sudah digunakan.';
      return sendError(res, 409, msg);
    }

    const passwordHash = await bcrypt.hash(passwordCheck.value, 10);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES (?, ?, ?, ?, ?)`,
      [fullNameCheck.value, usernameCheck.value, emailCheck.value, passwordHash, role]
    );

    const [createdRows] = await pool.query(
      'SELECT id, full_name, username, email, role, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [result.insertId]
    );

    return sendSuccess(res, 201, 'Pengguna baru berhasil ditambahkan.', createdRows[0]);
  } catch (error) {
    if (error && error.code === 'ER_DUP_ENTRY') {
      return sendError(res, 409, 'Username atau alamat email sudah terdaftar.');
    }
    console.error('Error createUser:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menambahkan pengguna.');
  }
};

// PUT /api/users/:id (Admin — REQ-12, REQ-15, REQ-17)
const updateUser = async (req, res) => {
  let conn = null;
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return sendError(res, 400, 'ID pengguna tidak valid.');
    }

    const [existingUsers] = await pool.query(
      'SELECT id, full_name, username, email, role FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );

    if (existingUsers.length === 0) {
      return sendError(res, 404, 'Pengguna tidak ditemukan.');
    }

    const targetUser = existingUsers[0];
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const fullNameCheck = validateFullName(body.full_name);
    const usernameCheck = validateUsername(body.username);
    const emailCheck = validateEmail(body.email);
    const passwordCheck = validatePassword(body.password, { required: false, isNew: true });
    const role = asString(body.role).trim().toUpperCase();

    const errors = [
      fullNameCheck.error,
      usernameCheck.error,
      emailCheck.error,
      passwordCheck.error
    ].filter(Boolean);
    if (!VALID_ROLES.includes(role)) errors.push('Peran harus bernilai ADMIN atau GAMER.');

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    if (targetId === Number(req.user.id) && role !== 'ADMIN') {
      return sendError(res, 403, 'Admin tidak diizinkan menurunkan peran akun miliknya sendiri.');
    }

    const [duplicates] = await pool.query(
      'SELECT id, username, email FROM users WHERE (LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)) AND id != ? LIMIT 1',
      [usernameCheck.value, emailCheck.value, targetId]
    );

    if (duplicates.length > 0) {
      const msg =
        duplicates[0].email.toLowerCase() === emailCheck.value
          ? 'Alamat email sudah digunakan pengguna lain.'
          : 'Username sudah digunakan pengguna lain.';
      return sendError(res, 409, msg);
    }

    const roleChanged = targetUser.role !== role;
    const passwordChanged = passwordCheck.value.length >= 8;
    const passwordHash = passwordChanged ? await bcrypt.hash(passwordCheck.value, 10) : null;

    conn = await pool.getConnection();
    await conn.beginTransaction();

    if (passwordChanged) {
      await conn.query(
        'UPDATE users SET full_name = ?, username = ?, email = ?, role = ?, password_hash = ? WHERE id = ?',
        [fullNameCheck.value, usernameCheck.value, emailCheck.value, role, passwordHash, targetId]
      );
    } else {
      await conn.query(
        'UPDATE users SET full_name = ?, username = ?, email = ?, role = ? WHERE id = ?',
        [fullNameCheck.value, usernameCheck.value, emailCheck.value, role, targetId]
      );
    }

    if (passwordChanged || roleChanged) {
      await conn.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
        [targetId]
      );
    }

    const [updatedRows] = await conn.query(
      'SELECT id, full_name, username, email, role, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );

    await conn.commit();

    return sendSuccess(res, 200, 'Data pengguna berhasil diperbarui.', updatedRows[0]);
  } catch (error) {
    if (conn) {
      try {
        await conn.rollback();
      } catch (_) {}
    }
    if (error && error.code === 'ER_DUP_ENTRY') {
      return sendError(res, 409, 'Username atau alamat email sudah digunakan pengguna lain.');
    }
    console.error('Error updateUser:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui pengguna.');
  } finally {
    if (conn) conn.release();
  }
};

// DELETE /api/users/:id (Admin — REQ-16, REQ-17)
const deleteUser = async (req, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return sendError(res, 400, 'ID pengguna tidak valid.');
    }

    if (targetId === Number(req.user.id)) {
      return sendError(res, 403, 'Admin tidak dapat menghapus akun miliknya sendiri yang sedang aktif.');
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE id = ? LIMIT 1', [targetId]);
    if (existing.length === 0) {
      return sendError(res, 404, 'Pengguna tidak ditemukan.');
    }

    await pool.query('DELETE FROM users WHERE id = ?', [targetId]);

    return sendSuccess(
      res,
      200,
      'Akun pengguna beserta seluruh jurnal dan sesi terkait berhasil dihapus.',
      null
    );
  } catch (error) {
    console.error('Error deleteUser:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menghapus pengguna.');
  }
};

module.exports = {
  getMyProfile,
  updateMyProfile,
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser
};