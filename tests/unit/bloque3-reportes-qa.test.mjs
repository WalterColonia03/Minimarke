/**
 * tests/unit/bloque3-reportes-qa.test.mjs
 *
 * Bloque 3 · Pruebas unitarias de Reportes (DEC-REP-02 / DEC-REP-03),
 * Barcode 3 estados (DEC-QA-01 / CHG-11), participios CHG-01, símbolo oficial S/ (DEC-MSG-01),
 * modo solo lectura Gerente (DEC-DAS-01) y QA 4 estados (CHG-12).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Mocks livianos para poder importar la función pura `construirCsvReportes`
// desde ReportesPage.jsx dentro del entorno Vitest Node sin montar React ni jsPDF.
vi.mock('react', () => ({
  useState: () => [null, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: () => ({ current: null }),
}));
vi.mock('jspdf', () => ({ jsPDF: function jsPDF() {} }));
vi.mock('jspdf-autotable', () => ({ default: () => {} }));
vi.mock('lucide-react', () => new Proxy({}, { get: () => () => null }));
vi.mock('../../client/src/utils/axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../../client/src/context/StockSyncContext', () => ({ useStockSync: () => ({ stockVersion: 0 }) }));
vi.mock('../../client/src/hooks/useConfiguracion', () => ({ useConfiguracion: () => ({ config: null, cargando: false, error: '' }) }));
vi.mock('../../client/src/components/Breadcrumb', () => ({ default: () => null }));

import { construirCsvReportes, construirEtiquetaPeriodo } from '../../client/src/modules/reportes/ReportesPage.jsx';

process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

const { Op } = require('sequelize');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../../server/utils/fechas.js');
const models = require('../../server/models');
const reporteController = require('../../server/controllers/reporte.controller.js');
const barcodeService = require('../../server/services/barcodeService.js');
const productoController = require('../../server/controllers/producto.controller.js');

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

describe('[Bloque 3][DEC-REP-03] construirCsvReportes — UTF-8 BOM, totales exactos 80+50=130, Yape, margen y stock crítico', () => {
  it('genera CSV UTF-8 con BOM (\\uFEFF), símbolo S/, razón social real y totales exactos del turno nocturno 80 + 50 = 130', () => {
    const csv = construirCsvReportes({
      nombreEmpresa: 'Bodega Don Pepe SAC',
      filtroAplicado: { desde: '2026-05-10', hasta: '2026-05-11' },
      hoyIso: '2026-05-11',
      resumen: {
        total_ventas: 2,
        monto_total: 130,
        promedio_venta: 65,
        efectivo_total: 80,
        cantidad_efectivo: 1,
        yape_total: 50,
        cantidad_yape: 1,
        yape_conciliado: 20,
        cantidad_yape_conciliado: 1,
        yape_pendiente: 30,
        cantidad_yape_pendiente: 1,
        devuelto_efectivo: 15,
        cantidad_devuelto_efectivo: 1,
        devuelto_yape_extorno: 25,
        cantidad_devuelto_yape_extorno: 1,
        abono_yape_reutilizable: 10,
        cantidad_abono_yape_reutilizable: 1,
      },
      conciliacionTurnos: [
        {
          turno_id: 42,
          cajero: { id: 3, nombre: 'María Quispe', rol: 'Vendedor' },
          estado: 'Cerrado',
          fecha_apertura: '2026-05-10T22:00:00-05:00',
          fecha_cierre: '2026-05-11T01:00:00-05:00',
          cruza_medianoche: true,
          total_ventas_turno: 130,
          desglose_por_dia: [
            { fecha_lima: '2026-05-10', cantidad_ventas: 1, total: 80 },
            { fecha_lima: '2026-05-11', cantidad_ventas: 1, total: 50 },
          ],
          efectivo_ventas: 80,
          yape_conciliado: 20,
          yape_pendiente: 30,
          ingresos_manuales: 50,
          egresos_manuales: 10,
          devuelto_efectivo: 15,
          devuelto_yape_extorno: 25,
          esperado_efectivo: 205,
          esperado_yape: 25,
        },
      ],
      ventasPorDia: [
        { fecha: '2026-05-10', total_ventas: 1, monto_total: 80 },
        { fecha: '2026-05-11', total_ventas: 1, monto_total: 50 },
      ],
      metodoPago: [
        {
          metodo_pago: 'Efectivo',
          total_ventas: 1,
          monto_total: 80,
          yape_conciliado: 0,
          yape_pendiente: 0,
          devuelto_efectivo: 15,
          devuelto_yape_extorno: 0,
          abono_yape_reutilizable: 0,
        },
        {
          metodo_pago: 'Yape',
          total_ventas: 1,
          monto_total: 50,
          yape_conciliado: 20,
          yape_pendiente: 30,
          devuelto_efectivo: 0,
          devuelto_yape_extorno: 25,
          abono_yape_reutilizable: 10,
        },
      ],
      productosTop: [
        { producto_id: 1, nombre: 'Aceite "Extra", 1L', marca: 'Primor', total_vendido: 2, ingreso_total: 20 },
      ],
      margenProductos: [
        {
          producto_id: 1,
          nombre: 'Aceite Mixto',
          marca: 'Primor',
          categoria: 'Abarrotes',
          total_vendido: 2,
          unidades_con_costo: 1,
          ingreso_con_costo: 10,
          ingreso_total: 20,
          costo_total: 6,
          margen: 4,
          margen_pct: 40,
          unidades_sin_costo: 1,
          ingreso_sin_costo: 10,
        },
      ],
      mermasPorMotivo: [
        { motivo: 'Vencido', num_bajas: 1, cantidad_total: 4, costo_valorizado: 12 },
      ],
      stockCritico: [
        {
          id: 9,
          nombre: 'Leche Fresca',
          marca: 'Gloria',
          categoria: { nombre: 'Lácteos' },
          stock: 10,
          stock_vigente: 0,
          stock_vencido: 10,
          umbral_aplicado: 5,
        },
      ],
      umbralStock: 5,
    });

    // UTF-8 BOM obligatorio para Excel
    expect(csv.startsWith('\uFEFF')).toBe(true);
    // Símbolo oficial S/ (sin S./ ni S/.)
    expect(csv).not.toContain('S./');
    expect(csv).not.toContain('S/.');
    // Razón social real y período aplicado (nunca "MiniMarket" ni "EMPRESA DE PRUEBA")
    expect(csv).toContain('Empresa,Bodega Don Pepe SAC');
    expect(csv).not.toContain('MiniMarket');
    expect(csv).toContain('Del 10 de Mayo del 2026 al 11 de Mayo del 2026');
    // Resumen transparente: Ventas registradas vs Cobro confirmado vs Pendiente de verificar vs Dinero devuelto
    expect(csv).toContain('Ventas registradas,2,S/ 130.00');
    expect(csv).toContain('Cobro confirmado (Efectivo + Yape/Plin conciliado),2,S/ 100.00');
    expect(csv).toContain('Cobro confirmado: Efectivo,1,S/ 80.00');
    expect(csv).toContain('Cobro confirmado: Yape/Plin conciliado,1,S/ 20.00');
    expect(csv).toContain('Pendiente de verificar (Yape/Plin declarado),1,S/ 30.00');
    expect(csv).not.toContain('Entró:');
    expect(csv).toContain('Dinero devuelto: Devoluciones en efectivo (baja gaveta),1,S/ 15.00');
    expect(csv).toContain('Dinero devuelto: Extorno digital Yape/Plin (conserva gaveta),1,S/ 25.00');
    expect(csv).toContain('Abonos Yape/Plin vigentes (reutilizables),1,S/ 10.00');
    // Conciliación por Turno 80 + 50 = 130 con cruce de medianoche y Cobro confirmado S/ 100.00
    expect(csv).toContain('#42,María Quispe,Vendedor,Cerrado');
    expect(csv).toContain(',Sí,S/ 130.00,2026-05-10: S/ 80.00 | 2026-05-11: S/ 50.00,S/ 100.00,S/ 80.00,S/ 20.00,S/ 30.00');
    // Escapado RFC-4180 para comillas y comas en nombre de producto
    expect(csv).toContain('"Aceite ""Extra"", 1L"');
    // Margen 40.0% y Stock Crítico con 0 vendible / 10 vencido
    expect(csv).toContain('Aceite Mixto,Primor,Abarrotes,2,1,S/ 10.00,S/ 20.00,S/ 6.00,S/ 4.00,40.0%,1,S/ 10.00');
    expect(csv).toContain('Leche Fresca,Gloria,Lácteos,0,10,10,5');
  });

  it('refleja honestamente error de stock crítico en CSV sin fingir lista vacía', () => {
    const csv = construirCsvReportes({
      nombreEmpresa: 'Minimarket San Martín',
      filtroAplicado: { desde: '', hasta: '' },
      hoyIso: '2026-05-11',
      stockError: 'Error de red temporal',
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Error al cargar stock crítico: Error de red temporal');
    expect(construirEtiquetaPeriodo({ desde: '', hasta: '' }, '2026-05-11')).toContain('Todo el historial');
  });
});

describe('[Bloque 3][DEC-QA-01][CHG-11] barcodeService 3 estados y producto.controller.buscarInfoExterna', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retorna estado "encontrado" cuando una fuente halla el producto (incluso si una previa falló)', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 1,
          product: {
            product_name: '  Galleta Soda  ',
            brands: 'Field, Nabisco',
            categories: 'Snacks, Galletas',
            image_url: 'https://cdn.example/soda.jpg',
          },
        }),
      });

    const res = await barcodeService.buscarEnApisExternas('7750182001234', { fetchImpl: fetchMock });

    expect(res.estado).toBe('encontrado');
    expect(res.encontrado).toBe(true);
    expect(res.datos).toEqual({
      nombre: 'Galleta Soda',
      marca: 'Field',
      categorias_texto: 'Snacks, Galletas',
      imagen_url: 'https://cdn.example/soda.jpg',
    });
    expect(res.data).toEqual(res.datos);
    expect(res.fuentesFallidas).toEqual([barcodeService.FUENTES[0]]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retorna estado "no_encontrado" cuando al menos 1 fuente respondió sin error confirmando ausencia', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 0 }) })
      .mockRejectedValueOnce(new Error('fetch failed'));

    const res = await barcodeService.buscarEnApisExternas('7750000000001', { fetchImpl: fetchMock });

    expect(res.estado).toBe('no_encontrado');
    expect(res.encontrado).toBe(false);
    expect(res.datos).toBeNull();
    expect(res.fuentesFallidas).toEqual([barcodeService.FUENTES[0], barcodeService.FUENTES[2]]);
  });

  it('retorna estado "servicio_no_disponible" cuando TODAS las fuentes fallan por timeout/red/5xx', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(abortErr)
      .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) })
      .mockRejectedValueOnce(new Error('ETIMEDOUT'));

    const res = await barcodeService.buscarEnApisExternas('7750000000002', { fetchImpl: fetchMock });

    expect(res.estado).toBe('servicio_no_disponible');
    expect(res.encontrado).toBe(false);
    expect(res.datos).toBeNull();
    expect(res.fuentesFallidas).toEqual(barcodeService.FUENTES);
  });

  it('buscarInfoExterna rechaza formato inválido con 400 y propaga los 3 estados del servicio externo', async () => {
    const findOneSpy = vi.spyOn(models.Producto, 'findOne').mockResolvedValue(null);

    // Formato inválido -> 400
    for (const bad of ['123', 'abc12345', '123456789012345', '   ']) {
      const resBad = crearResMock();
      await productoController.buscarInfoExterna({ params: { codigo: bad } }, resBad);
      expect(resBad.statusCode, `codigo=${bad} debe dar 400`).toBe(400);
      expect(resBad.body.mensaje).toMatch(/6 y 14 dígitos/i);
    }
    expect(findOneSpy).not.toHaveBeenCalled();

    // Servicio no disponible -> 200 con estado explícito 'servicio_no_disponible'
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));
    const resOutage = crearResMock();
    await productoController.buscarInfoExterna({ params: { codigo: '7750182009999' } }, resOutage);
    expect(resOutage.statusCode).toBe(200);
    expect(resOutage.body).toMatchObject({
      ya_existe: false,
      encontrado: false,
      estado: 'servicio_no_disponible',
    });
    expect(resOutage.body.fuentesFallidas).toHaveLength(3);

    // No encontrado confirmado -> 200 con estado 'no_encontrado'
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
    const resNotFound = crearResMock();
    await productoController.buscarInfoExterna({ params: { codigo: '7750182008888' } }, resNotFound);
    expect(resNotFound.statusCode).toBe(200);
    expect(resNotFound.body).toMatchObject({
      ya_existe: false,
      encontrado: false,
      estado: 'no_encontrado',
    });
  });
});

describe('[Bloque 3][DEC-REP-02] reporte.controller.js — Yape/Plin conciliado/pendiente, devoluciones y conciliacionTurnos', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('resumenVentas y ventasPorMetodoPago aceptan desde/hasta y devuelven desglose Yape/Plin y devoluciones retrocompatible', async () => {
    const spyVenta = vi.spyOn(models.Venta, 'findAll').mockResolvedValueOnce([
      {
        total_ventas: '2',
        monto_total: '130.00',
        promedio_venta: '65.00',
        efectivo_total: '80.00',
        cantidad_efectivo: '1',
        yape_total: '50.00',
        cantidad_yape: '1',
        yape_conciliado: '20.00',
        cantidad_yape_conciliado: '1',
        yape_pendiente: '30.00',
        cantidad_yape_pendiente: '1',
        devuelto_efectivo: '25.00',
        cantidad_devuelto_efectivo: '1',
        devuelto_yape_extorno: '15.00',
        cantidad_devuelto_yape_extorno: '1',
        abono_yape_reutilizable: '10.00',
        cantidad_abono_yape_reutilizable: '1',
      },
    ]);

    const resResumen = crearResMock();
    await reporteController.resumenVentas({ query: { desde: '2026-05-10', hasta: '2026-05-10' } }, resResumen);
    expect(resResumen.statusCode).toBe(200);
    expect(resResumen.body).toEqual({
      total_ventas: 2,
      monto_total: 130,
      promedio_venta: 65,
      efectivo_total: 80,
      cantidad_efectivo: 1,
      yape_total: 50,
      cantidad_yape: 1,
      yape_conciliado: 20,
      cantidad_yape_conciliado: 1,
      yape_pendiente: 30,
      cantidad_yape_pendiente: 1,
      devuelto_efectivo: 25,
      cantidad_devuelto_efectivo: 1,
      devuelto_yape_extorno: 15,
      cantidad_devuelto_yape_extorno: 1,
      abono_yape_reutilizable: 10,
      cantidad_abono_yape_reutilizable: 1,
    });
    const whereResumen = spyVenta.mock.calls[0][0].where;
    expect(whereResumen.createdAt[Op.gte]).toEqual(inicioDiaPeru('2026-05-10'));
    expect(whereResumen.createdAt[Op.lt]).toEqual(finDiaPeruExclusivo('2026-05-10'));

    spyVenta.mockResolvedValueOnce([
      {
        metodo_pago: 'Yape',
        total_ventas: '2',
        monto_total: '50.00',
        yape_conciliado: '20.00',
        cantidad_yape_conciliado: '1',
        yape_pendiente: '30.00',
        cantidad_yape_pendiente: '1',
        devuelto_efectivo: '25.00',
        cantidad_devuelto_efectivo: '1',
        devuelto_yape_extorno: '15.00',
        cantidad_devuelto_yape_extorno: '1',
        abono_yape_reutilizable: '10.00',
        cantidad_abono_yape_reutilizable: '1',
      },
    ]);

    const resMet = crearResMock();
    await reporteController.recaudacionMetodoPago({ query: { desde: '2026-05-10', hasta: '2026-05-10' } }, resMet);
    expect(resMet.statusCode).toBe(200);
    expect(resMet.body).toEqual([
      {
        metodo_pago: 'Yape',
        total_ventas: 2,
        monto_total: 50,
        yape_conciliado: 20,
        cantidad_yape_conciliado: 1,
        yape_pendiente: 30,
        cantidad_yape_pendiente: 1,
        devuelto_efectivo: 25,
        cantidad_devuelto_efectivo: 1,
        devuelto_yape_extorno: 15,
        cantidad_devuelto_yape_extorno: 1,
        abono_yape_reutilizable: 10,
        cantidad_abono_yape_reutilizable: 1,
      },
    ]);
  });

  it('conciliacionTurnos valida fechas y turno_id con 400 y concilia turno nocturno 80 + 50 = 130 con cruza_medianoche: true', async () => {
    const spyQuery = vi.spyOn(models.sequelize, 'query');

    // Parámetros inválidos -> 400 sin tocar BD
    for (const badQuery of [
      { desde: '2026-02-30' },
      { desde: '2026-05-12', hasta: '2026-05-10' },
      { turno_id: '0' },
      { turno_id: '-2' },
      { turno_id: 'abc' },
      { turno_id: '1.5' },
    ]) {
      const resBad = crearResMock();
      await reporteController.conciliacionTurnos({ query: badQuery }, resBad);
      expect(resBad.statusCode, `query=${JSON.stringify(badQuery)} debe dar 400`).toBe(400);
    }
    expect(spyQuery).not.toHaveBeenCalled();

    // Caso turno nocturno 80 en D1 + 50 en D2 = 130
    spyQuery
      .mockResolvedValueOnce([
        {
          id: 7,
          usuario_id: 2,
          estado: 'Abierto',
          fecha_apertura: '2026-05-10T22:00:00.000-05:00',
          fecha_cierre: null,
          monto_apertura: '100.00',
          fecha_apertura_lima: '2026-05-10',
          fecha_cierre_lima: null,
          cajero_id: 2,
          cajero_nombre: 'Cajero Nocturno',
          cajero_rol: 'Vendedor',
        },
      ])
      .mockResolvedValueOnce([
        { turno_id: 7, fecha_lima: '2026-05-10', cantidad_ventas: 1, total: '80.00' },
        { turno_id: 7, fecha_lima: '2026-05-11', cantidad_ventas: 1, total: '50.00' },
      ])
      .mockResolvedValueOnce([
        {
          turno_id: 7,
          cantidad_ventas_turno: 2,
          total_ventas_turno: '130.00',
          efectivo_ventas: '80.00',
          yape_conciliado: '20.00',
          cantidad_yape_conciliado: 1,
          yape_pendiente: '30.00',
          cantidad_yape_pendiente: 1,
          devuelto_efectivo: '0.00',
          devuelto_yape_extorno: '0.00',
          abono_yape_reutilizable: '0.00',
        },
      ])
      .mockResolvedValueOnce([
        {
          turno_id: 7,
          ingresos_manuales: '0.00',
          egresos_manuales: '0.00',
          esperado_efectivo_mov: '180.00',
          esperado_yape_mov: '50.00',
          cantidad_movimientos: 3,
        },
      ]);

    const resOk = crearResMock();
    await reporteController.conciliacionTurnos(
      { query: { desde: '2026-05-10', hasta: '2026-05-11', turno_id: '7' } },
      resOk
    );

    expect(resOk.statusCode).toBe(200);
    expect(resOk.body).toHaveLength(1);
    expect(resOk.body[0]).toMatchObject({
      turno_id: 7,
      cajero: { id: 2, nombre: 'Cajero Nocturno', rol: 'Vendedor' },
      estado: 'Abierto',
      monto_apertura: 100,
      total_ventas_turno: 130,
      cruza_medianoche: true,
      desglose_por_dia: [
        { fecha_lima: '2026-05-10', cantidad_ventas: 1, total: 80 },
        { fecha_lima: '2026-05-11', cantidad_ventas: 1, total: 50 },
      ],
      efectivo_ventas: 80,
      yape_conciliado: 20,
      yape_pendiente: 30,
      ingresos_manuales: 0,
      egresos_manuales: 0,
      devuelto_efectivo: 0,
      devuelto_yape_extorno: 0,
      esperado_efectivo: 180,
      esperado_yape: 50,
    });
  });
});

describe('[Bloque 3][CHG-01][DEC-MSG-01][DEC-DAS-01] Verificación estática de participios, símbolo S/ y solo lectura Gerente', () => {
  const leerFuente = (relPath) => fs.readFileSync(path.join(repoRoot, relPath), 'utf8');

  it('CHG-01: ProductosPage y ProveedoresPage usan desactivado/reactivado sin desactivardo/reactivardo ni "${accion}do"', () => {
    for (const rel of [
      'client/src/modules/productos/ProductosPage.jsx',
      'client/src/modules/proveedores/ProveedoresPage.jsx',
    ]) {
      const src = leerFuente(rel);
      expect(src, `${rel} no debe contener "desactivardo"`).not.toMatch(/desactivardo/i);
      expect(src, `${rel} no debe contener "reactivardo"`).not.toMatch(/reactivardo/i);
      expect(src, `${rel} no debe interpolar \${accion}do`).not.toContain('${accion}do');
      expect(src, `${rel} debe usar participio "desactivado"`).toContain("'desactivado'");
      expect(src, `${rel} debe usar participio "reactivado"`).toContain("'reactivado'");
    }
  });

  it('DEC-MSG-01: todas las pantallas de Bloque 3 Reportes/Dashboard/Catálogo usan S/ sin S./ ni S/.', () => {
    const pantallas = [
      'client/src/modules/reportes/ReportesPage.jsx',
      'client/src/modules/dashboard/DashboardPage.jsx',
      'client/src/modules/productos/ProductosPage.jsx',
      'client/src/modules/proveedores/ProveedoresPage.jsx',
      'client/src/modules/inventario/InventarioPage.jsx',
      'client/src/modules/solicitudes/SolicitudesPage.jsx',
    ];
    for (const rel of pantallas) {
      const src = leerFuente(rel);
      expect(src, `${rel} no debe contener S./`).not.toMatch(/S\.\//);
      expect(src, `${rel} no debe contener S/.`).not.toMatch(/S\/\./);
    }
  });

  it('DEC-DAS-01: ProductosPage implementa modo solo lectura para Gerente', () => {
    const src = leerFuente('client/src/modules/productos/ProductosPage.jsx');
    expect(src).toMatch(/esSoloLectura\s*=\s*rol\s*===\s*'Gerente'/);
    expect(src).toContain('Modo solo lectura');
  });
});
