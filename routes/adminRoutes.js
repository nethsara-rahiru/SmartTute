const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const AuthSession = require('../models/AuthSession');
const Session = require('../models/Session');
const ClassBlueprint = require('../models/ClassBlueprint');
const ChatMessage = require('../models/ChatMessage');
const { requireRole, asyncRoute, publicUser } = require('../middleware/auth');
const router = express.Router();
router.use(requireRole('admin'));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/system-status', asyncRoute(async (req, res) => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [users, verifiedUsers, activeSessions, classes, liveSessions, messages24h] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ emailVerified: true }),
        AuthSession.countDocuments({ expiresAt: { $gt: new Date() } }),
        ClassBlueprint.countDocuments(),
        Session.countDocuments({ $or: [{ isOpen: true }, { startAt: { $gte: since } }] }),
        ChatMessage.countDocuments({ createdAt: { $gte: since }, deleted: false })
    ]);
    const memory = process.memoryUsage();
    res.json({
        status: mongoose.connection.readyState === 1 ? 'operational' : 'degraded',
        generatedAt: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        database: mongoose.connection.readyState === 1 ? 'connected' : 'unavailable',
        metrics: { users, verifiedUsers, activeSessions, classes, liveSessions, messages24h, memoryMb: Math.round(memory.rss / 1024 / 1024) }
    });
}));
router.get('/users/recent', asyncRoute(async (req, res) => {
    const users = await User.find({}, { email: 1, _id: 0 }).sort({ createdAt: -1, _id: -1 }).limit(10).lean();
    res.json({ emails: users.map(user => user.email) });
}));
router.get('/users', asyncRoute(async (req, res) => {
    // Exact email search avoids exposing an unbounded directory of students.
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    if (!email || email.length > 254) return res.status(400).json({ error: 'Enter the account’s exact email address.' });
    const users = await User.find({ email });
    res.json({ users: users.map(publicUser) });
}));
router.patch('/users/:id/role', asyncRoute(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id) || !['student', 'teacher'].includes(req.body.role)) {
        return res.status(400).json({ error: 'Choose student or teacher.' });
    }
    const user = await User.findOneAndUpdate({ _id: req.params.id, role: { $ne: 'admin' } },
        { $set: { role: req.body.role } }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ error: 'Student or teacher account not found. Admin accounts cannot be changed here.' });
    res.json({ user: publicUser(user) });
}));
module.exports = router;
