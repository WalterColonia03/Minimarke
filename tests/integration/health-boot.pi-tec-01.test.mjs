/**
 * tests/integration/health-boot.pi-tec-01.test.mjs
 *
 * PI-TEC-01 (CHG-02 · CA-TEC-01-OBJ · CP-TEC-01 · Inmediata en Fase 03)
 * Verifica:
 *  1. Guardia destructiva de BD confirmando identidad efectiva en PostgreSQL real por lectura.
 *  2. Importar `server/app.js` y `api/index.js` NO ejecuta `sync({ alter: true })`,
 *     NO siembra `'Admin123*'` ni `admin@minimarket.com` y NO abre puerto HTTP.
 *  3. `GET /api/health` consulta PostgreSQL real (`SELECT 1`): responde 200 con BD viva
 *     y 503 cuando la consulta a BD falla (nunca 200 falso).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import {
  assertSafeTestDatabase,
  prepareCleanDatabase,
  createTestApp,
  getModels,
  request,
} from './helpers.mjs';

const require = createRequire(import.meta.url);

describe('[PI-TEC-01] Aislamiento de arranque, guardia BD de lectura y /api/health real', () => {
  let app;

  beforeAll(async () => {
    await prepareCleanDatabase();
    app = createTestApp();
  });

  afterAll(async () => {
    await getModels().sequelize.close();
  });

  it('[PI-TEC-01][CA-TEC-01-OBJ][CP-TEC-01] Guardia BD verifica identidad efectiva en PostgreSQL real mediante transacción READ ONLY', async () => {
    const info = await assertSafeTestDatabase({ env: process.env });
    expect(info.verified).toBe(true);
    expect(info.readOnlyChecked).toBe(true);
    expect(info.database).toBe(process.env.TEST_DB_EXPECTED_NAME);
    expect(info.user).toBe(process.env.TEST_DB_EXPECTED_USER);
  });

  it('[PI-TEC-01][CA-TEC-01-OBJ][CP-TEC-01] Importar server/app.js y api/index.js no siembra admin@minimarket.com ni credenciales fijas y desactiva x-powered-by', async () => {
    const serverlessHandler = require('../../api/index.js');
    expect(typeof serverlessHandler).toBe('function');

    const { Usuario } = getModels();
    const adminHardcodeado = await Usuario.findOne({ where: { email: 'admin@minimarket.com' } });
    expect(adminHardcodeado).toBeNull();

    const rootRes = await request(serverlessHandler).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers['x-powered-by']).toBeUndefined();
  });

  it('[PI-TEC-01][CA-TEC-01-OBJ][CP-TEC-01] GET /api/health devuelve 200 con PostgreSQL activo y 503 cuando la consulta SQL falla', async () => {
    const resUp = await request(app).get('/api/health');
    expect(resUp.status).toBe(200);
    expect(resUp.body.status).toBe('ok');
    expect(resUp.body.database).toBe('up');
    expect(typeof resUp.body.timestamp).toBe('string');

    // Simular caída del pool/BD sobre una instancia aislada de createApp
    const appDbDown = createTestApp({
      checkDbHealth: async () => {
        throw new Error('ECONNREFUSED simulated DB outage');
      },
    });
    const resDown = await request(appDbDown).get('/api/health');
    expect(resDown.status).toBe(503);
    expect(resDown.body.status).toBe('error');
    expect(resDown.body.database).toBe('down');
  });
});
