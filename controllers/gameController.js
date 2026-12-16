const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const validateGamePayload = (body) => {
  const genreId = parsePositiveInt(body.genre_id);
  const title = (body.title || '').trim();
  const platform = (body.platform || '').trim();
  const developer = (body.developer || '').trim();
  const releaseYear = Number(body.release_year);
  const synopsisRaw = body.synopsis !== undefined && body.synopsis !== null
    ? String(body.synopsis).trim()
    : '';
  const synopsis = synopsisRaw.length > 0 ? synopsisRaw : null;

  const maxYear = new Date().getFullYear() + 1;
  const errors = [];

  if (!genreId) errors.push('Genre wajib dipilih dan valid.');
  if (!title) errors.push('Judul game wajib diisi.');
  else if (title.length > 120) errors.push('Judul game maksimal 120 karakter.');
  if (!platform) errors.push('Platform wajib diisi.');
  else if (platform.length > 60) errors.push('Platform maksimal 60 karakter.');
  if (!developer) errors.push('Nama pengembang (developer) wajib diisi.');
  else if (developer.length > 100) errors.push('Nama pengembang maksimal 100 karakter.');

  if (!Number.isInteger(releaseYear) || releaseYear < 1970 || releaseYear > maxYear) {
    errors.push(`Tahun rilis harus berupa angka bulat antara 1970 sampai ${maxYear}.`);
  }

  return {
    errors,
    data: { genreId, title, platform, releaseYear, developer, synopsis }
  };
};

// GET /api/games?search=&genre_id= (Admin & Gamer — REQ-24, REQ-27)
const getAllGames = async (req, res) => {
  try {
    const search = (req.query.search || '').trim();
    const genreIdParam = req.query.genre_id !== undefined ? String(req.query.genre_id).trim() : '';

    let sql = `SELECT g.id, g.genre_id, gn.name AS genre_name, g.title, g.platform,
                      g.release_year, g.developer, g.synopsis, g.created_at, g.updated_at
               FROM games g
               INNER JOIN genres gn ON g.genre_id = gn.id
               WHERE 1=1`;
    const params = [];

    if (genreIdParam !== '') {
      const genreId = parsePositiveInt(genreIdParam);
      if (!genreId) {
        return sendError(res, 400, 'Parameter genre_id tidak valid.');
      }
      sql += ' AND g.genre_id = ?';
      params.push(genreId);
    }

    if (search) {
      sql += ' AND (g.title LIKE ? OR g.platform LIKE ?)';
      const keyword = `%${search}%`;
      params.push(keyword, keyword);
    }

    sql += ' ORDER BY g.title ASC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, 200, 'Daftar katalog game berhasil diambil.', rows);
  } catch (error) {
    console.error('Error getAllGames:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil katalog game.');
  }
};

// GET /api/games/:id (Admin & Gamer — REQ-24)
const getGameById = async (req, res) => {
  try {
    const gameId = parsePositiveInt(req.params.id);
    if (!gameId) {
      return sendError(res, 400, 'ID game tidak valid.');
    }

    const [rows] = await pool.query(
      `SELECT g.id, g.genre_id, gn.name AS genre_name, g.title, g.platform,
              g.release_year, g.developer, g.synopsis, g.created_at, g.updated_at
       FROM games g
       INNER JOIN genres gn ON g.genre_id = gn.id
       WHERE g.id = ?
       LIMIT 1`,
      [gameId]
    );

    if (rows.length === 0) {
      return sendError(res, 404, 'Judul game tidak ditemukan.');
    }

    return sendSuccess(res, 200, 'Detail judul game berhasil diambil.', rows[0]);
  } catch (error) {
    console.error('Error getGameById:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil detail game.');
  }
};

// POST /api/games (Admin — REQ-23, REQ-28)
const createGame = async (req, res) => {
  try {
    const { errors, data } = validateGamePayload(req.body);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [genreRows] = await pool.query('SELECT id FROM genres WHERE id = ? LIMIT 1', [data.genreId]);
    if (genreRows.length === 0) {
      return sendError(res, 400, 'Genre yang dipilih tidak ditemukan pada data master.');
    }

    const [duplicate] = await pool.query(
      'SELECT id FROM games WHERE LOWER(title) = LOWER(?) AND LOWER(platform) = LOWER(?) LIMIT 1',
      [data.title, data.platform]
    );
    if (duplicate.length > 0) {
      return sendError(res, 409, 'Judul game pada platform tersebut sudah terdaftar di katalog.');
    }

    const [result] = await pool.query(
      `INSERT INTO games (genre_id, title, platform, release_year, developer, synopsis)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [data.genreId, data.title, data.platform, data.releaseYear, data.developer, data.synopsis]
    );

    const [createdRows] = await pool.query(
      `SELECT g.id, g.genre_id, gn.name AS genre_name, g.title, g.platform,
              g.release_year, g.developer, g.synopsis, g.created_at, g.updated_at
       FROM games g
       INNER JOIN genres gn ON g.genre_id = gn.id
       WHERE g.id = ?
       LIMIT 1`,
      [result.insertId]
    );

    return sendSuccess(res, 201, 'Judul game baru berhasil ditambahkan ke katalog.', createdRows[0]);
  } catch (error) {
    console.error('Error createGame:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menambahkan judul game.');
  }
};

// PUT /api/games/:id (Admin — REQ-25, REQ-28)
const updateGame = async (req, res) => {
  try {
    const gameId = parsePositiveInt(req.params.id);
    if (!gameId) {
      return sendError(res, 400, 'ID game tidak valid.');
    }

    const [existingGame] = await pool.query('SELECT id FROM games WHERE id = ? LIMIT 1', [gameId]);
    if (existingGame.length === 0) {
      return sendError(res, 404, 'Judul game tidak ditemukan.');
    }

    const { errors, data } = validateGamePayload(req.body);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [genreRows] = await pool.query('SELECT id FROM genres WHERE id = ? LIMIT 1', [data.genreId]);
    if (genreRows.length === 0) {
      return sendError(res, 400, 'Genre yang dipilih tidak ditemukan pada data master.');
    }

    const [duplicate] = await pool.query(
      'SELECT id FROM games WHERE LOWER(title) = LOWER(?) AND LOWER(platform) = LOWER(?) AND id != ? LIMIT 1',
      [data.title, data.platform, gameId]
    );
    if (duplicate.length > 0) {
      return sendError(res, 409, 'Judul game pada platform tersebut sudah terdaftar di katalog.');
    }

    await pool.query(
      `UPDATE games
       SET genre_id = ?, title = ?, platform = ?, release_year = ?, developer = ?, synopsis = ?
       WHERE id = ?`,
      [data.genreId, data.title, data.platform, data.releaseYear, data.developer, data.synopsis, gameId]
    );

    const [updatedRows] = await pool.query(
      `SELECT g.id, g.genre_id, gn.name AS genre_name, g.title, g.platform,
              g.release_year, g.developer, g.synopsis, g.created_at, g.updated_at
       FROM games g
       INNER JOIN genres gn ON g.genre_id = gn.id
       WHERE g.id = ?
       LIMIT 1`,
      [gameId]
    );

    return sendSuccess(res, 200, 'Data judul game berhasil diperbarui.', updatedRows[0]);
  } catch (error) {
    console.error('Error updateGame:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui judul game.');
  }
};

// DELETE /api/games/:id (Admin — REQ-26, REQ-28)
const deleteGame = async (req, res) => {
  try {
    const gameId = parsePositiveInt(req.params.id);
    if (!gameId) {
      return sendError(res, 400, 'ID game tidak valid.');
    }

    const [existing] = await pool.query('SELECT id FROM games WHERE id = ? LIMIT 1', [gameId]);
    if (existing.length === 0) {
      return sendError(res, 404, 'Judul game tidak ditemukan.');
    }

    await pool.query('DELETE FROM games WHERE id = ?', [gameId]);
    return sendSuccess(res, 200, 'Judul game berhasil dihapus dari katalog.', null);
  } catch (error) {
    // ON DELETE RESTRICT: tolak 409 jika game masih dirujuk oleh tabel journals (REQ-26)
    if (error.code === 'ER_ROW_IS_REFERENCED_2' || error.errno === 1451) {
      return sendError(
        res,
        409,
        'Judul game tidak dapat dihapus karena masih digunakan pada data Jurnal Bermain.'
      );
    }
    console.error('Error deleteGame:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menghapus judul game.');
  }
};

module.exports = {
  getAllGames,
  getGameById,
  createGame,
  updateGame,
  deleteGame
};