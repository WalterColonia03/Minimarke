/**
 * tests/unit/auth-rbac.pu-aut-01.test.mjs
 *
 * PU-AUT-01 (parte protectora · Inmediata · CA-AUT-02, RN-AUT-02)
 * Verifica la herencia de roles (SuperAdmin -> Administrador), la paridad
 * entre `verificarRol` (servidor) y `rolSatisface` (cliente), y los rechazos
 * 401 de `verificarToken` ante token ausente, malformado, usuario inactivo o
 * versión de sesión obsoleta.
 * (Nota: la rama 503 por fallo de BD de H-AUT-21 queda programada en CHG-04 / Fase 04.)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
import { rolSatisface } from '../../client/src/utils/roles.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-synthetic-jwt-secret';

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const models = require('../../server/models');
const { verificarToken, verificarRol } = require('../../server/middlewares/auth.middleware.js');

function createMockRes() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('[PU-AUT-01] Middleware verificarRol / verificarToken y paridad con rolSatisface', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('[PU-AUT-01][CA-AUT-02] Paridad exacta verificarRol <-> rolSatisface con herencia SuperAdmin -> Administrador', () => {
    const roles = ['SuperAdmin', 'Administrador', 'Gerente', 'Vendedor', 'Almacenero'];

    // Ruta reservada a Administrador (heredada por SuperAdmin)
    const soloAdminMw = verificarRol('Administrador');
    for (const rol of roles) {
      const expectedAllowed = rol === 'SuperAdmin' || rol === 'Administrador';
      expect(rolSatisface(rol, ['Administrador'])).toBe(expectedAllowed);

      const req = { usuario: { id: 1, rol } };
      const res = createMockRes();
      const next = vi.fn();
      soloAdminMw(req, res, next);

      if (expectedAllowed) {
        expect(next).toHaveBeenCalledTimes(1);
        expect(res.statusCode).toBeNull();
      } else {
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
        expect(res.body).toEqual({ mensaje: 'Acceso no autorizado' });
      }
    }

    // Ruta exclusiva de SuperAdmin (NO la hereda Administrador)
    const soloSuperAdminMw = verificarRol('SuperAdmin');
    for (const rol of roles) {
      const expectedAllowed = rol === 'SuperAdmin';
      expect(rolSatisface(rol, ['SuperAdmin'])).toBe(expectedAllowed);

      const req = { usuario: { id: 2, rol } };
      const res = createMockRes();
      const next = vi.fn();
      soloSuperAdminMw(req, res, next);

      if (expectedAllowed) {
        expect(next).toHaveBeenCalledTimes(1);
      } else {
        expect(next).not.toHaveBeenCalled();
        expect(res.statusCode).toBe(403);
      }
    }
  });

  it('[PU-AUT-01][CA-AUT-02] verificarToken rechaza con 401 sin invocar next() ante header ausente, malformado o firma inválida', async () => {
    const cases = [
      { headers: {} },
      { headers: { authorization: 'Basic abc123' } },
      { headers: { authorization: 'Bearer not-a-valid-jwt' } },
      {
        headers: {
          authorization: `Bearer ${jwt.sign({ id: 1, sv: 0 }, 'wrong-synthetic-secret')}`,
        },
      },
    ];

    for (const req of cases) {
      const res = createMockRes();
      const next = vi.fn();
      await verificarToken(req, res, next);
      expect(res.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it('[PU-AUT-01][CA-AUT-02] verificarToken rechaza usuario desactivado (cuenta_desactivada) y sesión obsoleta (sesion_cerrada), y acepta token vigente', async () => {
    const validToken = jwt.sign({ id: 10, sv: 2 }, process.env.JWT_SECRET, { expiresIn: '1h' });

    // Caso 1: cuenta desactivada
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 10,
      rol: 'Vendedor',
      activo: false,
      session_version: 2,
      motivo_sesion_cerrada: null,
    });
    const resInactive = createMockRes();
    const nextInactive = vi.fn();
    await verificarToken({ headers: { authorization: `Bearer ${validToken}` } }, resInactive, nextInactive);
    expect(resInactive.statusCode).toBe(401);
    expect(resInactive.body?.motivo).toBe('cuenta_desactivada');
    expect(nextInactive).not.toHaveBeenCalled();

    // Caso 2: session_version distinta
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 10,
      rol: 'Vendedor',
      activo: true,
      session_version: 3,
      motivo_sesion_cerrada: 'Cierre forzado por SuperAdmin',
    });
    const resClosed = createMockRes();
    const nextClosed = vi.fn();
    await verificarToken({ headers: { authorization: `Bearer ${validToken}` } }, resClosed, nextClosed);
    expect(resClosed.statusCode).toBe(401);
    expect(resClosed.body?.motivo).toBe('sesion_cerrada');
    expect(nextClosed).not.toHaveBeenCalled();

    // Caso 3: usuario activo con misma session_version
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 10,
      rol: 'Vendedor',
      activo: true,
      session_version: 2,
      motivo_sesion_cerrada: null,
    });
    const reqOk = { headers: { authorization: `Bearer ${validToken}` } };
    const resOk = createMockRes();
    const nextOk = vi.fn();
    await verificarToken(reqOk, resOk, nextOk);
    expect(nextOk).toHaveBeenCalledTimes(1);
    expect(reqOk.usuario).toEqual({ id: 10, rol: 'Vendedor' });
  });
});
