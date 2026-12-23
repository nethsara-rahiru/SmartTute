const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    whatsAppNumber: { type: String, trim: true, maxlength: 16, default: '' },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['student', 'teacher', 'admin'], default: 'student' },
    emailVerified: { type: Boolean, default: false },
    avatar: { type: String, default: '' }
}, { timestamps: true });

module.exports = mongoose.model('User', schema);
