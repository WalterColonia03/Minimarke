/**
 * tests/unit/auth-sessions.block1.test.mjs
 *
 * Pruebas unitarias enfocadas del Bloque 1 (CHG-04 + H-AUT-01 base):
 * - verificarToken: errores JWT (401 con motivo) vs fallos PostgreSQL/Sequelize (503, nunca 401)
 *   y validación de JWT_SECRET (`getJwtSecret`), `sesion_activa` y `session_version`.
 * - auth.controller: validación estricta de tipos (400), búsqueda exacta `LOWER(email)` sin `Op.iLike`,
 *   revocación en `logout` (`session_version++` + `sesion_activa = false`), y protección anti-DoS en
 *   `resetPassword` cuando `reset_code === null` (H-AUT-22).
 * - usuario.controller: rechazo de `nombre` vacío en `actualizar`, protección contra degradar o
 *   desactivar al último `SuperAdmin` activo, `session_version++` en `desactivar` y `validatePassword`
 *   en `cambiarPassword` (PATCH /me/password).
 * - client/src/utils/axios.js: interceptor 401 sin recarga en `/auth/login`, `/auth/reset-password`,
 *   `/auth/forgot-password`, `/usuarios/me/password` ni en `/login`/`/reset-password`; limpieza,
 *   evento `minimarket:session-expired` y `location.replace('/login')` en 401 real de rutas protegidas;
 *   preservación de sesión ante 503.
 * - client/src/utils/roles.js: herencia `SuperAdmin` en el recordatorio de turno abierto al salir.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

vi.mock('axios', () => ({
  default: {
    create: () => ({
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    }),
  },
}));

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-synthetic-jwt-secret';

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const models = require('../../server/models');
const {
  verificarToken,
  getJwtSecret,
} = require('../../server/middlewares/auth.middleware.js');
const {
  login,
  logout,
  resetPassword,
  validatePassword,
} = require('../../server/controllers/auth.controller.js');
const {
  actualizar,
  desactivar,
  cambiarPassword,
} = require('../../server/controllers/usuario.controller.js');
import {
  SESSION_EXPIRED_EVENT,
  debeOmitirRedireccion401,
  manejarErrorRespuesta,
} from '../../client/src/utils/axios.js';
import { rolSatisface } from '../../client/src/utils/roles.js';

function createMockRes() {
  return {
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
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key) => (map.has(key) ? map.get(key) : null)),
    setItem: vi.fn((key, value) => {
      map.set(key, String(value));
    }),
    removeItem: vi.fn((key) => {
      map.delete(key);
    }),
    _map: map,
  };
}

function mockTransaction() {
  const fakeTx = { LOCK: { UPDATE: 'UPDATE' } };
  vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (callback) => callback(fakeTx));
  return fakeTx;
}

describe('[Block1][CHG-04] auth.middleware: JWT_SECRET, 401 JWT vs 503 BD y sesion_activa', () => {
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.JWT_SECRET = originalSecret;
  });

  afterEach(() => {
    process.env.JWT_SECRET = originalSecret;
  });

  it('[H-AUT-21] getJwtSecret valida presencia y rechaza ausencia o espacios en blanco', () => {
    expect(() => getJwtSecret({})).toThrow(/JWT_SECRET/);
    expect(() => getJwtSecret({ JWT_SECRET: '   ' })).toThrow(/JWT_SECRET/);
    expect(getJwtSecret({ JWT_SECRET: '  synthetic-secret  ' })).toBe('synthetic-secret');
  });

  it('[H-AUT-21][PU-AUT-01] verificarToken devuelve 503 ante error de conexión/consulta PostgreSQL (nunca 401)', async () => {
    const validToken = jwt.sign({ id: 42, sv: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const dbError = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    dbError.name = 'SequelizeConnectionRefusedError';

    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(models.Usuario, 'findByPk').mockRejectedValueOnce(dbError);

    const req = { headers: { authorization: `Bearer ${validToken}` } };
    const res = createMockRes();
    const next = vi.fn();

    await verificarToken(req, res, next);

    expect(res.statusCode).toBe(503);
    expect(res.body?.error).toBe('Servicio temporalmente no disponible. Intente nuevamente.');
    expect(next).not.toHaveBeenCalled();
  });

  it('[H-AUT-21] verificarToken devuelve 401 con motivo exacto para JWT expirado o malformado', async () => {
    const expiredToken = jwt.sign({ id: 7, sv: 0 }, process.env.JWT_SECRET, { expiresIn: -10 });
    const resExpired = createMockRes();
    const nextExpired = vi.fn();
    await verificarToken({ headers: { authorization: `Bearer ${expiredToken}` } }, resExpired, nextExpired);
    expect(resExpired.statusCode).toBe(401);
    expect(resExpired.body?.motivo).toBe('token_expirado');
    expect(nextExpired).not.toHaveBeenCalled();

    const resMalformed = createMockRes();
    const nextMalformed = vi.fn();
    await verificarToken({ headers: { authorization: 'Bearer token.malformado' } }, resMalformed, nextMalformed);
    expect(resMalformed.statusCode).toBe(401);
    expect(resMalformed.body?.motivo).toBe('token_invalido');
    expect(nextMalformed).not.toHaveBeenCalled();
  });

  it('[H-AUT-01] verificarToken rechaza con 401 cuando sesion_activa es false y acepta sesión vigente', async () => {
    const validToken = jwt.sign({ id: 12, sv: 4 }, process.env.JWT_SECRET, { expiresIn: '1h' });

    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 12,
      rol: 'Vendedor',
      activo: true,
      session_version: 4,
      sesion_activa: false,
      motivo_sesion_cerrada: null,
    });
    const resInactiveSession = createMockRes();
    const nextInactive = vi.fn();
    await verificarToken({ headers: { authorization: `Bearer ${validToken}` } }, resInactiveSession, nextInactive);
    expect(resInactiveSession.statusCode).toBe(401);
    expect(resInactiveSession.body?.motivo).toBe('sesion_cerrada');
    expect(nextInactive).not.toHaveBeenCalled();

    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 12,
      rol: 'Vendedor',
      activo: true,
      session_version: 4,
      sesion_activa: true,
      motivo_sesion_cerrada: null,
    });
    const reqOk = { headers: { authorization: `Bearer ${validToken}` } };
    const resOk = createMockRes();
    const nextOk = vi.fn();
    await verificarToken(reqOk, resOk, nextOk);
    expect(nextOk).toHaveBeenCalledTimes(1);
    expect(reqOk.usuario).toEqual({ id: 12, rol: 'Vendedor' });
  });

  it('[H-AUT-21] verificarToken devuelve 503 si falta JWT_SECRET en tiempo de ejecución', async () => {
    delete process.env.JWT_SECRET;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const req = { headers: { authorization: 'Bearer any-token' } };
    const res = createMockRes();
    const next = vi.fn();

    await verificarToken(req, res, next);
    expect(res.statusCode).toBe(503);
    expect(res.body?.error).toBe('Servicio temporalmente no disponible. Intente nuevamente.');
    expect(next).not.toHaveBeenCalled();
  });
});

describe('[Block1][CHG-04] auth.controller: tipos 400, LOWER(email), logout revoca JWT y anti-DoS reset', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('[H-AUT-22] validatePassword rechaza no-strings y cumple fronteras de complejidad', () => {
    expect(validatePassword(null)).toBeTruthy();
    expect(validatePassword(undefined)).toBeTruthy();
    expect(validatePassword(1234567)).toBeTruthy();
    expect(validatePassword({})).toBeTruthy();
    expect(validatePassword('Ab1*56')).toBeTruthy();
    expect(validatePassword('abcdef1')).toBeTruthy();
    expect(validatePassword('ABCDEF1')).toBeTruthy();
    expect(validatePassword('Abcdefg')).toBeTruthy();
    expect(validatePassword('Ab1*567')).toBeNull();
  });

  it('[H-AUT-22] login devuelve 400 ante email/password ausentes o no-string y evita Op.iLike en búsqueda', async () => {
    const findOneSpy = vi.spyOn(models.Usuario, 'findOne').mockResolvedValue(null);

    for (const body of [
      {},
      { email: 'user@test.local' },
      { email: 'user@test.local', password: null },
      { email: 'user@test.local', password: 123456 },
      { email: 123, password: 'ValidPass1' },
      { email: '   ', password: 'ValidPass1' },
    ]) {
      const res = createMockRes();
      await login({ body }, res);
      expect(res.statusCode).toBe(400);
    }
    expect(findOneSpy).not.toHaveBeenCalled();

    // Comodín '%' se busca por LOWER(email) = '%' (sin Op.iLike) y responde 401
    const resWildcard = createMockRes();
    await login({ body: { email: '  %  ', password: 'AnyPassword1' } }, resWildcard);
    expect(resWildcard.statusCode).toBe(401);
    expect(findOneSpy).toHaveBeenCalledTimes(1);
    const whereArg = findOneSpy.mock.calls[0][0].where;
    expect(whereArg[Op.and]).toBeDefined();
    expect(whereArg.email).toBeUndefined();
  });

  it('[H-AUT-01] logout incrementa session_version y desactiva sesion_activa', async () => {
    mockTransaction();
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const usuarioMock = {
      id: 9,
      nombre: 'Cajero Test',
      rol: 'Vendedor',
      sesion_activa: true,
      session_version: 3,
      motivo_sesion_cerrada: 'Cierre forzado por SuperAdmin',
      save: saveMock,
    };
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce(usuarioMock);
    const logSpy = vi.spyOn(models.LogAcceso, 'create').mockResolvedValueOnce({});

    const res = createMockRes();
    await logout({ usuario: { id: 9, rol: 'Vendedor' } }, res);

    expect(res.statusCode).toBe(200);
    expect(usuarioMock.sesion_activa).toBe(false);
    expect(usuarioMock.session_version).toBe(4);
    expect(usuarioMock.motivo_sesion_cerrada).toBeNull();
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledTimes(1);
  });

  it('[H-AUT-22] resetPassword valida tipos (400) y NO incrementa intentos_fallidos ni bloquea si reset_code es null', async () => {
    const resBadCode = createMockRes();
    await resetPassword({ body: { email: 'u@test.local', codigo: 1234, password_nueva: 'ValidPass1' } }, resBadCode);
    expect(resBadCode.statusCode).toBe(400);

    const resBadPass = createMockRes();
    await resetPassword({ body: { email: 'u@test.local', codigo: '1234', password_nueva: null } }, resBadPass);
    expect(resBadPass.statusCode).toBe(400);

    const saveMock = vi.fn();
    const usuarioSinReset = {
      id: 15,
      email: 'u@test.local',
      activo: true,
      reset_code: null,
      intentos_fallidos: 0,
      bloqueo_hasta: null,
      save: saveMock,
    };
    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(usuarioSinReset);

    const resNoReset = createMockRes();
    await resetPassword(
      { body: { email: 'u@test.local', codigo: '9999', password_nueva: 'ValidPass1' } },
      resNoReset
    );

    expect(resNoReset.statusCode).toBe(400);
    expect(usuarioSinReset.intentos_fallidos).toBe(0);
    expect(usuarioSinReset.bloqueo_hasta).toBeNull();
    expect(saveMock).not.toHaveBeenCalled();
  });
});

describe('[Block1][CHG-04] usuario.controller: nombre no vacío, último SuperAdmin, desactivar y cambiarPassword', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('[H-USU-21] actualizar rechaza nombre en blanco (400) e impide degradar al último SuperAdmin activo (400)', async () => {
    const resBlank = createMockRes();
    await actualizar({ params: { id: '1' }, body: { nombre: '   ' } }, resBlank);
    expect(resBlank.statusCode).toBe(400);

    mockTransaction();
    const saveMock = vi.fn();
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 1,
      nombre: 'Dueño',
      email: 'sa@test.local',
      rol: 'SuperAdmin',
      activo: true,
      save: saveMock,
    });
    vi.spyOn(models.Usuario, 'count').mockResolvedValueOnce(0);

    const resDegrade = createMockRes();
    await actualizar({ params: { id: '1' }, body: { nombre: 'Dueño', rol: 'Administrador' } }, resDegrade);
    expect(resDegrade.statusCode).toBe(400);
    expect(saveMock).not.toHaveBeenCalled();
  });

  it('[H-USU-21][H-AUT-01] desactivar impide bajar al último SuperAdmin activo e incrementa session_version en baja válida', async () => {
    mockTransaction();
    const saveSaMock = vi.fn();
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce({
      id: 1,
      nombre: 'SA Unico',
      rol: 'SuperAdmin',
      activo: true,
      sesion_activa: true,
      session_version: 2,
      save: saveSaMock,
    });
    vi.spyOn(models.Usuario, 'count').mockResolvedValueOnce(0);

    const resLastSa = createMockRes();
    await desactivar({ params: { id: '1' }, usuario: { id: 99, rol: 'SuperAdmin' } }, resLastSa);
    expect(resLastSa.statusCode).toBe(400);
    expect(saveSaMock).not.toHaveBeenCalled();

    const saveVenMock = vi.fn().mockResolvedValue(undefined);
    const vendedorMock = {
      id: 5,
      nombre: 'Cajero',
      rol: 'Vendedor',
      activo: true,
      sesion_activa: true,
      session_version: 2,
      motivo_sesion_cerrada: null,
      save: saveVenMock,
    };
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce(vendedorMock);
    const logSpy = vi.spyOn(models.LogAcceso, 'create').mockResolvedValueOnce({});

    const resDeact = createMockRes();
    await desactivar({ params: { id: '5' }, usuario: { id: 1, rol: 'SuperAdmin' } }, resDeact);

    expect(resDeact.statusCode).toBe(200);
    expect(vendedorMock.activo).toBe(false);
    expect(vendedorMock.sesion_activa).toBe(false);
    expect(vendedorMock.session_version).toBe(3);
    expect(saveVenMock).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledTimes(1);
  });

  it('[H-USU-21] cambiarPassword valida tipos string y aplica validatePassword (400)', async () => {
    const findByPkSpy = vi.spyOn(models.Usuario, 'findByPk');

    const resMissing = createMockRes();
    await cambiarPassword({ usuario: { id: 1 }, body: { password_actual: 123, password_nueva: 'Valid123' } }, resMissing);
    expect(resMissing.statusCode).toBe(400);

    const resWeak = createMockRes();
    await cambiarPassword({ usuario: { id: 1 }, body: { password_actual: 'OldPass1', password_nueva: '123456' } }, resWeak);
    expect(resWeak.statusCode).toBe(400);
    expect(findByPkSpy).not.toHaveBeenCalled();
  });
});

describe('[Block1][CHG-04] client axios interceptor 401/503 y rolSatisface para SuperAdmin', () => {
  it('[H-AUT-20][PU-AUT-02] debeOmitirRedireccion401 excluye endpoints de auth/password y rutas públicas', () => {
    expect(debeOmitirRedireccion401('/auth/login', '/login')).toBe(true);
    expect(debeOmitirRedireccion401('/api/auth/login', '/dashboard')).toBe(true);
    expect(debeOmitirRedireccion401('/auth/reset-password', '/reset-password')).toBe(true);
    expect(debeOmitirRedireccion401('/auth/forgot-password', '/reset-password')).toBe(true);
    expect(debeOmitirRedireccion401('/usuarios/me/password', '/dashboard')).toBe(true);
    expect(debeOmitirRedireccion401('/ventas', '/login')).toBe(true);
    expect(debeOmitirRedireccion401('/ventas', '/reset-password')).toBe(true);
    expect(debeOmitirRedireccion401('/ventas', '/ventas')).toBe(false);
    expect(debeOmitirRedireccion401('/auth/me', '/dashboard')).toBe(false);
  });

  it('[H-AUT-20][PU-AUT-02] manejarErrorRespuesta NO redirige en 401 de login/reset/me-password ni en 503 de BD', async () => {
    const storage = createMemoryStorage({ token: 'tok', usuario: '{"id":1}' });
    const session = createMemoryStorage();
    const win = {
      location: { pathname: '/dashboard', replace: vi.fn(), href: '/dashboard' },
      dispatchEvent: vi.fn(),
    };

    for (const url of ['/auth/login', '/auth/reset-password', '/auth/forgot-password', '/usuarios/me/password']) {
      const err = { config: { url }, response: { status: 401, data: { mensaje: 'Credenciales incorrectas' } } };
      await expect(manejarErrorRespuesta(err, { storage, session, win })).rejects.toBe(err);
    }

    // 503 por caída de BD tampoco debe expulsar
    const err503 = { config: { url: '/ventas' }, response: { status: 503, data: { error: 'Servicio temporalmente no disponible.' } } };
    await expect(manejarErrorRespuesta(err503, { storage, session, win })).rejects.toBe(err503);

    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(win.dispatchEvent).not.toHaveBeenCalled();
    expect(win.location.replace).not.toHaveBeenCalled();
  });

  it('[H-AUT-20][H-AUT-23] manejarErrorRespuesta limpia storage, emite minimarket:session-expired y usa location.replace en 401 real', async () => {
    const storage = createMemoryStorage({ token: 'tok-viejo', usuario: '{"id":1,"rol":"Vendedor"}' });
    const session = createMemoryStorage();
    const win = {
      location: { pathname: '/ventas', replace: vi.fn(), href: '/ventas' },
      dispatchEvent: vi.fn(),
    };

    const err = {
      config: { url: '/ventas' },
      response: {
        status: 401,
        data: { motivo: 'sesion_cerrada', mensaje: 'Un SuperAdmin cerró tu sesión.' },
      },
    };

    await expect(manejarErrorRespuesta(err, { storage, session, win })).rejects.toBe(err);

    expect(session.setItem).toHaveBeenCalledWith('auth_logout_mensaje', 'Un SuperAdmin cerró tu sesión.');
    expect(storage.removeItem).toHaveBeenCalledWith('token');
    expect(storage.removeItem).toHaveBeenCalledWith('usuario');
    expect(win.dispatchEvent).toHaveBeenCalledTimes(1);
    expect(win.dispatchEvent.mock.calls[0][0].type).toBe(SESSION_EXPIRED_EVENT);
    expect(win.location.replace).toHaveBeenCalledWith('/login');
  });

  it('[H-AUT-23][PU-AUT-04] rolSatisface incluye SuperAdmin junto a Vendedor y Administrador para aviso de turno abierto', () => {
    const rolesCaja = ['Vendedor', 'Administrador'];
    expect(rolSatisface('SuperAdmin', rolesCaja)).toBe(true);
    expect(rolSatisface('Administrador', rolesCaja)).toBe(true);
    expect(rolSatisface('Vendedor', rolesCaja)).toBe(true);
    expect(rolSatisface('Almacenero', rolesCaja)).toBe(false);
    expect(rolSatisface('Gerente', rolesCaja)).toBe(false);
  });
});
