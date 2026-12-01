const fs = require('fs');
const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
}

require('pg');
const { Sequelize, QueryTypes } = require('sequelize');

const buildSslDialectOptions = (env = process.env) => {
  if (env.DB_SSL !== 'true') {
    return {};
  }

  const ssl = {
    require: true,
    rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
  };

  if (env.DB_SSL_CA) {
    ssl.ca = env.DB_SSL_CA.replace(/\\n/g, '\n');
  } else if (env.DB_SSL_CA_PATH) {
    ssl.ca = fs.readFileSync(env.DB_SSL_CA_PATH, 'utf8');
  }

  return { ssl };
};

const parsePositiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const databaseUrl =
  process.env.DATABASE_URL || 'postgres://unconfigured:unconfigured@127.0.0.1:1/unconfigured';

const sequelize = new Sequelize(databaseUrl, {
  dialect: 'postgres',
  logging: false,
  dialectOptions: buildSslDialectOptions(process.env),
  // En serverless (Vercel) cada invocación fría abre su propio pool: límites
  // conservadores evitan agotar conexiones y fallan rápido ante indisponibilidad.
  pool: {
    max: parsePositiveInt(process.env.DB_POOL_MAX, 3),
    min: 0,
    acquire: parsePositiveInt(process.env.DB_POOL_ACQUIRE_MS, 10000),
    idle: parsePositiveInt(process.env.DB_POOL_IDLE_MS, 5000),
  },
});

const checkDatabaseHealth = async () => {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL no está configurada');
  }
  const rows = await sequelize.query('SELECT 1 AS ok', { type: QueryTypes.SELECT });
  if (!Array.isArray(rows) || rows.length === 0 || Number(rows[0].ok) !== 1) {
    throw new Error('Respuesta inesperada de verificación PostgreSQL');
  }
  return true;
};

sequelize.checkDatabaseHealth = checkDatabaseHealth;
sequelize.buildSslDialectOptions = buildSslDialectOptions;

module.exports = sequelize;
