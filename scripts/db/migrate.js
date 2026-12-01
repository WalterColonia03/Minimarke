const fs = require('fs');
const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
}

const { Client } = require('pg');
const { assertSafeTestDatabase, buildPgSslOption } = require('./guard');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

const listUpMigrations = () => {
  if (!fs.existsSync(MIGRATIONS_DIR)) {
    return [];
  }
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => /^\d+_.+\.sql$/.test(file) && !file.endsWith('.down.sql'))
    .sort();
};

const createClient = (env = process.env, urlVar = 'DATABASE_URL') => {
  const connectionString = env[urlVar];
  if (!connectionString) {
    throw new Error(`Falta ${urlVar} para ejecutar migraciones.`);
  }
  return new Client({
    connectionString,
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });
};

const ensureMigrationsTable = async (client) => {
  await client.query(`
    CREATE TABLE IF NOT EXISTS "schema_migrations" (
      "version" TEXT PRIMARY KEY,
      "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
};

const runMigrations = async (options = {}) => {
  const env = options.env || process.env;
  const urlVar = options.urlVar || 'DATABASE_URL';

  if (env.NODE_ENV === 'test' || options.requireTestGuard === true) {
    await assertSafeTestDatabase({ ...options, env, urlVar });
  }

  const files = listUpMigrations();
  const client = createClient(env, urlVar);

  try {
    await client.connect();
    await ensureMigrationsTable(client);

    const existing = await client.query('SELECT version FROM schema_migrations ORDER BY version ASC');
    const appliedSet = new Set(existing.rows.map((r) => r.version));
    const appliedNow = [];

    for (const file of files) {
      const version = file.replace(/\.sql$/, '');
      if (appliedSet.has(version)) {
        continue;
      }

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
        await client.query('COMMIT');
        appliedNow.push(version);
        appliedSet.add(version);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Error aplicando migración ${version}: ${err.message}`);
      }
    }

    return {
      applied: appliedNow,
      totalApplied: appliedSet.size,
      available: files.map((f) => f.replace(/\.sql$/, '')),
    };
  } finally {
    await client.end();
  }
};

const getMigrationStatus = async (options = {}) => {
  const env = options.env || process.env;
  const urlVar = options.urlVar || 'DATABASE_URL';
  const files = listUpMigrations().map((f) => f.replace(/\.sql$/, ''));
  const client = createClient(env, urlVar);

  try {
    await client.connect();
    await ensureMigrationsTable(client);
    const existing = await client.query(
      'SELECT version, applied_at FROM schema_migrations ORDER BY version ASC'
    );
    const appliedMap = new Map(existing.rows.map((r) => [r.version, r.applied_at]));
    const pending = files.filter((v) => !appliedMap.has(v));
    return {
      applied: existing.rows,
      pending,
      totalAvailable: files.length,
    };
  } finally {
    await client.end();
  }
};

const rollbackLastMigration = async (options = {}) => {
  const env = options.env || process.env;
  const urlVar = options.urlVar || 'DATABASE_URL';

  // Operación destructiva: exige siempre la guardia estricta de BD de test.
  await assertSafeTestDatabase({ ...options, env, urlVar });

  const client = createClient(env, urlVar);
  try {
    await client.connect();
    await ensureMigrationsTable(client);
    const latest = await client.query(
      'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1'
    );
    if (latest.rows.length === 0) {
      return { rolledBack: null };
    }

    const version = latest.rows[0].version;
    const downPath = path.join(MIGRATIONS_DIR, `${version}.down.sql`);
    if (!fs.existsSync(downPath)) {
      throw new Error(`No existe script de reversión ${version}.down.sql`);
    }

    const sql = fs.readFileSync(downPath, 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Error revirtiendo migración ${version}: ${err.message}`);
    }

    return { rolledBack: version };
  } finally {
    await client.end();
  }
};

if (require.main === module) {
  const command = (process.argv[2] || 'up').toLowerCase();
  (async () => {
    try {
      if (command === 'up') {
        const res = await runMigrations();
        console.log(
          `✅ Migraciones aplicadas: ${res.applied.length ? res.applied.join(', ') : '(sin pendientes)'} | total=${res.totalApplied}`
        );
      } else if (command === 'status') {
        const status = await getMigrationStatus();
        console.log(
          JSON.stringify(
            {
              applied: status.applied.map((r) => r.version),
              pending: status.pending,
              totalAvailable: status.totalAvailable,
            },
            null,
            2
          )
        );
      } else if (command === 'down') {
        const res = await rollbackLastMigration();
        console.log(`↩️  Migración revertida: ${res.rolledBack || '(ninguna)'}`);
      } else {
        throw new Error(`Comando desconocido "${command}". Usa: up | status | down.`);
      }
      process.exit(0);
    } catch (err) {
      console.error(`❌ Migración fallida: ${err.message}`);
      process.exit(1);
    }
  })();
}

module.exports = {
  MIGRATIONS_DIR,
  listUpMigrations,
  runMigrations,
  getMigrationStatus,
  rollbackLastMigration,
};
