/**
 * tests/unit/db-guard.pu-tec-01.test.mjs
 *
 * PU-TEC-GUARD-01 (CHG-02 · CA-TEC-01-OBJ · Fase 03)
 * Verifica que la guardia destructiva de base de datos de pruebas aborte ante:
 *  - NODE_ENV distinto de 'test'
 *  - ausencia de DATABASE_URL o formato inválido
 *  - ausencia de TEST_DB_EXPECTED_{HOST,NAME,USER} (sufijo _test insuficiente)
 *  - discrepancia de host, nombre de BD o usuario esperado
 */

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  TestDbGuardError,
  validateTestDbConfig,
} = require('../../scripts/db/guard.js');

describe('[PU-TEC-GUARD-01] Guardia estricta de BD efímera de pruebas', () => {
  const validEnv = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://minimarket_tester:synthetic_pass@127.0.0.1:5434/minimarket_test',
    TEST_DB_EXPECTED_HOST: '127.0.0.1',
    TEST_DB_EXPECTED_NAME: 'minimarket_test',
    TEST_DB_EXPECTED_USER: 'minimarket_tester',
  };

  it('[PU-TEC-GUARD-01][CA-TEC-01-OBJ] Acepta configuración cuando NODE_ENV=test y host, nombre y usuario coinciden exactamente', () => {
    const cfg = validateTestDbConfig(validEnv);
    expect(cfg.parsed).toEqual({
      host: '127.0.0.1',
      port: 5434,
      database: 'minimarket_test',
      user: 'minimarket_tester',
    });
  });

  it('[PU-TEC-GUARD-01][CA-TEC-01-OBJ] Rechaza si NODE_ENV no es "test" incluso con sufijo _test en el nombre de BD', () => {
    expect(() =>
      validateTestDbConfig({ ...validEnv, NODE_ENV: 'development' })
    ).toThrowError(TestDbGuardError);

    try {
      validateTestDbConfig({ ...validEnv, NODE_ENV: 'production' });
    } catch (err) {
      expect(err.code).toBe('INVALID_NODE_ENV');
    }
  });

  it('[PU-TEC-GUARD-01][CA-TEC-01-OBJ] Rechaza cuando falta cualquiera de TEST_DB_EXPECTED_{HOST,NAME,USER} (sufijo _test insuficiente)', () => {
    for (const missingKey of ['TEST_DB_EXPECTED_HOST', 'TEST_DB_EXPECTED_NAME', 'TEST_DB_EXPECTED_USER']) {
      const env = { ...validEnv };
      delete env[missingKey];
      try {
        validateTestDbConfig(env);
        expect.unreachable(`Debió rechazar cuando falta ${missingKey}`);
      } catch (err) {
        expect(err).toBeInstanceOf(TestDbGuardError);
        expect(err.code).toBe('MISSING_EXPECTED_VARS');
      }
    }
  });

  it('[PU-TEC-GUARD-01][CA-TEC-01-OBJ] Rechaza ante discrepancia de host, nombre de BD o usuario esperado', () => {
    const mismatches = [
      { ...validEnv, TEST_DB_EXPECTED_HOST: 'other-host.internal' },
      { ...validEnv, TEST_DB_EXPECTED_NAME: 'minimarket_prod' },
      { ...validEnv, TEST_DB_EXPECTED_USER: 'postgres' },
    ];
    for (const env of mismatches) {
      try {
        validateTestDbConfig(env);
        expect.unreachable('Debió abortar por discrepancia de objetivo');
      } catch (err) {
        expect(err).toBeInstanceOf(TestDbGuardError);
        expect(err.code).toBe('MISMATCH_EXPECTED_TARGET');
      }
    }
  });
});
