/**
 * tests/unit/bloque2-inventario-sol.test.mjs
 *
 * Bloque 2 · Inventario & Solicitudes
 * (DEC-INV-01, DEC-INV-20, DEC-INV-21, DEC-INV-22, DEC-SOL-20, DEC-CAT-20,
 *  H-INV-04, H-INV-20, H-INV-22)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const { Op } = require('sequelize');
const validacion = require('../../server/utils/validacion.js');
const models = require('../../server/models');
const inventarioService = require('../../server/services/inventario.service.js');
const inventarioController = require('../../server/controllers/inventario.controller.js');

const {
  parsearEnteroEstricto,
  esLoteVencidoPeru,
  validarFechaVencimientoIngresoPeru,
  normalizarCodigoLote,
  parsearCostoUnitarioOpcional,
} = validacion;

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

function createFakeTransaction() {
  return {
    LOCK: { UPDATE: 'UPDATE' },
  };
}

describe('[Bloque 2] server/utils/validacion.js — helpers puros', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('parsearEnteroEstricto distingue 0/"0" válidos de valores vacíos, booleanos, decimales y texto inválido', () => {
    expect(parsearEnteroEstricto(0)).toEqual({ ok: true, valor: 0, error: null });
    expect(parsearEnteroEstricto('0')).toEqual({ ok: true, valor: 0, error: null });
    expect(parsearEnteroEstricto('  0  ')).toEqual({ ok: true, valor: 0, error: null });
    expect(parsearEnteroEstricto(6)).toEqual({ ok: true, valor: 6, error: null });
    expect(parsearEnteroEstricto('6')).toEqual({ ok: true, valor: 6, error: null });
    expect(parsearEnteroEstricto(1000000)).toEqual({ ok: true, valor: 1000000, error: null });
    expect(parsearEnteroEstricto(-5, { min: -10, max: 10 })).toEqual({ ok: true, valor: -5, error: null });

    const invalidos = [
      '',
      '   ',
      null,
      undefined,
      false,
      true,
      6.5,
      '6.5',
      '6.0',
      'abc',
      '10abc',
      '1e2',
      '1E2',
      '+5',
      '-0',
      NaN,
      Infinity,
      -Infinity,
      -1,
      1000001,
      {},
      [],
      [5],
    ];

    for (const val of invalidos) {
      const res = parsearEnteroEstricto(val);
      expect(res.ok, `esperaba ok=false para ${JSON.stringify(val)}`).toBe(false);
      expect(res.error).toBeTruthy();
    }

    expect(parsearEnteroEstricto(0, { min: 1 }).ok).toBe(false);
    expect(parsearEnteroEstricto('0', { min: 1 }).ok).toBe(false);
    expect(parsearEnteroEstricto(1, { min: 1 })).toEqual({ ok: true, valor: 1, error: null });
  });

  it('esLoteVencidoPeru unifica DEC-INV-01 (vence HOY en America/Lima ya es VENCIDO)', () => {
    expect(esLoteVencidoPeru('2026-05-14', '2026-05-15')).toBe(true);
    expect(esLoteVencidoPeru('2026-05-15', '2026-05-15')).toBe(true);
    expect(esLoteVencidoPeru('2026-05-16', '2026-05-15')).toBe(false);
    expect(esLoteVencidoPeru(null, '2026-05-15')).toBe(false);
    expect(esLoteVencidoPeru(undefined, '2026-05-15')).toBe(false);
    expect(esLoteVencidoPeru('', '2026-05-15')).toBe(false);

    // 2026-05-16 02:00 UTC equivale a 2026-05-15 21:00 en Lima (UTC-5)
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-16T02:00:00.000Z'));
    expect(esLoteVencidoPeru('2026-05-15')).toBe(true);
    expect(esLoteVencidoPeru('2026-05-16')).toBe(false);
  });

  it('validarFechaVencimientoIngresoPeru exige estrictamente fecha > hoyPeru() y rechaza hoy/pasado/inválidas', () => {
    const hoy = '2026-05-15';

    expect(validarFechaVencimientoIngresoPeru('2026-05-14', hoy).ok).toBe(false);
    const resHoy = validarFechaVencimientoIngresoPeru('2026-05-15', hoy);
    expect(resHoy.ok).toBe(false);
    expect(resHoy.error).toMatch(/mañana|vence hoy/i);

    expect(validarFechaVencimientoIngresoPeru('2026-05-16', hoy)).toEqual({
      ok: true,
      valor: '2026-05-16',
      error: null,
    });
    expect(validarFechaVencimientoIngresoPeru(' 2026-05-16 ', hoy)).toEqual({
      ok: true,
      valor: '2026-05-16',
      error: null,
    });
    expect(validarFechaVencimientoIngresoPeru('2041-05-15', hoy).ok).toBe(true);
    expect(validarFechaVencimientoIngresoPeru('2041-05-16', hoy).ok).toBe(false);

    for (const bad of ['', '   ', null, undefined, '2026-02-30', '2026-04-31', 'abc', 20260516]) {
      expect(validarFechaVencimientoIngresoPeru(bad, hoy).ok, `esperaba rechazo para ${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it('normalizarCodigoLote recorta espacios y exige longitud <= 100 caracteres', () => {
    expect(normalizarCodigoLote(undefined)).toEqual({ ok: true, valor: null, error: null });
    expect(normalizarCodigoLote(null)).toEqual({ ok: true, valor: null, error: null });
    expect(normalizarCodigoLote('')).toEqual({ ok: true, valor: null, error: null });
    expect(normalizarCodigoLote('   ')).toEqual({ ok: true, valor: null, error: null });
    expect(normalizarCodigoLote('  L-PROV-2026  ')).toEqual({ ok: true, valor: 'L-PROV-2026', error: null });

    const exacto100 = 'A'.repeat(100);
    expect(normalizarCodigoLote(exacto100)).toEqual({ ok: true, valor: exacto100, error: null });
    expect(normalizarCodigoLote(`  ${exacto100}  `)).toEqual({ ok: true, valor: exacto100, error: null });

    const largo101 = 'A'.repeat(101);
    expect(normalizarCodigoLote(largo101).ok).toBe(false);
    expect(normalizarCodigoLote(12345).ok).toBe(false);
    expect(normalizarCodigoLote(true).ok).toBe(false);
  });

  it('parsearCostoUnitarioOpcional permite vacío/null como NULL y valida decimales >= 0 (DEC-INV-21)', () => {
    expect(parsearCostoUnitarioOpcional(undefined)).toEqual({ ok: true, valor: null, error: null });
    expect(parsearCostoUnitarioOpcional(null)).toEqual({ ok: true, valor: null, error: null });
    expect(parsearCostoUnitarioOpcional('')).toEqual({ ok: true, valor: null, error: null });
    expect(parsearCostoUnitarioOpcional('   ')).toEqual({ ok: true, valor: null, error: null });
    expect(parsearCostoUnitarioOpcional(0)).toEqual({ ok: true, valor: 0, error: null });
    expect(parsearCostoUnitarioOpcional('0.00')).toEqual({ ok: true, valor: 0, error: null });
    expect(parsearCostoUnitarioOpcional('6.50')).toEqual({ ok: true, valor: 6.5, error: null });
    expect(parsearCostoUnitarioOpcional(99999999.9)).toEqual({ ok: true, valor: 99999999.9, error: null });

    for (const bad of [-0.01, '-1', false, true, 'abc', '6.555', '1e2', NaN, Infinity, 100000000, '3.99', '99.77', 0.01, 0.05, 99999999.99]) {
      expect(parsearCostoUnitarioOpcional(bad).ok, `esperaba rechazo para ${JSON.stringify(bad)}`).toBe(false);
    }
  });
});

describe('[Bloque 2] inventario.service.js — orden canónico de locks (H-INV-22) y DEC-INV-01', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('consumirStockFIFO bloquea Producto (FOR UPDATE) ANTES de EntradaMercaderia (FOR UPDATE)', async () => {
    const orden = [];
    const t = createFakeTransaction();
    const productoFake = { id: 1, stock: 10, save: vi.fn().mockResolvedValue(undefined) };
    const loteFake = { id: 10, cantidad_restante: 10, save: vi.fn().mockResolvedValue(undefined) };

    vi.spyOn(models.Producto, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Producto:${opts?.lock}`);
      return productoFake;
    });
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockImplementation(async (opts) => {
      orden.push(`Entrada:${opts?.lock}`);
      return [loteFake];
    });
    vi.spyOn(models.ConsumoLote, 'bulkCreate').mockResolvedValue([]);

    await inventarioService.consumirStockFIFO(
      { producto_id: 1, cantidad: 3, tipo: 'Venta', referencia: { detalle_venta_id: 5 }, soloVigente: true },
      t
    );

    expect(orden).toEqual(['Producto:UPDATE', 'Entrada:UPDATE']);
    expect(productoFake.stock).toBe(7);
    expect(loteFake.cantidad_restante).toBe(7);
  });

  it('crearLote bloquea Producto (FOR UPDATE) ANTES de crear EntradaMercaderia y respeta costo_unitario NULL', async () => {
    const orden = [];
    const t = createFakeTransaction();
    const productoFake = { id: 2, stock: 5, costo_promedio: 4.5, save: vi.fn().mockResolvedValue(undefined) };

    vi.spyOn(models.Producto, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Producto:${opts?.lock}`);
      return productoFake;
    });
    const spyCreate = vi.spyOn(models.EntradaMercaderia, 'create').mockImplementation(async (payload) => {
      orden.push('Entrada:create');
      return { id: 99, ...payload };
    });

    await inventarioService.crearLote(
      { producto_id: 2, cantidad: 4, usuario_id: 1, costo_unitario: null, codigo_lote: 'L-TEST-1' },
      t
    );

    expect(orden).toEqual(['Producto:UPDATE', 'Entrada:create']);
    expect(spyCreate.mock.calls[0][0].costo_unitario).toBeNull();
    expect(productoFake.costo_promedio).toBe(4.5);
    expect(productoFake.stock).toBe(9);
  });

  it('calcularStockVigente filtra estrictamente fecha_vencimiento > hoyPeru() (DEC-INV-01)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T15:00:00.000Z'));

    const spyFind = vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([
      { cantidad_restante: 4 },
      { cantidad_restante: 6 },
    ]);

    const vigente = await inventarioService.calcularStockVigente(7);
    expect(vigente).toBe(10);
    const whereArg = spyFind.mock.calls[0][0].where;
    expect(whereArg[Op.or]).toEqual([
      { fecha_vencimiento: null },
      { fecha_vencimiento: { [Op.gt]: '2026-05-15' } },
    ]);
    vi.useRealTimers();
  });
});

describe('[Bloque 2] inventario.controller.js — validaciones estrictas, DEC-INV-20/21/22 y DEC-SOL-20', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('registrarAjuste rechaza "", "   ", null, undefined, booleanos, decimales y texto con 400 sin abrir transacción', async () => {
    const spyTx = vi.spyOn(models.sequelize, 'transaction');

    for (const malo of ['', '   ', null, undefined, false, true, 6.5, '6.5', 'abc', -1]) {
      const res = createMockRes();
      await inventarioController.registrarAjuste(
        { body: { producto_id: 1, cantidad_contada: malo }, usuario: { id: 1, rol: 'Administrador' } },
        res
      );
      expect(res.statusCode, `cantidad_contada=${JSON.stringify(malo)} debe dar 400`).toBe(400);
    }

    // También cuando el campo llega bajo el alias stock_nuevo inválido
    const resAliasBad = createMockRes();
    await inventarioController.registrarAjuste(
      { body: { producto_id: 1, stock_nuevo: '' }, usuario: { id: 1, rol: 'Administrador' } },
      resAliasBad
    );
    expect(resAliasBad.statusCode).toBe(400);
    expect(spyTx).not.toHaveBeenCalled();
  });

  it('registrarAjuste acepta explícito 0 y "0" (H-INV-20)', async () => {
    const t = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t));
    const productoFake = { id: 1, nombre: 'Leche', marca: 'Gloria', activo: true, stock: 3, save: vi.fn() };
    const loteFake = { id: 11, cantidad_restante: 3, save: vi.fn() };
    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue(productoFake);
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([loteFake]);
    vi.spyOn(models.ConsumoLote, 'bulkCreate').mockResolvedValue([]);
    vi.spyOn(models.AjusteInventario, 'create').mockResolvedValue({ id: 50 });
    vi.spyOn(models.AjusteInventario, 'findByPk').mockResolvedValue({
      id: 50,
      producto: { id: 1, nombre: 'Leche', marca: 'Gloria' },
      cantidad_sistema: 3,
      cantidad_contada: 0,
      diferencia: -3,
      observaciones: null,
      usuario: { id: 1, nombre: 'Admin' },
      createdAt: new Date(),
    });

    const res = createMockRes();
    await inventarioController.registrarAjuste(
      { body: { producto_id: 1, cantidad_contada: '0' }, usuario: { id: 1, rol: 'Administrador' } },
      res
    );
    expect(res.statusCode).toBe(201);
    expect(res.body.cantidad_contada).toBe(0);
    expect(res.body.diferencia).toBe(-3);
  });

  it('registrarEntrada bloquea Producto FOR UPDATE antes de contar historial y retorna 403 a Almacenero aunque stock === 0 (DEC-INV-20)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T15:00:00.000Z'));

    const orden = [];
    const t = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t));
    vi.spyOn(models.Producto, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Producto:${opts?.lock}`);
      return { id: 3, activo: true, stock: 0, maneja_vencimiento: true };
    });
    vi.spyOn(models.EntradaMercaderia, 'count').mockImplementation(async () => {
      orden.push('Entrada:count');
      return 1;
    });

    const res = createMockRes();
    await inventarioController.registrarEntrada(
      {
        body: {
          producto_id: 3,
          cantidad: 5,
          fecha_vencimiento: '2026-05-20',
          costo_unitario: '',
          codigo_lote: 'L-01',
        },
        usuario: { id: 4, rol: 'Almacenero' },
      },
      res
    );

    expect(orden).toEqual(['Producto:UPDATE', 'Entrada:count']);
    expect(res.statusCode).toBe(403);
  });

  it('registrarEntrada rechaza fecha_vencimiento igual a hoyPeru() con 400 (DEC-INV-01)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T15:00:00.000Z'));

    const t = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t));
    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue({
      id: 3,
      activo: true,
      stock: 0,
      maneja_vencimiento: true,
    });

    const res = createMockRes();
    await inventarioController.registrarEntrada(
      {
        body: {
          producto_id: 3,
          cantidad: 5,
          fecha_vencimiento: '2026-05-15',
          costo_unitario: null,
        },
        usuario: { id: 1, rol: 'Administrador' },
      },
      res
    );

    expect(res.statusCode).toBe(400);
    expect(res.body.mensaje).toMatch(/mañana|vence hoy/i);
  });

  it('completarSolicitud rechaza cantidades inválidas y sobreentrega, y crea solicitud hija por saldo en parcial (DEC-SOL-20)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T15:00:00.000Z'));

    // 1) Valores inválidos rechazados antes de abrir transacción
    const spyTx = vi.spyOn(models.sequelize, 'transaction');
    for (const malo of [0, '0', '', '   ', null, false, true, 6.5, '6.5', 'abc', -2]) {
      const resBad = createMockRes();
      await inventarioController.completarSolicitud(
        {
          params: { id: '10' },
          body: { cantidad_recibida: malo, fecha_vencimiento: '2026-06-01' },
          usuario: { id: 4, rol: 'Almacenero' },
        },
        resBad
      );
      expect(resBad.statusCode, `cantidad_recibida=${JSON.stringify(malo)} debe dar 400`).toBe(400);
    }
    expect(spyTx).not.toHaveBeenCalled();

    // 2) Sobreentrega (12 > 10) rechazada con 400 bajo FOR UPDATE sin include
    const t = createFakeTransaction();
    spyTx.mockImplementation(async (cb) => cb(t));
    const spySolFind = vi.spyOn(models.SolicitudReposicion, 'findByPk').mockResolvedValue({
      id: 10,
      producto_id: 3,
      proveedor_id: 2,
      cantidad: 10,
      estado: 'Aprobada',
      usuario_solicitante_id: 4,
      save: vi.fn(),
    });

    const resSobre = createMockRes();
    await inventarioController.completarSolicitud(
      {
        params: { id: '10' },
        body: { cantidad_recibida: 12, fecha_vencimiento: '2026-06-01' },
        usuario: { id: 4, rol: 'Almacenero' },
      },
      resSobre
    );
    expect(resSobre.statusCode).toBe(400);
    expect(spySolFind.mock.calls[0][1].lock).toBe('UPDATE');
    expect(spySolFind.mock.calls[0][1].include).toBeUndefined();

    // 3) Recepción parcial: 10 aprobadas, llegan 6 -> hija Pendiente por 4 con solicitud_origen_id: 10
    vi.restoreAllMocks();
    const tParcial = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(tParcial));

    const solicitudParent = {
      id: 10,
      producto_id: 3,
      proveedor_id: 2,
      cantidad: 10,
      estado: 'Aprobada',
      usuario_solicitante_id: 4,
      save: vi.fn().mockResolvedValue(undefined),
    };
    const productoFake = {
      id: 3,
      nombre: 'Leche',
      marca: 'Gloria',
      activo: true,
      stock: 0,
      maneja_vencimiento: true,
      costo_promedio: null,
      save: vi.fn().mockResolvedValue(undefined),
    };

    const solFindMock = vi.spyOn(models.SolicitudReposicion, 'findByPk')
      .mockResolvedValueOnce(solicitudParent)
      .mockResolvedValueOnce({
        id: 10,
        cantidad: 10,
        estado: 'Completada',
        fecha_estimada: '2026-05-20',
        motivo_rechazo: null,
        solicitud_origen_id: null,
        producto: { id: 3, nombre: 'Leche', marca: 'Gloria', maneja_vencimiento: true },
        proveedor: { id: 2, nombre: 'Prov SA' },
        solicitante: { id: 4, nombre: 'Almacenero' },
        aprobador: { id: 5, nombre: 'Gerente' },
        entradas: [{ id: 77, cantidad: 6, codigo_lote: 'L-PARCIAL', costo_unitario: null }],
        createdAt: new Date(),
      })
      .mockResolvedValueOnce({
        id: 11,
        cantidad: 4,
        estado: 'Pendiente',
        fecha_estimada: null,
        motivo_rechazo: null,
        solicitud_origen_id: 10,
        producto: { id: 3, nombre: 'Leche', marca: 'Gloria', maneja_vencimiento: true },
        proveedor: { id: 2, nombre: 'Prov SA' },
        solicitante: { id: 4, nombre: 'Almacenero' },
        aprobador: null,
        entradas: [],
        createdAt: new Date(),
      });

    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue(productoFake);
    vi.spyOn(models.EntradaMercaderia, 'create').mockResolvedValue({ id: 77 });
    vi.spyOn(models.EntradaMercaderia, 'findByPk').mockResolvedValue({
      id: 77,
      producto: { id: 3, nombre: 'Leche', marca: 'Gloria' },
      proveedor: { id: 2, nombre: 'Prov SA' },
      cantidad: 6,
      cantidad_restante: 6,
      usuario: { id: 4, nombre: 'Almacenero' },
      solicitud_id: 10,
      solicitud: { id: 10 },
      ajuste_id: null,
      codigo_lote: 'L-PARCIAL',
      fecha_vencimiento: '2026-06-01',
      costo_unitario: null,
      createdAt: new Date(),
    });
    const spyCreateHija = vi.spyOn(models.SolicitudReposicion, 'create').mockResolvedValue({ id: 11 });

    const resParcial = createMockRes();
    await inventarioController.completarSolicitud(
      {
        params: { id: '10' },
        body: {
          cantidad_recibida: 6,
          fecha_vencimiento: '2026-06-01',
          costo_unitario: '',
          codigo_lote: ' L-PARCIAL ',
        },
        usuario: { id: 4, rol: 'Almacenero' },
      },
      resParcial
    );

    expect(resParcial.statusCode).toBe(200);
    expect(solicitudParent.estado).toBe('Completada');
    expect(productoFake.stock).toBe(6);
    expect(spyCreateHija).toHaveBeenCalledWith(
      expect.objectContaining({
        producto_id: 3,
        cantidad: 4,
        proveedor_id: 2,
        estado: 'Pendiente',
        usuario_solicitante_id: 4,
        solicitud_origen_id: 10,
      }),
      { transaction: tParcial }
    );
    expect(resParcial.body.solicitud.estado).toBe('Completada');
    expect(resParcial.body.solicitud.cantidad_recibida).toBe(6);
    expect(resParcial.body.solicitud_hija.cantidad).toBe(4);
    expect(resParcial.body.solicitud_hija.solicitud_origen_id).toBe(10);
    expect(resParcial.body.solicitud_seguimiento.id).toBe(11);
    expect(resParcial.body.entrada.cantidad).toBe(6);
    expect(resParcial.body.entrada.costo_unitario).toBeNull();
    expect(solFindMock).toHaveBeenCalledTimes(3);
  });

  it('rechazarSolicitud exige motivo no vacío con 400 (H-INV-04 / DEC-SOL-20)', async () => {
    const spyTx = vi.spyOn(models.sequelize, 'transaction');

    for (const body of [{}, { motivo_rechazo: '' }, { motivo_rechazo: '   ' }, { motivo_rechazo: null }]) {
      const res = createMockRes();
      await inventarioController.rechazarSolicitud(
        { params: { id: '5' }, body, usuario: { id: 5, rol: 'Gerente' } },
        res
      );
      expect(res.statusCode).toBe(400);
    }
    expect(spyTx).not.toHaveBeenCalled();
  });

  it('actualizarCostoEntrada valida costo_unitario y aplica orden de lock Producto -> Entrada (DEC-INV-21)', async () => {
    const resBad = createMockRes();
    await inventarioController.actualizarCostoEntrada(
      { params: { id: '12' }, body: { costo_unitario: -5 }, usuario: { id: 5, rol: 'Gerente' } },
      resBad
    );
    expect(resBad.statusCode).toBe(400);

    const orden = [];
    const t = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t));
    const entradaRow = { id: 12, producto_id: 3, costo_unitario: null, save: vi.fn().mockResolvedValue(undefined) };
    const productoRow = { id: 3, costo_promedio: null, save: vi.fn().mockResolvedValue(undefined) };

    vi.spyOn(models.EntradaMercaderia, 'findByPk')
      .mockResolvedValueOnce({ id: 12, producto_id: 3 })
      .mockImplementationOnce(async (_id, opts) => {
        orden.push(`Entrada:${opts?.lock}`);
        return entradaRow;
      })
      .mockResolvedValueOnce({
        id: 12,
        producto: { id: 3, nombre: 'Leche', marca: 'Gloria' },
        proveedor: null,
        cantidad: 10,
        cantidad_restante: 10,
        usuario: { id: 4, nombre: 'Almacenero' },
        solicitud_id: null,
        solicitud: null,
        ajuste_id: null,
        codigo_lote: 'L-1',
        fecha_vencimiento: '2026-06-01',
        costo_unitario: 6.5,
        createdAt: new Date(),
      });
    vi.spyOn(models.Producto, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Producto:${opts?.lock}`);
      return productoRow;
    });
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([
      { cantidad_restante: 10, costo_unitario: '6.50' },
    ]);

    const resOk = createMockRes();
    await inventarioController.actualizarCostoEntrada(
      { params: { id: '12' }, body: { costo_unitario: '6.50' }, usuario: { id: 5, rol: 'Gerente' } },
      resOk
    );

    expect(resOk.statusCode).toBe(200);
    expect(orden).toEqual(['Producto:UPDATE', 'Entrada:UPDATE']);
    expect(entradaRow.costo_unitario).toBe(6.5);
    expect(productoRow.costo_promedio).toBe(6.5);
  });

  it('registrarBaja valida cantidad entera, soporta alias observacion, exige lote vigente para Dañado y aplica lock Producto -> Entrada', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-15T15:00:00.000Z'));

    // Cantidad no entera / vacía -> 400
    const resCantBad = createMockRes();
    await inventarioController.registrarBaja(
      { body: { producto_id: 1, cantidad: '2.5', motivo: 'Error de registro' }, usuario: { id: 4, rol: 'Almacenero' } },
      resCantBad
    );
    expect(resCantBad.statusCode).toBe(400);

    // Dañado sin entrada_id -> 400
    const resDanadoSinLote = createMockRes();
    await inventarioController.registrarBaja(
      { body: { producto_id: 1, cantidad: 1, motivo: 'Dañado' }, usuario: { id: 4, rol: 'Almacenero' } },
      resDanadoSinLote
    );
    expect(resDanadoSinLote.statusCode).toBe(400);

    // Dañado con lote que vence hoy (DEC-INV-01 vencido) -> 400 + orden Producto -> Entrada
    const orden = [];
    const t = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t));
    vi.spyOn(models.Producto, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Producto:${opts?.lock}`);
      return { id: 1, activo: true, stock: 5, save: vi.fn() };
    });
    vi.spyOn(models.EntradaMercaderia, 'findByPk').mockImplementation(async (_id, opts) => {
      orden.push(`Entrada:${opts?.lock}`);
      return { id: 20, producto_id: 1, fecha_vencimiento: '2026-05-15', cantidad_restante: 5 };
    });

    const resDanadoVencido = createMockRes();
    await inventarioController.registrarBaja(
      {
        body: { producto_id: 1, cantidad: 1, motivo: 'Dañado', entrada_id: 20, observacion: 'Caja rota' },
        usuario: { id: 4, rol: 'Almacenero' },
      },
      resDanadoVencido
    );
    expect(resDanadoVencido.statusCode).toBe(400);
    expect(orden).toEqual(['Producto:UPDATE', 'Entrada:UPDATE']);

    // Vencido con lote que vence HOY + alias observacion -> 201
    vi.restoreAllMocks();
    const t2 = createFakeTransaction();
    vi.spyOn(models.sequelize, 'transaction').mockImplementation(async (cb) => cb(t2));
    const prod = { id: 1, activo: true, stock: 5, save: vi.fn().mockResolvedValue(undefined) };
    const loteHoy = { id: 20, producto_id: 1, fecha_vencimiento: '2026-05-15', cantidad_restante: 5, save: vi.fn().mockResolvedValue(undefined) };
    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue(prod);
    vi.spyOn(models.EntradaMercaderia, 'findByPk').mockResolvedValue(loteHoy);
    vi.spyOn(models.EntradaMercaderia, 'findAll').mockResolvedValue([loteHoy]);
    vi.spyOn(models.ConsumoLote, 'bulkCreate').mockResolvedValue([]);
    const spyBajaCreate = vi.spyOn(models.BajaInventario, 'create').mockResolvedValue({ id: 90 });
    vi.spyOn(models.BajaInventario, 'findByPk').mockResolvedValue({
      id: 90,
      producto: { id: 1, nombre: 'Yogurt', marca: 'Gloria' },
      cantidad: 5,
      motivo: 'Vencido',
      motivo_detalle: 'Lote vencido hoy',
      venta_id: null,
      usuario: { id: 4, nombre: 'Almacenero' },
      consumos: [{ cantidad: 5, lote: { id: 20, codigo_lote: 'L-HOY', fecha_vencimiento: '2026-05-15' } }],
      createdAt: new Date(),
    });

    const resVencidoOk = createMockRes();
    await inventarioController.registrarBaja(
      {
        body: { producto_id: 1, cantidad: 5, motivo: 'Vencido', entrada_id: 20, observacion: '  Lote vencido hoy  ' },
        usuario: { id: 4, rol: 'Almacenero' },
      },
      resVencidoOk
    );
    expect(resVencidoOk.statusCode).toBe(201);
    expect(spyBajaCreate).toHaveBeenCalledWith(
      expect.objectContaining({ motivo: 'Vencido', motivo_detalle: 'Lote vencido hoy' }),
      { transaction: t2 }
    );
    expect(prod.stock).toBe(0);
  });

  it('crearSolicitud rechaza producto inactivo y proveedor inactivo con 400 (DEC-SOL-20)', async () => {
    vi.spyOn(models.Producto, 'findByPk').mockResolvedValue({ id: 5, activo: false });
    const resProdInactivo = createMockRes();
    await inventarioController.crearSolicitud(
      { body: { producto_id: 5, cantidad: 4 }, usuario: { id: 4, rol: 'Almacenero' } },
      resProdInactivo
    );
    expect(resProdInactivo.statusCode).toBe(400);

    vi.restoreAllMocks();
    vi.spyOn(models.Proveedor, 'findByPk').mockResolvedValue({ id: 9, activo: false });
    const resProvInactivo = createMockRes();
    await inventarioController.crearSolicitud(
      { body: { producto_id: 5, cantidad: 4, proveedor_id: 9 }, usuario: { id: 4, rol: 'Almacenero' } },
      resProvInactivo
    );
    expect(resProvInactivo.statusCode).toBe(400);
  });
});
