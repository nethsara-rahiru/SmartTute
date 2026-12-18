const express = require('express');
const router = express.Router();
const classController = require('../controllers/classController');
const { requireUser } = require('../middleware/auth');

// GET /api/classes         — list all class blueprints
// POST /api/classes        — upsert a class blueprint
router.route('/')
    .get(requireUser, classController.getAllClasses)
    .post(requireUser, classController.upsertClass);

// GET /api/classes/:classId — get single class blueprint
router.route('/:classId')
    .get(classController.getClass);

module.exports = router;
