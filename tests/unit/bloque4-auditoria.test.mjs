/**
 * tests/unit/bloque4-auditoria.test.mjs
 *
 * Pruebas unitarias Bloque 4 — DEC-LOG-01 (Opción D · Art. 46.3 Reglamento Ley N.° 29733 — D.S. N.° 016-2024-JUS):
 * - Fronteras exactas de retención: Art. 46.3 (2 años - 1 día conservado vs 2 años + 1 día depurado)
 *   y operativo comercial (179 días conservado vs 181 días depurado), con reloj controlado y dry_run.
 * - Matriz de política de IP justificada: seguridad/PII conserva IP sanitizada; eventos operativos
 *   back-office fuerzan ip = null incluso si el request o el llamador incluyen IP.
 * - Scrubber estricto de PII y secretos: elimina contraseñas, códigos de reset, tokens JWT/Bearer,
 *   correos, DNIs (8 dígitos), RUCs (11 dígitos) y cuerpos JSON crudos; conserva solo metadata técnica
 *   en lista blanca (<= 255 caracteres).
 * - Intento de login en cuenta inexistente registra usuario_id = null ('Sin identificar') sin guardar el correo.
 * - Control de acceso exclusivo SuperAdmin en GET /api/logs-acceso y POST /api/logs-acceso/depurar-retencion
 *   (403 para Administrador/Gerente/Almacenero/Vendedor), rechazo de ahora_simulado fuera de NODE_ENV=test,
 *   contrato POST /api/logs-acceso/exportacion y verificación de UI/migración 0006.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-synthetic-jwt-secret-b4';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

const require = createRequire(import.meta.url);
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');

const models = require('../../server/models');
const auditoria = require('../../server/services/auditoria.service');
const authController = require('../../server/controllers/auth.controller');
const logAccesoRoutes = require('../../server/routes/logAcceso.routes');
const { rolSatisface } = require('../../client/src/utils/roles.js');

const MS_DIA = 24 * 60 * 60 * 1000;

function crearResMock() {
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

/**
 * Modelo LogAcceso en memoria para validar la lógica exacta de consultas y depuración
 * de Sequelize (`Op.lte`, `Op.gt`, `Op.or`, `null`) sin depender de un motor externo.
 */
function crearLogModelEnMemoria(registrosIniciales = []) {
  let seq = registrosIniciales.length;
  const rows = registrosIniciales.map((r, i) => ({ id: r.id ?? i + 1, ...r }));

  const coincideWhere = (row, where = {}) => {
    for (const [k, cond] of Object.entries(where)) {
      if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
        if (Op.lte in cond) {
          if (row[k] == null) return false;
          if (!(new Date(row[k]).getTime() <= new Date(cond[Op.lte]).getTime())) return false;
        }
        if (Op.gt in cond) {
          if (row[k] == null) return false;
          if (!(new Date(row[k]).getTime() > new Date(cond[Op.gt]).getTime())) return false;
        }
      } else if (row[k] !== cond) {
        return false;
      }
    }

    if (Op.or in where) {
      const ramas = where[Op.or];
      if (!ramas.some((rama) => coincideWhere(row, rama))) {
        return false;
      }
    }
    return true;
  };

  return {
    rows,
    async create(data) {
      const nuevo = { id: ++seq, ...data };
      rows.push(nuevo);
      return nuevo;
    },
    async count({ where } = {}) {
      return rows.filter((r) => coincideWhere(r, where)).length;
    },
    async destroy({ where } = {}) {
      let eliminados = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (coincideWhere(rows[i], where)) {
          rows.splice(i, 1);
          eliminados += 1;
        }
      }
      return eliminados;
    },
  };
}

describe('[Bloque4][DEC-LOG-01] Retención diferenciada Art. 46.3 (2 años) vs Operativo (180 días)', () => {
  it('clasifica correctamente todos los eventos del catálogo y calcula retener_hasta exacto (incluyendo bisiesto)', () => {
    const base = new Date('2026-06-15T15:30:00.000Z');

    for (const accion of auditoria.EVENTOS_ART46_3) {
      expect(auditoria.clasificarRetencion(accion), accion).toBe(auditoria.CATEGORIA_ART46_3);
      const hasta = auditoria.calcularRetenerHasta(accion, base);
      expect(hasta.toISOString()).toBe('2028-06-15T15:30:00.000Z');
      // 2028 es bisiesto -> 731 días (>= 730)
      expect((hasta.getTime() - base.getTime()) / MS_DIA).toBeGreaterThanOrEqual(730);
    }

    // Año bisiesto exacto: 29 feb 2024 + 2 años calendario = 01 mar 2026 (>= 731 días)
    const baseBisiesto = new Date('2024-02-29T12:00:00.000Z');
    const hastaBisiesto = auditoria.calcularRetenerHasta('login', baseBisiesto);
    expect(hastaBisiesto.toISOString()).toBe('2026-03-01T12:00:00.000Z');
    expect((hastaBisiesto.getTime() - baseBisiesto.getTime()) / MS_DIA).toBe(731);

    for (const accion of auditoria.EVENTOS_OPERATIVO) {
      expect(auditoria.clasificarRetencion(accion), accion).toBe(auditoria.CATEGORIA_OPERATIVO);
      const hasta = auditoria.calcularRetenerHasta(accion, base);
      expect((hasta.getTime() - base.getTime()) / MS_DIA).toBe(180);
    }
  });

  it('frontera Art. 46.3: conserva a 2 años - 1 día y depura recién a 2 años + 1 día (dryRun y real)', async () => {
    const fechaEvento = new Date('2026-06-15T12:00:00.000Z');
    const retenerHastaArt46 = auditoria.calcularRetenerHasta('datos_personales_consulta', fechaEvento);
    const model = crearLogModelEnMemoria([
      {
        id: 1,
        accion: 'datos_personales_consulta',
        categoria_retencion: auditoria.CATEGORIA_ART46_3,
        fecha_hora: fechaEvento,
        retener_hasta: retenerHastaArt46,
      },
    ]);

    // 2 años - 1 día -> JAMÁS se elimina
    const menosUnDia = new Date(retenerHastaArt46.getTime() - MS_DIA);
    const resAntes = await auditoria.ejecutarDepuracionRetencion({
      ahora: menosUnDia,
      dryRun: false,
      LogAccesoModel: model,
    });
    expect(resAntes.eliminados_art46_3).toBe(0);
    expect(resAntes.total_eliminados).toBe(0);
    expect(resAntes.conservados_art46_3).toBe(1);
    expect(model.rows).toHaveLength(1);

    // 2 años + 1 día en dryRun -> reporta elegible pero NO borra
    const masUnDia = new Date(retenerHastaArt46.getTime() + MS_DIA);
    const resDry = await auditoria.ejecutarDepuracionRetencion({
      ahora: masUnDia,
      dryRun: true,
      LogAccesoModel: model,
    });
    expect(resDry.dry_run).toBe(true);
    expect(resDry.eliminados_art46_3).toBe(1);
    expect(resDry.total_eliminados).toBe(1);
    expect(resDry.conservados_art46_3).toBe(0);
    expect(model.rows).toHaveLength(1);

    // 2 años + 1 día real -> elimina exactamente 1
    const resReal = await auditoria.ejecutarDepuracionRetencion({
      ahora: masUnDia,
      dryRun: false,
      LogAccesoModel: model,
    });
    expect(resReal.dry_run).toBe(false);
    expect(resReal.eliminados_art46_3).toBe(1);
    expect(resReal.total_eliminados).toBe(1);
    expect(resReal.conservados_art46_3).toBe(0);
    expect(model.rows).toHaveLength(0);
  });

  it('frontera operativo 180 días: conserva a 179 días y depura a 181 días manteniendo intacto Art. 46.3', async () => {
    const fechaEvento = new Date('2026-06-15T12:00:00.000Z');
    const model = crearLogModelEnMemoria([
      {
        id: 1,
        accion: 'login',
        categoria_retencion: auditoria.CATEGORIA_ART46_3,
        fecha_hora: fechaEvento,
        retener_hasta: auditoria.calcularRetenerHasta('login', fechaEvento),
      },
      {
        id: 2,
        accion: 'venta_anulada',
        categoria_retencion: auditoria.CATEGORIA_OPERATIVO,
        fecha_hora: fechaEvento,
        retener_hasta: auditoria.calcularRetenerHasta('venta_anulada', fechaEvento),
      },
    ]);

    // 179 días -> ambos conservados
    const dia179 = new Date(fechaEvento.getTime() + 179 * MS_DIA);
    const res179 = await auditoria.ejecutarDepuracionRetencion({
      ahora: dia179,
      dryRun: false,
      LogAccesoModel: model,
    });
    expect(res179.eliminados_operativo).toBe(0);
    expect(res179.eliminados_art46_3).toBe(0);
    expect(res179.conservados_operativo).toBe(1);
    expect(res179.conservados_art46_3).toBe(1);
    expect(model.rows).toHaveLength(2);

    // 181 días -> operativo depurado, Art. 46.3 intacto
    const dia181 = new Date(fechaEvento.getTime() + 181 * MS_DIA);
    const res181 = await auditoria.ejecutarDepuracionRetencion({
      ahora: dia181,
      dryRun: false,
      LogAccesoModel: model,
    });
    expect(res181.eliminados_operativo).toBe(1);
    expect(res181.eliminados_art46_3).toBe(0);
    expect(res181.total_eliminados).toBe(1);
    expect(res181.conservados_operativo).toBe(0);
    expect(res181.conservados_art46_3).toBe(1);
    expect(model.rows.map((r) => r.id)).toEqual([1]);
  });
});

describe('[Bloque4][DEC-LOG-01] Política estricta de IP justificada y scrubber de PII/secretos', () => {
  it('conserva IP sanitizada en eventos de seguridad/PII y fuerza ip=null en eventos operativos', async () => {
    const model = crearLogModelEnMemoria();
    const fakeReq = {
      headers: { 'x-forwarded-for': '::ffff:190.42.10.25, 10.0.0.1' },
      ip: '127.0.0.1',
      usuario: { id: 3, nombre: 'Admin Prueba', rol: 'Administrador' },
    };

    for (const accion of auditoria.EVENTOS_ART46_3) {
      expect(auditoria.requiereIp(accion), `${accion} debe requerir IP`).toBe(true);
    }
    for (const accion of auditoria.EVENTOS_OPERATIVO) {
      expect(auditoria.requiereIp(accion), `${accion} NO debe requerir IP`).toBe(false);
    }

    const logLogin = await auditoria.registrarAuditoria({
      accion: 'login',
      entidad: 'Sesion',
      registro_id: '3',
      req: fakeReq,
      LogAccesoModel: model,
    });
    expect(logLogin.ip).toBe('190.42.10.25');

    const logConsulta = await auditoria.registrarAuditoria({
      accion: 'datos_personales_consulta',
      entidad: 'Cliente',
      req: fakeReq,
      detalle: 'registros=3',
      LogAccesoModel: model,
    });
    expect(logConsulta.ip).toBe('190.42.10.25');

    // Incluso pasando ip explícita + req con IP, los eventos operativos SIEMPRE guardan ip=null
    for (const accionOp of ['venta_anulada', 'caja_egreso_manual', 'proveedor_alta_manual', 'caja_cierre_forzado', 'yape_conciliado', 'reporte_exportado']) {
      const logOp = await auditoria.registrarAuditoria({
        accion: accionOp,
        entidad: 'Venta',
        registro_id: '9',
        req: fakeReq,
        ip: '190.42.10.25',
        LogAccesoModel: model,
      });
      expect(logOp.ip, `${accionOp} debe forzar ip=null`).toBeNull();
      expect(logOp.categoria_retencion).toBe(auditoria.CATEGORIA_OPERATIVO);
    }
  });

  it('sanitizarDetalleAuditoria elimina contraseñas, códigos, JWT/Bearer, correos, DNIs, RUCs y cuerpos JSON crudos', () => {
    // Casos hostiles -> deben quedar completamente redactados (null)
    expect(auditoria.sanitizarDetalleAuditoria('password=MiClaveSegura1')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('reset_code=482913 codigo=991122')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6MX0.sig')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('token=eyJhbGciOiJIUzI1NiJ9.payload.sig')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('email=cliente.real@correo.pe')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('dni=45678912 ruc=20100047218')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('{"email":"a@b.pe","password":"Clave1","dni":"45678912"}')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('[{"ruc":"20100047218"}]')).toBeNull();

    // PII/secretos contrabandeados en claves de lista blanca -> también rechazados
    expect(auditoria.sanitizarDetalleAuditoria('motivo=45678912')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('motivo=20100047218')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('motivo=persona@correo.pe')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('motivo=eyJhbGciOiJIUzI1NiJ9.abc.def')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('motivo=482913')).toBeNull();

    // Mezcla: elimina lo prohibido y conserva solo metadata técnica en lista blanca
    expect(
      auditoria.sanitizarDetalleAuditoria('campos=igv,monto_minimo_apertura email=x@y.pe password=Secret1 dni=12345678')
    ).toBe('campos=igv,monto_minimo_apertura');

    // Metadatos técnicos permitidos válidos
    expect(auditoria.sanitizarDetalleAuditoria('metodo_devolucion=Efectivo')).toBe('metodo_devolucion=Efectivo');
    expect(auditoria.sanitizarDetalleAuditoria('motivo_bloqueo=5_intentos')).toBe('motivo_bloqueo=5_intentos');
    expect(auditoria.sanitizarDetalleAuditoria('formato=PDF registros=3')).toBe('formato=PDF registros=3');
    expect(
      auditoria.sanitizarDetalleAuditoria({
        formato: 'PDF',
        modulo: 'Reportes',
        periodo: '2026-06-15..2026-06-16',
        datos_personales: 'si',
      })
    ).toBe('formato=PDF modulo=Reportes periodo=2026-06-15..2026-06-16 datos_personales=si');
    // PII contrabandeado en periodo/datos_personales -> rechazado
    expect(auditoria.sanitizarDetalleAuditoria('periodo=45678912')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('periodo=persona@correo.pe')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('datos_personales=20100047218')).toBeNull();
    expect(auditoria.sanitizarDetalleAuditoria('campo=email accion=actualizar')).toBe('campo=email accion=actualizar');
    expect(
      auditoria.sanitizarDetalleAuditoria({
        campos: ['igv', 'monto_minimo_apertura'],
        password: 'Secret1',
        email: 'admin@test.pe',
        ruc: '20100047218',
      })
    ).toBe('campos=igv,monto_minimo_apertura');

    // Límite máximo de 255 caracteres
    const largo = `campos=${'campo_largo,'.repeat(40)}fin`;
    const recortado = auditoria.sanitizarDetalleAuditoria(largo);
    expect(recortado === null || recortado.length <= 255).toBe(true);
  });

  it('sanitizarRegistroId acepta solo IDs internos positivos de 32 bits y rechaza RUCs/emails/tokens', () => {
    expect(auditoria.sanitizarRegistroId(12)).toBe('12');
    expect(auditoria.sanitizarRegistroId('45')).toBe('45');
    expect(auditoria.sanitizarRegistroId('0')).toBeNull();
    expect(auditoria.sanitizarRegistroId('-5')).toBeNull();
    expect(auditoria.sanitizarRegistroId('20100047218')).toBeNull();
    expect(auditoria.sanitizarRegistroId('ana@correo.pe')).toBeNull();
    expect(auditoria.sanitizarRegistroId('eyJhbGciOiJIUzI1NiJ9.a.b')).toBeNull();
  });

  it('login fallido sobre cuenta inexistente guarda usuario_id=null sin almacenar el correo, y 5to fallo registra cuenta_bloqueada', async () => {
    vi.restoreAllMocks();
    const registros = [];
    vi.spyOn(models.LogAcceso, 'create').mockImplementation(async (data) => {
      registros.push(data);
      return { id: registros.length, ...data };
    });

    // 1. Cuenta desconocida -> usuario_id = null y CERO correo guardado
    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(null);
    const resUnknown = crearResMock();
    await authController.login(
      {
        body: { email: 'intruso.desconocido@dominio.pe', password: 'PasswordErroneo1' },
        ip: '190.10.20.30',
        headers: {},
      },
      resUnknown
    );
    expect(resUnknown.statusCode).toBe(401);
    expect(registros).toHaveLength(1);
    expect(registros[0].usuario_id).toBeNull();
    expect(registros[0].nombre_usuario).toBe('Sin identificar');
    expect(registros[0].accion).toBe('login_fallido');
    expect(registros[0].resultado).toBe('fallo');
    expect(registros[0].ip).toBe('190.10.20.30');
    expect(JSON.stringify(registros[0])).not.toContain('intruso.desconocido@dominio.pe');
    expect(JSON.stringify(registros[0])).not.toContain('PasswordErroneo1');

    // 2. 5to fallo sobre cuenta existente -> login_fallido + cuenta_bloqueada (denegado, motivo_bloqueo=5_intentos)
    const passwordHash = await bcrypt.hash('ClaveReal123', 10);
    const usuarioMock = {
      id: 9,
      nombre: 'Vendedor Demo',
      email: 'vendedor@test.local',
      rol: 'Vendedor',
      activo: true,
      password_hash: passwordHash,
      intentos_fallidos: 4,
      bloqueo_hasta: null,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(usuarioMock);

    const resBloqueo = crearResMock();
    await authController.login(
      {
        body: { email: 'vendedor@test.local', password: 'ClaveIncorrecta9' },
        ip: '190.10.20.31',
        headers: {},
      },
      resBloqueo
    );
    expect(resBloqueo.statusCode).toBe(401);
    expect(registros).toHaveLength(3);
    expect(registros[1].accion).toBe('login_fallido');
    expect(registros[1].usuario_id).toBe(9);
    expect(registros[2].accion).toBe('cuenta_bloqueada');
    expect(registros[2].resultado).toBe('denegado');
    expect(registros[2].detalle_tecnico).toBe('motivo_bloqueo=5_intentos');
    expect(registros[2].ip).toBe('190.10.20.31');
  });
});

describe('[Bloque4][DEC-LOG-01] Control de acceso exclusivo SuperAdmin, depuración y /exportacion', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  const app = express();
  app.use(express.json());
  app.use('/api/logs-acceso', logAccesoRoutes);

  const usuariosPorId = {
    1: { id: 1, nombre: 'Super Admin', rol: 'SuperAdmin', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
    2: { id: 2, nombre: 'Admin Local', rol: 'Administrador', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
    3: { id: 3, nombre: 'Gerente Local', rol: 'Gerente', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
    4: { id: 4, nombre: 'Almacenero Local', rol: 'Almacenero', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
    5: { id: 5, nombre: 'Vendedor Local', rol: 'Vendedor', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
  };

  const tokenDe = (uid) => jwt.sign({ id: uid, sv: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  beforeEach(() => {
    vi.restoreAllMocks();
    process.env.NODE_ENV = 'test';
    vi.spyOn(models.Usuario, 'findByPk').mockImplementation(async (id) => usuariosPorId[Number(id)] || null);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('GET /api/logs-acceso y POST /depurar-retencion permiten SOLO SuperAdmin y devuelven 403 a los otros 4 roles', async () => {
    vi.spyOn(models.LogAcceso, 'findAndCountAll').mockResolvedValue({
      count: 1,
      rows: [
        {
          id: 10,
          usuario_id: 2,
          nombre_usuario: 'Admin Local',
          rol: 'Administrador',
          usuario: { id: 2, nombre: 'Admin Local', rol: 'Administrador', email: 'secreto@local.pe' },
          tipo: 'Login',
          accion: 'login',
          ip: '127.0.0.1',
          entidad: 'Sesion',
          registro_id: '2',
          resultado: 'exito',
          categoria_retencion: auditoria.CATEGORIA_ART46_3,
          retener_hasta: new Date('2028-06-15T12:00:00.000Z'),
          fecha_hora: new Date('2026-06-15T12:00:00.000Z'),
          detalle_tecnico: null,
        },
      ],
    });
    vi.spyOn(models.LogAcceso, 'create').mockResolvedValue({ id: 99 });
    vi.spyOn(models.LogAcceso, 'count').mockResolvedValue(0);
    vi.spyOn(models.LogAcceso, 'destroy').mockResolvedValue(0);

    // 4 roles no autorizados -> 403 en ambos endpoints
    for (const uid of [2, 3, 4, 5]) {
      const rGet = await request(app)
        .get('/api/logs-acceso')
        .set('Authorization', `Bearer ${tokenDe(uid)}`);
      expect(rGet.status, `GET rol=${usuariosPorId[uid].rol}`).toBe(403);

      const rPurge = await request(app)
        .post('/api/logs-acceso/depurar-retencion')
        .set('Authorization', `Bearer ${tokenDe(uid)}`)
        .send({ dry_run: true });
      expect(rPurge.status, `POST depurar rol=${usuariosPorId[uid].rol}`).toBe(403);
    }

    // SuperAdmin -> 200 y sin fuga de email del personal
    const rOk = await request(app)
      .get('/api/logs-acceso?categoria_retencion=datos_personales_art46_3&resultado=exito&entidad=Sesion&accion=login')
      .set('Authorization', `Bearer ${tokenDe(1)}`);
    expect(rOk.status).toBe(200);
    expect(rOk.body.data).toHaveLength(1);
    expect(rOk.body.data[0].usuario).toEqual({ id: 2, nombre: 'Admin Local', rol: 'Administrador' });
    expect(JSON.stringify(rOk.body)).not.toContain('secreto@local.pe');

    // Filtros inválidos -> 400
    for (const qs of [
      'accion=no_existe',
      'entidad=TablaInventada',
      'resultado=pendiente',
      'categoria_retencion=otra',
      'desde=2026-06-20&hasta=2026-06-10',
    ]) {
      const rBad = await request(app)
        .get(`/api/logs-acceso?${qs}`)
        .set('Authorization', `Bearer ${tokenDe(1)}`);
      expect(rBad.status, `query=${qs}`).toBe(400);
    }

    // Depuración con ahora_simulado permitida en test, rechazada con 400 en producción
    const rPurgeTest = await request(app)
      .post('/api/logs-acceso/depurar-retencion')
      .set('Authorization', `Bearer ${tokenDe(1)}`)
      .send({ dry_run: true, ahora_simulado: '2029-01-01T00:00:00.000Z' });
    expect(rPurgeTest.status).toBe(200);
    expect(rPurgeTest.body.dry_run).toBe(true);

    process.env.NODE_ENV = 'production';
    const rPurgeProd = await request(app)
      .post('/api/logs-acceso/depurar-retencion')
      .set('Authorization', `Bearer ${tokenDe(1)}`)
      .send({ dry_run: true, ahora_simulado: '2029-01-01T00:00:00.000Z' });
    expect(rPurgeProd.status).toBe(400);
  });

  it('POST /api/logs-acceso/exportacion clasifica reporte_exportado (ip=null) vs datos_personales_exportacion (con IP), registra periodo limpio, aplica RBAC y responde 503 fail-closed en error de BD', async () => {
    const creados = [];
    const createSpy = vi.spyOn(models.LogAcceso, 'create').mockImplementation(async (data) => {
      const row = { id: creados.length + 1, ...data };
      creados.push(row);
      return row;
    });

    // Almacenero -> 403
    const rAlm = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(4)}`)
      .send({ formato: 'PDF', modulo: 'Reportes', incluye_datos_personales: false });
    expect(rAlm.status).toBe(403);

    // Gerente exporta Reportes anónimo (sin datos personales) con rango -> 201, reporte_exportado, operativo_comercial (180d), ip = null
    const rRep = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(3)}`)
      .set('X-Forwarded-For', '190.1.2.3')
      .send({
        formato: 'CSV',
        modulo: 'Reportes',
        filtro_desde: '2026-06-15',
        filtro_hasta: '2026-06-16',
        incluye_datos_personales: false,
      });
    expect(rRep.status).toBe(201);
    expect(rRep.body.accion).toBe('reporte_exportado');
    expect(rRep.body.entidad).toBe('Reporte');
    expect(rRep.body.categoria_retencion).toBe(auditoria.CATEGORIA_OPERATIVO);
    expect(creados[0].ip).toBeNull();
    expect(creados[0].usuario_id).toBe(3);
    expect(creados[0].resultado).toBe('exito');
    expect(creados[0].detalle_tecnico).toBe(
      'formato=CSV modulo=Reportes periodo=2026-06-15..2026-06-16 datos_personales=no'
    );
    expect((creados[0].retener_hasta.getTime() - creados[0].fecha_hora.getTime()) / MS_DIA).toBe(180);

    // Gerente exporta Reportes PDF CON datos personales (cajeros) + campos PII hostiles en body -> Art. 46.3 (>= 2 años), CON IP, cero PII en detalle
    const rRepPii = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(3)}`)
      .set('X-Forwarded-For', '190.1.2.9')
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        filtro_desde: '2026-06-15',
        filtro_hasta: '2026-06-16',
        incluye_datos_personales: true,
        cajero: 'Rosa Quispe',
        dni: '45678912',
        email: 'rosa@test.pe',
      });
    expect(rRepPii.status).toBe(201);
    expect(rRepPii.body.accion).toBe('datos_personales_exportacion');
    expect(rRepPii.body.entidad).toBe('Reporte');
    expect(rRepPii.body.categoria_retencion).toBe(auditoria.CATEGORIA_ART46_3);
    expect(creados[1].ip).toBe('190.1.2.9');
    expect(creados[1].detalle_tecnico).toBe(
      'formato=PDF modulo=Reportes periodo=2026-06-15..2026-06-16 datos_personales=si'
    );
    expect((creados[1].retener_hasta.getTime() - creados[1].fecha_hora.getTime()) / MS_DIA).toBeGreaterThanOrEqual(730);
    expect(JSON.stringify(creados[1])).not.toContain('Rosa Quispe');
    expect(JSON.stringify(creados[1])).not.toContain('45678912');
    expect(JSON.stringify(creados[1])).not.toContain('rosa@test.pe');

    // Vendedor imprime comprobante sin filtro de fechas -> periodo=todo_historial, datos_personales_exportacion, Art. 46.3, con IP
    const rPii = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(5)}`)
      .set('X-Forwarded-For', '190.1.2.4')
      .send({
        formato: 'PDF',
        modulo: 'Ventas',
        registro_id: 42,
        incluye_datos_personales: true,
      });
    expect(rPii.status).toBe(201);
    expect(rPii.body.accion).toBe('datos_personales_exportacion');
    expect(rPii.body.entidad).toBe('Venta');
    expect(rPii.body.categoria_retencion).toBe(auditoria.CATEGORIA_ART46_3);
    expect(creados[2].ip).toBe('190.1.2.4');
    expect(creados[2].registro_id).toBe('42');
    expect(creados[2].detalle_tecnico).toBe(
      'formato=PDF modulo=Ventas periodo=todo_historial datos_personales=si'
    );

    // Validaciones 400
    const rBadFormato = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(2)}`)
      .send({ formato: 'XLSX', modulo: 'Reportes' });
    expect(rBadFormato.status).toBe(400);

    const rBadRegistro = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(2)}`)
      .send({ formato: 'PDF', modulo: 'Clientes', registro_id: '20100047218' });
    expect(rBadRegistro.status).toBe(400);

    const rBadFecha = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(2)}`)
      .send({ formato: 'PDF', modulo: 'Reportes', filtro_desde: '2026-02-30' });
    expect(rBadFecha.status).toBe(400);

    // Fail-closed 503 cuando PostgreSQL/LogAcceso.create falla al persistir la traza
    createSpy.mockRejectedValueOnce(new Error('ECONNREFUSED PG'));
    const r503Err = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(3)}`)
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        filtro_desde: '2026-06-15',
        filtro_hasta: '2026-06-16',
        incluye_datos_personales: true,
      });
    expect(r503Err.status).toBe(503);
    expect(r503Err.body).toEqual({
      mensaje: 'Servicio de auditoría temporalmente no disponible.',
    });

    // Fail-closed 503 cuando LogAcceso.create resuelve sin confirmar id
    createSpy.mockResolvedValueOnce(null);
    const r503Null = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${tokenDe(3)}`)
      .send({
        formato: 'CSV',
        modulo: 'Reportes',
        incluye_datos_personales: false,
      });
    expect(r503Null.status).toBe(503);
    expect(r503Null.body).toEqual({
      mensaje: 'Servicio de auditoría temporalmente no disponible.',
    });
  });

  it('migración 0006, App.jsx, MainLayout.jsx y LogsAccesoPage.jsx cumplen restricciones SuperAdmin y UX', () => {
    const leer = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

    const upSql = leer('scripts/db/migrations/0006_bloque4_auditoria_retencion.sql');
    const downSql = leer('scripts/db/migrations/0006_bloque4_auditoria_retencion.down.sql');
    expect(upSql).toContain('ALTER COLUMN "usuario_id" DROP NOT NULL');
    expect(upSql).toContain('VARCHAR(60)');
    expect(upSql).toContain('categoria_retencion');
    expect(upSql).toContain('retener_hasta');
    expect(upSql).toContain('detalle_tecnico');
    expect(upSql).toContain('idx_logs_acceso_categoria_retencion_hasta');
    expect(upSql).toContain('idx_logs_acceso_fecha_hora_desc');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "retener_hasta"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "categoria_retencion"');
    expect(downSql).toContain('DROP INDEX IF EXISTS "idx_logs_acceso_categoria_retencion_hasta"');

    // Paridad cliente: solo SuperAdmin satisface ['SuperAdmin']
    expect(rolSatisface('SuperAdmin', ['SuperAdmin'])).toBe(true);
    expect(rolSatisface('Administrador', ['SuperAdmin'])).toBe(false);
    expect(rolSatisface('Gerente', ['SuperAdmin'])).toBe(false);

    const appSrc = leer('client/src/App.jsx');
    expect(appSrc).toMatch(/path="logs-acceso"[\s\S]*?roles=\{\['SuperAdmin'\]\}/);

    const layoutSrc = leer('client/src/components/MainLayout.jsx');
    expect(layoutSrc).toMatch(/to: '\/logs-acceso'[\s\S]*?roles: \['SuperAdmin'\]/);

    const pageSrc = leer('client/src/modules/logs/LogsAccesoPage.jsx');
    expect(pageSrc).toContain('setPaginaActual(1)');
    expect(pageSrc).toContain('Fecha (Lima)');
    expect(pageSrc).toContain('Actor');
    expect(pageSrc).toContain('Entidad / Registro ID');
    expect(pageSrc).toContain('Resultado');
    expect(pageSrc).toContain('Retención');
    expect(pageSrc).toContain('Detalle técnico');
    expect(pageSrc).toContain('Art. 46.3 · ≥ 2 años');
    expect(pageSrc).toContain('Operativo · 180 días');
    expect(pageSrc).not.toMatch(/S\.\/|S\/\./);
  });
});
