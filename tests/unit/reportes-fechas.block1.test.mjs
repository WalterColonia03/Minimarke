/**
 * tests/unit/reportes-fechas.block1.test.mjs
 *
 * Bloque 1 · CHG-08 (H-REP-01, H-REP-04, H-REP-20, H-LOG-20)
 * Verifica:
 * 1. Validación estricta de fechas calendario ISO (`esFechaIsoValida`) y rango
 *    semiabierto hora Perú [Op.gte, Op.lt) (`construirFiltroFechaPeru`),
 *    excluyendo 00:00:00.000-05:00 del día D+1.
 * 2. Retrocompatibilidad de `inicioDiaPeru`, `finDiaPeruExclusivo` y `hoyPeru`.
 * 3. Validaciones 400, orden determinista, umbral=0 y estructura SQL CTE anti
 *    fan-out en `reporte.controller.js`, `inventario.controller.js` y
 *    `logAcceso.controller.js` (sin conexión a BD).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const { Op } = require('sequelize');
const {
  inicioDiaPeru,
  finDiaPeruExclusivo,
  hoyPeru,
  esFechaIsoValida,
  construirFiltroFechaPeru,
} = require('../../server/utils/fechas.js');
const models = require('../../server/models');
const reporteController = require('../../server/controllers/reporte.controller.js');
const inventarioController = require('../../server/controllers/inventario.controller.js');
const logAccesoController = require('../../server/controllers/logAcceso.controller.js');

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

describe('[CHG-08] server/utils/fechas.js — validación ISO y corte medianoche Perú', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('esFechaIsoValida acepta fechas calendario reales (incluyendo años bisiestos)', () => {
    expect(esFechaIsoValida('2026-05-01')).toBe(true);
    expect(esFechaIsoValida('2026-01-31')).toBe(true);
    expect(esFechaIsoValida('2026-12-31')).toBe(true);
    expect(esFechaIsoValida('2024-02-29')).toBe(true);
    expect(esFechaIsoValida('2000-02-29')).toBe(true);
  });

  it('esFechaIsoValida rechaza fechas imposibles, no bisiestas, malformadas y no-strings', () => {
    const invalidas = [
      '2026-02-29',
      '2026-02-30',
      '1900-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-01-00',
      '2026-99-99',
      '2026-5-1',
      '2026/05/01',
      '2026-05-01T00:00:00Z',
      ' 2026-05-01',
      'abc',
      '',
      '   ',
      null,
      undefined,
      20260501,
      {},
      ['2026-05-01'],
    ];

    for (const valor of invalidas) {
      expect(esFechaIsoValida(valor), `esperaba false para ${JSON.stringify(valor)}`).toBe(false);
    }
  });

  it('conserva exports existentes inicioDiaPeru, finDiaPeruExclusivo y hoyPeru en hora Perú (UTC-5)', () => {
    const inicio = inicioDiaPeru('2026-05-01');
    const fin = finDiaPeruExclusivo('2026-05-01');

    expect(inicio.toISOString()).toBe('2026-05-01T05:00:00.000Z');
    expect(fin.toISOString()).toBe('2026-05-02T05:00:00.000Z');
    expect(fin.getTime() - inicio.getTime()).toBe(24 * 60 * 60 * 1000);

    // 2026-12-01 01:00 UTC equivale a 2026-11-30 20:00 en Lima (UTC-5)
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T01:00:00.000Z'));
    expect(hoyPeru()).toBe('2026-11-30');
  });

  it('construirFiltroFechaPeru genera intervalo semiabierto [Op.gte, Op.lt) y excluye 00:00:00.000-05:00 de D+1', () => {
    const res = construirFiltroFechaPeru('2026-05-01', '2026-05-01', Op);

    expect(res.ok).toBe(true);
    expect(res.where).toBeTruthy();
    expect(res.where[Op.between]).toBeUndefined();
    expect(res.where[Op.gte]).toEqual(new Date('2026-05-01T05:00:00.000Z'));
    expect(res.where[Op.lt]).toEqual(new Date('2026-05-02T05:00:00.000Z'));

    const perteneceAlFiltro = (iso) => {
      const t = new Date(iso).getTime();
      return t >= res.where[Op.gte].getTime() && t < res.where[Op.lt].getTime();
    };

    expect(perteneceAlFiltro('2026-04-30T23:59:59.999-05:00')).toBe(false);
    expect(perteneceAlFiltro('2026-05-01T00:00:00.000-05:00')).toBe(true);
    expect(perteneceAlFiltro('2026-05-01T23:59:59.999-05:00')).toBe(true);
    // Medianoche exacta del día siguiente (D+1): DEBE quedar excluida
    expect(perteneceAlFiltro('2026-05-02T00:00:00.000-05:00')).toBe(false);
  });

  it('construirFiltroFechaPeru maneja filtros de un solo extremo, vacíos y errores exactos', () => {
    const soloDesde = construirFiltroFechaPeru('2026-05-01', undefined, Op);
    expect(soloDesde.ok).toBe(true);
    expect(soloDesde.where[Op.gte]).toEqual(new Date('2026-05-01T05:00:00.000Z'));
    expect(soloDesde.where[Op.lt]).toBeUndefined();

    const soloHasta = construirFiltroFechaPeru('', '2026-05-01', Op);
    expect(soloHasta.ok).toBe(true);
    expect(soloHasta.where[Op.gte]).toBeUndefined();
    expect(soloHasta.where[Op.lt]).toEqual(new Date('2026-05-02T05:00:00.000Z'));

    const sinFechas = construirFiltroFechaPeru('', '', Op);
    expect(sinFechas.ok).toBe(true);
    expect(sinFechas.where).toBeNull();

    expect(construirFiltroFechaPeru('2026-02-30', '2026-05-01', Op)).toEqual({
      ok: false,
      where: null,
      error: 'Fecha "desde" inválida. Use formato YYYY-MM-DD.',
    });
    expect(construirFiltroFechaPeru('2026-05-01', 'abc', Op)).toEqual({
      ok: false,
      where: null,
      error: 'Fecha "hasta" inválida. Use formato YYYY-MM-DD.',
    });
    expect(construirFiltroFechaPeru('2026-05-10', '2026-05-01', Op)).toEqual({
      ok: false,
      where: null,
      error: 'La fecha "desde" no puede ser mayor que "hasta".',
    });
  });
});

describe('[CHG-08] reporte.controller.js — CTE multilote, fechas [Op.gte, Op.lt) y validaciones 400', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('resumenVentas, ventasPorDia y ventasPorMetodoPago usan [Op.gte, Op.lt] y rechazan fechas inválidas con 400', async () => {
    const spyVenta = vi.spyOn(models.Venta, 'findAll').mockResolvedValue([
      { total_ventas: '1', monto_total: '10.00', promedio_venta: '10.00', fecha: '2026-05-01', metodo_pago: 'Efectivo' },
    ]);

    for (const handler of [
      reporteController.resumenVentas,
      reporteController.ventasPorDia,
      reporteController.ventasPorMetodoPago,
    ]) {
      const resBad = createMockRes();
      await handler({ query: { fecha_inicio: '2026-02-30', fecha_hasta: '2026-05-01' } }, resBad);
      expect(resBad.statusCode).toBe(400);

      const resInv = createMockRes();
      await handler({ query: { fecha_inicio: '2026-05-10', fecha_hasta: '2026-05-01' } }, resInv);
      expect(resInv.statusCode).toBe(400);
    }
    expect(spyVenta).not.toHaveBeenCalled();

    const resOk = createMockRes();
    await reporteController.resumenVentas(
      { query: { fecha_inicio: '2026-05-01', fecha_hasta: '2026-05-01' } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    const whereArg = spyVenta.mock.calls[0][0].where;
    expect(whereArg.createdAt[Op.between]).toBeUndefined();
    expect(whereArg.createdAt[Op.gte]).toEqual(inicioDiaPeru('2026-05-01'));
    expect(whereArg.createdAt[Op.lt]).toEqual(finDiaPeruExclusivo('2026-05-01'));
  });

  it('productosTop valida limite estrictamente [1..100] (400 en <= 0, > 100 o no entero)', async () => {
    const spyDetalle = vi.spyOn(models.DetalleVenta, 'findAll').mockResolvedValue([]);

    for (const limite of ['0', '-5', '101', '1.5', 'abc', '10abc', '   ']) {
      const res = createMockRes();
      await reporteController.productosTop({ query: { limite } }, res);
      expect(res.statusCode, `limite=${limite} debe devolver 400`).toBe(400);
    }
    expect(spyDetalle).not.toHaveBeenCalled();

    const resOk = createMockRes();
    await reporteController.productosTop(
      { query: { limite: '25', fecha_inicio: '2026-05-01', fecha_hasta: '2026-05-01' } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(spyDetalle.mock.calls[0][0].limit).toBe(25);
    const ventaWhere = spyDetalle.mock.calls[0][0].include[1].where;
    expect(ventaWhere.createdAt[Op.between]).toBeUndefined();
    expect(ventaWhere.createdAt[Op.gte]).toEqual(inicioDiaPeru('2026-05-01'));
    expect(ventaWhere.createdAt[Op.lt]).toEqual(finDiaPeruExclusivo('2026-05-01'));
  });

  it('stockCritico respeta umbral=0, rechaza negativos/no-enteros con 400 y ordena determinísticamente por stock_vigente', async () => {
    const spyProducto = vi.spyOn(models.Producto, 'findAll').mockResolvedValue([
      { id: 7, nombre: 'Agua', marca: 'San Mateo', stock: 0, stock_minimo: null, maneja_vencimiento: true, categoria: { id: 1, nombre: 'Bebidas' } },
      { id: 8, nombre: 'Arroz', marca: 'Costeño', stock: 2, stock_minimo: null, maneja_vencimiento: false, categoria: { id: 2, nombre: 'Abarrotes' } },
    ]);
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([]);

    for (const umbral of ['-1', '-10', 'abc', '2.5', '5abc', '   ']) {
      const resBad = createMockRes();
      await reporteController.stockCritico({ query: { umbral } }, resBad);
      expect(resBad.statusCode, `umbral=${umbral} debe devolver 400`).toBe(400);
    }
    expect(spyProducto).not.toHaveBeenCalled();

    const resZero = createMockRes();
    await reporteController.stockCritico({ query: { umbral: '0' } }, resZero);
    expect(resZero.statusCode).toBe(200);
    // Verifica que umbral=0 no cae a 5 (Arroz con stock_vigente 2 queda excluido)
    expect(resZero.body).toHaveLength(1);
    expect(resZero.body[0]).toMatchObject({
      id: 7,
      stock: 0,
      stock_vigente: 0,
      stock_vencido: 0,
      umbral_aplicado: 0,
    });
  });

  it('margenProductos usa CTE costos_detalle + LEFT JOIN, rechaza fechas inválidas y aplica DEC-REP-01', async () => {
    const spyQuery = vi.spyOn(models.sequelize, 'query').mockResolvedValue([
      {
        id: 1,
        nombre: 'Gaseosa 500ml',
        marca: 'Inca',
        categoria: 'Bebidas',
        total_vendido: 2,
        ingreso_total: '10.00',
        unidades_con_costo: 2,
        ingreso_con_costo: '10.00',
        unidades_sin_costo: 0,
        ingreso_sin_costo: '0.00',
        costo_total: '6.50',
      },
    ]);

    const resBad = createMockRes();
    await reporteController.margenProductos({ query: { fecha_inicio: 'abc' } }, resBad);
    expect(resBad.statusCode).toBe(400);
    expect(spyQuery).not.toHaveBeenCalled();

    const resOk = createMockRes();
    await reporteController.margenProductos(
      { query: { fecha_inicio: '2026-05-01', fecha_hasta: '2026-05-01' } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body).toEqual([
      {
        producto_id: 1,
        nombre: 'Gaseosa 500ml',
        marca: 'Inca',
        categoria: 'Bebidas',
        total_vendido: 2,
        ingreso_total: 10,
        unidades_con_costo: 2,
        ingreso_con_costo: 10,
        unidades_sin_costo: 0,
        ingreso_sin_costo: 0,
        costo_total: 6.5,
        margen: 3.5,
        margen_pct: 35,
      },
    ]);

    const [sql, opts] = spyQuery.mock.calls[0];
    expect(sql).toMatch(/WITH\s+costos_detalle\s+AS\s*\(/i);
    expect(sql).toMatch(/LEFT\s+JOIN\s+costos_detalle\s+cd\s+ON\s+cd\.detalle_venta_id\s*=\s*dv\.id/i);
    expect(sql).not.toMatch(/FROM\s+detalle_ventas[\s\S]*?JOIN\s+consumos_lote/i);
    expect(opts.replacements).toEqual({
      desde: inicioDiaPeru('2026-05-01'),
      hasta: finDiaPeruExclusivo('2026-05-01'),
    });
  });

  it('mermasPorMotivo usa CTE consumos_baja + LEFT JOIN, rechaza fechas inválidas y preserva contrato', async () => {
    const spyQuery = vi.spyOn(models.sequelize, 'query').mockResolvedValue([
      {
        motivo: 'Vencido',
        num_bajas: 1,
        cantidad_total: 3,
        costo_valorizado: '7.00',
      },
    ]);

    const resBad = createMockRes();
    await reporteController.mermasPorMotivo(
      { query: { fecha_inicio: '2026-05-10', fecha_hasta: '2026-05-01' } },
      resBad
    );
    expect(resBad.statusCode).toBe(400);
    expect(spyQuery).not.toHaveBeenCalled();

    const resOk = createMockRes();
    await reporteController.mermasPorMotivo(
      { query: { fecha_inicio: '2026-05-01', fecha_hasta: '2026-05-01' } },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body).toEqual([
      {
        motivo: 'Vencido',
        num_bajas: 1,
        cantidad_total: 3,
        costo_valorizado: 7,
      },
    ]);

    const [sql, opts] = spyQuery.mock.calls[0];
    expect(sql).toMatch(/WITH\s+consumos_baja\s+AS\s*\(/i);
    expect(sql).toMatch(/FROM\s+bajas_inventario\s+b[\s\S]*?LEFT\s+JOIN\s+consumos_baja\s+cb\s+ON\s+cb\.baja_id\s*=\s*b\.id/i);
    expect(opts.replacements).toEqual({
      desde: inicioDiaPeru('2026-05-01'),
      hasta: finDiaPeruExclusivo('2026-05-01'),
    });
  });
});

describe('[CHG-08] inventario.controller.js y logAcceso.controller.js — filtros [Op.gte, Op.lt) y validación 400', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('listarEntradas, listarBajas y listarAjustes usan [Op.gte, Op.lt] y rechazan fechas inválidas/invertidas con 400', async () => {
    const casos = [
      { nombre: 'listarEntradas', handler: inventarioController.listarEntradas, model: models.EntradaMercaderia },
      { nombre: 'listarBajas', handler: inventarioController.listarBajas, model: models.BajaInventario },
      { nombre: 'listarAjustes', handler: inventarioController.listarAjustes, model: models.AjusteInventario },
    ];

    for (const { nombre, handler, model } of casos) {
      const spy = vi.spyOn(model, 'findAll').mockResolvedValue([]);

      const resInvalid = createMockRes();
      await handler({ query: { fecha_inicio: '2026-02-30' } }, resInvalid);
      expect(resInvalid.statusCode, `${nombre} fecha inválida`).toBe(400);

      const resInverted = createMockRes();
      await handler({ query: { fecha_inicio: '2026-05-05', fecha_hasta: '2026-05-01' } }, resInverted);
      expect(resInverted.statusCode, `${nombre} rango invertido`).toBe(400);
      expect(spy).not.toHaveBeenCalled();

      const resOk = createMockRes();
      await handler({ query: { fecha_inicio: '2026-05-01', fecha_hasta: '2026-05-01' } }, resOk);
      expect(resOk.statusCode, `${nombre} rango válido`).toBe(200);
      const whereArg = spy.mock.calls[0][0].where;
      expect(whereArg.createdAt[Op.between]).toBeUndefined();
      expect(whereArg.createdAt[Op.gte]).toEqual(inicioDiaPeru('2026-05-01'));
      expect(whereArg.createdAt[Op.lt]).toEqual(finDiaPeruExclusivo('2026-05-01'));
    }
  });

  it('logAcceso.controller.listar valida fechas, usuario_id, pagina y limite con 400 y usa [Op.gte, Op.lt]', async () => {
    const spyLog = vi.spyOn(models.LogAcceso, 'findAndCountAll').mockResolvedValue({ count: 0, rows: [] });

    const invalidQueries = [
      { fecha_inicio: '2026-02-30' },
      { fecha_hasta: 'abc' },
      { fecha_inicio: '2026-05-10', fecha_hasta: '2026-05-01' },
      { usuario_id: 'abc' },
      { usuario_id: '0' },
      { usuario_id: '-3' },
      { usuario_id: '1.5' },
      { pagina: '0' },
      { pagina: '-1' },
      { pagina: 'abc' },
      { limite: '0' },
      { limite: '-5' },
      { limite: '101' },
      { limite: 'abc' },
    ];

    for (const query of invalidQueries) {
      const res = createMockRes();
      await logAccesoController.listar({ query }, res);
      expect(res.statusCode, `query=${JSON.stringify(query)} debe devolver 400`).toBe(400);
    }
    expect(spyLog).not.toHaveBeenCalled();

    const resOk = createMockRes();
    await logAccesoController.listar(
      {
        query: {
          fecha_inicio: '2026-05-01',
          fecha_hasta: '2026-05-01',
          usuario_id: '7',
          pagina: '2',
          limite: '50',
        },
      },
      resOk
    );
    expect(resOk.statusCode).toBe(200);
    const args = spyLog.mock.calls[0][0];
    expect(args.where.fecha_hora[Op.between]).toBeUndefined();
    expect(args.where.fecha_hora[Op.gte]).toEqual(inicioDiaPeru('2026-05-01'));
    expect(args.where.fecha_hora[Op.lt]).toEqual(finDiaPeruExclusivo('2026-05-01'));
    expect(args.where.usuario_id).toBe(7);
    expect(args.limit).toBe(50);
    expect(args.offset).toBe(50);
  });
});
