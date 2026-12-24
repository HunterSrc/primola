const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { verifyToken, requireRole } = require('../middlewares/authMiddleware');
const { uploadConsentMiddleware } = require('../middlewares/uploadConsent');

/**
 * @swagger
 * /api/students:
 *   get:
 *     summary: Ottieni la lista degli studenti e i relativi tutori
 *     description: Restituisce l'anagrafica degli studenti unita a quella dei tutori. L'accesso è consentito ai ruoli ADMIN e OFFICE.
 *     tags: [Students]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Lista degli studenti recuperata con successo
 *       401:
 *         description: Accesso negato (Token mancante, non valido o ruolo non autorizzato)
 */
router.get('/', verifyToken, requireRole(['ADMIN', 'OFFICE'], 401), studentController.getAllStudents);

/**
 * @swagger
 * /api/students:
 *   post:
 *     summary: Crea un nuovo studente e i relativi tutori
 *     description: Accesso riservato ai ruoli ADMIN e OFFICE.
 *     tags: [Students]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               student:
 *                 type: object
 *                 properties:
 *                   first_name:
 *                     type: string
 *                   last_name:
 *                     type: string
 *                   scuola:
 *                     type: string
 *                   classe:
 *                     type: string
 *                   allergeni_note:
 *                     type: string
 *                   vaccinazioni_note:
 *                     type: string
 *                   giorni_abbonamento:
 *                     type: array
 *                     items:
 *                       type: integer
 *               tutors:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     first_name:
 *                       type: string
 *                     last_name:
 *                       type: string
 *                     phone:
 *                       type: string
 *                     email:
 *                       type: string
 *     responses:
 *       201:
 *         description: Studente creato con successo
 *       401:
 *         description: Accesso negato
 */
router.post('/', verifyToken, requireRole(['ADMIN', 'OFFICE'], 401), studentController.createStudent);

/**
 * @swagger
 * /api/students/{id}:
 *   get:
 *     summary: Ottieni dettagli di un singolo studente con i suoi tutori
 *     description: Accesso riservato ai ruoli ADMIN e OFFICE.
 *     tags: [Students]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Dettaglio studente recuperato con successo
 *       401:
 *         description: Accesso negato
 *       404:
 *         description: Studente non trovato
 */
router.get('/:id', verifyToken, requireRole(['ADMIN', 'OFFICE'], 401), studentController.getStudentById);

/**
 * @swagger
 * /api/students/{id}:
 *   put:
 *     summary: Modifica dati studente e anagrafica tutori
 *     description: Accesso riservato ai ruoli ADMIN e OFFICE.
 *     tags: [Students]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Studente modificato con successo
 *       401:
 *         description: Accesso negato
 *       404:
 *         description: Studente non trovato
 */
router.put('/:id', verifyToken, requireRole(['ADMIN', 'OFFICE'], 401), studentController.updateStudent);

// Autonomous Pickup Delegates CRUD
router.get('/:id/delegates', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.getDelegates);
router.post('/:id/delegates', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.createDelegate);
router.put('/:id/delegates/:delegateId', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.updateDelegate);
router.delete('/:id/delegates/:delegateId', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.deleteDelegate);

// Autonomous Consents & PDF Files CRUD
router.get('/:id/consents', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.getConsents);
router.post('/:id/consents/:type', verifyToken, requireRole(['ADMIN', 'OFFICE']), uploadConsentMiddleware, studentController.upsertConsent);
router.get('/:id/consents/:type/file', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.downloadConsentFile);
router.delete('/:id/consents/:type/file', verifyToken, requireRole(['ADMIN', 'OFFICE']), studentController.deleteConsentFile);

module.exports = router;
