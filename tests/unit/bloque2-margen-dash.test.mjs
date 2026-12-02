/**
 * tests/unit/bloque2-margen-dash.test.mjs
 *
 * Bloque 2 · DEC-REP-01 (margen bruto sobre venta con exclusión parcial de
 * unidades sin costo) y DEC-DAS-02 (Sin Stock / Stock Crítico sobre
 * stock_vigente en Reportes y Dashboard, alineado 1:1 con DEC-INV-01 / POS).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const { Op } = require('sequelize');
const { presentarMargenProducto } = require('../../server/presenters/reporte.presenter.js');
const models = require('../../server/models');
const reporteController = require('../../server/controllers/reporte.controller.js');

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

describe('[DEC-REP-01] reporte.presenter.js — margen bruto sobre venta con separación de unidades sin costo', () => {
  it('caso crítico demo: 2 × S/ 10 (Lote A S/ 6.00 + Lote B NULL) → margen S/ 4.00, 40%, 1 ud / S/ 10 sin costo', () => {
    const res = presentarMargenProducto({
      id: 101,
      nombre: 'Aceite 1L',
      marca: 'Primor',
      categoria: 'Abarrotes',
      total_vendido: 2,
      ingreso_total: '20.00',
      unidades_con_costo: 1,
      ingreso_con_costo: '10.00',
      unidades_sin_costo: 1,
      ingreso_sin_costo: '10.00',
      costo_total: '6.00',
    });

    expect(res).toEqual({
      producto_id: 101,
      nombre: 'Aceite 1L',
      marca: 'Primor',
      categoria: 'Abarrotes',
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 1,
      ingreso_con_costo: 10,
      unidades_sin_costo: 1,
      ingreso_sin_costo: 10,
      costo_total: 6,
      margen: 4,
      margen_pct: 40,
    });
  });

  it('2 lotes ambos con costo: 2 × S/ 5 (S/ 3.00 + S/ 3.50) → margen S/ 3.50, 35% (margen s/ venta, no markup 53.85%)', () => {
    const res = presentarMargenProducto({
      id: 102,
      nombre: 'Yogurt 2Lotes',
      marca: 'Gloria',
      categoria: 'Lácteos',
      total_vendido: 2,
      ingreso_total: '10.00',
      unidades_con_costo: 2,
      ingreso_con_costo: '10.00',
      unidades_sin_costo: 0,
      ingreso_sin_costo: '0.00',
      costo_total: '6.50',
    });

    expect(res).toEqual({
      producto_id: 102,
      nombre: 'Yogurt 2Lotes',
      marca: 'Gloria',
      categoria: 'Lácteos',
      total_vendido: 2,
      ingreso_total: 10,
      unidades_con_costo: 2,
      ingreso_con_costo: 10,
      unidades_sin_costo: 0,
      ingreso_sin_costo: 0,
      costo_total: 6.5,
      margen: 3.5,
      margen_pct: 35,
    });
  });

  it('100% sin costo (costo_unitario NULL): 2 × S/ 10 → margen 0, margen_pct null (NUNCA 100%), 2 uds / S/ 20 sin costo', () => {
    const res = presentarMargenProducto({
      id: 103,
      nombre: 'Galleta Sin Costo',
      marca: 'Field',
      categoria: 'Snacks',
      total_vendido: 2,
      ingreso_total: '20.00',
      unidades_con_costo: 0,
      ingreso_con_costo: '0.00',
      unidades_sin_costo: 2,
      ingreso_sin_costo: '20.00',
      costo_total: '0.00',
    });

    expect(res).toEqual({
      producto_id: 103,
      nombre: 'Galleta Sin Costo',
      marca: 'Field',
      categoria: 'Snacks',
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 0,
      ingreso_con_costo: 0,
      unidades_sin_costo: 2,
      ingreso_sin_costo: 20,
      costo_total: 0,
      margen: 0,
      margen_pct: null,
    });
  });

  it('maneja pérdida (costo > ingreso), costo explícito 0.00 y precisión decimal sin deriva IEEE-754', () => {
    const perdida = presentarMargenProducto({
      id: 104,
      nombre: 'Promo',
      marca: 'Demo',
      categoria: null,
      total_vendido: 1,
      ingreso_total: '10.00',
      unidades_con_costo: 1,
      ingreso_con_costo: '10.00',
      unidades_sin_costo: 0,
      ingreso_sin_costo: '0.00',
      costo_total: '12.00',
    });
    expect(perdida.margen).toBe(-2);
    expect(perdida.margen_pct).toBe(-20);

    const costoCeroExplicito = presentarMargenProducto({
      id: 105,
      nombre: 'Bonificación',
      marca: 'Demo',
      categoria: 'Bebidas',
      total_vendido: 1,
      ingreso_total: '10.00',
      unidades_con_costo: 1,
      ingreso_con_costo: '10.00',
      unidades_sin_costo: 0,
      ingreso_sin_costo: '0.00',
      costo_total: '0.00',
    });
    expect(costoCeroExplicito.margen).toBe(10);
    expect(costoCeroExplicito.margen_pct).toBe(100);

    const precision = presentarMargenProducto({
      id: 106,
      nombre: 'Agua Exacta',
      marca: 'San Mateo',
      categoria: 'Bebidas',
      total_vendido: 3,
      ingreso_total: '3.30',
      unidades_con_costo: 3,
      ingreso_con_costo: '3.30',
      unidades_sin_costo: 0,
      ingreso_sin_costo: '0.00',
      costo_total: '2.10',
    });
    expect(precision.margen).toBe(1.2);
    expect(precision.margen_pct).toBe(36.36);
  });
});

describe('[DEC-REP-01][DEC-DAS-02] reporte.controller.js — margen parcial, stockCritico y resumenInventario sobre stock_vigente', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('margenProductos conserva todos los productos vendidos (mixtos y 100% sin costo) con CTE costos_detalle sin fan-out', async () => {
    const spyQuery = vi.spyOn(models.sequelize, 'query').mockResolvedValue([
      {
        id: 1,
        nombre: 'Aceite Mixto',
        marca: 'Primor',
        categoria: 'Abarrotes',
        total_vendido: 2,
        ingreso_total: '20.00',
        unidades_con_costo: 1,
        ingreso_con_costo: '10.00',
        unidades_sin_costo: 1,
        ingreso_sin_costo: '10.00',
        costo_total: '6.00',
      },
      {
        id: 2,
        nombre: 'Snack Sin Costo',
        marca: 'Demo',
        categoria: 'Snacks',
        total_vendido: 2,
        ingreso_total: '20.00',
        unidades_con_costo: 0,
        ingreso_con_costo: '0.00',
        unidades_sin_costo: 2,
        ingreso_sin_costo: '20.00',
        costo_total: '0.00',
      },
    ]);

    const res = createMockRes();
    await reporteController.margenProductos({ query: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({
      producto_id: 1,
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 1,
      ingreso_con_costo: 10,
      unidades_sin_costo: 1,
      ingreso_sin_costo: 10,
      costo_total: 6,
      margen: 4,
      margen_pct: 40,
    });
    expect(res.body[1]).toMatchObject({
      producto_id: 2,
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 0,
      ingreso_con_costo: 0,
      unidades_sin_costo: 2,
      ingreso_sin_costo: 20,
      costo_total: 0,
      margen: 0,
      margen_pct: null,
    });

    const [sql] = spyQuery.mock.calls[0];
    expect(sql).toMatch(/WITH\s+costos_detalle\s+AS\s*\(/i);
    expect(sql).toMatch(/unidades_con_costo/i);
    expect(sql).toMatch(/unidades_sin_costo_lote/i);
    expect(sql).toMatch(/unidades_lote_total/i);
    expect(sql).toMatch(/costo_total_conocido/i);
    expect(sql).toMatch(/LEFT\s+JOIN\s+costos_detalle\s+cd\s+ON\s+cd\.detalle_venta_id\s*=\s*dv\.id/i);
    expect(sql).not.toMatch(/WHERE\s+COALESCE\(cd\.unidades_con_costo,\s*0\)\s*>\s*0/i);
  });

  it('stockCritico evalúa stock_vigente (DEC-DAS-02 + DEC-INV-01), preserva stock físico/vencido y ordena determinísticamente', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-15T18:00:00.000Z')); // 2026-07-15 13:00 Lima

    vi.spyOn(models.Producto, 'findAll').mockResolvedValue([
      {
        id: 10,
        nombre: 'Yogurt Vencido',
        marca: 'Gloria',
        stock: 10,
        stock_minimo: 5,
        maneja_vencimiento: true,
        categoria: { id: 1, nombre: 'Lácteos' },
      },
      {
        id: 11,
        nombre: 'Leche Parcial',
        marca: 'Laive',
        stock: 12,
        stock_minimo: 5,
        maneja_vencimiento: true,
        categoria: { id: 1, nombre: 'Lácteos' },
      },
      {
        id: 12,
        nombre: 'Escoba No Perecible',
        marca: 'Hude',
        stock: 8,
        stock_minimo: 5,
        maneja_vencimiento: false,
        categoria: { id: 2, nombre: 'Limpieza' },
      },
      {
        id: 13,
        nombre: 'Agua Cero',
        marca: 'Cielo',
        stock: 0,
        stock_minimo: null,
        maneja_vencimiento: true,
        categoria: { id: 3, nombre: 'Bebidas' },
      },
    ]);

    const spyEntradas = vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([
      // Yogurt Vencido (id 10): 0 lotes > hoyPeru() → stock_vigente = 0, stock_vencido = 10
      // Leche Parcial (id 11): 2 unidades vigentes → stock_vigente = 2, stock_vencido = 10
      { producto_id: 11, stock_vigente: '2' },
    ]);

    const res = createMockRes();
    await reporteController.stockCritico({ query: { umbral: '5' } }, res);
    expect(res.statusCode).toBe(200);

    // Solo perecibles consultados en EntradaMercaderia con corte fecha_vencimiento > '2026-07-15'
    const entradaWhere = spyEntradas.mock.calls[0][0].where;
    expect(entradaWhere.producto_id[Op.in]).toEqual([10, 11, 13]);
    expect(entradaWhere[Op.or]).toEqual([
      { fecha_vencimiento: null },
      { fecha_vencimiento: { [Op.gt]: '2026-07-15' } },
    ]);

    // Escoba (8 vigente > 5) queda fuera; los otros 3 salen ordenados por stock_vigente ASC, nombre ASC, id ASC
    expect(res.body.map((p) => p.id)).toEqual([13, 10, 11]);
    expect(res.body[0]).toMatchObject({
      id: 13,
      stock: 0,
      stock_vigente: 0,
      stock_vencido: 0,
      umbral_aplicado: 5,
    });
    expect(res.body[1]).toMatchObject({
      id: 10,
      stock: 10,
      stock_vigente: 0,
      stock_vencido: 10,
      umbral_aplicado: 5,
    });
    expect(res.body[2]).toMatchObject({
      id: 11,
      stock: 12,
      stock_vigente: 2,
      stock_vencido: 10,
      umbral_aplicado: 5,
    });

    // Con umbral=0 solo incluye stock_vigente === 0 (Agua Cero con stock_minimo null -> 0; Yogurt Vencido con stock_minimo 5 -> 0 <= 5)
    const resZero = createMockRes();
    await reporteController.stockCritico({ query: { umbral: '0' } }, resZero);
    expect(resZero.statusCode).toBe(200);
    expect(resZero.body.find((p) => p.id === 13).umbral_aplicado).toBe(0);
    expect(resZero.body.find((p) => p.id === 10).stock_vencido).toBe(10);
  });

  it('resumenInventario reporta sin_stock, stock_bajo, unidades_vencidas y productos_con_vencidos basados en stock_vigente', async () => {
    vi.spyOn(models.Producto, 'findAll').mockResolvedValue([
      { id: 1, stock: 10, stock_minimo: 5, maneja_vencimiento: true },  // 0 vigente, 10 vencido -> sin_stock + vencido
      { id: 2, stock: 12, stock_minimo: 5, maneja_vencimiento: true },  // 2 vigente, 10 vencido -> stock_bajo + vencido
      { id: 3, stock: 20, stock_minimo: 5, maneja_vencimiento: true },  // 15 vigente, 5 vencido -> sano + vencido
      { id: 4, stock: 0, stock_minimo: null, maneja_vencimiento: false }, // 0 vigente -> sin_stock
      { id: 5, stock: 8, stock_minimo: null, maneja_vencimiento: false }, // 8 vigente -> sano
    ]);
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([
      { producto_id: 2, stock_vigente: '2' },
      { producto_id: 3, stock_vigente: '15' },
    ]);
    vi.spyOn(models.Categoria, 'count').mockResolvedValue(4);
    vi.spyOn(models.Proveedor, 'count').mockResolvedValue(3);
    vi.spyOn(models.SolicitudReposicion, 'count').mockResolvedValue(2);

    const res = createMockRes();
    await reporteController.resumenInventario({}, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      total_productos: 5,
      total_categorias: 4,
      total_proveedores: 3,
      productos_sin_stock: 2,
      sin_stock: 2,
      stock_bajo: 1,
      unidades_vencidas: 25,
      productos_con_vencidos: 3,
      solicitudes_pendientes: 2,
    });
  });
});
