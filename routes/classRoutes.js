const express = require('express');
const router = express.Router();
const classController = require('../controllers/classController');
const { requireRole } = require('../middleware/auth');
const requireStaff = requireRole('teacher', 'admin');

// GET /api/classes         — list all class blueprints
// POST /api/classes        — upsert a class blueprint
router.route('/')
    .get(requireStaff, classController.getAllClasses)
    .post(requireStaff, classController.upsertClass);

// GET /api/classes/:classId — get single class blueprint
router.route('/:classId')
    .get(classController.getClass);

module.exports = router;
