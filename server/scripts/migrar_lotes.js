// Aditiva e idempotente. Aplicar antes de desplegar la versión con trazabilidad.
const sequelize = require('../config/db');

async function migrar() {
  await sequelize.transaction(async transaction => {
    await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
    await sequelize.query(`ALTER TABLE entradas_mercaderia
      ADD COLUMN IF NOT EXISTS origen_registrado boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS bloqueado boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS historial_bloqueo jsonb NOT NULL DEFAULT '[]'::jsonb`, { transaction });
    await sequelize.query('SELECT bloqueado, historial_bloqueo, origen_registrado FROM entradas_mercaderia LIMIT 0', { transaction });
  });
}

if (require.main === module) migrar().then(() => console.log('Esquema de lotes actualizado'))
  .catch(err => { console.error(err.message); process.exitCode = 1; })
  .finally(() => sequelize.close());
