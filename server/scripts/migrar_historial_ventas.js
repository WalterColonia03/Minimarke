const { QueryTypes } = require('sequelize');

// La configuración de hoy no permite reconstruir una venta anterior.
// Se dejan las columnas históricas a NULL, sin reescribir filas.
async function migrar(sequelize, aplicar = false) {
  return sequelize.transaction(async (transaction) => {
    const leer = (sql) => sequelize.query(sql, { transaction, type: QueryTypes.SELECT });
    await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
    if (aplicar) {
      await sequelize.query(`
        ALTER TABLE ventas ADD COLUMN IF NOT EXISTS emision jsonb;
        ALTER TABLE detalle_ventas ADD COLUMN IF NOT EXISTS producto_original jsonb;
      `, { transaction });
    }
    const columnas = await leer(`
      SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND (table_name, column_name) IN (('ventas','emision'), ('detalle_ventas','producto_original'))
    `);
    if (columnas.some(c => c.data_type !== 'jsonb' || c.is_nullable !== 'YES') ||
        (aplicar && columnas.length !== 2)) {
      throw new Error('El esquema de ventas no coincide con el esperado');
    }
    const [estado] = await leer(`
      SELECT (SELECT count(*) FROM ventas) AS ventas,
             (SELECT count(*) FROM detalle_ventas) AS detalles
    `);
    return { ...estado, columnas: columnas.length };
  });
}

if (require.main === module) {
  const sequelize = require('../config/db');
  migrar(sequelize, process.argv.includes('--confirmar-esquema'))
    .then(estado => console.log('Historial de ventas', estado))
    .catch(error => {
      console.error('No se pudo verificar el historial de ventas', error.name, error.original?.code);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}

module.exports = { migrar };
