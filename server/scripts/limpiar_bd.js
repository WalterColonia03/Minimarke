/**
 * limpiar_bd.js
 * Elimina todos los datos operativos excepto usuarios y resetea los auto-incrementos.
 * Uso: NODE_ENV=test TEST_DB_EXPECTED_HOST=... TEST_DB_EXPECTED_NAME=... TEST_DB_EXPECTED_USER=... node server/scripts/limpiar_bd.js
 *
 * Protegido por scripts/db/guard.js para impedir ejecución accidental contra BD
 * de desarrollo, Preview o producción.
 */

const { assertSafeTestDatabase } = require('../../scripts/db/guard');

// Se limpia con TRUNCATE ... CASCADE en una sola sentencia: evita tener que
// mantener a mano el orden exacto que exigen las FK.
const TABLAS = [
  'consumos_lote',
  'movimientos_caja',
  'detalle_ventas',
  'ventas',
  'entradas_mercaderia',
  'bajas_inventario',
  'ajustes_inventario',
  'turnos',
  'solicitudes_reposicion',
  'logs_acceso',
  'clientes',
  'productos',
  'categorias',
  'proveedores',
];

async function limpiar() {
  await assertSafeTestDatabase();

  const { sequelize } = require('../models');
  try {
    await sequelize.authenticate();
    console.log('✅ Guardia de BD de test verificada y conexión abierta\n');

    await sequelize.query(
      `TRUNCATE TABLE ${TABLAS.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`
    );
    for (const tabla of TABLAS) {
      console.log(`  ✓ ${tabla}`);
    }

    console.log('\n🎉 Base de datos de prueba limpiada. Usuarios preservados.');
  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

limpiar();
