const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const VALID_PLAY_STATUS = ['PLAYING', 'COMPLETED', 'ON_HOLD', 'DROPPED'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HOURS_REGEX = /^\d{1,5}(\.\d)?$/;
const JOURNAL_TITLE_REGEX = /^[\p{L}0-9][\p{L}0-9 :'&!?.,()\/+-]*$/u;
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

const getAuthUserId = (req) => parsePositiveInt(req.user?.id ?? req.user?.user_id ?? req.user?.sub);
const isAdmin = (req) => String(req.user?.role || '').toUpperCase() === 'ADMIN';
const isGamer = (req) => String(req.user?.role || '').toUpperCase() === 'GAMER';

const getLocalTodayIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const isValidDateString = (value) => {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const validateJournalPayload = (body) => {
  const safeBody = body && typeof body === 'object' ? body : {};
  const gameId = parsePositiveInt(safeBody.game_id);
  const entryTitle = normalizeSpaces(safeBody.entry_title);
  const reviewContent = asString(safeBody.review_content).trim();
  const playStatus = asString(safeBody.play_status).trim().toUpperCase();
  const playedDate = asString(safeBody.played_date).trim();

  const errors = [];

  if (!gameId) errors.push('Game wajib dipilih dan valid.');

  if (!entryTitle) {
    errors.push('Judul entri jurnal wajib diisi.');
  } else if (
    entryTitle.length < 3 ||
    entryTitle.length > 120 ||
    countLetters(entryTitle) < 2 ||
    hasControlChars(entryTitle) ||
    !JOURNAL_TITLE_REGEX.test(entryTitle)
  ) {
    errors.push(
      "Judul entri jurnal harus 3–120 karakter, diawali huruf/angka, minimal 2 huruf, dan hanya boleh memakai tanda baca umum (: - ' & ! ? . , ( ) / +)."
    );
  }

  if (!reviewContent) {
    errors.push('Isi ulasan/catatan bermain wajib diisi.');
  } else if (
    reviewContent.length < 10 ||
    reviewContent.length > 5000 ||
    countLetters(reviewContent) < 3 ||
    hasControlChars(reviewContent, true) ||
    FORBIDDEN_PROSE_REGEX.test(reviewContent)
  ) {
    errors.push(
      'Isi ulasan bermain harus 10–5000 karakter, minimal 3 huruf, dan tidak boleh mengandung simbol < > { } \\ ` ^ ~.'
    );
  }

  const ratingRaw = safeBody.rating;
  const rating =
    ratingRaw !== undefined && ratingRaw !== null && typeof ratingRaw !== 'boolean' && String(ratingRaw).trim() !== ''
      ? Number(ratingRaw)
      : NaN;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    errors.push('Rating harus berupa angka bulat antara 1 sampai 5.');
  }

  if (!VALID_PLAY_STATUS.includes(playStatus)) {
    errors.push(`Status bermain harus salah satu dari: ${VALID_PLAY_STATUS.join(', ')}.`);
  }

  const hoursStr =
    safeBody.play_hours !== undefined && safeBody.play_hours !== null && typeof safeBody.play_hours !== 'boolean'
      ? String(safeBody.play_hours).trim().replace(',', '.')
      : '';
  const playHours = HOURS_REGEX.test(hoursStr) ? Number(hoursStr) : NaN;
  if (!Number.isFinite(playHours) || playHours < 0 || playHours > 99999.9) {
    errors.push('Durasi bermain harus berupa angka 0.0 sampai 99999.9 (maksimal 1 angka desimal).');
  }

  const todayIso = getLocalTodayIso();
  if (!isValidDateString(playedDate)) {
    errors.push('Tanggal bermain (played_date) harus berformat kalender valid YYYY-MM-DD.');
  } else if (playedDate < '1970-01-01' || playedDate > todayIso) {
    errors.push('Tanggal bermain harus antara tahun 1970 hingga hari ini.');
  }

  return {
    errors,
    data: { gameId, entryTitle, reviewContent, rating, playStatus, playHours, playedDate }
  };
};

const BASE_SELECT_SQL = `
  SELECT j.id, j.user_id, u.username AS author_username, u.full_name AS author_name,
         j.game_id, g.title AS game_title, g.platform AS game_platform,
         j.entry_title, j.review_content, j.rating, j.play_status,
         j.play_hours, DATE_FORMAT(j.played_date, '%Y-%m-%d') AS played_date,
         j.created_at, j.updated_at
  FROM journals j
  INNER JOIN games g ON j.game_id = g.id
  INNER JOIN users u ON j.user_id = u.id
`;

// GET /api/journals?search=&status=&rating=&game_id=&user_id=
const getAllJournals = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }

    const search = asString(req.query.search).trim();
    if (search.length > 100 || hasControlChars(search)) {
      return sendError(res, 400, 'Kata kunci pencarian maksimal 100 karakter.');
    }

    const rawStatus = req.query.status !== undefined ? req.query.status : req.query.play_status;
    const playStatusParam = rawStatus !== undefined ? String(rawStatus).trim().toUpperCase() : '';
    const ratingParam = req.query.rating !== undefined ? String(req.query.rating).trim() : '';
    const gameIdParam = req.query.game_id !== undefined ? String(req.query.game_id).trim() : '';
    const userIdParam = req.query.user_id !== undefined ? String(req.query.user_id).trim() : '';

    let sql = `${BASE_SELECT_SQL} WHERE 1=1`;
    const params = [];

    if (!isAdmin(req)) {
      sql += ' AND j.user_id = ?';
      params.push(authUserId);
    } else if (userIdParam !== '') {
      const userId = parsePositiveInt(userIdParam);
      if (!userId) {
        return sendError(res, 400, 'Parameter user_id tidak valid.');
      }
      sql += ' AND j.user_id = ?';
      params.push(userId);
    }

    if (playStatusParam !== '') {
      if (!VALID_PLAY_STATUS.includes(playStatusParam)) {
        return sendError(
          res,
          400,
          `Parameter status harus salah satu dari: ${VALID_PLAY_STATUS.join(', ')}.`
        );
      }
      sql += ' AND j.play_status = ?';
      params.push(playStatusParam);
    }

    if (ratingParam !== '') {
      const rating = Number(ratingParam);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return sendError(res, 400, 'Parameter rating harus berupa angka bulat antara 1 sampai 5.');
      }
      sql += ' AND j.rating = ?';
      params.push(rating);
    }

    if (gameIdParam !== '') {
      const gameId = parsePositiveInt(gameIdParam);
      if (!gameId) {
        return sendError(res, 400, 'Parameter game_id tidak valid.');
      }
      sql += ' AND j.game_id = ?';
      params.push(gameId);
    }

    if (search) {
      sql += " AND (j.entry_title LIKE ? ESCAPE '\\\\' OR j.review_content LIKE ? ESCAPE '\\\\' OR g.title LIKE ? ESCAPE '\\\\')";
      const keyword = `%${escapeLike(search)}%`;
      params.push(keyword, keyword, keyword);
    }

    sql += ' ORDER BY j.played_date DESC, j.created_at DESC';

    const [rows] = await pool.query(sql, params);
    return sendSuccess(res, 200, 'Daftar jurnal bermain berhasil diambil.', rows);
  } catch (error) {
    console.error('Error getAllJournals:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil daftar jurnal.');
  }
};

// GET /api/journals/:id
const getJournalById = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }

    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return sendError(res, 400, 'ID jurnal tidak valid.');
    }

    const [rows] = await pool.query(
      `${BASE_SELECT_SQL}
       WHERE j.id = ?
       LIMIT 1`,
      [journalId]
    );

    if (rows.length === 0) {
      return sendError(res, 404, 'Jurnal bermain tidak ditemukan.');
    }

    if (!isAdmin(req) && Number(rows[0].user_id) !== authUserId) {
      return sendError(res, 403, 'Anda tidak memiliki izin untuk melihat jurnal milik pengguna lain.');
    }

    return sendSuccess(res, 200, 'Detail jurnal bermain berhasil diambil.', rows[0]);
  } catch (error) {
    console.error('Error getJournalById:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil detail jurnal.');
  }
};

// POST /api/journals (Khusus GAMER — REQ-29, REQ-34)
const createJournal = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }
    if (!isGamer(req)) {
      return sendError(res, 403, 'Hanya peran Gamer yang dapat membuat jurnal bermain.');
    }

    const { errors, data } = validateJournalPayload(req.body);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [gameRows] = await pool.query('SELECT id FROM games WHERE id = ? LIMIT 1', [data.gameId]);
    if (gameRows.length === 0) {
      return sendError(res, 400, 'Game yang dipilih tidak ditemukan pada katalog.');
    }

    const [result] = await pool.query(
      `INSERT INTO journals
         (user_id, game_id, entry_title, review_content, rating, play_status, play_hours, played_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        authUserId,
        data.gameId,
        data.entryTitle,
        data.reviewContent,
        data.rating,
        data.playStatus,
        data.playHours,
        data.playedDate
      ]
    );

    const [createdRows] = await pool.query(
      `${BASE_SELECT_SQL}
       WHERE j.id = ?
       LIMIT 1`,
      [result.insertId]
    );

    return sendSuccess(res, 201, 'Jurnal bermain baru berhasil ditambahkan.', createdRows[0]);
  } catch (error) {
    console.error('Error createJournal:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menambahkan jurnal bermain.');
  }
};

// PUT /api/journals/:id (Khusus GAMER pemilik — REQ-31, REQ-34)
const updateJournal = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }
    if (!isGamer(req)) {
      return sendError(res, 403, 'Hanya peran Gamer yang dapat mengubah jurnal bermain.');
    }

    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return sendError(res, 400, 'ID jurnal tidak valid.');
    }

    const [existingRows] = await pool.query(
      'SELECT id, user_id, game_id FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );
    if (existingRows.length === 0) {
      return sendError(res, 404, 'Jurnal bermain tidak ditemukan.');
    }

    if (Number(existingRows[0].user_id) !== authUserId) {
      return sendError(res, 403, 'Anda hanya dapat mengubah jurnal milik Anda sendiri.');
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const payloadToValidate = {
      ...body,
      game_id: body.game_id !== undefined ? body.game_id : existingRows[0].game_id
    };

    const { errors, data } = validateJournalPayload(payloadToValidate);
    if (errors.length > 0) {
      return sendError(res, 400, errors[0], errors);
    }

    const [gameRows] = await pool.query('SELECT id FROM games WHERE id = ? LIMIT 1', [data.gameId]);
    if (gameRows.length === 0) {
      return sendError(res, 400, 'Game yang dipilih tidak ditemukan pada katalog.');
    }

    await pool.query(
      `UPDATE journals
       SET game_id = ?, entry_title = ?, review_content = ?, rating = ?,
           play_status = ?, play_hours = ?, played_date = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        data.gameId,
        data.entryTitle,
        data.reviewContent,
        data.rating,
        data.playStatus,
        data.playHours,
        data.playedDate,
        journalId
      ]
    );

    const [updatedRows] = await pool.query(
      `${BASE_SELECT_SQL}
       WHERE j.id = ?
       LIMIT 1`,
      [journalId]
    );

    return sendSuccess(res, 200, 'Data jurnal bermain berhasil diperbarui.', updatedRows[0]);
  } catch (error) {
    console.error('Error updateJournal:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat memperbarui jurnal bermain.');
  }
};

// DELETE /api/journals/:id (GAMER pemilik atau ADMIN moderasi — REQ-32, REQ-34)
const deleteJournal = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }

    const journalId = parsePositiveInt(req.params.id);
    if (!journalId) {
      return sendError(res, 400, 'ID jurnal tidak valid.');
    }

    const [existingRows] = await pool.query(
      'SELECT id, user_id FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );
    if (existingRows.length === 0) {
      return sendError(res, 404, 'Jurnal bermain tidak ditemukan.');
    }

    if (!isAdmin(req) && Number(existingRows[0].user_id) !== authUserId) {
      return sendError(res, 403, 'Anda tidak memiliki izin untuk menghapus jurnal ini.');
    }

    await pool.query('DELETE FROM journals WHERE id = ?', [journalId]);
    return sendSuccess(res, 200, 'Jurnal bermain berhasil dihapus.', null);
  } catch (error) {
    console.error('Error deleteJournal:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat menghapus jurnal bermain.');
  }
};

module.exports = {
  getAllJournals,
  getJournalById,
  createJournal,
  updateJournal,
  deleteJournal
};