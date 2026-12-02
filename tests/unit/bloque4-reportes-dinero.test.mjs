/**
 * tests/unit/bloque4-reportes-dinero.test.mjs
 *
 * Bloque 4 · Criterios 3 y 4 de Reportes:
 * - Criterio 3: Dinero declarado vs Dinero confirmado (Ventas registradas,
 *   Cobro confirmado, Pendiente de verificar [Yape declarado] y Dinero devuelto),
 *   eliminando por completo cualquier etiqueta "Entró" para Yape pendiente.
 * - Criterio 4: Fidelidad real de exportación PDF y CSV leyendo exclusivamente de
 *   filtroAplicado (nunca de inputs sin aplicar), texto Latin-1 seguro para jsPDF
 *   Helvetica, conciliación nocturna 80 + 50 = 130 y auditoría no bloqueante.
 */

import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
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
  resumirDineroConfirmado,
  construirCsvReportes,
  construirEtiquetaPeriodo,
  generarDocumentoPdfReportes,
  registrarAuditoriaExportacion,
  sanitizarTextoPdf,
} from '../../client/src/modules/reportes/ReportesPage.jsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');
const clientRequire = createRequire(path.join(repoRoot, 'client', 'package.json'));

function cargarJsPdfReal() {
  const { jsPDF: RealJsPDF } = clientRequire('jspdf');
  const autoTableMod = clientRequire('jspdf-autotable');
  const realAutoTable = autoTableMod.default || autoTableMod.autoTable || autoTableMod;
  return { RealJsPDF, realAutoTable };
}

/**
 * Extrae las cadenas literales entre paréntesis de los operadores PDF (Tj / TJ)
 * decodificadas en Latin-1 (WinAnsi) para verificar fidelidad textual real del PDF.
 */
function extraerTextoPdfLatin1(doc) {
  const buf = Buffer.from(doc.output('arraybuffer'));
  const raw = buf.toString('latin1');
  const fragmentos = [];
  const regexLiteral = /\(((?:\\.|[^\\()])*)\)\s*Tj/g;
  let match;
  while ((match = regexLiteral.exec(raw)) !== null) {
    const limpio = match[1]
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    fragmentos.push(limpio);
  }
  return { raw, texto: fragmentos.join('\n') };
}

describe('[Bloque 4][Criterio 3] resumirDineroConfirmado — escenario exacto S/ 25 Yape pendiente vs conciliado', () => {
  it('con 1 venta Yape pendiente de S/ 25.00: Ventas registradas S/ 25.00 (1), Cobro confirmado S/ 0.00, Pendiente S/ 25.00', () => {
    const res = resumirDineroConfirmado({
      total_ventas: 1,
      monto_total: 25,
      promedio_venta: 25,
      efectivo_total: 0,
      cantidad_efectivo: 0,
      yape_total: 25,
      cantidad_yape: 1,
      yape_conciliado: 0,
      cantidad_yape_conciliado: 0,
      yape_pendiente: 25,
      cantidad_yape_pendiente: 1,
      devuelto_efectivo: 0,
      cantidad_devuelto_efectivo: 0,
      devuelto_yape_extorno: 0,
      cantidad_devuelto_yape_extorno: 0,
      abono_yape_reutilizable: 0,
      cantidad_abono_yape_reutilizable: 0,
    });

    expect(res).toEqual({
      ventas_registradas: 25,
      cantidad_ventas: 1,
      ticket_promedio: 25,
      cobro_confirmado: 0,
      cantidad_cobro_confirmado: 0,
      efectivo_confirmado: 0,
      cantidad_efectivo: 0,
      yape_conciliado: 0,
      cantidad_yape_conciliado: 0,
      pendiente_verificar: 25,
      cantidad_pendiente_verificar: 1,
      devuelto_efectivo: 0,
      cantidad_devuelto_efectivo: 0,
      devuelto_yape_extorno: 0,
      cantidad_devuelto_yape_extorno: 0,
      abono_yape_vigente: 0,
      cantidad_abono_yape_vigente: 0,
      dinero_devuelto_total: 0,
      cantidad_dinero_devuelto: 0,
    });
  });

  it('tras conciliar esa misma venta Yape de S/ 25.00: Cobro confirmado sube a S/ 25.00 y Pendiente baja a S/ 0.00', () => {
    const res = resumirDineroConfirmado({
      total_ventas: 1,
      monto_total: 25,
      promedio_venta: 25,
      efectivo_total: 0,
      cantidad_efectivo: 0,
      yape_total: 25,
      cantidad_yape: 1,
      yape_conciliado: 25,
      cantidad_yape_conciliado: 1,
      yape_pendiente: 0,
      cantidad_yape_pendiente: 0,
      devuelto_efectivo: 0,
      cantidad_devuelto_efectivo: 0,
      devuelto_yape_extorno: 0,
      cantidad_devuelto_yape_extorno: 0,
      abono_yape_reutilizable: 0,
      cantidad_abono_yape_reutilizable: 0,
    });

    expect(res.ventas_registradas).toBe(25);
    expect(res.cantidad_ventas).toBe(1);
    expect(res.cobro_confirmado).toBe(25);
    expect(res.cantidad_cobro_confirmado).toBe(1);
    expect(res.efectivo_confirmado).toBe(0);
    expect(res.yape_conciliado).toBe(25);
    expect(res.pendiente_verificar).toBe(0);
    expect(res.cantidad_pendiente_verificar).toBe(0);
  });

  it('tolera null/undefined sin NaN y suma Efectivo + Yape conciliado sin contar Yape pendiente ni abonos', () => {
    const vacio = resumirDineroConfirmado(null);
    expect(vacio.ventas_registradas).toBe(0);
    expect(vacio.cobro_confirmado).toBe(0);
    expect(vacio.pendiente_verificar).toBe(0);
    expect(vacio.dinero_devuelto_total).toBe(0);

    const mixto = resumirDineroConfirmado({
      total_ventas: 3,
      monto_total: 130,
      promedio_venta: 43.33,
      efectivo_total: 80,
      cantidad_efectivo: 1,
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
    });
    expect(mixto.ventas_registradas).toBe(130);
    expect(mixto.cobro_confirmado).toBe(100);
    expect(mixto.pendiente_verificar).toBe(30);
    expect(mixto.dinero_devuelto_total).toBe(40);
    expect(mixto.abono_yape_vigente).toBe(10);
  });
});

describe('[Bloque 4][Criterio 3 & 4] construirCsvReportes — S/ 25 antes/después, turno medianoche 80+50=130 y período aplicado', () => {
  it('refleja exactamente S/ 25 pendiente vs conciliado sin etiquetar nunca "Entró"', () => {
    const csvPendiente = construirCsvReportes({
      nombreEmpresa: 'Bodega Santa Rosa EIRL',
      filtroAplicado: { desde: '2026-06-15', hasta: '2026-06-15' },
      hoyIso: '2026-06-15',
      resumen: {
        total_ventas: 1,
        monto_total: 25,
        promedio_venta: 25,
        efectivo_total: 0,
        cantidad_efectivo: 0,
        yape_conciliado: 0,
        cantidad_yape_conciliado: 0,
        yape_pendiente: 25,
        cantidad_yape_pendiente: 1,
      },
    });

    expect(csvPendiente.startsWith('\uFEFF')).toBe(true);
    expect(csvPendiente).toContain('Ventas registradas,1,S/ 25.00');
    expect(csvPendiente).toContain('Cobro confirmado (Efectivo + Yape conciliado),0,S/ 0.00');
    expect(csvPendiente).toContain('Cobro confirmado: Efectivo,0,S/ 0.00');
    expect(csvPendiente).toContain('Cobro confirmado: Yape conciliado,0,S/ 0.00');
    expect(csvPendiente).toContain('Pendiente de verificar (Yape declarado),1,S/ 25.00');
    expect(csvPendiente).not.toMatch(/Entr[óo]/i);
    expect(csvPendiente).not.toContain('S./');
    expect(csvPendiente).not.toContain('S/.');

    const csvConciliado = construirCsvReportes({
      nombreEmpresa: 'Bodega Santa Rosa EIRL',
      filtroAplicado: { desde: '2026-06-15', hasta: '2026-06-15' },
      hoyIso: '2026-06-15',
      resumen: {
        total_ventas: 1,
        monto_total: 25,
        promedio_venta: 25,
        efectivo_total: 0,
        cantidad_efectivo: 0,
        yape_conciliado: 25,
        cantidad_yape_conciliado: 1,
        yape_pendiente: 0,
        cantidad_yape_pendiente: 0,
      },
    });

    expect(csvConciliado).toContain('Ventas registradas,1,S/ 25.00');
    expect(csvConciliado).toContain('Cobro confirmado (Efectivo + Yape conciliado),1,S/ 25.00');
    expect(csvConciliado).toContain('Cobro confirmado: Yape conciliado,1,S/ 25.00');
    expect(csvConciliado).toContain('Pendiente de verificar (Yape declarado),0,S/ 0.00');
    expect(csvConciliado).not.toMatch(/Entr[óo]/i);
  });

  it('exporta turno nocturno 80 + 50 = 130 con devoluciones, Yape pendiente y período aplicado exacto 2026-06-15 al 2026-06-16', () => {
    const csv = construirCsvReportes({
      nombreEmpresa: 'Minimarket El Sol SAC',
      filtroAplicado: { desde: '2026-06-15', hasta: '2026-06-16' },
      hoyIso: '2026-06-20',
      resumen: {
        total_ventas: 3,
        monto_total: 130,
        promedio_venta: 43.33,
        efectivo_total: 80,
        cantidad_efectivo: 1,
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
          turno_id: 99,
          cajero: { id: 4, nombre: 'Rosa Quispe', rol: 'Vendedor' },
          estado: 'Cerrado',
          fecha_apertura: '2026-06-15T22:30:00-05:00',
          fecha_cierre: '2026-06-16T01:15:00-05:00',
          cruza_medianoche: true,
          total_ventas_turno: 130,
          desglose_por_dia: [
            { fecha_lima: '2026-06-15', cantidad_ventas: 1, total: 80 },
            { fecha_lima: '2026-06-16', cantidad_ventas: 2, total: 50 },
          ],
          efectivo_ventas: 80,
          yape_conciliado: 20,
          yape_pendiente: 30,
          ingresos_manuales: 0,
          egresos_manuales: 0,
          devuelto_efectivo: 15,
          devuelto_yape_extorno: 25,
          esperado_efectivo: 165,
          esperado_yape: 25,
        },
      ],
    });

    expect(csv).toContain('Período aplicado,Del 15 de Junio del 2026 al 16 de Junio del 2026 (2026-06-15 al 2026-06-16)');
    expect(csv).not.toContain('2026-06-20');
    expect(csv).toContain('Total turno,Desglose por día (Lima),Cobro confirmado');
    expect(csv).toContain(
      '#99,Rosa Quispe,Vendedor,Cerrado,2026-06-15T22:30:00-05:00,2026-06-16T01:15:00-05:00,Sí,S/ 130.00,2026-06-15: S/ 80.00 | 2026-06-16: S/ 50.00,S/ 100.00,S/ 80.00,S/ 20.00,S/ 30.00'
    );
    expect(csv).toContain('Dinero devuelto: Devoluciones en efectivo (baja gaveta),1,S/ 15.00');
    expect(csv).toContain('Dinero devuelto: Extorno digital Yape (conserva gaveta),1,S/ 25.00');
    expect(csv).toContain('Abonos Yape vigentes (reutilizables),1,S/ 10.00');
  });
});

describe('[Bloque 4][Criterio 4] generarDocumentoPdfReportes — PDF real jsPDF Latin-1, S/ 25, medianoche 80+50=130 y auditoría', () => {
  it('sanitizarTextoPdf elimina emojis y símbolos >0xFF preservando tildes y ñ para Helvetica WinAnsi', () => {
    expect(sanitizarTextoPdf('Bodega Sol ✓ ⚠️ — Período · Año 2026')).toBe(
      'Bodega Sol - Período | Año 2026'
    );
  });

  it('genera PDF real válido (%PDF-) con texto Latin-1 limpio (sin mojibake UTF-16BE), período aplicado, S/ 25 y turno 80+50=130', () => {
    const { RealJsPDF, realAutoTable } = cargarJsPdfReal();

    const docPendiente = generarDocumentoPdfReportes({
      nombreEmpresa: 'Bodega El Sol ✓ ⚠️ SAC',
      filtroAplicado: { desde: '2026-06-15', hasta: '2026-06-16' },
      hoyIso: '2026-06-16',
      ahora: new Date('2026-06-16T15:30:00Z'),
      resumen: {
        total_ventas: 1,
        monto_total: 25,
        promedio_venta: 25,
        efectivo_total: 0,
        cantidad_efectivo: 0,
        yape_conciliado: 0,
        cantidad_yape_conciliado: 0,
        yape_pendiente: 25,
        cantidad_yape_pendiente: 1,
        devuelto_efectivo: 0,
        cantidad_devuelto_efectivo: 0,
        devuelto_yape_extorno: 0,
        cantidad_devuelto_yape_extorno: 0,
        abono_yape_reutilizable: 0,
        cantidad_abono_yape_reutilizable: 0,
      },
      conciliacionTurnos: [
        {
          turno_id: 12,
          cajero: { id: 2, nombre: 'Lucía Paredes', rol: 'Vendedor' },
          estado: 'Cerrado',
          cruza_medianoche: true,
          total_ventas_turno: 130,
          desglose_por_dia: [
            { fecha_lima: '2026-06-15', cantidad_ventas: 1, total: 80 },
            { fecha_lima: '2026-06-16', cantidad_ventas: 1, total: 50 },
          ],
          efectivo_ventas: 80,
          yape_conciliado: 20,
          yape_pendiente: 30,
          devuelto_efectivo: 15,
          devuelto_yape_extorno: 25,
          esperado_efectivo: 165,
          esperado_yape: 25,
        },
      ],
      margenProductos: [
        {
          producto_id: 1,
          nombre: 'Café Premium — 250g',
          marca: 'Andino',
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
      stockCritico: [
        {
          id: 5,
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
      jsPDFClass: RealJsPDF,
      autoTableFn: realAutoTable,
    });

    const { raw, texto } = extraerTextoPdfLatin1(docPendiente);
    expect(raw.startsWith('%PDF-')).toBe(true);
    // Cero cadenas corruptas UTF-16BE con bytes nulos entre letras
    expect(raw).not.toContain('\x00P\x00e\x00r');
    expect(raw).not.toContain('\x00B\x00o\x00d');

    // Encabezado + empresa sin emojis + período aplicado exacto
    expect(texto).toContain('Bodega El Sol SAC');
    expect(texto).toContain('Período aplicado: Del 15 de Junio del 2026 al 16 de Junio del 2026 (2026-06-15 al 2026-06-16)');

    // Bloque financiero (S/ 25 pendiente -> Cobro confirmado S/ 0.00, Pendiente S/ 25.00)
    expect(texto).toContain('Ventas registradas');
    expect(texto).toContain('Cobro confirmado (Efectivo + Yape conciliado)');
    expect(texto).toContain('Pendiente de verificar (Yape declarado)');
    expect(texto).toContain('Dinero devuelto: Efectivo (baja gaveta)');
    expect(texto).toContain('Dinero devuelto: Extorno digital Yape (conserva gaveta)');
    expect(texto).toContain('S/ 25.00');
    expect(texto).toContain('S/ 0.00');
    expect(texto).not.toMatch(/Entr[óo]/i);
    expect(texto).not.toContain('S./');
    expect(texto).not.toContain('S/.');

    // Conciliación por turno 80 + 50 = 130 con cruce de medianoche (sin cortes de línea en montos)
    expect(texto).toContain('Conciliación por Turno (cruce de medianoche)');
    expect(texto).toContain('Total turno');
    expect(texto).toContain('Cruza medianoche');
    expect(texto).toContain('S/ 130.00');
    expect(texto).toContain('2026-06-15: S/ 80.00 | 2026-06-16: S/ 50.00');
    expect(texto).toContain('Confirmado: S/ 100.00');
    expect(texto).toContain('Pend. verificar: S/ 30.00');
    expect(texto).toContain('Efectivo: S/ 15.00');
    expect(texto).toContain('Extorno Yape: S/ 25.00');

    // Margen por Producto (con exclusión sin costo) y Stock Crítico
    expect(texto).toContain('Margen por Producto');
    expect(texto).toContain('Fuera del cálculo de margen (sin costo registrado): 1 unidad(es) | S/ 10.00 de ingreso');
    expect(texto).toContain('Stock Crítico (umbral global: 5)');
    expect(texto).toContain('Leche Fresca');

    // Verifica transición tras conciliar S/ 25 + período "Todo el historial" sin fechas aplicadas
    const docConciliado = generarDocumentoPdfReportes({
      nombreEmpresa: 'Bodega El Sol SAC',
      filtroAplicado: { desde: '', hasta: '' },
      hoyIso: '2026-06-16',
      ahora: new Date('2026-06-16T15:30:00Z'),
      resumen: {
        total_ventas: 1,
        monto_total: 25,
        promedio_venta: 25,
        efectivo_total: 0,
        cantidad_efectivo: 0,
        yape_conciliado: 25,
        cantidad_yape_conciliado: 1,
        yape_pendiente: 0,
        cantidad_yape_pendiente: 0,
      },
      jsPDFClass: RealJsPDF,
      autoTableFn: realAutoTable,
    });
    const { texto: textoConc } = extraerTextoPdfLatin1(docConciliado);
    expect(textoConc).toContain('Período aplicado: Todo el historial');
    expect(textoConc).toContain('Cobro confirmado (Efectivo + Yape conciliado)\n1\nS/ 25.00');
    expect(textoConc).toContain('Pendiente de verificar (Yape declarado)\n0\nS/ 0.00');
    expect(textoConc).not.toMatch(/Entr[óo]/i);
    expect(construirEtiquetaPeriodo({ desde: '', hasta: '' }, '2026-06-16')).toContain('Todo el historial');
  });

  it('registrarAuditoriaExportacion envía payload exacto con filtroAplicado para PDF/CSV y nunca lanza si falla', async () => {
    const postOk = vi.fn().mockResolvedValue({ status: 201 });
    registrarAuditoriaExportacion('PDF', { desde: '2026-06-15', hasta: '2026-06-16' }, { post: postOk });
    registrarAuditoriaExportacion('CSV', { desde: '', hasta: '' }, { post: postOk });

    expect(postOk).toHaveBeenCalledTimes(2);
    expect(postOk).toHaveBeenNthCalledWith(1, '/logs-acceso/exportacion', {
      formato: 'PDF',
      modulo: 'Reportes',
      filtro_desde: '2026-06-15',
      filtro_hasta: '2026-06-16',
      incluye_datos_personales: false,
    });
    expect(postOk).toHaveBeenNthCalledWith(2, '/logs-acceso/exportacion', {
      formato: 'CSV',
      modulo: 'Reportes',
      filtro_desde: null,
      filtro_hasta: null,
      incluye_datos_personales: false,
    });

    // No bloqueante cuando el endpoint rechaza
    const postFail = vi.fn().mockRejectedValue(new Error('503 temporary'));
    expect(() =>
      registrarAuditoriaExportacion('PDF', { desde: '2026-06-15', hasta: '2026-06-16' }, { post: postFail })
    ).not.toThrow();
    await Promise.resolve();
  });
});

describe('[Bloque 4] Verificación estática de ReportesPage.jsx (cero "Entró", filtroAplicado exclusivo y auditoría)', () => {
  const src = fs.readFileSync(
    path.join(repoRoot, 'client', 'src', 'modules', 'reportes', 'ReportesPage.jsx'),
    'utf8'
  );

  it('elimina por completo "Entró: Yape pendiente" y cualquier etiqueta "Entró" en pantalla, PDF y CSV', () => {
    expect(src).not.toMatch(/Entr[óo]:/i);
    expect(src).not.toMatch(/Qué dinero entr[óo]/i);
    expect(src).not.toMatch(/S\.\//);
    expect(src).not.toMatch(/S\/\./);
  });

  it('generarPDF y exportarCSV leen solo de datosRef.current (filtroAplicado) y disparan auditoría de exportación', () => {
    const matchPdf = src.match(/const generarPDF = async \(\) => \{[\s\S]*?\n  \};/);
    const matchCsv = src.match(/const exportarCSV = \(\) => \{[\s\S]*?\n  \};/);

    expect(matchPdf).toBeTruthy();
    expect(matchCsv).toBeTruthy();

    expect(matchPdf[0]).toContain('datosRef.current');
    expect(matchPdf[0]).toContain('d.filtroAplicado');
    expect(matchPdf[0]).not.toContain('fechaInicio');
    expect(matchPdf[0]).not.toContain('fechaHasta');
    expect(matchPdf[0]).toContain("registrarAuditoriaExportacion('PDF', d.filtroAplicado)");

    expect(matchCsv[0]).toContain('datosRef.current');
    expect(matchCsv[0]).toContain('d.filtroAplicado');
    expect(matchCsv[0]).not.toContain('fechaInicio');
    expect(matchCsv[0]).not.toContain('fechaHasta');
    expect(matchCsv[0]).toContain("registrarAuditoriaExportacion('CSV', d.filtroAplicado)");
  });

  it('muestra aviso visual cuando el filtro fue modificado sin aplicar sin deshabilitar las exportaciones', () => {
    expect(src).toContain('Filtro modificado sin aplicar — las exportaciones usarán el período consultado');
    expect(src).toMatch(/exportarDeshabilitado\s*=\s*generando \|\| loading \|\| refreshing \|\| Boolean\(error\)/);
  });
});
