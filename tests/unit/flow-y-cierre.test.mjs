/**
 * tests/unit/flow-y-cierre.test.mjs
 *
 * Pruebas unitarias rigurosas del cierre final + Pasarela Flow Perú:
 *  - Firma HMAC-SHA256 Flow API (`generarFirmaFlow`, `construirParamsFirmadosFlow`),
 *    ordenamiento lexicográfico, exclusión de `s`/vacíos y cero fuga de secretos en config pública.
 *  - Invariante exacto en centavos de IGV + operación gravada en `calcularDesglose`
 *    sobre 50 importes conflictivos y múltiples tasas (`18%`, `10%`, `0%`).
 *  - Sello obligatorio `COMPROBANTE ANULADO — SIN VALOR` y prefijo `ANULADO_` en `comprobante.js`.
 *  - Coexistencia de `Flow Perú` (cobro confirmado) + `Yape` pendiente en `ReportesPage.jsx`
 *    (pantalla, CSV UTF-8 BOM y PDF binario real verificado por fila visual).
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

vi.mock('react', () => ({
  useState: () => [null, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useRef: () => ({ current: null }),
}));
vi.mock('jspdf', () => ({ jsPDF: function jsPDF() {} }));
vi.mock('jspdf-autotable', () => ({ default: () => {} }));
vi.mock('lucide-react', () => new Proxy({}, { get: () => () => null }));
vi.mock('../../client/src/utils/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../../client/src/context/StockSyncContext', () => ({ useStockSync: () => ({ stockVersion: 0 }) }));
vi.mock('../../client/src/hooks/useConfiguracion', () => ({ useConfiguracion: () => ({ config: null, cargando: false, error: '' }) }));
vi.mock('../../client/src/components/Breadcrumb', () => ({ default: () => null }));

import {
  calcularDesglose,
  construirHtmlComprobante,
  construirNombreArchivoComprobante,
} from '../../client/src/utils/comprobante.js';
import {
  resumirDineroConfirmado,
  construirCsvReportes,
  generarDocumentoPdfReportes,
} from '../../client/src/modules/reportes/ReportesPage.jsx';
import {
  extraerFilasTextoPdf,
  verificarFilasPdfDinero,
} from '../helpers/pdf-rows.mjs';

const require = createRequire(import.meta.url);
const flowService = require('../../server/services/flow.service.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const clientRequire = createRequire(path.join(repoRoot, 'client', 'package.json'));

function cargarJsPdfReal() {
  const { jsPDF: RealJsPDF } = clientRequire('jspdf');
  const autoTableMod = clientRequire('jspdf-autotable');
  const realAutoTable = autoTableMod.default || autoTableMod.autoTable || autoTableMod;
  return { RealJsPDF, realAutoTable };
}

describe('[Flow Perú] Firma HMAC-SHA256 y configuración pública sin secretos', () => {
  const origApiKey = process.env.FLOW_API_KEY;
  const origSecretKey = process.env.FLOW_SECRET_KEY;
  const origApiUrl = process.env.FLOW_API_URL;

  afterEach(() => {
    process.env.FLOW_API_KEY = origApiKey;
    process.env.FLOW_SECRET_KEY = origSecretKey;
    process.env.FLOW_API_URL = origApiUrl;
  });

  it('ordena claves alfabéticamente, ignora s/vacíos/null y coincide exactamente con crypto.createHmac', () => {
    const params = {
      zCampo: 'ultimo',
      amount: 40.5,
      apiKey: 'FAPI-SINTETICO-123',
      currency: 'PEN',
      email: 'cliente@prueba.pe',
      vacio: '',
      nulo: null,
      indefinido: undefined,
      s: 'firma-previa-que-debe-ignorarse',
    };
    const secret = 'SECRETO-SINTETICO-FLOW-XYZ';

    // Cadena canónica esperada ordenada alfabéticamente:
    // amount40.5apiKeyFAPI-SINTETICO-123currencyPENemailcliente@prueba.pezCampoultimo
    const canonicoEsperado =
      'amount40.5apiKeyFAPI-SINTETICO-123currencyPENemailcliente@prueba.pezCampoultimo';
    const expectedHmac = crypto
      .createHmac('sha256', secret)
      .update(canonicoEsperado, 'utf8')
      .digest('hex');

    const firma = flowService.generarFirmaFlow(params, secret);
    expect(firma).toBe(expectedHmac);

    const firmados = flowService.construirParamsFirmadosFlow(params, secret);
    expect(firmados).toEqual({
      zCampo: 'ultimo',
      amount: '40.5',
      apiKey: 'FAPI-SINTETICO-123',
      currency: 'PEN',
      email: 'cliente@prueba.pe',
      s: expectedHmac,
    });
    expect(Object.prototype.hasOwnProperty.call(firmados, 'vacio')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(firmados, 'nulo')).toBe(false);
  });

  it('obtenerConfigPublicaFlow jamás expone apiKey ni secretKey', () => {
    process.env.FLOW_API_KEY = 'CLAVE-SECRETA-NO-EXPONER';
    process.env.FLOW_SECRET_KEY = 'SECRETO-PRIVADO-NO-EXPONER';
    process.env.FLOW_API_URL = 'https://sandbox.flow.cl/api';

    const cfg = flowService.obtenerConfigPublicaFlow();
    const serializado = JSON.stringify(cfg);

    expect(cfg).toEqual({
      habilitado: true,
      moneda: 'PEN',
      ambiente: 'sandbox',
      metodo_pago_defecto: 9,
    });
    expect(serializado).not.toContain('CLAVE-SECRETA-NO-EXPONER');
    expect(serializado).not.toContain('SECRETO-PRIVADO-NO-EXPONER');
  });
});

describe('[Hueco #5] Comprobante exacto en centavos y sello obligatorio en copias Anuladas', () => {
  it('mantiene invariante gravadaCentavos + igvCentavos === totalCentavos en 50 importes conflictivos', () => {
    const montosConflictivos = [
      '0.01', '0.02', '0.10', '0.20', '0.99', '1.00', '1.10', '1.99', '2.50', '3.30',
      '5.55', '7.77', '9.99', '10.01', '12.34', '14.90', '15.25', '19.99', '25.00', '33.33',
      '40.00', '49.99', '50.01', '75.50', '80.00', '99.95', '100.00', '118.00', '125.49', '199.90',
      '250.33', '300.07', '415.89', '500.00', '699.99', '700.00', '700.01', '750.55', '888.88', '999.99',
      '1000.01', '1234.56', '1500.00', '2345.67', '3456.78', '4567.89', '5432.10', '7890.12', '9876.54', '12345.67',
    ];

    for (const tasa of [0.18, 0.10, 0]) {
      for (const monto of montosConflictivos) {
        const res = calcularDesglose(
          {
            monto_total: monto,
            detalles: [{ cantidad: 1, precio_unitario: monto, subtotal: monto, producto: { nombre: 'Item' } }],
          },
          tasa
        );
        const totalCents = Math.round(res.total * 100);
        const baseCents = Math.round((tasa > 0 ? res.gravada : res.inafecta) * 100);
        const igvCents = Math.round(res.igv * 100);
        expect(baseCents + igvCents).toBe(totalCents);
      }
    }
  });

  it('genera nombre ANULADO_ y sello COMPROBANTE ANULADO — SIN VALOR cuando estado=Anulada, y lo omite si Completada', () => {
    const empresa = {
      nombre: 'Bodega Sol SAC',
      ruc: '20100047218',
      direccion: 'Av. Lima 100',
      telefono: '01-5551000',
      serieBoleta: 'B001',
    };
    const ventaBase = {
      id: 42,
      tipo_comprobante: 'Boleta',
      serie_comprobante: 'B001',
      numero_comprobante: 42,
      metodo_pago: 'Flow',
      flow_order: 9123456,
      monto_total: '40.00',
      createdAt: '2026-12-02T15:00:00Z',
      detalles: [
        { cantidad: 2, precio_unitario: '20.00', subtotal: '40.00', producto_nombre_snapshot: 'Aceite 1L' },
      ],
    };

    const archivoNormal = construirNombreArchivoComprobante({ ...ventaBase, estado: 'Completada' }, empresa);
    const htmlNormal = construirHtmlComprobante({
      venta: { ...ventaBase, estado: 'Completada' },
      empresa,
      igvRate: 0.18,
    });
    expect(archivoNormal).toBe('boleta_interna_B001-00000042.pdf');
    expect(htmlNormal).not.toContain('COMPROBANTE ANULADO');
    expect(htmlNormal).toContain('Flow Perú (Orden #9123456)');

    const archivoAnulado = construirNombreArchivoComprobante({ ...ventaBase, estado: 'Anulada' }, empresa);
    const htmlAnulado = construirHtmlComprobante({
      venta: {
        ...ventaBase,
        estado: 'Anulada',
        motivo_anulacion: 'Devolución de prueba Flow',
        anulado_en: '2026-12-02T16:00:00Z',
      },
      empresa,
      igvRate: 0.18,
    });
    expect(archivoAnulado).toBe('ANULADO_boleta_interna_B001-00000042.pdf');
    expect(htmlAnulado).toContain('COMPROBANTE ANULADO — SIN VALOR');
    expect(htmlAnulado).toContain('Motivo: Devolución de prueba Flow');
    expect(htmlAnulado).toContain('ESTADO: ANULADA');
  });
});

describe('[Reportes Flow + Yape] Coexistencia de Cobro confirmado (Flow S/ 40) y Pendiente (Yape S/ 25)', () => {
  it('clasifica S/ 40 Flow en Cobro confirmado y S/ 25 Yape declarado en Pendiente de verificar en pantalla, CSV y PDF real', () => {
    const resumen = {
      total_ventas: 2,
      monto_total: 65,
      promedio_venta: 32.5,
      efectivo_total: 0,
      cantidad_efectivo: 0,
      flow_total: 40,
      cantidad_flow: 1,
      yape_conciliado: 0,
      cantidad_yape_conciliado: 0,
      yape_pendiente: 25,
      cantidad_yape_pendiente: 1,
      devuelto_efectivo: 0,
      cantidad_devuelto_efectivo: 0,
      devuelto_yape_extorno: 0,
      cantidad_devuelto_yape_extorno: 0,
      devuelto_flow: 0,
      cantidad_devuelto_flow: 0,
      abono_yape_reutilizable: 0,
      cantidad_abono_yape_reutilizable: 0,
    };

    const dinero = resumirDineroConfirmado(resumen);
    expect(dinero.ventas_registradas).toBe(65);
    expect(dinero.cobro_confirmado).toBe(40);
    expect(dinero.flow_confirmado).toBe(40);
    expect(dinero.pendiente_verificar).toBe(25);

    const csv = construirCsvReportes({
      nombreEmpresa: 'Bodega Flow SAC',
      filtroAplicado: { desde: '2026-12-01', hasta: '2026-12-02' },
      hoyIso: '2026-12-02',
      resumen,
      metodoPago: [
        { metodo_pago: 'Flow', total_ventas: 1, monto_total: 40, devuelto_efectivo: 0, devuelto_flow: 0 },
        { metodo_pago: 'Yape', total_ventas: 1, monto_total: 25, yape_conciliado: 0, yape_pendiente: 25, devuelto_efectivo: 0, devuelto_yape_extorno: 0, abono_yape_reutilizable: 0 },
      ],
    });
    expect(csv).toContain('Cobro confirmado (Efectivo + Flow + Yape/Plin conciliado),1,S/ 40.00');
    expect(csv).toContain('Cobro confirmado: Pasarelas digitales,1,S/ 40.00');
    expect(csv).toContain('Pendiente de verificar (Yape/Plin declarado),1,S/ 25.00');

    const { RealJsPDF, realAutoTable } = cargarJsPdfReal();
    const doc = generarDocumentoPdfReportes({
      nombreEmpresa: 'Bodega Flow SAC',
      filtroAplicado: { desde: '2026-12-01', hasta: '2026-12-02' },
      hoyIso: '2026-12-02',
      ahora: new Date('2026-12-02T20:00:00Z'),
      resumen,
      jsPDFClass: RealJsPDF,
      autoTableFn: realAutoTable,
    });
    const pdfBuf = Buffer.from(doc.output('arraybuffer'));
    const filas = extraerFilasTextoPdf(pdfBuf);
    const verif = verificarFilasPdfDinero(filas, {
      ventasRegistradas: 'S/ 65.00',
      cobroConfirmado: 'S/ 40.00',
      pendienteVerificar: 'S/ 25.00',
      cantidadVentas: 2,
    });
    expect(verif.filaCobroConfirmado).toContain('S/ 40.00');
    expect(verif.filaPendienteVerificar).toContain('S/ 25.00');
  });
});
