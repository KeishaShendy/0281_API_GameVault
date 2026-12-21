const express = require('express');
const router = express.Router();
const journalController = require('../controllers/journalController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/', verifyToken, journalController.getAllJournals);
router.get('/:id', verifyToken, journalController.getJournalById);
router.post('/', verifyToken, journalController.createJournal);
router.put('/:id', verifyToken, journalController.updateJournal);
router.delete('/:id', verifyToken, journalController.deleteJournal);

module.exports = router;