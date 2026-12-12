const { QueryTypes } = require('sequelize');
const { columnasIdentidadProducto } = require('../utils/identidadProducto');
const identidad = columnasIdentidadProducto.join(', ');

const verificarDuplicados = async (sequelize, transaction) => {
  const [{ grupos }] = await sequelize.query(`
    SELECT count(*)::int AS grupos FROM (
      SELECT 1 FROM productos WHERE activo = true
      GROUP BY ${identidad} HAVING count(*) > 1
    ) AS duplicados
  `, { type: QueryTypes.SELECT, transaction });
  if (grupos) throw new Error(`Hay ${grupos} grupos de productos activos duplicados. Revisa sus referencias antes de aplicar la migración.`);
};

async function migrar(sequelize, aplicar) {
  if (!aplicar) {
    await verificarDuplicados(sequelize);
    console.log('Verificación de catálogo: cero grupos de productos activos duplicados.');
    return;
  }

  await sequelize.transaction(async (transaction) => {
    await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
    await verificarDuplicados(sequelize, transaction);
    // Las fichas inactivas conservan sus lotes y referencias.
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS productos_identidad_activa
        ON productos (${identidad}) WHERE activo = true
    `, { transaction });
    await sequelize.query(`
      ALTER TYPE enum_solicitudes_reposicion_estado ADD VALUE IF NOT EXISTS 'Cancelada';
      ALTER TABLE solicitudes_reposicion
        ADD COLUMN IF NOT EXISTS motivo_cancelacion varchar(255),
        ADD COLUMN IF NOT EXISTS usuario_cancelador_id integer REFERENCES usuarios(id),
        ADD COLUMN IF NOT EXISTS fecha_cancelacion timestamptz
    `, { transaction });
    console.log('Migración de catálogo y solicitudes aplicada.');
  });
}

if (require.main === module) {
  const sequelize = require('../config/db');
  migrar(sequelize, process.argv.includes('--confirmar-esquema'))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}

module.exports = { migrar };
