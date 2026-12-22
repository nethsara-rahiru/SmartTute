const mongoose = require('mongoose');

// Only a digest is persisted, so a database export cannot be used to redeem a link.
const schema = new mongoose.Schema({
    tokenHash: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    purpose: { type: String, enum: ['verify_email', 'reset_password'], required: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
}, { timestamps: true });

schema.index({ user: 1, purpose: 1 });
module.exports = mongoose.model('EmailToken', schema);
