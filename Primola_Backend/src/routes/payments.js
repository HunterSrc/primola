const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { verifyToken, requireRole } = require('../middlewares/authMiddleware');

// Accessibile ad ADMIN e OFFICE
router.use(verifyToken);
router.use(requireRole(['ADMIN', 'OFFICE']));

// Prospetto mensile
router.get('/monthly', paymentController.getMonthlyBilling);

// Assegnazione pacchetto a studente
router.post('/assign-tariff', paymentController.assignTariff);

// Aggiornamento pianificazione giorni e data decorrenza pacchetto assegnato
router.put('/tariffs/:assignmentId', paymentController.updateTariff);

// Rimozione assegnazione pacchetto
router.delete('/tariffs/:assignmentId', paymentController.removeTariff);

// Saldo fine mese extra / pasti (legacy)
router.post('/settle', paymentController.settleMonthly);

// Incasso di cassa con allocazioni atomiche su voci intere
router.post('/collect', paymentController.collectPayment);

// Storno atomico movimento di cassa
router.delete('/movements/:paymentId', paymentController.deleteMovement);

module.exports = router;
