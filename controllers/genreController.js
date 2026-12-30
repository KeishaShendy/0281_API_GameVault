const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const GENRE_NAME_REGEX = /^[\p{L}](?:[\p{L} &\/-]*[\p{L}])?$/u;
const FORBIDDEN_PROSE_REGEX = /[<>{}\\`^~]/;

const asString = (value) => (typeof value === 'string' ? value : '');
const normalizeSpaces = (raw) => asString(raw).trim().replace(/\s+/g, ' ');
const countLetters = (value) => (value.match(/\p{L}/gu) || []).length;
const escapeLike = (value) => value.replace(/[\\%_]/g, '\\$&');
const hasControlChars = (value, allowMultiline = false) => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (allowMultiline && (code === 9 || code === 10 || code === 13)) continue;
    if (code < 32 || code === 127) return true;
  }
  return false;
};

const parsePositiveInt = (value) => {
  if (value === undefined || value === null || typeof value === 'boolean') return null;
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
};

const validateGenrePayload = (body) => {
  const safe = body && typeof body === 'object' ? body : {};
  const name = normalizeSpaces(safe.name);
  const descRaw = safe.description !== undefined && safe.description !== null
    ? asString(safe.description).trim()
    : '';
  const errors = [];

  if (!name) {
    errors.push('Nama genre wajib diisi.');
  } else if (name.length < 2 || name.length > 50) {
    errors.push('Nama genre harus terdiri dari 2 sampai 50 karakter.');
  } else if (
    hasControlChars(name) ||
    /\d/.test(name) ||
    name.includes('--') ||
    name.includes('//') ||
    name.includes('&&') ||
    countLetters(name) < 2 ||
    !GENRE_NAME_REGEX.test(name)
  ) {
    errors.push('Nama genre hanya boleh berisi huruf, spasi, tanda hubung (-), (&), atau (/), tanpa angka dan tanda beruntun.');
  }

  if (
    descRaw.length > 0 &&
    (descRaw.length > 500 ||
      countLetters(descRaw) < 3 ||
      hasControlChars(descRaw, true) ||
      FORBIDDEN_PROSE_REGEX.test(descRaw))
  ) {
    errors.push('Deskripsi genre maksimal 500 karakter, minimal 3 huruf, dan tidak boleh mengandung simbol < > { } \\ ` ^ ~.');
  }

  return {
    errors,
    data: { name, description: descRaw.length > 0 ? descRaw : null }
  };
};

// GET /api/genres?search= (Admin & Gamer — REQ-19, REQ-22)
const getAllGenres = async (req, res) => {
  try {
    const search = asString(req.query.search).trim();
    if (search.length > 100 || hasControlChars(search)) {
      return sendError(res, 400, 'Kata kunci pencarian maksimal 100 karakter.');
    }

    let sql = 'SELECT id, name, description, created_at, updated_at FROM genres';
    const params = [];

    if (search) {
      sql += " WHERE name LIKE ? ESCAPE '\\\\'";
      params.push(`%${escapeLike(search)}%`);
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
    const { errors, data } = validateGenrePayload(req.body);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [existing] = await pool.query(
      'SELECT id FROM genres WHERE LOWER(name) = LOWER(?) LIMIT 1',
      [data.name]
    );

    if (existing.length > 0) {
      return sendError(res, 409, 'Nama genre sudah terdaftar.');
    }

    const [result] = await pool.query(
      'INSERT INTO genres (name, description) VALUES (?, ?)',
      [data.name, data.description]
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

    const { errors, data } = validateGenrePayload(req.body);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [duplicate] = await pool.query(
      'SELECT id FROM genres WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
      [data.name, genreId]
    );

    if (duplicate.length > 0) {
      return sendError(res, 409, 'Nama genre sudah digunakan.');
    }

    await pool.query(
      'UPDATE genres SET name = ?, description = ? WHERE id = ?',
      [data.name, data.description, genreId]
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