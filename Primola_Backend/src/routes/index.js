const express = require('express');
const router = express.Router();
const authRoutes = require('./auth');
const reportsRoutes = require('./reports');
const studentsRoutes = require('./students');
const attendancesRoutes = require('./attendances');
const usersRoutes = require('./users');
const projectsRoutes = require('./projects');
const afterschoolRoutes = require('./afterschool');
const afterschoolPackagesRoutes = require('./afterschoolPackages');
const paymentsRoutes = require('./payments');
const settingsRoutes = require('./settings');
const courseStudentsRoutes = require('./courseStudents');
const courseEnrollmentsRoutes = require('./courseEnrollments');
const auditRoutes = require('./audit');
const boardRoutes = require('./board');

// Endpoint di test
router.get('/health', (req, res) => res.json({ status: 'ok' }));

// Monta i vari router
router.use('/auth', authRoutes);
router.use('/reports', reportsRoutes);
router.use('/students', studentsRoutes);
router.use('/attendances', attendancesRoutes);
router.use('/users', usersRoutes);
router.use('/projects', projectsRoutes);
router.use('/afterschool', afterschoolRoutes);
router.use('/afterschool-packages', afterschoolPackagesRoutes);
router.use('/payments', paymentsRoutes);
router.use('/settings', settingsRoutes);
router.use('/course-students', courseStudentsRoutes);
router.use('/course-enrollments', courseEnrollmentsRoutes);
router.use('/audit-logs', auditRoutes);
router.use('/board', boardRoutes);

module.exports = router;
