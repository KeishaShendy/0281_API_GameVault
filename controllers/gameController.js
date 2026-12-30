const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const YEAR_REGEX = /^\d{4}$/;
const GAME_TITLE_REGEX = /^[\p{L}0-9][\p{L}0-9 :'&!?.,()\/+-]*$/u;
const PLATFORM_REGEX = /^[\p{L}0-9][\p{L}0-9 ,\/+&().-]*$/u;
const DEVELOPER_REGEX = /^[\p{L}0-9][\p{L}0-9 &'.,()\/-]*$/u;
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

const validateGamePayload = (body) => {
  const safe = body && typeof body === 'object' ? body : {};
  const genreId = parsePositiveInt(safe.genre_id);
  const title = normalizeSpaces(safe.title);
  const platform = normalizeSpaces(safe.platform);
  const developer = normalizeSpaces(safe.developer);
  const yearStr =
    safe.release_year !== undefined && safe.release_year !== null && typeof safe.release_year !== 'boolean'
      ? String(safe.release_year).trim()
      : '';
  const releaseYear = YEAR_REGEX.test(yearStr) ? Number(yearStr) : NaN;
  const synopsisRaw =
    safe.synopsis !== undefined && safe.synopsis !== null ? asString(safe.synopsis).trim() : '';

  const maxYear = new Date().getFullYear() + 1;
  const errors = [];

  if (!genreId) errors.push('Genre wajib dipilih dan valid.');
  if (
    !title ||
    title.length < 2 ||
    title.length > 120 ||
    hasControlChars(title) ||
    countLetters(title) < 1 ||
    !GAME_TITLE_REGEX.test(title)
  ) {
    errors.push(
      "Judul game harus 2–120 karakter, diawali huruf/angka, mengandung huruf, dan hanya boleh memakai tanda baca umum (: - ' & ! ? . , ( ) / +)."
    );
  }
  if (
    !platform ||
    platform.length < 2 ||
    platform.length > 60 ||
    hasControlChars(platform) ||
    countLetters(platform) < 2 ||
    !PLATFORM_REGEX.test(platform)
  ) {
    errors.push(
      'Platform harus 2–60 karakter, minimal 2 huruf, dan hanya boleh memakai huruf, angka, spasi, serta (, / + & ( ) . -).'
    );
  }
  if (
    !developer ||
    developer.length < 2 ||
    developer.length > 100 ||
    hasControlChars(developer) ||
    countLetters(developer) < 2 ||
    !DEVELOPER_REGEX.test(developer)
  ) {
    errors.push(
      "Nama developer harus 2–100 karakter, minimal 2 huruf, dan hanya boleh memakai huruf, angka, spasi, serta (& ' . , ( ) / -)."
    );
  }
  if (!Number.isInteger(releaseYear) || releaseYear < 1970 || releaseYear > maxYear) {
    errors.push(`Tahun rilis harus berupa angka bulat 4 digit antara 1970 sampai ${maxYear}.`);
  }
  if (
    synopsisRaw.length > 0 &&
    (synopsisRaw.length > 2000 ||
      countLetters(synopsisRaw) < 3 ||
      hasControlChars(synopsisRaw, true) ||
      FORBIDDEN_PROSE_REGEX.test(synopsisRaw))
  ) {
    errors.push('Sinopsis maksimal 2000 karakter, minimal 3 huruf, dan tidak boleh mengandung simbol < > { } \\ ` ^ ~.');
  }

  return {
    errors,
    data: {
      genreId,
      title,
      platform,
      releaseYear,
      developer,
      synopsis: synopsisRaw.length > 0 ? synopsisRaw : null
    }
  };
};

// GET /api/games?search=&genre_id= (Admin & Gamer — REQ-24, REQ-27)
const getAllGames = async (req, res) => {
  try {
    const search = asString(req.query.search).trim();
    if (search.length > 100 || hasControlChars(search)) {
      return sendError(res, 400, 'Kata kunci pencarian maksimal 100 karakter.');
    }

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
      sql += " AND (g.title LIKE ? ESCAPE '\\\\' OR g.platform LIKE ? ESCAPE '\\\\')";
      const keyword = `%${escapeLike(search)}%`;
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