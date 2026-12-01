/**
 * sincronizar_bd.js
 * Aplica las migraciones versionadas SQL (scripts/db/migrate.js) usando el .env
 * de la raíz del proyecto, en reemplazo del antiguo sequelize.sync({ alter: true })
 * y sin ejecutar seedAdmin() con credenciales fijas (CHG-02 / H-TEC-01 / H-TEC-21).
 */

const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
}

const { runMigrations } = require('../../scripts/db/migrate');

(async () => {
  try {
    console.log('🔌 Aplicando migraciones versionadas en PostgreSQL...');
    const result = await runMigrations();
    console.log(
      `✅ Migraciones listas (aplicadas ahora: ${result.applied.length}, total vigentes: ${result.totalApplied})`
    );
    process.exit(0);
  } catch (err) {
    console.error('❌ Error al aplicar migraciones:', err.message);
    process.exit(1);
  }
})();
