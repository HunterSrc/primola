const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const { verifyToken, requireRole } = require('../middlewares/authMiddleware');

/**
 * @swagger
 * /api/attendances/expected:
 *   get:
 *     summary: Ottieni gli studenti attesi per una certa data
 *     tags: [Attendances]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: date
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-04-28"
 *     responses:
 *       200:
 *         description: Array di studenti attesi
 */
router.get('/expected', verifyToken, requireRole(['ADMIN', 'OFFICE', 'TEACHER', 'STAFF']), attendanceController.getExpected);
router.get('/unconfirmed', verifyToken, requireRole(['ADMIN', 'OFFICE']), attendanceController.getUnconfirmed);

/**
 * @swagger
 * /api/attendances/bulk:
 *   post:
 *     summary: Inserisci o aggiorna un array di presenze in modalità Upsert
 *     tags: [Attendances]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: array
 *             items:
 *               type: object
 *               properties:
 *                 student_id:
 *                   type: string
 *                 date:
 *                   type: string
 *                 is_present:
 *                   type: boolean
 *                 canteen_used:
 *                   type: boolean
 *     responses:
 *       200:
 *         description: Operazione bulk completata
 */
router.post('/bulk', verifyToken, requireRole(['ADMIN', 'OFFICE', 'TEACHER', 'STAFF']), attendanceController.bulkUpsert);

/**
 * @swagger
 * /api/attendances/{date}/{studentId}:
 *   delete:
 *     summary: Rimuovi definitivamente la presenza di uno studente per una data
 *     tags: [Attendances]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: date
 *         required: true
 *         schema:
 *           type: string
 *           example: "2026-04-28"
 *       - in: path
 *         name: studentId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Presenza rimossa con successo
 */
router.delete('/:date/:studentId', verifyToken, requireRole(['ADMIN', 'OFFICE']), attendanceController.removeAttendance);

module.exports = router;
