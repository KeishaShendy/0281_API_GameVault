const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
};

// GET /api/genres?search= (Admin & Gamer — REQ-19, REQ-22)
const getAllGenres = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    let sql = 'SELECT id, name, description, created_at, updated_at FROM genres';
    const params = [];

    if (search) {
      sql += ' WHERE name LIKE ?';
      params.push(`%${search}%`);
    }

    sql += ' ORDER BY name ASC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, 200, 'Daftar genre berhasil diambil.', rows);
  } catch (error) {
    console.error('Error getAllGenres:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil daftar genre.');
  }
};

// GET /api/genres/:id (Admin & Gamer — REQ-19)
const getGenreById = async (req, res) => {
  try {
    const genreId = parsePositiveInt(req.params.id);
    if (!genreId) {
      return sendError(res, 400, 'ID genre tidak valid.');
    }

    const [rows] = await pool.query(
      'SELECT id, name, description, created_at, updated_at FROM genres WHERE id = ? LIMIT 1',
      [genreId]
    );

    if (rows.length === 0) {
      return sendError(res, 404, 'Genre tidak ditemukan.');
    }

    return sendSuccess(res, 200, 'Detail genre berhasil diambil.', rows[0]);
  } catch (error) {
    console.error('Error getGenreById:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil detail genre.');
  }
};

// POST /api/genres (Admin — REQ-18, REQ-22)
const createGenre = async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    const descriptionRaw = req.body.description !== undefined && req.body.description !== null
      ? String(req.body.description).trim()
      : '';
    const description = descriptionRaw.length > 0 ? descriptionRaw : null;

    if (!name) {
      return sendError(res, 400, 'Nama genre wajib diisi.', ['Nama genre wajib diisi.']);
    }

    if (name.length > 50) {
      return sendError(res, 400, 'Nama genre maksimal 50 karakter.', ['Nama genre maksimal 50 karakter.']);
    }

    const [existing] = await pool.query(
      'SELECT id FROM genres WHERE LOWER(name) = LOWER(?) LIMIT 1',
      [name]
    );

    if (existing.length > 0) {
      return sendError(res, 409, 'Nama genre sudah terdaftar.');
    }

    const [result] = await pool.query(
      'INSERT INTO genres (name, description) VALUES (?, ?)',
      [name, description]
    );

    const [createdRows] = await pool.query(
      'SELECT id, name, description, created_at, updated_at FROM genres WHERE id = ? LIMIT 1',
      [result.insertId]
    );

    return sendSuccess(res, 201, 'Genre baru berhasil ditambahkan.', createdRows[0]);
  } catch (error) {
    console.error('Error createGenre:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menambahkan genre.');
  }
};

// PUT /api/genres/:id (Admin — REQ-20, REQ-22)
const updateGenre = async (req, res) => {
  try {
    const genreId = parsePositiveInt(req.params.id);
    if (!genreId) {
      return sendError(res, 400, 'ID genre tidak valid.');
    }

    const [existingGenre] = await pool.query(
      'SELECT id FROM genres WHERE id = ? LIMIT 1',
      [genreId]
    );

    if (existingGenre.length === 0) {
      return sendError(res, 404, 'Genre tidak ditemukan.');
    }

    const name = (req.body.name || '').trim();
    const descriptionRaw = req.body.description !== undefined && req.body.description !== null
      ? String(req.body.description).trim()
      : '';
    const description = descriptionRaw.length > 0 ? descriptionRaw : null;

    if (!name) {
      return sendError(res, 400, 'Nama genre wajib diisi.', ['Nama genre wajib diisi.']);
    }

    if (name.length > 50) {
      return sendError(res, 400, 'Nama genre maksimal 50 karakter.', ['Nama genre maksimal 50 karakter.']);
    }

    const [duplicate] = await pool.query(
      'SELECT id FROM genres WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
      [name, genreId]
    );

    if (duplicate.length > 0) {
      return sendError(res, 409, 'Nama genre sudah digunakan.');
    }

    await pool.query(
      'UPDATE genres SET name = ?, description = ? WHERE id = ?',
      [name, description, genreId]
    );

    const [updatedRows] = await pool.query(
      'SELECT id, name, description, created_at, updated_at FROM genres WHERE id = ? LIMIT 1',
      [genreId]
    );

    return sendSuccess(res, 200, 'Data genre berhasil diperbarui.', updatedRows[0]);
  } catch (error) {
    console.error('Error updateGenre:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui genre.');
  }
};

// DELETE /api/genres/:id (Admin — REQ-21, REQ-22)
const deleteGenre = async (req, res) => {
  try {
    const genreId = parsePositiveInt(req.params.id);
    if (!genreId) {
      return sendError(res, 400, 'ID genre tidak valid.');
    }

    const [existing] = await pool.query('SELECT id FROM genres WHERE id = ? LIMIT 1', [genreId]);
    if (existing.length === 0) {
      return sendError(res, 404, 'Genre tidak ditemukan.');
    }

    await pool.query('DELETE FROM genres WHERE id = ?', [genreId]);
    return sendSuccess(res, 200, 'Genre berhasil dihapus.', null);
  } catch (error) {
    // ON DELETE RESTRICT: tolak 409 jika genre masih dirujuk oleh tabel games (REQ-21)
    if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.errno === 1451) {
      return sendError(
        res,
        409,
        'Genre tidak dapat dihapus karena masih digunakan oleh data Katalog Game.'
      );
    }
    console.error('Error deleteGenre:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menghapus genre.');
  }
};

module.exports = {
  getAllGenres,
  getGenreById,
  createGenre,
  updateGenre,
  deleteGenre
};