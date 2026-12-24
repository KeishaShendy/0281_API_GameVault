const express = require('express');
const router = express.Router();
const journalController = require('../controllers/journalController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

router.get('/', verifyToken, journalController.getAllJournals);
router.get('/:id', verifyToken, journalController.getJournalById);
router.post('/', verifyToken, requireRole('GAMER'), journalController.createJournal);
router.put('/:id', verifyToken, requireRole('GAMER'), journalController.updateJournal);
router.delete('/:id', verifyToken, journalController.deleteJournal);

module.exports = router;