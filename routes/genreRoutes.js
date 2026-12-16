const express = require('express');
const router = express.Router();
const genreController = require('../controllers/genreController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

router.get('/', verifyToken, genreController.getAllGenres);
router.get('/:id', verifyToken, genreController.getGenreById);
router.post('/', verifyToken, requireRole('ADMIN'), genreController.createGenre);
router.put('/:id', verifyToken, requireRole('ADMIN'), genreController.updateGenre);
router.delete('/:id', verifyToken, requireRole('ADMIN'), genreController.deleteGenre);

module.exports = router;