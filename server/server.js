const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
}

const { createApp, startServer } = require('./app');
const { sequelize } = require('./models');

const app = createApp();
const server = startServer({ app });

let shuttingDown = false;
const shutdown = (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`🛑 Señal ${signal} recibida: cerrando servidor HTTP y pool PostgreSQL...`);
  server.close(async () => {
    try {
      await sequelize.close();
    } catch (err) {
      console.error('Error al cerrar Sequelize:', err.message);
    } finally {
      process.exit(0);
    }
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = server;
