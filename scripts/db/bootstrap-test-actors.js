const bcrypt = require('bcryptjs');
const { Client } = require('pg');
const { assertSafeTestDatabase, buildPgSslOption } = require('./guard');
const { runMigrations } = require('./migrate');

// Clave sintética exclusivamente para BD desechable verificada por scripts/db/guard.js
const DEFAULT_TEST_PASSWORD = 'TestMinimarket2026*';

// Catálogo canónico de cuentas sintéticas de Fase 02 (docs/revision/pruebas-de-usuario.md §1.2)
const TEST_ACTORS = [
  {
    alias: 'CTA-SA',
    rol: 'SuperAdmin',
    email: 'uat.superadmin@minimarket.test',
    nombre: 'UAT SuperAdmin',
  },
  {
    alias: 'CTA-ADM',
    rol: 'Administrador',
    email: 'uat.admin@minimarket.test',
    nombre: 'UAT Administrador',
  },
  {
    alias: 'CTA-ALM',
    rol: 'Almacenero',
    email: 'uat.almacenero@minimarket.test',
    nombre: 'UAT Almacenero',
  },
  {
    alias: 'CTA-VEN1',
    rol: 'Vendedor',
    email: 'uat.vendedor1@minimarket.test',
    nombre: 'UAT Vendedor Uno',
  },
  {
    alias: 'CTA-VEN2',
    rol: 'Vendedor',
    email: 'uat.vendedor2@minimarket.test',
    nombre: 'UAT Vendedor Dos',
  },
  {
    alias: 'CTA-GER',
    rol: 'Gerente',
    email: 'uat.gerente@minimarket.test',
    nombre: 'UAT Gerente',
  },
];

const SYNTHETIC_CONFIG = {
  id: 1,
  nombre_empresa: 'MINIMARKET ENSAYO S.A.C.',
  ruc: '20000000001',
  direccion: 'Av. Ensayo 123, Trujillo',
  telefono: '044-123456',
  igv: 18,
  serie_boleta: 'B001',
  serie_factura: 'F001',
};

const bootstrapTestActors = async (options = {}) => {
  const env = options.env || process.env;
  const urlVar = options.urlVar || 'DATABASE_URL';

  // Exige guardia estricta de BD de test antes de cualquier escritura
  const guardInfo = await assertSafeTestDatabase({ ...options, env, urlVar });

  if (options.skipMigrate !== true) {
    await runMigrations({ ...options, env, urlVar, requireTestGuard: true });
  }

  const password = options.password || env.TEST_ACTORS_PASSWORD || DEFAULT_TEST_PASSWORD;
  const passwordHash = await bcrypt.hash(password, 10);

  const client = new Client({
    connectionString: env[urlVar],
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();
    await client.query('BEGIN');

    const actorsResult = [];
    for (const actor of TEST_ACTORS) {
      const res = await client.query(
        `
          INSERT INTO "usuarios" (
            "nombre", "email", "password_hash", "rol", "activo",
            "intentos_fallidos", "bloqueo_hasta", "session_version", "sesion_activa",
            "createdAt", "updatedAt"
          )
          VALUES ($1, $2, $3, $4::enum_usuarios_rol, true, 0, NULL, 0, false, NOW(), NOW())
          ON CONFLICT ("email") DO UPDATE SET
            "nombre" = EXCLUDED."nombre",
            "password_hash" = EXCLUDED."password_hash",
            "rol" = EXCLUDED."rol",
            "activo" = true,
            "intentos_fallidos" = 0,
            "bloqueo_hasta" = NULL,
            "sesion_activa" = false,
            "motivo_sesion_cerrada" = NULL,
            "updatedAt" = NOW()
          RETURNING "id", "nombre", "email", "rol", "activo"
        `,
        [actor.nombre, actor.email, passwordHash, actor.rol]
      );
      actorsResult.push({ alias: actor.alias, ...res.rows[0] });
    }

    await client.query(
      `
        INSERT INTO "configuracion" (
          "id", "nombre_empresa", "ruc", "direccion", "telefono",
          "igv", "serie_boleta", "serie_factura", "correlativo_boleta", "correlativo_factura"
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, 0)
        ON CONFLICT ("id") DO UPDATE SET
          "nombre_empresa" = EXCLUDED."nombre_empresa",
          "ruc" = EXCLUDED."ruc",
          "direccion" = EXCLUDED."direccion",
          "telefono" = EXCLUDED."telefono",
          "igv" = EXCLUDED."igv",
          "serie_boleta" = EXCLUDED."serie_boleta",
          "serie_factura" = EXCLUDED."serie_factura"
      `,
      [
        SYNTHETIC_CONFIG.id,
        SYNTHETIC_CONFIG.nombre_empresa,
        SYNTHETIC_CONFIG.ruc,
        SYNTHETIC_CONFIG.direccion,
        SYNTHETIC_CONFIG.telefono,
        SYNTHETIC_CONFIG.igv,
        SYNTHETIC_CONFIG.serie_boleta,
        SYNTHETIC_CONFIG.serie_factura,
      ]
    );

    await client.query('COMMIT');
    return {
      database: guardInfo.database,
      actors: actorsResult,
      configId: SYNTHETIC_CONFIG.id,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
};

if (require.main === module) {
  bootstrapTestActors()
    .then((res) => {
      console.log(
        `✅ Actores mínimos sintéticos listos en ${res.database}: ${res.actors.map((a) => `${a.alias}(${a.rol})`).join(', ')}`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(`❌ Error al preparar actores de test: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  DEFAULT_TEST_PASSWORD,
  TEST_ACTORS,
  SYNTHETIC_CONFIG,
  bootstrapTestActors,
};
