const nodemailer = require('nodemailer');

const smtpPort = Number(process.env.SMTP_PORT) || 587;
const secure = smtpPort === 465;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: smtpPort,
  secure,
  requireTLS: !secure,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const enviarCorreo = async ({ para, asunto, html }) => {
  await transporter.sendMail({
    from: {
      name: process.env.MAILTRAP_FROM_NAME || 'Minimarket',
      address: process.env.MAILTRAP_FROM_EMAIL || process.env.SMTP_USER,
    },
    to: para,
    subject: asunto,
    html,
  });
};

module.exports = { enviarCorreo };
