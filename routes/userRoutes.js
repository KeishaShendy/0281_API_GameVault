const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/me', verifyToken, userController.getMyProfile);
router.put('/me', verifyToken, userController.updateMyProfile);

module.exports = router;