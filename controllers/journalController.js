const pool = require('../config/db');
const { sendSuccess, sendError } = require('../utils/responseHelper');

const VALID_PLAY_STATUS = ['PLAYING', 'COMPLETED', 'ON_HOLD', 'DROPPED'];

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
};

// Ambil user id dan role dari payload JWT yang dipasang verifyToken
const getAuthUserId = (req) => parsePositiveInt(req.user?.id ?? req.user?.user_id ?? req.user?.sub);
const isAdmin = (req) => String(req.user?.role || '').toUpperCase() === 'ADMIN';

const isValidDateString = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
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
  const entryTitle = typeof safeBody.entry_title === 'string' ? safeBody.entry_title.trim() : '';
  const reviewContent = typeof safeBody.review_content === 'string' ? safeBody.review_content.trim() : '';
  const playStatus = typeof safeBody.play_status === 'string' ? safeBody.play_status.trim().toUpperCase() : '';
  const playedDate = typeof safeBody.played_date === 'string' ? safeBody.played_date.trim() : '';

  const errors = [];

  if (!gameId) errors.push('Game wajib dipilih dan valid.');

  if (!entryTitle) errors.push('Judul entri jurnal wajib diisi.');
  else if (entryTitle.length > 120) errors.push('Judul entri jurnal maksimal 120 karakter.');

  if (!reviewContent) errors.push('Isi ulasan/catatan bermain wajib diisi.');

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

  const playHoursRaw = safeBody.play_hours;
  const playHours =
    playHoursRaw !== undefined &&
    playHoursRaw !== null &&
    typeof playHoursRaw !== 'boolean' &&
    String(playHoursRaw).trim() !== ''
      ? Number(playHoursRaw)
      : NaN;
  if (!Number.isFinite(playHours) || playHours < 0 || playHours > 99999.9) {
    errors.push('Durasi bermain (play_hours) harus berupa angka antara 0 sampai 99999.9.');
  }

  if (!isValidDateString(playedDate)) {
    errors.push('Tanggal bermain (played_date) harus berformat valid YYYY-MM-DD.');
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

// GET /api/journals?search=&status=&rating=&game_id=&user_id= (alias: play_status)
const getAllJournals = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
    }

    const search = (req.query.search || '').trim();
    const rawStatus = req.query.status !== undefined ? req.query.status : req.query.play_status;
    const playStatusParam = rawStatus !== undefined ? String(rawStatus).trim().toUpperCase() : '';
    const ratingParam = req.query.rating !== undefined ? String(req.query.rating).trim() : '';
    const gameIdParam = req.query.game_id !== undefined ? String(req.query.game_id).trim() : '';
    const userIdParam = req.query.user_id !== undefined ? String(req.query.user_id).trim() : '';

    let sql = `${BASE_SELECT_SQL} WHERE 1=1`;
    const params = [];

    // GAMER hanya melihat jurnal miliknya sendiri; ADMIN bisa melihat semua atau filter user_id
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
      sql += ' AND (j.entry_title LIKE ? OR j.review_content LIKE ? OR g.title LIKE ?)';
      const keyword = `%${search}%`;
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
      return sendError(res, 403, 'Kamu tidak memiliki izin untuk melihat jurnal milik pengguna lain.');
    }

    return sendSuccess(res, 200, 'Detail jurnal bermain berhasil diambil.', rows[0]);
  } catch (error) {
    console.error('Error getJournalById:', error.message);
    return sendError(res, 500, 'Terjadi kesalahan pada server saat mengambil detail jurnal.');
  }
};

// POST /api/journals (Khusus GAMER — diproteksi requireRole('GAMER') di routes/journalRoutes.js)
const createJournal = async (req, res) => {
  try {
    const authUserId = getAuthUserId(req);
    if (!authUserId) {
      return sendError(res, 401, 'Sesi pengguna tidak valid.');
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

// PUT /api/journals/:id (Khusus GAMER pemilik jurnal — diproteksi requireRole('GAMER') di route + cek ownership)
const updateJournal = async (req, res) => {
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
      'SELECT id, user_id, game_id FROM journals WHERE id = ? LIMIT 1',
      [journalId]
    );
    if (existingRows.length === 0) {
      return sendError(res, 404, 'Jurnal bermain tidak ditemukan.');
    }

    // Hanya pemilik jurnal yang boleh mengedit isi ulasannya sendiri
    if (Number(existingRows[0].user_id) !== authUserId) {
      return sendError(res, 403, 'Kamu hanya dapat mengubah jurnal milikmu sendiri.');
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

// DELETE /api/journals/:id (GAMER pemilik jurnal atau ADMIN untuk moderasi)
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

    // Pemilik boleh hapus jurnal sendiri; ADMIN boleh hapus untuk moderasi
    if (!isAdmin(req) && Number(existingRows[0].user_id) !== authUserId) {
      return sendError(res, 403, 'Kamu tidak memiliki izin untuk menghapus jurnal ini.');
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