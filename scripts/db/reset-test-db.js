const { Client } = require('pg');
const { assertSafeTestDatabase, buildPgSslOption } = require('./guard');
const { runMigrations } = require('./migrate');
const { bootstrapTestActors } = require('./bootstrap-test-actors');

const ALL_TABLES = [
  'pagos_flow',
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
  'configuracion',
  'usuarios',
];

const resetTestDatabase = async (options = {}) => {
  const env = options.env || process.env;
  const urlVar = options.urlVar || 'DATABASE_URL';
  const withActors = options.withActors !== false;

  // 1. Guardia obligatoria antes de cualquier TRUNCATE destructivo
  const guardInfo = await assertSafeTestDatabase({ ...options, env, urlVar });

  // 2. Garantizar esquema versionado presente
  await runMigrations({ ...options, env, urlVar, requireTestGuard: true });

  // 3. Limpiar tablas con TRUNCATE ... RESTART IDENTITY CASCADE
  const client = new Client({
    connectionString: env[urlVar],
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();
    await client.query(
      `TRUNCATE TABLE ${ALL_TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`
    );
  } finally {
    await client.end();
  }

  // 4. Sembrar actores mínimos sintéticos + Configuracion(id=1) salvo que se pida explícitamente vacío
  let actorsResult = null;
  if (withActors) {
    actorsResult = await bootstrapTestActors({
      ...options,
      env,
      urlVar,
      skipMigrate: true,
    });
  }

  return {
    database: guardInfo.database,
    truncatedTables: ALL_TABLES.length,
    actorsBootstrapped: withActors ? actorsResult.actors.length : 0,
    actors: withActors ? actorsResult.actors : [],
  };
};

if (require.main === module) {
  const noActors = process.argv.includes('--no-actors');
  resetTestDatabase({ withActors: !noActors })
    .then((res) => {
      console.log(
        `✅ BD de test reiniciada (${res.database}): ${res.truncatedTables} tablas truncadas, ${res.actorsBootstrapped} actores sintéticos preparados.`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(`❌ Error al reiniciar BD de test: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  ALL_TABLES,
  resetTestDatabase,
};
