const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

// Profil sendiri (Admin & Gamer) — wajib di atas /:id
router.get('/me', verifyToken, userController.getMyProfile);
router.put('/me', verifyToken, userController.updateMyProfile);

// Manajemen Pengguna (Khusus Admin — REQ-13 s.d. REQ-17)
router.get('/', verifyToken, requireRole('ADMIN'), userController.getAllUsers);
router.get('/:id', verifyToken, requireRole('ADMIN'), userController.getUserById);
router.post('/', verifyToken, requireRole('ADMIN'), userController.createUser);
router.put('/:id', verifyToken, requireRole('ADMIN'), userController.updateUser);
router.delete('/:id', verifyToken, requireRole('ADMIN'), userController.deleteUser);

module.exports = router;