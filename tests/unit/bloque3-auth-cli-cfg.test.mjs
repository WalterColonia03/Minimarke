/**
 * tests/unit/bloque3-auth-cli-cfg.test.mjs
 *
 * Pruebas unitarias del Bloque 3 (Auth, Usuarios, Clientes y Configuración):
 * - DEC-AUT-01: JWT_EXPIRES_IN='12h' y revocación inmediata de sesión al cambiar rol.
 * - DEC-AUT-02: código CSPRNG de 6 dígitos hasheado con bcryptjs guardado en BD ANTES de SMTP,
 *   respuesta 200 anti-enumeración ante fallo SMTP sin loguear PII/código, y rate-limit NAT
 *   compuesto (IP + email).
 * - DEC-CLI-01 (Ley N.° 29733): omisión completa de `email` en JSON y búsqueda para Gerente,
 *   conteo SQL únicamente de ventas Completada, soporte DNI/RUC/CE/Pasaporte y mensajes limpios.
 * - DEC-CFG-01 + DEC-CAJ-01: RUC 10/20 Módulo 11, NRUS bloquea emite_factura, IGV entero estricto,
 *   monto_minimo_apertura >= 0, protección de series con ventas emitidas, sin fallback EMPRESA DE PRUEBA.
 * - DEC-USU-01, DEC-DAS-01, CHG-01 y DEC-MSG-01 (S/): desactivado/reactivado, rutas y Breadcrumb por rol.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-synthetic-jwt-secret';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const models = require('../../server/models');
const mailService = require('../../server/services/mail.service');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc');
const {
  forgotPassword,
  resetPassword,
  generarCodigoRecuperacion,
  JWT_EXPIRES_IN,
  MSG_FORGOT_PASSWORD,
} = require('../../server/controllers/auth.controller');
const authRoutes = require('../../server/routes/auth.routes');
const usuarioController = require('../../server/controllers/usuario.controller');
const clienteController = require('../../server/controllers/cliente.controller');
const configuracionController = require('../../server/controllers/configuracion.controller');

const RUC_10_VALIDO = `1045678901${calcularDigitoVerificadorRuc('1045678901')}`;
const RUC_20_VALIDO = `2010004721${calcularDigitoVerificadorRuc('2010004721')}`;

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

function mockTransaction() {
  const fakeTx = { LOCK: { UPDATE: 'UPDATE' } };
  vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (callback) => callback(fakeTx));
  return fakeTx;
}

describe('[Bloque3][DEC-AUT-01] JWT 12h y revocación inmediata al cambiar rol', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('JWT_EXPIRES_IN usa 12h por defecto', () => {
    expect(JWT_EXPIRES_IN).toBe('12h');
  });

  it('actualizar usuario revoca sesión inmediatamente cuando cambia el rol', async () => {
    mockTransaction();
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const usuarioMock = {
      id: 7,
      nombre: 'Operador Prueba',
      email: 'operador@test.local',
      rol: 'Administrador',
      activo: true,
      session_version: 2,
      sesion_activa: true,
      motivo_sesion_cerrada: null,
      save: saveMock,
    };
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce(usuarioMock);

    const res = createMockRes();
    await usuarioController.actualizar(
      { params: { id: '7' }, body: { nombre: 'Operador Prueba', rol: 'Vendedor' } },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(usuarioMock.rol).toBe('Vendedor');
    expect(usuarioMock.session_version).toBe(3);
    expect(usuarioMock.sesion_activa).toBe(false);
    expect(usuarioMock.motivo_sesion_cerrada).toBe('Cambio de rol por SuperAdmin');
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('actualizar solo nombre sin cambiar rol conserva session_version y sesion_activa', async () => {
    mockTransaction();
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const usuarioMock = {
      id: 8,
      nombre: 'Nombre Anterior',
      email: 'nombre@test.local',
      rol: 'Vendedor',
      activo: true,
      session_version: 5,
      sesion_activa: true,
      motivo_sesion_cerrada: null,
      save: saveMock,
    };
    vi.spyOn(models.Usuario, 'findByPk').mockResolvedValueOnce(usuarioMock);

    const res = createMockRes();
    await usuarioController.actualizar(
      { params: { id: '8' }, body: { nombre: 'Nombre Nuevo', rol: 'Vendedor' } },
      res
    );

    expect(res.statusCode).toBe(200);
    expect(usuarioMock.nombre).toBe('Nombre Nuevo');
    expect(usuarioMock.session_version).toBe(5);
    expect(usuarioMock.sesion_activa).toBe(true);
    expect(usuarioMock.motivo_sesion_cerrada).toBeNull();
  });
});

describe('[Bloque3][DEC-AUT-02] Reset 6 dígitos CSPRNG hasheado BD→SMTP + rate-limit NAT', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('generarCodigoRecuperacion produce códigos numéricos de exactamente 6 dígitos', () => {
    const generados = new Set();
    for (let i = 0; i < 40; i += 1) {
      const codigo = generarCodigoRecuperacion();
      expect(codigo).toMatch(/^\d{6}$/);
      generados.add(codigo);
    }
    expect(generados.size).toBeGreaterThan(10);
  });

  it('forgotPassword guarda hash bcrypt en BD ANTES de enviar SMTP y devuelve 200 aunque SMTP falle sin loguear PII ni código', async () => {
    const ordenEventos = [];
    let codigoEnviadoPorCorreo = null;

    const usuarioMock = {
      id: 11,
      nombre: 'Cajero Reset',
      email: 'cajero.reset@test.local',
      rol: 'Vendedor',
      activo: true,
      reset_code: null,
      reset_expiry: null,
      reset_used: false,
      save: vi.fn(async () => {
        ordenEventos.push('db_save');
      }),
    };

    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(usuarioMock);
    vi.spyOn(mailService, 'enviarCorreo').mockImplementationOnce(async ({ html }) => {
      ordenEventos.push('smtp_send');
      const match = html.match(/\b(\d{6})\b/);
      codigoEnviadoPorCorreo = match ? match[1] : null;
      const smtpErr = new Error('SMTP connection timeout');
      smtpErr.code = 'ETIMEDOUT';
      throw smtpErr;
    });
    vi.spyOn(models.LogAcceso, 'create').mockResolvedValueOnce({});
    const errorLogSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = createMockRes();
    await forgotPassword({ body: { email: '  Cajero.Reset@TEST.local  ' } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body?.mensaje).toBe(MSG_FORGOT_PASSWORD);
    expect(ordenEventos).toEqual(['db_save', 'smtp_send']);
    expect(codigoEnviadoPorCorreo).toMatch(/^\d{6}$/);
    // Nunca en texto plano en BD: debe ser un hash bcrypt verificable contra el código enviado
    expect(usuarioMock.reset_code).not.toBe(codigoEnviadoPorCorreo);
    expect(usuarioMock.reset_code).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare(codigoEnviadoPorCorreo, usuarioMock.reset_code)).toBe(true);
    expect(usuarioMock.reset_expiry).toBeInstanceOf(Date);
    expect(usuarioMock.reset_used).toBe(false);

    // Ningún log debe filtrar correo ni código en claro
    const logsConcatenados = errorLogSpy.mock.calls.flat().map(String).join(' ');
    expect(logsConcatenados).not.toContain('cajero.reset@test.local');
    expect(logsConcatenados).not.toContain(codigoEnviadoPorCorreo);
  });

  it('resetPassword rechaza códigos de 4 dígitos, verifica bcrypt para 6 dígitos y no incrementa intentos si reset_code es null', async () => {
    // 4 dígitos -> 400
    const res4 = createMockRes();
    await resetPassword(
      { body: { email: 'u@test.local', codigo: '1234', password_nueva: 'NuevaClave1' } },
      res4
    );
    expect(res4.statusCode).toBe(400);
    expect(res4.body?.mensaje).toMatch(/6 dígitos/);

    // Sin reset activo (reset_code === null) con 6 dígitos -> 400 sin tocar intentos_fallidos
    const saveSinReset = vi.fn();
    const usuarioSinReset = {
      id: 19,
      email: 'u@test.local',
      activo: true,
      reset_code: null,
      intentos_fallidos: 0,
      bloqueo_hasta: null,
      save: saveSinReset,
    };
    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(usuarioSinReset);
    const resSinReset = createMockRes();
    await resetPassword(
      { body: { email: 'u@test.local', codigo: '654321', password_nueva: 'NuevaClave1' } },
      resSinReset
    );
    expect(resSinReset.statusCode).toBe(400);
    expect(usuarioSinReset.intentos_fallidos).toBe(0);
    expect(saveSinReset).not.toHaveBeenCalled();

    // Código de 6 dígitos correcto verificado con bcryptjs.compare -> 200
    const codigoReal = '482913';
    const hashCodigo = await bcrypt.hash(codigoReal, 10);
    const hashPassActual = await bcrypt.hash('ClaveVieja1', 10);
    const saveOk = vi.fn().mockResolvedValue(undefined);
    const usuarioConReset = {
      id: 20,
      nombre: 'Cajero Ok',
      email: 'ok@test.local',
      rol: 'Vendedor',
      activo: true,
      password_hash: hashPassActual,
      reset_code: hashCodigo,
      reset_expiry: new Date(Date.now() + 10 * 60 * 1000),
      reset_used: false,
      intentos_fallidos: 0,
      bloqueo_hasta: null,
      session_version: 1,
      sesion_activa: true,
      motivo_sesion_cerrada: null,
      save: saveOk,
    };
    vi.spyOn(models.Usuario, 'findOne').mockResolvedValueOnce(usuarioConReset);
    vi.spyOn(models.LogAcceso, 'create').mockResolvedValueOnce({});

    const resOk = createMockRes();
    await resetPassword(
      { body: { email: 'ok@test.local', codigo: codigoReal, password_nueva: 'ClaveNueva2' } },
      resOk
    );

    expect(resOk.statusCode).toBe(200);
    expect(resOk.body?.success).toBe(true);
    expect(usuarioConReset.reset_code).toBeNull();
    expect(usuarioConReset.session_version).toBe(2);
    expect(usuarioConReset.sesion_activa).toBe(false);
    expect(await bcrypt.compare('ClaveNueva2', usuarioConReset.password_hash)).toBe(true);
  });

  it('buildAuthRateLimitKey compone clave IP + email normalizado (NAT-friendly)', () => {
    const key1 = authRoutes.buildAuthRateLimitKey({
      ip: '192.168.1.50',
      body: { email: '  Cajero1@Minimarket.PE ' },
    });
    const key1Same = authRoutes.buildAuthRateLimitKey({
      ip: '192.168.1.50',
      body: { email: 'cajero1@minimarket.pe' },
    });
    const key2 = authRoutes.buildAuthRateLimitKey({
      ip: '192.168.1.50',
      body: { email: 'cajero2@minimarket.pe' },
    });

    expect(key1).toBe(key1Same);
    expect(key1).not.toBe(key2);
    expect(key1).toContain('cajero1@minimarket.pe');
    expect(key2).toContain('cajero2@minimarket.pe');
  });
});

describe('[Bloque3][DEC-CLI-01] Clientes: Ley N.° 29733 (omisión de email para Gerente), SQL Completada y documentos', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Gerente NUNCA recibe el campo email en JSON ni en attributes/WHERE de búsqueda (Ley N.° 29733)', async () => {
    const findAllSpy = vi.spyOn(models.Cliente, 'findAll').mockResolvedValueOnce([
      {
        get: () => ({
          id: 1,
          nombre: 'Ana Pérez',
          dni: '12345678',
          tipo_documento: 'DNI',
          apellidos: 'Pérez',
          nombres: 'Ana',
          email: 'ana.privado@correo.pe',
          total_compras: 3,
        }),
      },
    ]);

    const resGerente = createMockRes();
    await clienteController.listar(
      { usuario: { id: 5, rol: 'Gerente' }, query: { q: 'ana' } },
      resGerente
    );

    expect(resGerente.statusCode).toBe(200);
    expect(resGerente.body).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(resGerente.body[0], 'email')).toBe(false);
    expect(JSON.stringify(resGerente.body)).not.toContain('email');
    expect(JSON.stringify(resGerente.body)).not.toContain('ana.privado@correo.pe');
    expect(resGerente.body[0].total_compras).toBe(3);

    const queryArg = findAllSpy.mock.calls[0][0];
    // Sin include de Venta en memoria: conteo SQL exclusivo de estado = 'Completada'
    expect(queryArg.include).toBeUndefined();
    expect(queryArg.attributes).not.toContain('email');
    const sqlLiteralAttr = queryArg.attributes.find((a) => Array.isArray(a) && a[1] === 'total_compras');
    expect(sqlLiteralAttr).toBeDefined();
    expect(sqlLiteralAttr[0].val).toContain(`"estado" = 'Completada'`);

    // WHERE de búsqueda para Gerente no consulta columna email (Op.or es Symbol)
    const whereGerente = clienteController.construirWhereBusquedaClientes('ana', { rol: 'Gerente' });
    expect(Array.isArray(whereGerente[Op.or])).toBe(true);
    expect(whereGerente[Op.or].some((cond) => Object.prototype.hasOwnProperty.call(cond, 'email'))).toBe(false);

    // Administrador SÍ recibe email y puede buscar por email
    const whereAdmin = clienteController.construirWhereBusquedaClientes('ana', { rol: 'Administrador' });
    expect(Array.isArray(whereAdmin[Op.or])).toBe(true);
    expect(whereAdmin[Op.or].some((cond) => Object.prototype.hasOwnProperty.call(cond, 'email'))).toBe(true);

    const serialAdmin = clienteController.serializarCliente(
      { id: 1, nombre: 'Ana Pérez', dni: '12345678', tipo_documento: 'DNI', email: 'ana@correo.pe', total_compras: 2 },
      { rol: 'Administrador' }
    );
    expect(serialAdmin.email).toBe('ana@correo.pe');
  });

  it('validarDocumentoCliente y buscarPorDni admiten DNI, RUC 10/20, CE y Pasaporte y rechazan inválidos', () => {
    expect(clienteController.validarDocumentoCliente('12345678').ok).toBe(true);
    expect(clienteController.validarDocumentoCliente(RUC_10_VALIDO).ok).toBe(true);
    expect(clienteController.validarDocumentoCliente(RUC_20_VALIDO).ok).toBe(true);
    expect(clienteController.validarDocumentoCliente('CE0012345', 'CE').ok).toBe(true);
    expect(clienteController.validarDocumentoCliente('PE987654', 'Pasaporte').ok).toBe(true);

    expect(clienteController.validarDocumentoCliente('123').ok).toBe(false);
    expect(clienteController.validarDocumentoCliente('99999999999').ok).toBe(false);
    expect(clienteController.validarDocumentoCliente('1234567890123456').ok).toBe(false);
  });

  it('actualizar devuelve mensaje claro al actualizar o eliminar correo y objeto cliente', async () => {
    const clienteMock = {
      id: 4,
      nombre: 'Carlos Ruiz',
      dni: '87654321',
      tipo_documento: 'DNI',
      email: null,
      update: vi.fn(async (fields) => {
        clienteMock.email = fields.email;
      }),
      get: () => ({
        id: clienteMock.id,
        nombre: clienteMock.nombre,
        dni: clienteMock.dni,
        tipo_documento: clienteMock.tipo_documento,
        email: clienteMock.email,
      }),
    };
    vi.spyOn(models.Cliente, 'findByPk').mockResolvedValue(clienteMock);
    vi.spyOn(models.Venta, 'count').mockResolvedValue(2);

    const resSet = createMockRes();
    await clienteController.actualizar(
      { params: { id: '4' }, body: { email: 'carlos@ejemplo.pe' }, usuario: { id: 1, rol: 'Administrador' } },
      resSet
    );
    expect(resSet.statusCode).toBe(200);
    expect(resSet.body?.mensaje).toBe('Correo electrónico actualizado correctamente');
    expect(resSet.body?.cliente?.email).toBe('carlos@ejemplo.pe');
    expect(resSet.body?.cliente?.total_compras).toBe(2);

    const resClear = createMockRes();
    await clienteController.actualizar(
      { params: { id: '4' }, body: { email: '' }, usuario: { id: 1, rol: 'Administrador' } },
      resClear
    );
    expect(resClear.statusCode).toBe(200);
    expect(resClear.body?.mensaje).toBe('Correo electrónico eliminado correctamente');
    expect(resClear.body?.cliente?.email).toBeNull();
  });
});

describe('[Bloque3][DEC-CFG-01][DEC-CAJ-01] Configuración: RUC 10/20, NRUS, IGV entero estricto, fondo mínimo y protección de series', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const payloadBase = {
    nombre_empresa: 'Bodega San Martín',
    ruc: RUC_10_VALIDO,
    direccion: 'Jr. Pizarro 456, Trujillo',
    telefono: '987654321',
    igv: 18,
    monto_minimo_apertura: 100.0,
    regimen_tributario: 'Régimen General',
    emite_factura: true,
    serie_boleta: 'B001',
    serie_factura: 'F001',
  };

  it('acepta RUC 10 y RUC 20 con dígito verificador válido y rechaza prefijos o dígitos inválidos', () => {
    expect(configuracionController.validarPayloadConfiguracion({ ...payloadBase, ruc: RUC_10_VALIDO }).ok).toBe(true);
    expect(configuracionController.validarPayloadConfiguracion({ ...payloadBase, ruc: RUC_20_VALIDO }).ok).toBe(true);
    expect(configuracionController.validarPayloadConfiguracion({ ...payloadBase, ruc: '15123456789' }).ok).toBe(false);
    expect(configuracionController.validarPayloadConfiguracion({ ...payloadBase, ruc: '99999999999' }).ok).toBe(false);
    // Alterar último dígito de un RUC 20 válido
    const ultimoBad = (Number(RUC_20_VALIDO[10]) + 1) % 10;
    const rucChecksumMalo = `${RUC_20_VALIDO.slice(0, 10)}${ultimoBad}`;
    expect(configuracionController.validarPayloadConfiguracion({ ...payloadBase, ruc: rucChecksumMalo }).ok).toBe(false);
  });

  it('NRUS rechaza emite_factura=true con 400 y fuerza emite_factura=false si se omite', () => {
    const resBloqueado = configuracionController.validarPayloadConfiguracion({
      ...payloadBase,
      regimen_tributario: 'NRUS',
      emite_factura: true,
    });
    expect(resBloqueado.ok).toBe(false);
    expect(resBloqueado.error).toMatch(/NRUS/i);

    const resValido = configuracionController.validarPayloadConfiguracion({
      ...payloadBase,
      regimen_tributario: 'NRUS',
      emite_factura: false,
    });
    expect(resValido.ok).toBe(true);
    expect(resValido.datos.emite_factura).toBe(false);

    const resOmitido = configuracionController.validarPayloadConfiguracion({
      ...payloadBase,
      regimen_tributario: 'NRUS',
      emite_factura: undefined,
    });
    expect(resOmitido.ok).toBe(true);
    expect(resOmitido.datos.emite_factura).toBe(false);
  });

  it('valida IGV como entero estricto [0..100] y monto_minimo_apertura >= 0', () => {
    for (const igvInvalido of [18.5, '18.5', '18abc', -1, 101, true, null, '']) {
      expect(
        configuracionController.validarPayloadConfiguracion({ ...payloadBase, igv: igvInvalido }).ok
      ).toBe(false);
    }
    for (const igvValido of [0, 18, '18', 100]) {
      expect(
        configuracionController.validarPayloadConfiguracion({ ...payloadBase, igv: igvValido }).ok
      ).toBe(true);
    }

    for (const montoInvalido of [-1, -0.01, '100abc', 100.123, null, true, '', 3.99, 99.77, 0.05, 99.99]) {
      expect(
        configuracionController.validarPayloadConfiguracion({
          ...payloadBase,
          monto_minimo_apertura: montoInvalido,
        }).ok
      ).toBe(false);
    }
    for (const montoValido of [0, '0', 100, '100.50']) {
      expect(
        configuracionController.validarPayloadConfiguracion({
          ...payloadBase,
          monto_minimo_apertura: montoValido,
        }).ok
      ).toBe(true);
    }
  });

  it('actualizar bloquea cambio de serie con ventas emitidas (400) y permite si no tiene ventas', async () => {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    const configActual = {
      id: 1,
      ...payloadBase,
      update: updateMock,
    };
    vi.spyOn(models.Configuracion, 'findOrCreate').mockResolvedValue([configActual, false]);

    // Con ventas emitidas en B001 -> rechaza cambio a B002 con 400
    vi.spyOn(models.Venta, 'count').mockResolvedValueOnce(4);
    const resBloqueado = createMockRes();
    await configuracionController.actualizar(
      { body: { ...payloadBase, serie_boleta: 'B002' } },
      resBloqueado
    );
    expect(resBloqueado.statusCode).toBe(400);
    expect(resBloqueado.body?.mensaje).toMatch(/B001/);
    expect(updateMock).not.toHaveBeenCalled();

    // Sin ventas emitidas en B001 -> permite cambio a B002
    vi.spyOn(models.Venta, 'count').mockResolvedValueOnce(0);
    const resOk = createMockRes();
    await configuracionController.actualizar(
      { body: { ...payloadBase, serie_boleta: 'B002' } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock.mock.calls[0][0].serie_boleta).toBe('B002');
  });
});

describe('[Bloque3][CHG-01][DEC-DAS-01][DEC-CFG-01][DEC-MSG-01] Verificaciones de UI, rutas, migración y símbolo S/', () => {
  const leerArchivo = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');

  it('[CHG-01] UsuariosPage corrige desactivado/reactivado y comunica revocación inmediata en cambio de rol', () => {
    const src = leerArchivo('client/src/modules/usuarios/UsuariosPage.jsx');
    expect(src).toContain('desactivado');
    expect(src).toContain('reactivado');
    expect(src).not.toMatch(/desactivardo|reactivardo/i);
    expect(src).toMatch(/sesión activa del usuario fue cerrada/i);
  });

  it('[DEC-CFG-01] useConfiguracion elimina EMPRESA DE PRUEBA / 99999999999 y sincroniza vía BroadcastChannel + localStorage', () => {
    const src = leerArchivo('client/src/hooks/useConfiguracion.js');
    expect(src).not.toContain('EMPRESA DE PRUEBA');
    expect(src).not.toContain('99999999999');
    expect(src).toContain("minimarket-config");
    expect(src).toContain('BroadcastChannel');
    expect(src).toContain('localStorage');
  });

  it('[DEC-DAS-01][DEC-USU-01][DEC-CLI-01] Breadcrumb, App y MainLayout reflejan rutas por rol, Clientes, Productos Gerente y sin botón Cambiar mi contraseña en el layout', () => {
    const breadcrumbSrc = leerArchivo('client/src/components/Breadcrumb.jsx');
    expect(breadcrumbSrc).toContain('RUTA_INICIO_POR_ROL');
    expect(breadcrumbSrc).toContain("Almacenero: '/inventario'");
    expect(breadcrumbSrc).toContain("Vendedor: '/ventas'");

    const appSrc = leerArchivo('client/src/App.jsx');
    expect(appSrc).toMatch(/path="productos"[\s\S]*?Gerente/);
    expect(appSrc).toContain('path="*"');

    const layoutSrc = leerArchivo('client/src/components/MainLayout.jsx');
    expect(layoutSrc).toContain("to: '/clientes'");
    expect(layoutSrc).toMatch(/to: '\/productos'[\s\S]*?Gerente/);
    expect(layoutSrc).not.toContain('Cambiar mi contraseña');
    expect(layoutSrc).not.toContain('/usuarios/me/password');
  });

  it('[DEC-CLI-01][DEC-CFG-01][DEC-MSG-01] ClientesPage, ConfiguracionPage y ResetPasswordPage cumplen gramática, 4 estados y símbolo S/ sin S./ ni S/.', () => {
    const clientesSrc = leerArchivo('client/src/modules/clientes/ClientesPage.jsx');
    expect(clientesSrc).toContain('1 cliente registrado');
    expect(clientesSrc).toContain('Reintentar');

    const configSrc = leerArchivo('client/src/modules/configuracion/ConfiguracionPage.jsx');
    expect(configSrc).toContain('Fondo mínimo de apertura de caja (S/)');
    expect(configSrc).toContain('Reintentar');
    expect(configSrc).toContain('datosOriginales.nombre_empresa');
    expect(configSrc).toContain('datosOriginales.direccion');

    const resetSrc = leerArchivo('client/src/modules/auth/ResetPasswordPage.jsx');
    expect(resetSrc).toContain('maxLength={6}');
    expect(resetSrc).toContain('Reenviar código');
    expect(resetSrc).toMatch(/Si el correo está registrado en una cuenta activa/i);

    for (const rel of [
      'client/src/hooks/useConfiguracion.js',
      'client/src/App.jsx',
      'client/src/components/MainLayout.jsx',
      'client/src/components/Breadcrumb.jsx',
      'client/src/modules/auth/ResetPasswordPage.jsx',
      'client/src/modules/usuarios/UsuariosPage.jsx',
      'client/src/modules/clientes/ClientesPage.jsx',
      'client/src/modules/configuracion/ConfiguracionPage.jsx',
    ]) {
      const content = leerArchivo(rel);
      expect(content, `${rel} no debe contener S./ ni S/.`).not.toMatch(/S\.\/|S\/\./);
    }
  });

  it('migración 0005 y reversión .down.sql contienen el DDL esperado', () => {
    const upSql = leerArchivo('scripts/db/migrations/0005_bloque3_auth_clientes_config.sql');
    const downSql = leerArchivo('scripts/db/migrations/0005_bloque3_auth_clientes_config.down.sql');

    expect(upSql).toContain('enum_usuarios_motivo_sesion_cerrada');
    expect(upSql).toContain('Cambio de rol por SuperAdmin');
    expect(upSql).toContain('tipo_documento');
    expect(upSql).toContain('apellidos');
    expect(upSql).toContain('nombres');
    expect(upSql).toContain('monto_minimo_apertura');
    expect(upSql).toContain('emite_factura');
    expect(upSql).toContain('regimen_tributario');

    expect(downSql).toContain('DROP COLUMN IF EXISTS "monto_minimo_apertura"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "emite_factura"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "regimen_tributario"');
    expect(downSql).toContain('DROP COLUMN IF EXISTS "tipo_documento"');
  });

  it('[DEC-AUT-01] axios.js marca __minimarketRedirecting401 antes de SESSION_EXPIRED_EVENT y LoginPage evita borrar el aviso durante la recarga', async () => {
    const axiosSrc = leerArchivo('client/src/utils/axios.js');
    const loginSrc = leerArchivo('client/src/modules/auth/LoginPage.jsx');

    const idxFlag = axiosSrc.indexOf('win.__minimarketRedirecting401 = true');
    const idxDispatch = axiosSrc.indexOf('win.dispatchEvent(evento)');
    expect(idxFlag).toBeGreaterThan(-1);
    expect(idxDispatch).toBeGreaterThan(idxFlag);
    expect(loginSrc).toContain('!window.__minimarketRedirecting401');
  });
});
