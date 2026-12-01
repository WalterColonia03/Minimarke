const fs = require('fs');
const { Client } = require('pg');

class TestDbGuardError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TestDbGuardError';
    this.code = code;
  }
}

const parseDatabaseUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new TestDbGuardError(
      'MISSING_DATABASE_URL',
      'Guardia BD abortada: falta DATABASE_URL para la ejecución de pruebas.'
    );
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new TestDbGuardError(
      'INVALID_DATABASE_URL',
      'Guardia BD abortada: DATABASE_URL no tiene formato de URI válido.'
    );
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new TestDbGuardError(
      'INVALID_DATABASE_URL',
      `Guardia BD abortada: protocolo no soportado (${parsed.protocol}); se esperaba postgres:// o postgresql://.`
    );
  }

  const host = decodeURIComponent(parsed.hostname || '');
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 5432;
  const database = decodeURIComponent((parsed.pathname || '').replace(/^\/+/, ''));
  const user = decodeURIComponent(parsed.username || '');

  if (!host || !database || !user) {
    throw new TestDbGuardError(
      'INVALID_DATABASE_URL',
      'Guardia BD abortada: DATABASE_URL debe especificar explícitamente usuario, host y nombre de base de datos.'
    );
  }

  return { host, port, database, user };
};

const validateTestDbConfig = (env = process.env, options = {}) => {
  const urlVar = options.urlVar || 'DATABASE_URL';
  const hostVar = options.hostVar || 'TEST_DB_EXPECTED_HOST';
  const nameVar = options.nameVar || 'TEST_DB_EXPECTED_NAME';
  const userVar = options.userVar || 'TEST_DB_EXPECTED_USER';

  if (env.NODE_ENV !== 'test') {
    throw new TestDbGuardError(
      'INVALID_NODE_ENV',
      `Guardia BD abortada: se exige NODE_ENV=test (valor actual: "${env.NODE_ENV || ''}").`
    );
  }

  const parsed = parseDatabaseUrl(env[urlVar]);

  const expectedHost = (env[hostVar] || '').trim();
  const expectedName = (env[nameVar] || '').trim();
  const expectedUser = (env[userVar] || '').trim();

  const missing = [];
  if (!expectedHost) missing.push(hostVar);
  if (!expectedName) missing.push(nameVar);
  if (!expectedUser) missing.push(userVar);

  if (missing.length > 0) {
    throw new TestDbGuardError(
      'MISSING_EXPECTED_VARS',
      `Guardia BD abortada: faltan variables esperadas obligatorias (${missing.join(', ')}). Un sufijo _test en el nombre NO es suficiente.`
    );
  }

  const mismatches = [];
  if (parsed.host.toLowerCase() !== expectedHost.toLowerCase()) {
    mismatches.push(`host (actual="${parsed.host}", esperado="${expectedHost}")`);
  }
  if (parsed.database !== expectedName) {
    mismatches.push(`database (actual="${parsed.database}", esperado="${expectedName}")`);
  }
  if (parsed.user !== expectedUser) {
    mismatches.push(`user (actual="${parsed.user}", esperado="${expectedUser}")`);
  }

  if (mismatches.length > 0) {
    throw new TestDbGuardError(
      'MISMATCH_EXPECTED_TARGET',
      `Guardia BD abortada: ${urlVar} no coincide con el objetivo esperado para esta ejecución: ${mismatches.join('; ')}.`
    );
  }

  return {
    urlVar,
    expectedHost,
    expectedName,
    expectedUser,
    parsed,
  };
};

const buildPgSslOption = (env = process.env) => {
  if (env.DB_SSL !== 'true') {
    return false;
  }

  const ssl = {
    rejectUnauthorized: env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
  };

  if (env.DB_SSL_CA) {
    ssl.ca = env.DB_SSL_CA.replace(/\\n/g, '\n');
  } else if (env.DB_SSL_CA_PATH) {
    ssl.ca = fs.readFileSync(env.DB_SSL_CA_PATH, 'utf8');
  }

  return ssl;
};

const assertSafeTestDatabase = async (options = {}) => {
  const env = options.env || process.env;
  const config = validateTestDbConfig(env, options);
  const connectionString = env[config.urlVar];

  const client = new Client({
    connectionString,
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: options.timeoutMs || 5000,
    statement_timeout: options.timeoutMs || 5000,
  });

  try {
    await client.connect();
    await client.query('BEGIN TRANSACTION READ ONLY');
    const result = await client.query(`
      SELECT
        current_database() AS db,
        current_user AS usr,
        inet_server_addr()::text AS server_addr,
        inet_server_port() AS server_port,
        current_setting('transaction_read_only') AS read_only
    `);
    await client.query('COMMIT');

    const row = result.rows[0];
    if (!row || row.read_only !== 'on') {
      throw new TestDbGuardError(
        'EFFECTIVE_IDENTITY_MISMATCH',
        'Guardia BD abortada: no se pudo confirmar conexión de solo lectura para verificar identidad efectiva.'
      );
    }

    const effectiveMismatches = [];
    if (row.db !== config.expectedName) {
      effectiveMismatches.push(`current_database()="${row.db}" != esperado "${config.expectedName}"`);
    }
    if (row.usr !== config.expectedUser) {
      effectiveMismatches.push(`current_user="${row.usr}" != esperado "${config.expectedUser}"`);
    }

    if (effectiveMismatches.length > 0) {
      throw new TestDbGuardError(
        'EFFECTIVE_IDENTITY_MISMATCH',
        `Guardia BD abortada: la identidad efectiva en PostgreSQL difiere de la esperada: ${effectiveMismatches.join('; ')}.`
      );
    }

    return {
      verified: true,
      host: config.parsed.host,
      port: config.parsed.port,
      database: row.db,
      user: row.usr,
      serverAddr: row.server_addr || null,
      serverPort: row.server_port || null,
      readOnlyChecked: true,
    };
  } catch (err) {
    if (err instanceof TestDbGuardError) {
      throw err;
    }
    throw new TestDbGuardError(
      'READ_ONLY_CONNECTION_FAILED',
      `Guardia BD abortada: fallo al verificar identidad efectiva por lectura en ${config.parsed.host}:${config.parsed.port}/${config.parsed.database} (${err.code || err.message}).`
    );
  } finally {
    try {
      await client.end();
    } catch {
      // ignorar error de cierre cuando falló connect()
    }
  }
};

if (require.main === module) {
  assertSafeTestDatabase()
    .then((info) => {
      console.log(
        `✅ Guardia BD verificada (solo lectura): host=${info.host}:${info.port} db=${info.database} user=${info.user}`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error(`❌ ${err.code || 'GUARD_ERROR'}: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  TestDbGuardError,
  parseDatabaseUrl,
  validateTestDbConfig,
  buildPgSslOption,
  assertSafeTestDatabase,
};
