const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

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
    // Tolak 403 jika pengguna menyisipkan perubahan role melalui profil (Tabel 4.2)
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

    // Cek keunikan username selain milik sendiri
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
      // REQ-12: Cabut seluruh sesi aktif saat kata sandi diubah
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

module.exports = { getMyProfile, updateMyProfile };