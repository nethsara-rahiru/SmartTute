const nodemailer = require('nodemailer');

function appOrigin() {
    return (process.env.APP_ORIGIN || `http://localhost:${process.env.PORT || 5500}`).replace(/\/$/, '');
}

async function sendAuthEmail({ to, subject, text }) {
    // SMTP is intentionally configured through environment variables, never source code.
    if (process.env.SMTP_HOST && process.env.SMTP_FROM) {
        const transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === 'true',
            auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
        });
        await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text });
        return;
    }
    // Local development remains usable without an email provider. Never expose links in production logs.
    if (process.env.NODE_ENV !== 'production') console.info(`[Agraa email to ${to}] ${subject}\n${text}`);
}

module.exports = { appOrigin, sendAuthEmail };
