const express = require('express');
const router = express.Router();
const boardController = require('../controllers/boardController');
const { verifyToken } = require('../middlewares/authMiddleware');

router.use(verifyToken);

router.get('/unread-summary', boardController.getUnreadSummary);
router.get('/', boardController.listMessages);
router.post('/', boardController.createMessage);
router.post('/:id/read', boardController.markAsRead);
router.patch('/:id/status', boardController.updateStatus);

module.exports = router;
