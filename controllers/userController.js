const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ['ADMIN', 'GAMER'];

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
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
  try {
    if (req.body.role !== undefined && req.body.role !== req.user.role) {
      return sendError(res, 403, 'Pengguna tidak diizinkan mengubah peran akun melalui profil.');
    }

    const fullName = (req.body.full_name || '').trim();
    const username = (req.body.username || '').trim();
    const newPassword = req.body.password ? String(req.body.password) : '';

    const errors = [];
    if (!fullName) errors.push('Nama lengkap wajib diisi.');
    if (!username) errors.push('Username wajib diisi.');
    if (newPassword.length > 0 && newPassword.length < 8) {
      errors.push('Kata sandi baru minimal 8 karakter.');
    }

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id FROM users WHERE username = ? AND id != ? LIMIT 1',
      [username, req.user.id]
    );

    if (existing.length > 0) {
      return sendError(res, 409, 'Username sudah digunakan oleh pengguna lain.');
    }

    let passwordChanged = false;

    if (newPassword.length >= 8) {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await pool.query(
        'UPDATE users SET full_name = ?, username = ?, password_hash = ? WHERE id = ?',
        [fullName, username, passwordHash, req.user.id]
      );
      await pool.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
        [req.user.id]
      );
      passwordChanged = true;
    } else {
      await pool.query(
        'UPDATE users SET full_name = ?, username = ? WHERE id = ?',
        [fullName, username, req.user.id]
      );
    }

    const [updatedRows] = await pool.query(
      'SELECT id, full_name, username, email, role FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );

    const message = passwordChanged
      ? 'Profil dan kata sandi diperbarui. Silakan login kembali.'
      : 'Profil berhasil diperbarui.';

    return sendSuccess(res, 200, message, {
      user: updatedRows[0],
      relogin: passwordChanged
    });
  } catch (error) {
    console.error('Error updateMyProfile:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui profil.');
  }
};

// GET /api/users?search= (Admin — REQ-14, REQ-17)
const getAllUsers = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let sql = `SELECT id, full_name, username, email, role, created_at, updated_at
               FROM users`;
    const params = [];

    if (search) {
      sql += ' WHERE full_name LIKE ? OR username LIKE ? OR email LIKE ?';
      const keyword = `%${search}%`;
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
    const fullName = (req.body.full_name || '').trim();
    const username = (req.body.username || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const password = req.body.password ? String(req.body.password) : '';
    const role = (req.body.role || '').trim().toUpperCase();

    const errors = [];
    if (!fullName) errors.push('Nama lengkap wajib diisi.');
    if (!username) errors.push('Username wajib diisi.');
    if (!email || !EMAIL_REGEX.test(email)) errors.push('Format alamat email tidak valid.');
    if (password.length < 8) errors.push('Kata sandi minimal 8 karakter.');
    if (!VALID_ROLES.includes(role)) errors.push('Peran harus bernilai ADMIN atau GAMER.');

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id, username, email FROM users WHERE username = ? OR email = ? LIMIT 1',
      [username, email]
    );

    if (existing.length > 0) {
      const msg =
        existing[0].email === email
          ? 'Alamat email sudah terdaftar.'
          : 'Username sudah digunakan.';
      return sendError(res, 409, msg);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES (?, ?, ?, ?, ?)`,
      [fullName, username, email, passwordHash, role]
    );

    const [createdRows] = await pool.query(
      'SELECT id, full_name, username, email, role, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [result.insertId]
    );

    return sendSuccess(res, 201, 'Pengguna baru berhasil ditambahkan.', createdRows[0]);
  } catch (error) {
    console.error('Error createUser:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menambahkan pengguna.');
  }
};

// PUT /api/users/:id (Admin — REQ-12, REQ-15, REQ-17)
const updateUser = async (req, res) => {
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
    const fullName = (req.body.full_name || '').trim();
    const username = (req.body.username || '').trim();
    const email = (req.body.email || '').trim().toLowerCase();
    const role = (req.body.role || '').trim().toUpperCase();
    const newPassword = req.body.password ? String(req.body.password) : '';

    const errors = [];
    if (!fullName) errors.push('Nama lengkap wajib diisi.');
    if (!username) errors.push('Username wajib diisi.');
    if (!email || !EMAIL_REGEX.test(email)) errors.push('Format alamat email tidak valid.');
    if (!VALID_ROLES.includes(role)) errors.push('Peran harus bernilai ADMIN atau GAMER.');
    if (newPassword.length > 0 && newPassword.length < 8) {
      errors.push('Kata sandi baru minimal 8 karakter.');
    }

    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    // Larang Admin menurunkan peran akunnya sendiri
    if (targetId === req.user.id && role !== 'ADMIN') {
      return sendError(res, 403, 'Admin tidak diizinkan menurunkan peran akun miliknya sendiri.');
    }

    const [duplicates] = await pool.query(
      'SELECT id, username, email FROM users WHERE (username = ? OR email = ?) AND id != ? LIMIT 1',
      [username, email, targetId]
    );

    if (duplicates.length > 0) {
      const msg =
        duplicates[0].email === email
          ? 'Alamat email sudah digunakan pengguna lain.'
          : 'Username sudah digunakan pengguna lain.';
      return sendError(res, 409, msg);
    }

    const roleChanged = targetUser.role !== role;
    const passwordChanged = newPassword.length >= 8;

    if (passwordChanged) {
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await pool.query(
        'UPDATE users SET full_name = ?, username = ?, email = ?, role = ?, password_hash = ? WHERE id = ?',
        [fullName, username, email, role, passwordHash, targetId]
      );
    } else {
      await pool.query(
        'UPDATE users SET full_name = ?, username = ?, email = ?, role = ? WHERE id = ?',
        [fullName, username, email, role, targetId]
      );
    }

    // REQ-12: Cabut seluruh sesi aktif pengguna jika kata sandi atau role berubah
    if (passwordChanged || roleChanged) {
      await pool.query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
        [targetId]
      );
    }

    const [updatedRows] = await pool.query(
      'SELECT id, full_name, username, email, role, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [targetId]
    );

    return sendSuccess(res, 200, 'Data pengguna berhasil diperbarui.', updatedRows[0]);
  } catch (error) {
    console.error('Error updateUser:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui pengguna.');
  }
};

// DELETE /api/users/:id (Admin — REQ-16, REQ-17)
const deleteUser = async (req, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      return sendError(res, 400, 'ID pengguna tidak valid.');
    }

    // REQ-16 & Tabel 4.2: Tolak 403 bila Admin mencoba menghapus akunnya sendiri
    if (targetId === req.user.id) {
      return sendError(res, 403, 'Admin tidak dapat menghapus akun miliknya sendiri yang sedang aktif.');
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE id = ? LIMIT 1', [targetId]);
    if (existing.length === 0) {
      return sendError(res, 404, 'Pengguna tidak ditemukan.');
    }

    // ON DELETE CASCADE otomatis menghapus journals dan user_sessions milik pengguna terkait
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