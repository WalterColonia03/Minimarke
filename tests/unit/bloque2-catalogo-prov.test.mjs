/**
 * tests/unit/bloque2-catalogo-prov.test.mjs
 *
 * Pruebas unitarias Bloque 2 — Catálogo, Productos y Proveedores
 * (DEC-PRV-20, H-CAT-20, validación SUNAT Módulo 11 y clasificación 3 estados).
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const {
  FACTORES_RUC,
  calcularDigitoVerificadorRuc,
  validarRucPeru,
  esRucPeruValido,
  escaparLike,
} = require('../../server/utils/ruc.js');

const {
  consultarRucDetallado,
  consultarRucSunat,
  setSunatMockResolverForTest,
} = require('../../server/services/consulta.service.js');

describe('[Bloque 2][DEC-PRV-20] server/utils/ruc.js — validación RUC Perú Módulo 11', () => {
  it('calcula correctamente el dígito verificador SUNAT Módulo 11 (incluyendo bordes 10→0 y 11→1)', () => {
    expect(FACTORES_RUC).toEqual([5, 4, 3, 2, 7, 6, 5, 4, 3, 2]);
    // Ejemplos algorítmicos conocidos: BCP (20100047218) y SUNAT (20131312955)
    expect(calcularDigitoVerificadorRuc('2010004721')).toBe(8);
    expect(calcularDigitoVerificadorRuc('2013131295')).toBe(5);
    // Borde complemento === 11 -> dígito verificador 1 (suma = 143, 143 % 11 = 0 -> 11 - 0 = 11 -> 1)
    expect(calcularDigitoVerificadorRuc('1012345678')).toBe(1);
    // Borde complemento === 10 -> dígito verificador 0 (suma = 23, 23 % 11 = 1 -> 11 - 1 = 10 -> 0)
    expect(calcularDigitoVerificadorRuc('1000000009')).toBe(0);
    // Entradas inválidas
    expect(calcularDigitoVerificadorRuc('12345')).toBeNull();
    expect(calcularDigitoVerificadorRuc('101234567A')).toBeNull();
    expect(calcularDigitoVerificadorRuc(null)).toBeNull();
  });

  it('acepta RUCs válidos con prefijo 10 (persona natural) y 20 (persona jurídica)', () => {
    const validos20 = ['20100047218', '20131312955', '20000000001'];
    for (const ruc of validos20) {
      const res = validarRucPeru(ruc);
      expect(res, `RUC 20 válido rechazado: ${ruc}`).toEqual({
        ok: true,
        ruc,
        prefijo: '20',
        tipo: 'persona_juridica',
        error: null,
      });
      expect(esRucPeruValido(ruc)).toBe(true);
    }

    const validos10 = ['10123456781', '10000000090', '10000000014'];
    for (const ruc of validos10) {
      const res = validarRucPeru(ruc);
      expect(res, `RUC 10 válido rechazado: ${ruc}`).toEqual({
        ok: true,
        ruc,
        prefijo: '10',
        tipo: 'persona_natural',
        error: null,
      });
      expect(esRucPeruValido(ruc)).toBe(true);
    }

    // Recorta espacios laterales
    expect(validarRucPeru('  20100047218  ')).toMatchObject({ ok: true, ruc: '20100047218' });
  });

  it('rechaza dígitos verificadores incorrectos aunque el prefijo y longitud sean válidos', () => {
    const malDigito = ['20100047219', '20131312950', '10123456780', '10000000091', '20000000000'];
    for (const ruc of malDigito) {
      const res = validarRucPeru(ruc);
      expect(res.ok, `debió rechazar dígito inválido: ${ruc}`).toBe(false);
      expect(res.error).toMatch(/dígito verificador/i);
      expect(esRucPeruValido(ruc)).toBe(false);
    }
  });

  it('rechaza prefijos no permitidos (15, 17, 99) incluso con dígito verificador Módulo 11 correcto', () => {
    for (const prefijo of ['15', '17', '99', '00', '30']) {
      const base10 = `${prefijo}00000001`;
      const dv = calcularDigitoVerificadorRuc(base10);
      const rucConstruido = `${base10}${dv}`;
      const res = validarRucPeru(rucConstruido);
      expect(res.ok, `debió rechazar prefijo ${prefijo}`).toBe(false);
      expect(res.error).toMatch(/10.*20/);
      expect(esRucPeruValido(rucConstruido)).toBe(false);
    }
  });

  it('rechaza longitudes inválidas, caracteres no numéricos y tipos no string', () => {
    const invalidos = [
      '',
      '   ',
      '2010004721',
      '201000472180',
      '2010004721A',
      '20100-47218',
      '20100 47218',
      null,
      undefined,
      20100047218,
      {},
      [],
    ];
    for (const valor of invalidos) {
      const res = validarRucPeru(valor);
      expect(res.ok, `debió rechazar ${String(valor)}`).toBe(false);
      expect(esRucPeruValido(valor)).toBe(false);
    }
  });
});

describe('[Bloque 2][H-CAT-20] server/utils/ruc.js — escaparLike', () => {
  it('escapa %, _ y \\ para evitar comodines accidentales en Op.iLike', () => {
    expect(escaparLike('Bebidas')).toBe('Bebidas');
    expect(escaparLike('100%')).toBe('100\\%');
    expect(escaparLike('pan_integral')).toBe('pan\\_integral');
    expect(escaparLike('a\\b')).toBe('a\\\\b');
    expect(escaparLike('100%_\\promo')).toBe('100\\%\\_\\\\promo');
    expect(escaparLike('%%%')).toBe('\\%\\%\\%');
    expect(escaparLike(null)).toBe('');
    expect(escaparLike(undefined)).toBe('');
  });
});

describe('[Bloque 2][DEC-PRV-20] server/services/consulta.service.js — clasificación SUNAT y privacidad', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalToken = process.env.APIS_PERU_TOKEN;
  const originalMockMode = process.env.SUNAT_MOCK_MODE;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalToken === undefined) delete process.env.APIS_PERU_TOKEN;
    else process.env.APIS_PERU_TOKEN = originalToken;
    if (originalMockMode === undefined) delete process.env.SUNAT_MOCK_MODE;
    else process.env.SUNAT_MOCK_MODE = originalMockMode;
    setSunatMockResolverForTest(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('distingue encontrado, no_encontrado y no_disponible en fetch real, pasa AbortSignal y no imprime PII en console.log', async () => {
    process.env.NODE_ENV = 'test';
    process.env.APIS_PERU_TOKEN = 'token-sintetico-test';

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1. Encontrado ACTIVO + HABIDO
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        numero_documento: '20100047218',
        razon_social: 'EMPRESA DEMO SAC',
        estado: 'ACTIVO',
        condicion: 'HABIDO',
        direccion: 'AV. DEMO 100',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const okRes = await consultarRucDetallado('20100047218', { mockMode: 'real', timeoutMs: 2500 });
    expect(okRes.resultado).toBe('encontrado');
    expect(okRes.datos).toMatchObject({
      ruc: '20100047218',
      razon_social: 'EMPRESA DEMO SAC',
      estado: 'ACTIVO',
      condicion: 'HABIDO',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(logSpy).not.toHaveBeenCalled();

    // 2. 404 -> no_encontrado
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    const nfRes = await consultarRucDetallado('20100047218', { mockMode: 'real' });
    expect(nfRes.resultado).toBe('no_encontrado');
    await expect(
      consultarRucSunat('20100047218', { mockMode: 'no_encontrado' })
    ).rejects.toMatchObject({ status: 404, codigo: 'SUNAT_NO_ENCONTRADO' });

    // 3. 503 / 429 / 401 -> no_disponible
    for (const status of [503, 500, 429, 401, 403]) {
      fetchMock.mockResolvedValueOnce({ ok: false, status });
      const downRes = await consultarRucDetallado('20100047218', { mockMode: 'real' });
      expect(downRes.resultado, `status ${status} debe ser no_disponible`).toBe('no_disponible');
      expect(downRes.codigo).toBe('SUNAT_NO_DISPONIBLE');
    }

    // 4. Error de red / timeout -> no_disponible
    fetchMock.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'));
    const timeoutRes = await consultarRucDetallado('20100047218', { mockMode: 'real' });
    expect(timeoutRes.resultado).toBe('no_disponible');
    expect(timeoutRes.codigo).toBe('SUNAT_NO_DISPONIBLE');

    // Ningún log debe filtrar RUC ni payloads
    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain('20100047218');
      expect(call.join(' ')).not.toContain('EMPRESA DEMO SAC');
    }
  });

  it('devuelve no_disponible (503) cuando falta APIS_PERU_TOKEN y jamás activa mocks fuera de NODE_ENV=test', async () => {
    process.env.NODE_ENV = 'production';
    process.env.SUNAT_MOCK_MODE = 'activo_habido';
    delete process.env.APIS_PERU_TOKEN;

    const res = await consultarRucDetallado('20100047218', { mockMode: 'activo_habido' });
    expect(res.resultado).toBe('no_disponible');
    expect(res.codigo).toBe('SUNAT_NO_DISPONIBLE');

    await expect(
      consultarRucSunat('20100047218', { mockMode: 'activo_habido' })
    ).rejects.toMatchObject({ status: 503, codigo: 'SUNAT_NO_DISPONIBLE' });
  });

  it('soporta modos simulados deterministas únicamente cuando NODE_ENV=test', async () => {
    process.env.NODE_ENV = 'test';

    const ok = await consultarRucDetallado('10123456781', { mockMode: 'activo_habido' });
    expect(ok.resultado).toBe('encontrado');
    expect(ok.datos.estado).toBe('ACTIVO');
    expect(ok.datos.condicion).toBe('HABIDO');

    const baja = await consultarRucDetallado('20100047218', { mockMode: 'baja' });
    expect(baja.resultado).toBe('encontrado');
    expect(baja.datos.estado).toBe('BAJA DE OFICIO');

    const noHabido = await consultarRucDetallado('20100047218', { mockMode: 'no_habido' });
    expect(noHabido.resultado).toBe('encontrado');
    expect(noHabido.datos.condicion).toBe('NO HABIDO');

    const down = await consultarRucDetallado('20100047218', { mockMode: 'no_disponible' });
    expect(down.resultado).toBe('no_disponible');
    expect(down.codigo).toBe('SUNAT_NO_DISPONIBLE');
  });
});

describe('[Bloque 2][DEC-PRV-20] Migración 0003_bloque2_proveedores_auditoria', () => {
  it('define las 5 columnas de auditoría en .sql y su reversión en .down.sql', () => {
    const upPath = path.join(repoRoot, 'scripts/db/migrations/0003_bloque2_proveedores_auditoria.sql');
    const downPath = path.join(repoRoot, 'scripts/db/migrations/0003_bloque2_proveedores_auditoria.down.sql');
    const upSql = fs.readFileSync(upPath, 'utf8');
    const downSql = fs.readFileSync(downPath, 'utf8');

    for (const col of [
      'alta_manual',
      'verificacion_sunat_estado',
      'motivo_alta_manual',
      'autorizado_manual_por',
      'autorizado_manual_en',
    ]) {
      expect(upSql).toContain(col);
      expect(downSql).toContain(`DROP COLUMN IF EXISTS "${col}"`);
    }
  });
});

// ─── Pruebas unitarias de controladores (con spies sobre modelos Sequelize) ───
const models = require('../../server/models');
const proveedorController = require('../../server/controllers/proveedor.controller.js');
const productoController = require('../../server/controllers/producto.controller.js');
const categoriaController = require('../../server/controllers/categoria.controller.js');
const { hoyPeru } = require('../../server/utils/fechas.js');
const { Op } = require('sequelize');

function crearResMock() {
  const res = {
    statusCode: 200,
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

describe('[Bloque 2][DEC-PRV-20] proveedor.controller.js — enforcement server-side SUNAT', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    setSunatMockResolverForTest(null);
    vi.restoreAllMocks();
  });

  it('permite alta verificada de RUC 10 (ACTIVO+HABIDO) y rechaza desfavorable/no_encontrado incluso con alta_manual=true', async () => {
    process.env.NODE_ENV = 'test';
    vi.spyOn(models.Proveedor, 'findOne').mockResolvedValue(null);
    const createSpy = vi.spyOn(models.Proveedor, 'create').mockImplementation(async (data) => ({ id: 10, ...data }));
    vi.spyOn(models.Proveedor, 'findByPk').mockImplementation(async (id) => ({
      id,
      nombre: 'JUAN PEREZ EIRL',
      ruc: '10123456781',
      contacto: '+51987654321',
      activo: true,
      alta_manual: false,
      verificacion_sunat_estado: 'verificado',
      motivo_alta_manual: null,
      autorizado_manual_por: null,
      autorizado_manual_en: null,
      autorizadorManual: null,
    }));

    // RUC 10 válido + ACTIVO/HABIDO
    const resOk = crearResMock();
    await proveedorController.crear(
      {
        body: { nombre: 'JUAN PEREZ EIRL', ruc: '10123456781', contacto: '+51987654321' },
        usuario: { id: 1 },
        get: () => 'activo_habido',
      },
      resOk
    );
    expect(resOk.statusCode).toBe(201);
    expect(resOk.body).toMatchObject({
      ruc: '10123456781',
      alta_manual: false,
      verificacion_sunat_estado: 'verificado',
    });
    expect(createSpy).toHaveBeenCalledTimes(1);

    // Desfavorable (BAJA DE OFICIO) con alta_manual=true -> RECHAZADO 400 (sin bypass)
    const resBaja = crearResMock();
    await proveedorController.crear(
      {
        body: {
          nombre: 'PROVEEDOR BAJA SAC',
          ruc: '20100047218',
          alta_manual: true,
          motivo_alta_manual: 'Intento de bypass con RUC en baja',
        },
        usuario: { id: 1 },
        get: () => 'baja',
      },
      resBaja
    );
    expect(resBaja.statusCode).toBe(400);
    expect(resBaja.body.mensaje).toMatch(/BAJA DE OFICIO/i);

    // No encontrado con alta_manual=true -> RECHAZADO 400 (sin bypass)
    const resNoEnc = crearResMock();
    await proveedorController.crear(
      {
        body: {
          nombre: 'PROVEEDOR INEXISTENTE SAC',
          ruc: '20131312955',
          alta_manual: true,
          motivo_alta_manual: 'Intento de bypass con RUC inexistente',
        },
        usuario: { id: 1 },
        get: () => 'no_encontrado',
      },
      resNoEnc
    );
    expect(resNoEnc.statusCode).toBe(400);
    expect(resNoEnc.body.mensaje).toMatch(/no encontrado en SUNAT/i);
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it('devuelve 503 sin alta_manual y guarda auditoría pendiente_verificacion con alta_manual=true + motivo válido cuando SUNAT cae', async () => {
    process.env.NODE_ENV = 'test';
    vi.spyOn(models.Proveedor, 'findOne').mockResolvedValue(null);

    // Caída SUNAT sin alta_manual -> 503 SUNAT_NO_DISPONIBLE
    const res503 = crearResMock();
    await proveedorController.crear(
      {
        body: { nombre: 'DIST LIMA SAC', ruc: '20100047218' },
        usuario: { id: 7 },
        get: () => 'no_disponible',
      },
      res503
    );
    expect(res503.statusCode).toBe(503);
    expect(res503.body.codigo).toBe('SUNAT_NO_DISPONIBLE');

    // Caída SUNAT con alta_manual=true pero motivo muy corto -> 400
    const resCorto = crearResMock();
    await proveedorController.crear(
      {
        body: { nombre: 'DIST LIMA SAC', ruc: '20100047218', alta_manual: true, motivo_alta_manual: 'abc' },
        usuario: { id: 7 },
        get: () => 'no_disponible',
      },
      resCorto
    );
    expect(resCorto.statusCode).toBe(400);

    // Caída SUNAT con alta_manual=true + motivo válido -> 201 pendiente_verificacion + auditoría
    const createSpy = vi.spyOn(models.Proveedor, 'create').mockImplementation(async (data) => ({ id: 22, ...data }));
    vi.spyOn(models.Proveedor, 'findByPk').mockImplementation(async () => ({
      id: 22,
      nombre: 'DIST LIMA SAC',
      ruc: '20100047218',
      contacto: null,
      activo: true,
      alta_manual: true,
      verificacion_sunat_estado: 'pendiente_verificacion',
      motivo_alta_manual: 'Servicio SUNAT caído durante recepción urgente',
      autorizado_manual_por: 7,
      autorizado_manual_en: new Date('2026-12-02T15:00:00Z'),
      autorizadorManual: { id: 7, nombre: 'Admin Demo', rol: 'Administrador' },
    }));

    const resManual = crearResMock();
    await proveedorController.crear(
      {
        body: {
          nombre: 'DIST LIMA SAC',
          ruc: '20100047218',
          alta_manual: true,
          motivo_alta_manual: 'Servicio SUNAT caído durante recepción urgente',
        },
        usuario: { id: 7 },
        get: () => 'no_disponible',
      },
      resManual
    );
    expect(resManual.statusCode).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        alta_manual: true,
        verificacion_sunat_estado: 'pendiente_verificacion',
        motivo_alta_manual: 'Servicio SUNAT caído durante recepción urgente',
        autorizado_manual_por: 7,
      })
    );
    expect(resManual.body.autorizadorManual).toEqual({ id: 7, nombre: 'Admin Demo', rol: 'Administrador' });
  });
});

describe('[Bloque 2][DEC-INV-01][H-PRO-01][H-PRO-20][H-CAT-20] producto y categoria controllers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('listarProximosVencer clasifica lotes que vencen HOY (America/Lima) como stock_vencido, nunca stock_por_vencer', async () => {
    const hoy = hoyPeru();
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([
      {
        producto_id: 1,
        fecha_vencimiento: hoy,
        cantidad_restante: 10,
        producto: { id: 1, nombre: 'Leche Fresca', marca: 'Gloria' },
      },
    ]);

    const res = crearResMock();
    await productoController.listarProximosVencer({ query: { dias: '30' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual([
      {
        id: 1,
        nombre: 'Leche Fresca',
        marca: 'Gloria',
        stock_vencido: 10,
        stock_por_vencer: 0,
        proxima_fecha: null,
      },
    ]);
  });

  it('listar adjunta stock_vigente, stock_vencido y tiene_entradas en una consulta agrupada sin N+1', async () => {
    vi.spyOn(models.Producto, 'findAll').mockResolvedValue([
      { id: 1, nombre: 'Leche', marca: 'Gloria', precio: '4.50', stock: 10, stock_minimo: 5, activo: true, maneja_vencimiento: true },
      { id: 2, nombre: 'Agua', marca: 'San Luis', precio: '2.00', stock: 0, stock_minimo: 10, activo: true, maneja_vencimiento: true },
    ]);
    const entradaSpy = vi.spyOn(models.EntradaMercaderia, 'findAll')
      .mockResolvedValueOnce([{ producto_id: 1, proxima_fecha_vencimiento: hoyPeru() }]) // proximas fechas
      .mockResolvedValueOnce([]) // stock vigente (0 porque vence hoy)
      .mockResolvedValueOnce([{ producto_id: 1 }]); // tiene_entradas

    const res = crearResMock();
    await productoController.listar({ query: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(entradaSpy).toHaveBeenCalledTimes(3);
    expect(res.body[0]).toMatchObject({ id: 1, stock: 10, stock_vigente: 0, stock_vencido: 10, tiene_entradas: true });
    expect(res.body[1]).toMatchObject({ id: 2, stock: 0, stock_vigente: 0, stock_vencido: 0, tiene_entradas: false });
  });

  it('H-PRO-01 + H-PRO-20: actualizar permite codigo_barras null sin choque y rechaza precios inválidos', async () => {
    const prodMock = {
      id: 5,
      nombre: 'Galleta',
      marca: 'Soda',
      precio: '1.50',
      stock: 0,
      codigo_barras: null,
      activo: true,
      maneja_vencimiento: true,
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue(prodMock);
    const findOneSpy = vi.spyOn(models.Producto, 'findOne').mockResolvedValue(null);
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([]);
    vi.spyOn(models.EntradaMercaderia, 'count').mockResolvedValue(0);
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }));

    // Precio inválido -> 400
    for (const malPrecio of [0, -1, 'abc', '1e3', '100000000.00']) {
      const resBad = crearResMock();
      await productoController.actualizar({ params: { id: 5 }, body: { precio: malPrecio } }, resBad);
      expect(resBad.statusCode, `precio ${malPrecio} debió retornar 400`).toBe(400);
    }

    // codigo_barras null NO debe consultar unicidad de codigo_barras
    const resNull = crearResMock();
    await productoController.actualizar(
      { params: { id: 5 }, body: { precio: '2.50', codigo_barras: '' } },
      resNull
    );
    expect(resNull.statusCode).toBe(200);
    expect(findOneSpy).not.toHaveBeenCalled();
    expect(prodMock.codigo_barras).toBeNull();
  });

  it('H-CAT-20: categoria.controller escapa %/_ en Op.iLike y mapea SequelizeUniqueConstraintError a 409', async () => {
    const findOneSpy = vi.spyOn(models.Categoria, 'findOne').mockResolvedValue(null);
    vi.spyOn(models.Categoria, 'create').mockRejectedValue({ name: 'SequelizeUniqueConstraintError' });

    const res = crearResMock();
    await categoriaController.crear({ body: { nombre: '100%_Natural' } }, res);
    expect(findOneSpy).toHaveBeenCalledWith({
      where: { nombre: { [Op.iLike]: '100\\%\\_Natural' } },
    });
    expect(res.statusCode).toBe(409);
  });
});
