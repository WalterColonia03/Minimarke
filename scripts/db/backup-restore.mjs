#!/usr/bin/env node
/**
 * backup-restore.mjs
 * Simulacro reproducible y multiplataforma de respaldo + restauración en PostgreSQL aislado
 * con medición de RTO, checksum SHA-256 y conciliación numérica exacta de caja e inventario.
 *
 * Seguridad:
 * - Exige guardia estricta (scripts/db/guard.js) sobre origen y destino desechables.
 * - Pasa contraseñas únicamente vía env PGPASSWORD (nunca en argumentos CLI visibles en ps).
 * - No escribe credenciales ni URIs con contraseña en consola ni en el reporte JSON.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { assertSafeTestDatabase, buildPgSslOption } = require('./guard.js');
const { resetTestDatabase } = require('./reset-test-db.js');

const parseArgs = (argv) => {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
};

const findPgBinary = (name) => {
  const isWin = process.platform === 'win32';
  const exe = isWin ? `${name}.exe` : name;
  const checkPath = spawnSync(exe, ['--version'], { encoding: 'utf8' });
  if (checkPath.status === 0) {
    return exe;
  }

  if (isWin) {
    for (const ver of ['18', '17', '16', '15', '14']) {
      const candidate = path.join('C:\\Program Files\\PostgreSQL', ver, 'bin', exe);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  return null;
};

const extractConnectionParts = (rawUrl) => {
  const parsed = new URL(rawUrl);
  return {
    host: decodeURIComponent(parsed.hostname),
    port: parsed.port || '5432',
    database: decodeURIComponent(parsed.pathname.replace(/^\/+/, '')),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password || ''),
  };
};

const runPgDump = ({ sourceUrl, dumpPath, dockerContainer }) => {
  const conn = extractConnectionParts(sourceUrl);
  const start = performance.now();

  if (dockerContainer) {
    const res = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        '-e',
        'PGPASSWORD',
        dockerContainer,
        'pg_dump',
        '-U',
        conn.user,
        '-d',
        conn.database,
        '--no-owner',
        '--no-privileges',
        '--format=plain',
      ],
      {
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
        env: { ...process.env, PGPASSWORD: conn.password },
      }
    );
    if (res.status !== 0) {
      throw new Error(`pg_dump en contenedor "${dockerContainer}" falló: ${res.stderr || res.error?.message}`);
    }
    fs.writeFileSync(dumpPath, res.stdout, 'utf8');
    return {
      engine: `docker:${dockerContainer}`,
      durationMs: Math.round(performance.now() - start),
    };
  }

  const pgDumpBin = findPgBinary('pg_dump');
  if (!pgDumpBin) {
    throw new Error(
      'No se encontró pg_dump en PATH ni en Program Files, y no se especificó --docker-source-container.'
    );
  }

  const res = spawnSync(
    pgDumpBin,
    [
      '-h',
      conn.host,
      '-p',
      conn.port,
      '-U',
      conn.user,
      '-d',
      conn.database,
      '--no-owner',
      '--no-privileges',
      '--format=plain',
      '--file',
      dumpPath,
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, PGPASSWORD: conn.password },
    }
  );
  if (res.status !== 0) {
    throw new Error(`pg_dump falló (${res.status}): ${res.stderr || res.error?.message}`);
  }

  return {
    engine: pgDumpBin,
    durationMs: Math.round(performance.now() - start),
  };
};

const recreatePublicSchema = async (connectionString, env) => {
  const client = new Client({
    connectionString,
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });
  try {
    await client.connect();
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  } finally {
    await client.end();
  }
};

const runPgRestore = ({ restoreUrl, dumpPath, dockerContainer }) => {
  const conn = extractConnectionParts(restoreUrl);
  const dumpContent = fs.readFileSync(dumpPath, 'utf8');
  const start = performance.now();

  if (dockerContainer) {
    const res = spawnSync(
      'docker',
      [
        'exec',
        '-i',
        '-e',
        'PGPASSWORD',
        dockerContainer,
        'psql',
        '-U',
        conn.user,
        '-d',
        conn.database,
        '-v',
        'ON_ERROR_STOP=1',
      ],
      {
        input: dumpContent,
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
        env: { ...process.env, PGPASSWORD: conn.password },
      }
    );
    if (res.status !== 0) {
      throw new Error(`psql restore en contenedor "${dockerContainer}" falló: ${res.stderr || res.error?.message}`);
    }
    return {
      engine: `docker:${dockerContainer}`,
      rtoMs: Math.round(performance.now() - start),
    };
  }

  const psqlBin = findPgBinary('psql');
  if (!psqlBin) {
    throw new Error(
      'No se encontró psql en PATH ni en Program Files, y no se especificó --docker-restore-container.'
    );
  }

  const res = spawnSync(
    psqlBin,
    [
      '-h',
      conn.host,
      '-p',
      conn.port,
      '-U',
      conn.user,
      '-d',
      conn.database,
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      dumpPath,
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, PGPASSWORD: conn.password },
    }
  );
  if (res.status !== 0) {
    throw new Error(`psql restore falló (${res.status}): ${res.stderr || res.error?.message}`);
  }

  return {
    engine: psqlBin,
    rtoMs: Math.round(performance.now() - start),
  };
};

const seedSyntheticDrillData = async (sourceUrl, env) => {
  await resetTestDatabase({
    env,
    urlVar: env.SOURCE_DATABASE_URL ? 'SOURCE_DATABASE_URL' : 'DATABASE_URL',
    hostVar: env.SOURCE_DB_EXPECTED_HOST ? 'SOURCE_DB_EXPECTED_HOST' : 'TEST_DB_EXPECTED_HOST',
    nameVar: env.SOURCE_DB_EXPECTED_NAME ? 'SOURCE_DB_EXPECTED_NAME' : 'TEST_DB_EXPECTED_NAME',
    userVar: env.SOURCE_DB_EXPECTED_USER ? 'SOURCE_DB_EXPECTED_USER' : 'TEST_DB_EXPECTED_USER',
    withActors: true,
  });

  const client = new Client({
    connectionString: sourceUrl,
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();
    await client.query('BEGIN');

    const vendedorRes = await client.query(
      `SELECT id FROM usuarios WHERE email = 'uat.vendedor1@minimarket.test' LIMIT 1`
    );
    const almaceneroRes = await client.query(
      `SELECT id FROM usuarios WHERE email = 'uat.almacenero@minimarket.test' LIMIT 1`
    );
    const vendedorId = vendedorRes.rows[0].id;
    const almaceneroId = almaceneroRes.rows[0].id;

    const catRes = await client.query(
      `INSERT INTO categorias (nombre, "createdAt", "updatedAt") VALUES ('Abarrotes Simulacro', NOW(), NOW()) RETURNING id`
    );
    const provRes = await client.query(
      `INSERT INTO proveedores (nombre, ruc, contacto, activo, "createdAt", "updatedAt")
       VALUES ('Proveedor Simulacro S.A.C.', '20000000099', '+51999000111', true, NOW(), NOW()) RETURNING id`
    );

    const prodRes = await client.query(
      `INSERT INTO productos (nombre, marca, categoria_id, precio, stock, proveedor_id, codigo_barras, activo, maneja_vencimiento, stock_minimo, "createdAt", "updatedAt")
       VALUES ('Galleta Ensayo UAT', 'Marca UAT', $1, 3.50, 7, $2, '7750000000350', true, true, 5, NOW(), NOW())
       RETURNING id`,
      [catRes.rows[0].id, provRes.rows[0].id]
    );
    const prodId = prodRes.rows[0].id;

    // Lote inicial de 10 uds: 2 vendidas + 1 baja por daño = 7 restantes (coincide con productos.stock = 7)
    const entradaRes = await client.query(
      `INSERT INTO entradas_mercaderia (producto_id, proveedor_id, cantidad, cantidad_restante, usuario_id, fecha_vencimiento, codigo_lote, costo_unitario, "createdAt", "updatedAt")
       VALUES ($1, $2, 10, 7, $3, CURRENT_DATE + INTERVAL '90 days', 'L-DRILL-001', 2.10, NOW(), NOW())
       RETURNING id`,
      [prodId, provRes.rows[0].id, almaceneroId]
    );
    const entradaId = entradaRes.rows[0].id;

    // Turno de caja abierto con S/ 500.00 + movimiento Apertura
    const turnoRes = await client.query(
      `INSERT INTO turnos (usuario_id, monto_apertura, estado, fecha_apertura)
       VALUES ($1, 500.00, 'Abierto', NOW()) RETURNING id`,
      [vendedorId]
    );
    const turnoId = turnoRes.rows[0].id;

    await client.query(
      `INSERT INTO movimientos_caja (turno_id, tipo, descripcion, metodo, monto, usuario_id, "createdAt")
       VALUES ($1, 'Apertura', 'Apertura de turno simulacro', 'Efectivo', 500.00, $2, NOW())`,
      [turnoId, vendedorId]
    );

    // Venta de 2 × S/ 3.50 = S/ 7.00 en efectivo (recibido 10.00, vuelto 3.00)
    const ventaRes = await client.query(
      `INSERT INTO ventas (usuario_id, turno_id, metodo_pago, monto_total, monto_recibido, monto_efectivo, vuelto, tipo_comprobante, numero_comprobante, serie_comprobante, estado, "createdAt", "updatedAt")
       VALUES ($1, $2, 'Efectivo', 7.00, 10.00, 7.00, 3.00, 'Boleta', 1, 'B001', 'Completada', NOW(), NOW())
       RETURNING id`,
      [vendedorId, turnoId]
    );
    const ventaId = ventaRes.rows[0].id;

    const detRes = await client.query(
      `INSERT INTO detalle_ventas (venta_id, producto_id, cantidad, precio_unitario, subtotal, "createdAt", "updatedAt")
       VALUES ($1, $2, 2, 3.50, 7.00, NOW(), NOW()) RETURNING id`,
      [ventaId, prodId]
    );

    await client.query(
      `INSERT INTO consumos_lote (entrada_id, cantidad, tipo, detalle_venta_id, "createdAt")
       VALUES ($1, 2, 'Venta', $2, NOW())`,
      [entradaId, detRes.rows[0].id]
    );

    await client.query(
      `INSERT INTO movimientos_caja (turno_id, tipo, descripcion, metodo, monto, venta_id, usuario_id, "createdAt")
       VALUES ($1, 'Venta', 'Venta simulacro B001-000001', 'Efectivo', 7.00, $2, $3, NOW())`,
      [turnoId, ventaId, vendedorId]
    );

    await client.query(`UPDATE configuracion SET correlativo_boleta = 1 WHERE id = 1`);

    // Baja de inventario de 1 unidad
    const bajaRes = await client.query(
      `INSERT INTO bajas_inventario (producto_id, cantidad, motivo, motivo_detalle, usuario_id, "createdAt", "updatedAt")
       VALUES ($1, 1, 'Dañado', 'Empaque roto en simulacro', $2, NOW(), NOW()) RETURNING id`,
      [prodId, almaceneroId]
    );

    await client.query(
      `INSERT INTO consumos_lote (entrada_id, cantidad, tipo, baja_id, "createdAt")
       VALUES ($1, 1, 'Baja', $2, NOW())`,
      [entradaId, bajaRes.rows[0].id]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
};

const readReconciliationSnapshot = async (connectionString, env) => {
  const client = new Client({
    connectionString,
    ssl: buildPgSslOption(env),
    connectionTimeoutMillis: 10000,
  });

  try {
    await client.connect();
    await client.query('BEGIN TRANSACTION READ ONLY');

    const { rows } = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM usuarios) AS usuarios_count,
        (SELECT COUNT(*)::int FROM pagos_flow WHERE estado = 'Pendiente') AS pagos_pendientes,
        (SELECT COALESCE(SUM(monto), 0)::numeric(12,2)::text FROM pagos_flow WHERE estado = 'Pendiente') AS monto_pendiente,
        (SELECT COUNT(*)::int FROM turnos) AS turnos_count,
        (SELECT COUNT(*)::int FROM turnos WHERE estado = 'Abierto') AS turnos_abiertos,
        (SELECT COALESCE(SUM(monto_apertura), 0)::numeric(12,2)::text FROM turnos) AS suma_aperturas,
        (SELECT COUNT(*)::int FROM movimientos_caja) AS movimientos_caja_count,
        (SELECT COALESCE(SUM(CASE WHEN tipo IN ('Apertura','Venta','Ingreso') THEN monto WHEN tipo IN ('Egreso','Anulacion') THEN -monto ELSE 0 END), 0)::numeric(12,2)::text
           FROM movimientos_caja WHERE metodo = 'Efectivo') AS saldo_efectivo_caja,
        (SELECT COUNT(*)::int FROM ventas WHERE estado = 'Completada') AS ventas_completadas_count,
        (SELECT COALESCE(SUM(monto_total), 0)::numeric(12,2)::text FROM ventas WHERE estado = 'Completada') AS suma_ventas_completadas,
        (SELECT COALESCE(MAX(correlativo_boleta), 0)::int FROM configuracion) AS correlativo_boleta,
        (SELECT COALESCE(MAX(correlativo_factura), 0)::int FROM configuracion) AS correlativo_factura,
        (SELECT COUNT(*)::int FROM productos) AS productos_count,
        (SELECT COALESCE(SUM(stock), 0)::int FROM productos) AS suma_stock_productos,
        (SELECT COUNT(*)::int FROM entradas_mercaderia) AS entradas_count,
        (SELECT COALESCE(SUM(cantidad_restante), 0)::int FROM entradas_mercaderia) AS suma_lotes_restante,
        (SELECT COUNT(*)::int FROM bajas_inventario) AS bajas_count,
        (SELECT COALESCE(SUM(cantidad), 0)::int FROM bajas_inventario) AS suma_bajas_cantidad,
        (SELECT COUNT(*)::int FROM consumos_lote) AS consumos_lote_count,
        (SELECT COUNT(*)::int FROM ajustes_inventario) AS ajustes_count
    `);

    await client.query('COMMIT');
    const s = rows[0];
    return {
      ...s,
      invariante_stock_igual_lotes: s.suma_stock_productos === s.suma_lotes_restante,
    };
  } finally {
    await client.end();
  }
};

const compareSnapshots = (before, after) => {
  const diffs = [];
  for (const key of Object.keys(before)) {
    if (before[key] !== after[key]) {
      diffs.push({ field: key, before: before[key], after: after[key] });
    }
  }
  return { match: diffs.length === 0, diffs };
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const env = process.env;

  const sourceUrlVar = env.SOURCE_DATABASE_URL ? 'SOURCE_DATABASE_URL' : 'DATABASE_URL';
  const sourceHostVar = env.SOURCE_DB_EXPECTED_HOST ? 'SOURCE_DB_EXPECTED_HOST' : 'TEST_DB_EXPECTED_HOST';
  const sourceNameVar = env.SOURCE_DB_EXPECTED_NAME ? 'SOURCE_DB_EXPECTED_NAME' : 'TEST_DB_EXPECTED_NAME';
  const sourceUserVar = env.SOURCE_DB_EXPECTED_USER ? 'SOURCE_DB_EXPECTED_USER' : 'TEST_DB_EXPECTED_USER';

  const restoreUrlVar = 'RESTORE_DATABASE_URL';
  const restoreHostVar = 'RESTORE_DB_EXPECTED_HOST';
  const restoreNameVar = 'RESTORE_DB_EXPECTED_NAME';
  const restoreUserVar = 'RESTORE_DB_EXPECTED_USER';

  // 1. Validar guardia estricta en AMBAS bases (origen y destino aislado)
  const sourceGuard = await assertSafeTestDatabase({
    env,
    urlVar: sourceUrlVar,
    hostVar: sourceHostVar,
    nameVar: sourceNameVar,
    userVar: sourceUserVar,
  });
  const restoreGuard = await assertSafeTestDatabase({
    env,
    urlVar: restoreUrlVar,
    hostVar: restoreHostVar,
    nameVar: restoreNameVar,
    userVar: restoreUserVar,
  });

  if (
    sourceGuard.host === restoreGuard.host &&
    sourceGuard.port === restoreGuard.port &&
    sourceGuard.database === restoreGuard.database
  ) {
    throw new Error(
      'Simulacro rechazado: la base de restauración debe ser una instancia o base aislada distinta al origen.'
    );
  }

  const sourceUrl = env[sourceUrlVar];
  const restoreUrl = env[restoreUrlVar];

  // 2. Opcional: poblar escenario sintético determinista de caja e inventario
  if (args['seed-drill']) {
    await seedSyntheticDrillData(sourceUrl, env);
  }

  // 3. Capturar snapshot de conciliación ANTES del respaldo
  const before = await readReconciliationSnapshot(sourceUrl, env);

  // 4. Generar respaldo SQL en backups/ (ignorado en .gitignore)
  const backupsDir = path.resolve(args['output-dir'] || 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpPath = path.join(backupsDir, `drill_${stamp}.sql`);

  const dumpResult = runPgDump({
    sourceUrl,
    dumpPath,
    dockerContainer: args['docker-source-container'] || env.BACKUP_SOURCE_CONTAINER || null,
  });

  const dumpBuffer = fs.readFileSync(dumpPath);
  const dumpSha256 = crypto.createHash('sha256').update(dumpBuffer).digest('hex');

  // 5. Preparar destino aislado y restaurar midiendo RTO
  await recreatePublicSchema(restoreUrl, env);
  const restoreResult = runPgRestore({
    restoreUrl,
    dumpPath,
    dockerContainer: args['docker-restore-container'] || env.BACKUP_RESTORE_CONTAINER || null,
  });

  // 6. Conciliación numérica DESPUÉS de la restauración
  const after = await readReconciliationSnapshot(restoreUrl, env);
  const reconciliation = compareSnapshots(before, after);

  const report = {
    timestamp: new Date().toISOString(),
    source: {
      host: sourceGuard.host,
      port: sourceGuard.port,
      database: sourceGuard.database,
      user: sourceGuard.user,
    },
    restoreTarget: {
      host: restoreGuard.host,
      port: restoreGuard.port,
      database: restoreGuard.database,
      user: restoreGuard.user,
    },
    backup: {
      file: path.relative(process.cwd(), dumpPath).replace(/\\/g, '/'),
      sizeBytes: dumpBuffer.length,
      sha256: dumpSha256,
      engine: dumpResult.engine,
      durationMs: dumpResult.durationMs,
    },
    restore: {
      engine: restoreResult.engine,
      rtoMs: restoreResult.rtoMs,
    },
    reconciliation: {
      match: reconciliation.match,
      invarianteStockIgualLotes: after.invariante_stock_igual_lotes,
      diffs: reconciliation.diffs,
      before,
      after,
    },
    passed: reconciliation.match && after.invariante_stock_igual_lotes && after.usuarios_count > 0,
  };

  const reportPath = path.resolve(args.report || 'reports/ops/backup-restore-drill.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (!report.passed) {
    console.error('❌ Simulacro respaldo/restauración FALLIDO: discrepancia en conciliación de caja/inventario.');
    console.error(JSON.stringify(report.reconciliation, null, 2));
    process.exit(1);
  }

  console.log(
    `✅ Simulacro respaldo/restauración EXITOSO | RTO=${report.restore.rtoMs}ms | dump=${report.backup.sizeBytes}B | caja=${after.saldo_efectivo_caja} | stock=${after.suma_stock_productos} (lotes=${after.suma_lotes_restante}) | reporte=${path.relative(process.cwd(), reportPath)}`
  );
};

main().catch((err) => {
  console.error(`❌ Error en simulacro respaldo/restauración: ${err.message}`);
  process.exit(1);
});
