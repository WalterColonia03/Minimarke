const { createApp } = require('../server/app');

// Punto de entrada serverless para Vercel: sin sync({ alter: true }),
// sin seedAdmin() automático y sin abrir puerto HTTP.
const app = createApp({ serveClientDist: false });

module.exports = app;
