const express = require('express');
const router = express.Router();
const gameController = require('../controllers/gameController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

router.get('/', verifyToken, gameController.getAllGames);
router.get('/:id', verifyToken, gameController.getGameById);
router.post('/', verifyToken, requireRole('ADMIN'), gameController.createGame);
router.put('/:id', verifyToken, requireRole('ADMIN'), gameController.updateGame);
router.delete('/:id', verifyToken, requireRole('ADMIN'), gameController.deleteGame);

module.exports = router;