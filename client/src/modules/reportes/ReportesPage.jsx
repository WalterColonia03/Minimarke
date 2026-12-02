import { useState, useEffect, useCallback, useRef } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Download,
  FileSpreadsheet,
  Loader2,
  FileText,
  ShoppingCart,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  RefreshCw,
  Moon,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import api from '../../utils/axios';
import { fechaLocalISO, formatFechaHora } from '../../utils/format';
import { useStockSync } from '../../context/StockSyncContext';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import Breadcrumb from '../../components/Breadcrumb';

// Tope de años hacia atrás para el filtro de fechas: bloquea valores
// absurdos tecleados a mano (ej. 13/4/1978) sin depender de que el
// navegador respete min/max en un <input type="date"> escrito a mano.
const AÑOS_HISTORIAL_MAXIMO = 10;

const MESES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

function formatFecha(dia) {
  if (!dia) return '';
  if (typeof dia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dia)) {
    const [, mm, dd] = dia.split('-');
    return `${dd}/${mm}`;
  }
  const date = new Date(dia + 'T00:00:00');
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatFechaCompleta(dia) {
  if (!dia) return '';
  if (typeof dia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dia)) {
    const [yy, mm, dd] = dia.split('-').map(Number);
    return `${dd} de ${MESES_ES[mm - 1]} del ${yy}`;
  }
  const date = new Date(dia + 'T00:00:00');
  return `${date.getDate()} de ${MESES_ES[date.getMonth()]} del ${date.getFullYear()}`;
}

function formatSoles(valor) {
  const num = Number(valor ?? 0);
  return `S/ ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
}

function formatEntero(valor) {
  const num = Number(valor ?? 0);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export function construirEtiquetaPeriodo(filtroAplicado = {}, hoyIso = fechaLocalISO(new Date())) {
  const desde = filtroAplicado?.desde || '';
  const hasta = filtroAplicado?.hasta || '';
  if (!desde && !hasta) {
    return `Todo el historial hasta el ${formatFechaCompleta(hoyIso)}`;
  }
  return `Del ${desde ? formatFechaCompleta(desde) : 'inicio'} al ${hasta ? formatFechaCompleta(hasta) : formatFechaCompleta(hoyIso)}`;
}

function escaparCeldaCsv(valor) {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor);
  if (/[",\r\n]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

function lineaCsv(celdas) {
  return celdas.map(escaparCeldaCsv).join(',');
}

/**
 * Construye el CSV UTF-8 con BOM (\uFEFF) para Excel reproduciendo exactamente
 * los totales y tablas visibles en Reportes (DEC-REP-03).
 * Exportada como función pura para pruebas unitarias directas.
 */
export function construirCsvReportes({
  nombreEmpresa = '',
  filtroAplicado = { desde: '', hasta: '' },
  resumen = null,
  ventasPorDia = [],
  metodoPago = [],
  conciliacionTurnos = [],
  productosTop = [],
  margenProductos = [],
  mermasPorMotivo = [],
  stockCritico = [],
  umbralStock = 5,
  stockError = '',
  hoyIso = fechaLocalISO(new Date()),
} = {}) {
  const r = resumen || {};
  const lineas = [];

  // Encabezado
  lineas.push(lineaCsv(['REPORTE DE VENTAS Y CONCILIACIÓN']));
  lineas.push(lineaCsv(['Empresa', nombreEmpresa || 'Establecimiento sin nombre configurado']));
  lineas.push(lineaCsv(['Período aplicado', construirEtiquetaPeriodo(filtroAplicado, hoyIso)]));
  lineas.push('');

  // Resumen de Ventas y Recaudación (Qué dinero entró vs Qué se devolvió)
  lineas.push(lineaCsv(['RESUMEN DE VENTAS Y RECAUDACIÓN']));
  lineas.push(lineaCsv(['Indicador', 'Cantidad', 'Monto']));
  lineas.push(lineaCsv(['Total de Ventas Completadas', formatEntero(r.total_ventas), formatSoles(r.monto_total)]));
  lineas.push(lineaCsv(['Ticket Promedio', '', formatSoles(r.promedio_venta)]));
  lineas.push(lineaCsv(['Entró: Efectivo (ventas completadas)', formatEntero(r.cantidad_efectivo), formatSoles(r.efectivo_total)]));
  lineas.push(lineaCsv(['Entró: Yape Conciliado', formatEntero(r.cantidad_yape_conciliado), formatSoles(r.yape_conciliado)]));
  lineas.push(lineaCsv(['Entró: Yape Pendiente de verificar', formatEntero(r.cantidad_yape_pendiente), formatSoles(r.yape_pendiente)]));
  lineas.push(lineaCsv(['Devoluciones en Efectivo (bajan gaveta)', formatEntero(r.cantidad_devuelto_efectivo), formatSoles(r.devuelto_efectivo)]));
  lineas.push(lineaCsv(['Extorno Digital Yape (conserva gaveta)', formatEntero(r.cantidad_devuelto_yape_extorno), formatSoles(r.devuelto_yape_extorno)]));
  lineas.push(lineaCsv(['Abono Yape Vigente (reutilizable)', formatEntero(r.cantidad_abono_yape_reutilizable), formatSoles(r.abono_yape_reutilizable)]));
  lineas.push('');

  // Conciliación por Turno (cruce de medianoche)
  lineas.push(lineaCsv(['CONCILIACIÓN POR TURNO (CRUCE DE MEDIANOCHE)']));
  lineas.push(lineaCsv([
    'Turno',
    'Cajero',
    'Rol',
    'Estado',
    'Apertura',
    'Cierre',
    'Cruza medianoche',
    'Ventas Turno',
    'Desglose por día (Lima)',
    'Efectivo Ventas',
    'Yape Conciliado',
    'Yape Pendiente',
    'Ingresos Manuales',
    'Egresos Manuales',
    'Devuelto Efectivo',
    'Devuelto Extorno Yape',
    'Esperado Efectivo',
    'Esperado Yape',
  ]));
  for (const t of conciliacionTurnos) {
    const desgloseTexto = (t.desglose_por_dia || [])
      .map((d) => `${d.fecha_lima}: ${formatSoles(d.total)}`)
      .join(' · ');
    lineas.push(lineaCsv([
      `#${t.turno_id}`,
      t.cajero?.nombre || '',
      t.cajero?.rol || '',
      t.estado || '',
      t.fecha_apertura || '',
      t.fecha_cierre || 'En curso',
      t.cruza_medianoche ? 'Sí' : 'No',
      formatSoles(t.total_ventas_turno),
      desgloseTexto || 'Sin ventas',
      formatSoles(t.efectivo_ventas),
      formatSoles(t.yape_conciliado),
      formatSoles(t.yape_pendiente),
      formatSoles(t.ingresos_manuales),
      formatSoles(t.egresos_manuales),
      formatSoles(t.devuelto_efectivo),
      formatSoles(t.devuelto_yape_extorno),
      formatSoles(t.esperado_efectivo),
      formatSoles(t.esperado_yape),
    ]));
  }
  lineas.push('');

  // Ventas por Día (America/Lima)
  lineas.push(lineaCsv(['VENTAS POR DÍA (AMERICA/LIMA)']));
  lineas.push(lineaCsv(['Fecha', 'Ventas', 'Monto Total']));
  for (const v of ventasPorDia) {
    lineas.push(lineaCsv([
      v.fecha || '',
      formatEntero(v.total_ventas),
      formatSoles(v.monto_total),
    ]));
  }
  lineas.push('');

  // Ventas por Método de Pago
  lineas.push(lineaCsv(['VENTAS POR MÉTODO DE PAGO']));
  lineas.push(lineaCsv([
    'Método',
    'Ventas',
    'Monto Total',
    'Yape Conciliado',
    'Yape Pendiente',
    'Devuelto Efectivo',
    'Extorno Yape',
    'Abono Yape Vigente',
  ]));
  for (const m of metodoPago) {
    lineas.push(lineaCsv([
      m.metodo_pago || '',
      formatEntero(m.total_ventas),
      formatSoles(m.monto_total),
      formatSoles(m.yape_conciliado),
      formatSoles(m.yape_pendiente),
      formatSoles(m.devuelto_efectivo),
      formatSoles(m.devuelto_yape_extorno),
      formatSoles(m.abono_yape_reutilizable),
    ]));
  }
  lineas.push('');

  // Top 10 Productos
  lineas.push(lineaCsv(['TOP 10 PRODUCTOS MÁS VENDIDOS']));
  lineas.push(lineaCsv(['#', 'Producto', 'Marca', 'Unidades Vendidas', 'Ingresos Totales']));
  productosTop.forEach((p, i) => {
    lineas.push(lineaCsv([
      i + 1,
      p.nombre || '',
      p.marca || '',
      formatEntero(p.total_vendido),
      formatSoles(p.ingreso_total),
    ]));
  });
  lineas.push('');

  // Margen por Producto
  lineas.push(lineaCsv(['MARGEN POR PRODUCTO']));
  lineas.push(lineaCsv([
    'Producto',
    'Marca',
    'Categoría',
    'Vendido',
    'Unidades Con Costo',
    'Ingreso Con Costo',
    'Ingreso Total',
    'Costo Total',
    'Margen',
    'Margen s/ Venta %',
    'Unidades Sin Costo',
    'Ingreso Sin Costo',
  ]));
  for (const p of margenProductos) {
    const uCon = formatEntero(p.unidades_con_costo ?? p.total_vendido);
    const uSin = formatEntero(p.unidades_sin_costo);
    const ingCon = Number(p.ingreso_con_costo ?? p.ingreso_total ?? 0);
    const margenPct =
      p.margen_pct !== null && p.margen_pct !== undefined && Number.isFinite(Number(p.margen_pct))
        ? `${Number(p.margen_pct).toFixed(1)}%`
        : '—';
    lineas.push(lineaCsv([
      p.nombre || '',
      p.marca || '',
      p.categoria || '—',
      formatEntero(p.total_vendido),
      uCon,
      formatSoles(ingCon),
      formatSoles(p.ingreso_total),
      formatSoles(p.costo_total),
      ingCon > 0 ? formatSoles(p.margen) : '—',
      margenPct,
      uSin,
      formatSoles(p.ingreso_sin_costo),
    ]));
  }
  lineas.push('');

  // Mermas por Motivo
  lineas.push(lineaCsv(['MERMAS POR MOTIVO']));
  lineas.push(lineaCsv(['Motivo', 'N° Bajas', 'Cantidad Total', 'Costo Valorizado']));
  for (const m of mermasPorMotivo) {
    lineas.push(lineaCsv([
      m.motivo || '',
      formatEntero(m.num_bajas),
      formatEntero(m.cantidad_total),
      formatSoles(m.costo_valorizado),
    ]));
  }
  lineas.push('');

  // Stock Crítico
  lineas.push(lineaCsv([`STOCK CRÍTICO (UMBRAL GLOBAL: ${umbralStock})`]));
  if (stockError) {
    lineas.push(lineaCsv(['Estado', `Error al cargar stock crítico: ${stockError}`]));
  } else {
    lineas.push(lineaCsv(['Producto', 'Marca', 'Categoría', 'Stock Vendible', 'Stock Físico', 'Stock Vencido', 'Mínimo Aplicado']));
    for (const p of stockCritico) {
      const stockVigente = formatEntero(p.stock_vigente ?? p.stock);
      const stockFisico = formatEntero(p.stock ?? stockVigente);
      const stockVencido = formatEntero(p.stock_vencido ?? Math.max(0, stockFisico - stockVigente));
      lineas.push(lineaCsv([
        p.nombre || '',
        p.marca || '',
        p.categoria?.nombre || '—',
        stockVigente,
        stockFisico,
        stockVencido,
        formatEntero(p.umbral_aplicado),
      ]));
    }
  }

  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

export default function ReportesPage() {
  const { stockVersion } = useStockSync();
  const configHook = useConfiguracion();

  // Consume useConfiguracion() compatible con Bloque 3 ({ config, cargando, error, recargar })
  // y con el formato previo ({ empresa }) sin caer jamás en 'MiniMarket' ni 'EMPRESA DE PRUEBA'.
  const nombreEmpresaConfig = (
    configHook?.config?.nombre_empresa ||
    (configHook?.empresa?.nombre && configHook.empresa.nombre !== 'EMPRESA DE PRUEBA'
      ? configHook.empresa.nombre
      : '')
  ).trim();

  const [resumen, setResumen] = useState(null);
  const [ventasPorDia, setVentasPorDia] = useState([]);
  const [metodoPago, setMetodoPago] = useState([]);
  const [conciliacionTurnos, setConciliacionTurnos] = useState([]);
  const [productosTop, setProductosTop] = useState([]);
  const [margenProductos, setMargenProductos] = useState([]);
  const [mermasPorMotivo, setMermasPorMotivo] = useState([]);

  // Inputs editables en el formulario de filtros
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  // Snapshot inmutable del último filtro aplicado con éxito (usado por PDF y CSV)
  const [filtroAplicado, setFiltroAplicado] = useState({ desde: '', hasta: '' });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);
  const [exportError, setExportError] = useState('');
  const datosRef = useRef(null);

  const fechaHoy = fechaLocalISO(new Date());
  const fechaMinima = (() => {
    const hoy = new Date();
    return fechaLocalISO(new Date(hoy.getFullYear() - AÑOS_HISTORIAL_MAXIMO, hoy.getMonth(), hoy.getDate()));
  })();

  // Stock crítico (4 estados: cargando | error + Reintentar | vacío real | tabla)
  const [stockCritico, setStockCritico] = useState([]);
  const [umbral, setUmbral] = useState(5);
  const [umbralInput, setUmbralInput] = useState('5');
  const [cargandoStock, setCargandoStock] = useState(true);
  const [stockCargado, setStockCargado] = useState(false);
  const [stockError, setStockError] = useState('');

  const cargarDatos = useCallback(async ({ esRefresco = false, desde, hasta } = {}) => {
    const desdeUsar = desde !== undefined ? desde : fechaInicio;
    const hastaUsar = hasta !== undefined ? hasta : fechaHasta;

    if (desdeUsar && hastaUsar && desdeUsar > hastaUsar) {
      setError('La fecha "Desde" no puede ser posterior a la fecha "Hasta"');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if ((desdeUsar && (desdeUsar < fechaMinima || desdeUsar > fechaHoy)) ||
        (hastaUsar && (hastaUsar < fechaMinima || hastaUsar > fechaHoy))) {
      setError(`Las fechas deben estar entre ${formatFechaCompleta(fechaMinima)} y ${formatFechaCompleta(fechaHoy)}`);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (esRefresco) setRefreshing(true);
    else setLoading(true);
    setError('');
    setExportError('');

    try {
      const params = {};
      if (desdeUsar) params.fecha_inicio = desdeUsar;
      if (hastaUsar) params.fecha_hasta = hastaUsar;

      const [rRes, rDia, rMet, rTop, rMargen, rMermas, rTurnos] = await Promise.all([
        api.get('/reportes/ventas/resumen', { params }),
        api.get('/reportes/ventas/por-dia', { params }),
        api.get('/reportes/ventas/por-metodo-pago', { params }),
        api.get('/reportes/ventas/productos-top', { params: { ...params, limite: 10 } }),
        api.get('/reportes/margen/productos', { params }),
        api.get('/reportes/inventario/mermas-por-motivo', { params }),
        api.get('/reportes/conciliacion-turnos', { params }),
      ]);

      setResumen(rRes.data);
      setVentasPorDia(Array.isArray(rDia.data) ? rDia.data : []);
      setMetodoPago(Array.isArray(rMet.data) ? rMet.data : []);
      setProductosTop(Array.isArray(rTop.data) ? rTop.data : []);
      setMargenProductos(Array.isArray(rMargen.data) ? rMargen.data : []);
      setMermasPorMotivo(Array.isArray(rMermas.data) ? rMermas.data : []);
      setConciliacionTurnos(Array.isArray(rTurnos.data) ? rTurnos.data : []);
      setFiltroAplicado({ desde: desdeUsar, hasta: hastaUsar });
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cargar reportes');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fechaInicio, fechaHasta, fechaMinima, fechaHoy]);

  // Carga inicial única al montar (sin disparar por cada tecla en los inputs de fecha).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { cargarDatos({ esRefresco: false, desde: '', hasta: '' }); }, []);

  // Snapshot inmutable solo con datos ya cargados y filtroAplicado (NUNCA inputs sin aplicar).
  useEffect(() => {
    datosRef.current = {
      resumen,
      ventasPorDia,
      metodoPago,
      conciliacionTurnos,
      productosTop,
      margenProductos,
      mermasPorMotivo,
      filtroAplicado,
      stockCritico,
      umbral,
      stockError,
      nombreEmpresa: nombreEmpresaConfig,
    };
  }, [
    resumen,
    ventasPorDia,
    metodoPago,
    conciliacionTurnos,
    productosTop,
    margenProductos,
    mermasPorMotivo,
    filtroAplicado,
    stockCritico,
    umbral,
    stockError,
    nombreEmpresaConfig,
  ]);

  const cargarStockCritico = useCallback(async (u, silencioso = false) => {
    if (!silencioso) setCargandoStock(true);
    setStockError('');
    try {
      const { data } = await api.get('/reportes/inventario/stock-critico', { params: { umbral: u } });
      setStockCritico(Array.isArray(data) ? data : []);
      setStockCargado(true);
    } catch (err) {
      setStockError(err.response?.data?.mensaje || 'No se pudo cargar el stock crítico');
      setStockCargado(false);
    } finally {
      if (!silencioso) setCargandoStock(false);
    }
  }, []);

  useEffect(() => { cargarStockCritico(umbral); }, [cargarStockCritico, umbral]);

  // La carga inicial ya la hace el efecto de arriba (ligado a `umbral`); este
  // solo reacciona a cambios de stock posteriores, en silencio.
  const primeraCargaStockRef = useRef(true);
  useEffect(() => {
    if (primeraCargaStockRef.current) { primeraCargaStockRef.current = false; return; }
    cargarStockCritico(umbral, true);
  }, [stockVersion, cargarStockCritico, umbral]);

  const aplicarUmbral = () => {
    const val = parseInt(umbralInput, 10);
    if (!isNaN(val) && val >= 0) {
      setUmbral(val);
    }
  };

  const handleLimpiarFiltros = () => {
    setFechaInicio('');
    setFechaHasta('');
    cargarDatos({ esRefresco: true, desde: '', hasta: '' });
  };

  const exportarDeshabilitado = generando || loading || refreshing || Boolean(error);

  const generarPDF = async () => {
    if (exportarDeshabilitado) return;
    setGenerando(true);
    setExportError('');
    try {
      const d = datosRef.current;
      if (!d) throw new Error('No hay datos cargados para generar el PDF');

      const hoy = new Date();
      const hoyIso = fechaLocalISO(hoy);
      const tituloFecha = `Reporte: ${construirEtiquetaPeriodo(d.filtroAplicado, hoyIso)}`;
      const nombreNegocio = d.nombreEmpresa || 'Establecimiento (sin nombre configurado)';

      const doc = new jsPDF();
      let y = 20;

      const asegurarEspacio = (necesario = 35) => {
        if (y + necesario > 272) {
          doc.addPage();
          y = 20;
        }
      };

      // Encabezado
      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0);
      doc.text(nombreNegocio, 105, y, { align: 'center' });
      y += 8;
      doc.setFontSize(14);
      doc.text('Reporte de Ventas y Conciliación', 105, y, { align: 'center' });
      y += 7;
      doc.setFontSize(9.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100);
      doc.text(tituloFecha, 105, y, { align: 'center' });
      y += 12;

      // ─── Resumen y Recaudación ──────────────────────────────────────────────
      doc.setTextColor(0);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text('Resumen de Ventas, Recaudación y Devoluciones', 14, y);
      y += 4;
      const r = d.resumen || {};
      autoTable(doc, {
        startY: y,
        head: [['Concepto', 'Cantidad', 'Monto']],
        body: [
          ['Total de Ventas Completadas', String(formatEntero(r.total_ventas)), formatSoles(r.monto_total)],
          ['Ticket Promedio', '—', formatSoles(r.promedio_venta)],
          ['Entró: Efectivo (ventas completadas)', String(formatEntero(r.cantidad_efectivo)), formatSoles(r.efectivo_total)],
          ['Entró: Yape Conciliado', String(formatEntero(r.cantidad_yape_conciliado)), formatSoles(r.yape_conciliado)],
          ['Entró: Yape Pendiente de verificar', String(formatEntero(r.cantidad_yape_pendiente)), formatSoles(r.yape_pendiente)],
          ['Devoluciones en Efectivo (bajan gaveta)', String(formatEntero(r.cantidad_devuelto_efectivo)), formatSoles(r.devuelto_efectivo)],
          ['Extorno Digital Yape (conserva gaveta)', String(formatEntero(r.cantidad_devuelto_yape_extorno)), formatSoles(r.devuelto_yape_extorno)],
          ['Abono Yape Vigente (reutilizable)', String(formatEntero(r.cantidad_abono_yape_reutilizable)), formatSoles(r.abono_yape_reutilizable)],
        ],
        theme: 'striped',
        headStyles: { fillColor: [99, 102, 241] },
        styles: { fontSize: 8.5 },
        margin: { left: 14, right: 14 },
      });
      y = doc.lastAutoTable.finalY + 10;

      // ─── Conciliación por Turno ─────────────────────────────────────────────
      if (d.conciliacionTurnos?.length > 0) {
        asegurarEspacio(45);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Conciliación por Turno (cruce de medianoche)', 14, y);
        y += 4;
        autoTable(doc, {
          startY: y,
          head: [['Turno', 'Cajero', 'Estado', 'Ventas Turno', 'Desglose por Día (Lima)', 'Yape Conc. / Pend.', 'Devoluciones', 'Esperado Caja']],
          body: d.conciliacionTurnos.map((t) => {
            const desglose = (t.desglose_por_dia || [])
              .map((dia) => `${dia.fecha_lima}: ${formatSoles(dia.total)}`)
              .join('\n');
            const etiquetaTurno = `#${t.turno_id}${t.cruza_medianoche ? '\n(Cruza medianoche)' : ''}`;
            return [
              etiquetaTurno,
              t.cajero?.nombre || '',
              t.estado || '',
              formatSoles(t.total_ventas_turno),
              desglose || 'Sin ventas',
              `Conc.: ${formatSoles(t.yape_conciliado)}\nPend.: ${formatSoles(t.yape_pendiente)}`,
              `Efec.: ${formatSoles(t.devuelto_efectivo)}\nExtorno: ${formatSoles(t.devuelto_yape_extorno)}`,
              `Efec.: ${formatSoles(t.esperado_efectivo)}\nYape: ${formatSoles(t.esperado_yape)}`,
            ];
          }),
          theme: 'striped',
          headStyles: { fillColor: [79, 70, 229] },
          styles: { fontSize: 7.5 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Ventas por día ────────────────────────────────────────────────────
      if (d.ventasPorDia?.length > 0) {
        asegurarEspacio(40);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Ventas por Día (America/Lima)', 14, y);
        y += 4;
        autoTable(doc, {
          startY: y,
          head: [['Fecha', 'Ventas', 'Monto Total']],
          body: d.ventasPorDia.map((v) => [
            formatFecha(v.fecha),
            String(formatEntero(v.total_ventas)),
            formatSoles(v.monto_total),
          ]),
          theme: 'striped',
          headStyles: { fillColor: [99, 102, 241] },
          styles: { fontSize: 9 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Ventas por método de pago ─────────────────────────────────────────
      if (d.metodoPago?.length > 0) {
        asegurarEspacio(40);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Ventas por Método de Pago', 14, y);
        y += 4;
        autoTable(doc, {
          startY: y,
          head: [['Método', 'Ventas', 'Monto Total', 'Yape Conciliado', 'Yape Pendiente', 'Devoluciones']],
          body: d.metodoPago.map((m) => [
            m.metodo_pago,
            String(formatEntero(m.total_ventas)),
            formatSoles(m.monto_total),
            m.metodo_pago === 'Yape' ? formatSoles(m.yape_conciliado) : '—',
            m.metodo_pago === 'Yape' ? formatSoles(m.yape_pendiente) : '—',
            m.metodo_pago === 'Yape'
              ? `Efec.: ${formatSoles(m.devuelto_efectivo)} · Ext.: ${formatSoles(m.devuelto_yape_extorno)}`
              : formatSoles(m.devuelto_efectivo),
          ]),
          theme: 'striped',
          headStyles: { fillColor: [99, 102, 241] },
          styles: { fontSize: 8.5 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Top productos ─────────────────────────────────────────────────────
      if (d.productosTop?.length > 0) {
        asegurarEspacio(45);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Top 10 Productos Más Vendidos', 14, y);
        y += 4;
        autoTable(doc, {
          startY: y,
          head: [['#', 'Producto', 'Marca', 'Unidades', 'Ingresos']],
          body: d.productosTop.map((p, i) => [
            String(i + 1),
            p.nombre || '',
            p.marca || '',
            String(formatEntero(p.total_vendido)),
            formatSoles(p.ingreso_total),
          ]),
          theme: 'striped',
          headStyles: { fillColor: [99, 102, 241] },
          styles: { fontSize: 9 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Margen por producto ───────────────────────────────────────────────
      if (d.margenProductos?.length > 0) {
        asegurarEspacio(50);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Margen por Producto', 14, y);
        y += 5;

        const pdfUnidadesSinCosto = d.margenProductos.reduce((acc, p) => acc + (Number(p.unidades_sin_costo) || 0), 0);
        const pdfIngresoSinCosto = d.margenProductos.reduce((acc, p) => acc + (Number(p.ingreso_sin_costo) || 0), 0);
        if (pdfUnidadesSinCosto > 0) {
          doc.setFontSize(8.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(180, 83, 9);
          doc.text(
            `Fuera del cálculo de margen (sin costo registrado): ${pdfUnidadesSinCosto} unidad(es) · ${formatSoles(pdfIngresoSinCosto)} de ingreso`,
            14,
            y
          );
          doc.setTextColor(0);
          y += 4;
        }

        autoTable(doc, {
          startY: y,
          head: [['Producto', 'Marca', 'Categoría', 'Vendido', 'Ingreso c/costo', 'Costo', 'Margen', 'Margen s/ Venta %', 'Sin costo']],
          body: d.margenProductos.map((p) => {
            const uSin = Number(p.unidades_sin_costo) || 0;
            const ingCon = Number(p.ingreso_con_costo ?? p.ingreso_total ?? 0);
            const ingSin = Number(p.ingreso_sin_costo ?? 0);
            const margenPctTexto = p.margen_pct !== null && p.margen_pct !== undefined && Number.isFinite(Number(p.margen_pct))
              ? `${Number(p.margen_pct).toFixed(1)}%`
              : '—';
            return [
              p.nombre || '',
              p.marca || '',
              p.categoria || '—',
              String(formatEntero(p.total_vendido)),
              formatSoles(ingCon),
              formatSoles(p.costo_total),
              ingCon > 0 ? formatSoles(p.margen) : '—',
              margenPctTexto,
              uSin > 0 ? `${uSin} ud(s) · ${formatSoles(ingSin)}` : '—',
            ];
          }),
          theme: 'striped',
          headStyles: { fillColor: [16, 185, 129] },
          styles: { fontSize: 7.5 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Mermas por motivo ─────────────────────────────────────────────────
      if (d.mermasPorMotivo?.length > 0) {
        asegurarEspacio(45);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0);
        doc.text('Mermas por Motivo', 14, y);
        y += 4;
        autoTable(doc, {
          startY: y,
          head: [['Motivo', 'N° Bajas', 'Cantidad Total', 'Costo Valorizado']],
          body: d.mermasPorMotivo.map((m) => [
            m.motivo || '',
            String(formatEntero(m.num_bajas)),
            String(formatEntero(m.cantidad_total)),
            formatSoles(m.costo_valorizado),
          ]),
          theme: 'striped',
          headStyles: { fillColor: [239, 68, 68] },
          styles: { fontSize: 9 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      }

      // ─── Stock Crítico (DEC-REP-03) ────────────────────────────────────────
      asegurarEspacio(45);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0);
      doc.text(`Stock Crítico (umbral global: ${d.umbral})`, 14, y);
      y += 5;
      if (d.stockError) {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(185, 28, 28);
        doc.text(`No disponible al momento de exportar: ${d.stockError}`, 14, y);
        doc.setTextColor(0);
        y += 8;
      } else if (d.stockCritico?.length > 0) {
        autoTable(doc, {
          startY: y,
          head: [['Producto', 'Marca', 'Categoría', 'Stock Vendible', 'Stock Físico / Vencido', 'Mínimo Aplicado']],
          body: d.stockCritico.map((p) => {
            const stockVigente = formatEntero(p.stock_vigente ?? p.stock);
            const stockFisico = formatEntero(p.stock ?? stockVigente);
            const stockVencido = formatEntero(p.stock_vencido ?? Math.max(0, stockFisico - stockVigente));
            return [
              p.nombre || '',
              p.marca || '',
              p.categoria?.nombre || '—',
              `${stockVigente} vendible`,
              stockVencido > 0 ? `${stockFisico} físico (${stockVencido} venc.)` : `${stockFisico} físico`,
              String(formatEntero(p.umbral_aplicado)),
            ];
          }),
          theme: 'striped',
          headStyles: { fillColor: [217, 119, 6] },
          styles: { fontSize: 8 },
          margin: { left: 14, right: 14 },
        });
        y = doc.lastAutoTable.finalY + 10;
      } else {
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(4, 120, 87);
        doc.text('Sin productos por debajo del umbral configurado.', 14, y);
        doc.setTextColor(0);
        y += 8;
      }

      // ─── Footer en todas las páginas ───────────────────────────────────────
      const totalPaginas = doc.getNumberOfPages();
      const pieTexto = `Generado el ${hoy.toLocaleDateString('es-PE')} a las ${hoy.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;
      for (let i = 1; i <= totalPaginas; i += 1) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(140);
        doc.text(`${pieTexto} · Página ${i} de ${totalPaginas}`, 105, 288, { align: 'center' });
      }

      doc.save('reporte_ventas.pdf');
    } catch (err) {
      setExportError(err?.message ? `No se pudo generar el PDF: ${err.message}` : 'No se pudo generar el reporte PDF. Intenta nuevamente.');
    } finally {
      setGenerando(false);
    }
  };

  const exportarCSV = () => {
    if (exportarDeshabilitado) return;
    setExportError('');
    let url = null;
    try {
      const d = datosRef.current;
      if (!d) throw new Error('No hay datos cargados para exportar CSV');

      const hoyIso = fechaLocalISO(new Date());
      const csv = construirCsvReportes({
        nombreEmpresa: d.nombreEmpresa,
        filtroAplicado: d.filtroAplicado,
        resumen: d.resumen,
        ventasPorDia: d.ventasPorDia,
        metodoPago: d.metodoPago,
        conciliacionTurnos: d.conciliacionTurnos,
        productosTop: d.productosTop,
        margenProductos: d.margenProductos,
        mermasPorMotivo: d.mermasPorMotivo,
        stockCritico: d.stockCritico,
        umbralStock: d.umbral,
        stockError: d.stockError,
        hoyIso,
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `reporte_ventas_${hoyIso}.csv`;
      document.body.appendChild(enlace);
      enlace.click();
      document.body.removeChild(enlace);
    } catch (err) {
      setExportError(err?.message ? `No se pudo exportar CSV: ${err.message}` : 'No se pudo exportar el archivo CSV.');
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#6366f1]" />
          <span className="text-sm text-gray-400">Cargando reportes...</span>
        </div>
      </div>
    );
  }

  const totalUnidadesSinCosto = margenProductos.reduce(
    (acc, p) => acc + (Number(p.unidades_sin_costo) || 0),
    0
  );
  const totalIngresoSinCosto = margenProductos.reduce(
    (acc, p) => acc + (Number(p.ingreso_sin_costo) || 0),
    0
  );
  const totalIngresoConCosto = margenProductos.reduce(
    (acc, p) => acc + (Number(p.ingreso_con_costo ?? p.ingreso_total) || 0),
    0
  );
  const totalIngresoVentasMargen = margenProductos.reduce(
    (acc, p) => acc + (Number(p.ingreso_total) || 0),
    0
  );

  const hayFiltrosSinAplicar =
    fechaInicio !== filtroAplicado.desde || fechaHasta !== filtroAplicado.hasta;
  const etiquetaPeriodoAplicado = construirEtiquetaPeriodo(filtroAplicado, fechaHoy);

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Reportes' }]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Reporte de Ventas</h1>
          <p className="mt-1 text-sm text-gray-500">
            Conciliación por día calendario (America/Lima), por turno y exportación en PDF / CSV
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportarCSV}
            disabled={exportarDeshabilitado}
            className="flex items-center gap-2 rounded-lg border border-emerald-600 bg-white px-4 py-2.5 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Exportar CSV (Excel)
          </button>
          <button
            type="button"
            onClick={generarPDF}
            disabled={exportarDeshabilitado}
            className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generando ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {generando ? 'Generando...' : 'Descargar Reporte PDF'}
          </button>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{exportError}</span>
          </div>
          <button
            type="button"
            onClick={() => setExportError('')}
            className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Cerrar
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Desde</label>
            <input
              type="date" value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              min={fechaMinima}
              max={fechaHasta || fechaHoy}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Hasta</label>
            <input
              type="date" value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              min={fechaInicio || fechaMinima}
              max={fechaHoy}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <button
            type="button"
            onClick={() => cargarDatos({ esRefresco: true, desde: fechaInicio, hasta: fechaHasta })}
            disabled={refreshing}
            className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
          >
            {refreshing && <Loader2 className="h-4 w-4 animate-spin" />}
            Aplicar filtros
          </button>
          <button
            type="button"
            onClick={handleLimpiarFiltros}
            disabled={refreshing}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-500 transition-colors hover:bg-gray-50 disabled:opacity-50"
          >
            Limpiar
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <span>
            Período aplicado: <strong className="text-gray-700">{etiquetaPeriodoAplicado}</strong>
          </span>
          {hayFiltrosSinAplicar && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">
              Hay cambios sin aplicar (PDF y CSV usan el período aplicado)
            </span>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => cargarDatos({ esRefresco: true, desde: fechaInicio, hasta: fechaHasta })}
            disabled={refreshing}
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Mientras haya un error de filtro, no se muestran reportes con datos
          viejos/por defecto — Stock Crítico, más abajo, es independiente del
          rango de fechas y tiene su propio manejo de 4 estados. */}
      {!error && (
      <>
      {/* ─── Resumen ──────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-gray-500">Total de Ventas</p>
              <p className="mt-1 text-3xl font-bold text-gray-800">{formatEntero(resumen?.total_ventas)}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50">
              <ShoppingCart className="h-5 w-5 text-[#6366f1]" />
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-gray-500">Ingresos Totales</p>
              <p className="mt-1 text-3xl font-bold text-gray-800">{formatSoles(resumen?.monto_total)}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
              <DollarSign className="h-5 w-5 text-emerald-500" />
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm text-gray-500">Ticket Promedio</p>
              <p className="mt-1 text-3xl font-bold text-gray-800">{formatSoles(resumen?.promedio_venta)}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-50">
              <TrendingUp className="h-5 w-5 text-amber-500" />
            </div>
          </div>
        </div>
      </div>

      {/* ─── DEC-REP-02: Qué dinero entró vs Qué dinero se devolvió ───────────── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50">
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
            </div>
            <div>
              <h2 className="font-semibold text-gray-700">Qué dinero entró</h2>
              <p className="text-xs text-gray-400">Ventas completadas en el período (Yape separado por conciliación)</p>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-700">Efectivo</p>
                <p className="text-xs text-gray-400">{formatEntero(resumen?.cantidad_efectivo)} venta(s)</p>
              </div>
              <p className="text-lg font-bold text-gray-800">{formatSoles(resumen?.efectivo_total)}</p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50/50 px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-gray-700">Yape</p>
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    Conciliado
                  </span>
                </div>
                <p className="text-xs text-gray-500">{formatEntero(resumen?.cantidad_yape_conciliado)} venta(s) verificadas</p>
              </div>
              <p className="text-lg font-bold text-emerald-700">{formatSoles(resumen?.yape_conciliado)}</p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-gray-700">Yape</p>
                  <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    Pendiente de verificar
                  </span>
                </div>
                <p className="text-xs text-amber-700">
                  {formatEntero(resumen?.cantidad_yape_pendiente)} venta(s) aún sin confirmación bancaria/supervisor
                </p>
              </div>
              <p className="text-lg font-bold text-amber-800">{formatSoles(resumen?.yape_pendiente)}</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50">
              <ArrowUpRight className="h-4 w-4 text-red-600" />
            </div>
            <div>
              <h2 className="font-semibold text-gray-700">Qué dinero se devolvió</h2>
              <p className="text-xs text-gray-400">Anulaciones registradas diferenciando impacto en gaveta vs canal digital</p>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-red-100 bg-red-50/50 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-700">Devoluciones en efectivo</p>
                <p className="text-xs text-red-600">
                  Bajan la gaveta física · {formatEntero(resumen?.cantidad_devuelto_efectivo)} anulación(es)
                </p>
              </div>
              <p className="text-lg font-bold text-red-700">{formatSoles(resumen?.devuelto_efectivo)}</p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-700">Extorno digital Yape</p>
                <p className="text-xs text-indigo-700">
                  Conserva la gaveta física · {formatEntero(resumen?.cantidad_devuelto_yape_extorno)} anulación(es)
                </p>
              </div>
              <p className="text-lg font-bold text-indigo-700">{formatSoles(resumen?.devuelto_yape_extorno)}</p>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-gray-700">Abonos Yape vigentes (reutilizables)</p>
                <p className="text-xs text-gray-500">
                  Sin devolución de dinero · {formatEntero(resumen?.cantidad_abono_yape_reutilizable)} abono(s) vigente(s)
                </p>
              </div>
              <p className="text-lg font-bold text-gray-800">{formatSoles(resumen?.abono_yape_reutilizable)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ─── DEC-REP-02: Conciliación por Turno (cruce de medianoche) ─────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-indigo-500" />
              <h2 className="font-semibold text-gray-700">Conciliación por Turno (cruce de medianoche)</h2>
            </div>
            <p className="mt-0.5 text-xs text-gray-400">
              Los reportes diarios cortan a medianoche (America/Lima), mientras Historial de Caja agrupa el turno completo. Esta tabla concilia ambos cortes.
            </p>
          </div>
          <div className="flex items-center gap-1 text-sm text-gray-400">
            <FileText className="h-4 w-4" />
            <span>Se incluirá en PDF y CSV</span>
          </div>
        </div>
        {conciliacionTurnos.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-indigo-600 text-white">
                  <th className="px-4 py-3 font-medium">Turno / Cajero</th>
                  <th className="px-4 py-3 font-medium">Horario</th>
                  <th className="px-4 py-3 font-medium text-right">Ventas del Turno</th>
                  <th className="px-4 py-3 font-medium">Desglose por Día (Lima)</th>
                  <th className="px-4 py-3 font-medium">Yape (Conc. vs Pend.)</th>
                  <th className="px-4 py-3 font-medium">Devoluciones</th>
                  <th className="px-4 py-3 font-medium text-right">Esperado Caja</th>
                </tr>
              </thead>
              <tbody>
                {conciliacionTurnos.map((t, i) => (
                  <tr key={t.turno_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-gray-800">Turno #{t.turno_id}</span>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            t.estado === 'Abierto'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {t.estado}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500">
                        {t.cajero?.nombre || '—'} {t.cajero?.rol ? `(${t.cajero.rol})` : ''}
                      </p>
                      {t.cruza_medianoche && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          <Moon className="h-3 w-3" />
                          Cruza medianoche
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      <div>Apertura: {formatFechaHora(t.fecha_apertura)}</div>
                      <div>Cierre: {t.fecha_cierre ? formatFechaHora(t.fecha_cierre) : 'En curso'}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-bold text-gray-800">{formatSoles(t.total_ventas_turno)}</div>
                      <div className="text-xs text-gray-400">
                        {formatEntero(t.cantidad_ventas_turno)} venta(s) · Efec. {formatSoles(t.efectivo_ventas)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {t.desglose_por_dia?.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          {t.desglose_por_dia.map((d) => (
                            <span
                              key={d.fecha_lima}
                              className="inline-block rounded-md bg-indigo-50 px-2 py-1 font-medium text-indigo-700"
                            >
                              {d.fecha_lima}: {formatSoles(d.total)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">Sin ventas completadas</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-col gap-1">
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
                          Conciliado: {formatSoles(t.yape_conciliado)}
                        </span>
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                          Pendiente de verificar: {formatSoles(t.yape_pendiente)}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      <div>Efectivo: <span className="font-medium text-red-600">{formatSoles(t.devuelto_efectivo)}</span></div>
                      <div>Extorno Yape: <span className="font-medium text-indigo-600">{formatSoles(t.devuelto_yape_extorno)}</span></div>
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <div className="font-semibold text-gray-800">Efec.: {formatSoles(t.esperado_efectivo)}</div>
                      <div className="text-gray-500">Yape: {formatSoles(t.esperado_yape)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-28 items-center justify-center text-sm text-gray-400">
            No hay turnos registrados en el período seleccionado
          </div>
        )}
      </div>

      {/* ─── Top 10 Productos ──────────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-gray-700">Top 10 productos más vendidos</h2>
          <div className="flex items-center gap-1 text-sm text-gray-400">
            <FileText className="h-4 w-4" />
            <span>Se incluirá en PDF y CSV</span>
          </div>
        </div>
        {productosTop.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#6366f1] text-white">
                  <th className="px-4 py-3 font-medium">#</th>
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 font-medium">Marca</th>
                  <th className="px-4 py-3 font-medium">Unidades vendidas</th>
                  <th className="px-4 py-3 font-medium">Ingresos totales</th>
                </tr>
              </thead>
              <tbody>
                {productosTop.map((p, i) => {
                  const maxVendido = productosTop.length > 0 ? Math.max(...productosTop.map((x) => x.total_vendido)) : 1;
                  return (
                    <tr key={p.producto_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-3">
                        {i === 0 ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-yellow-400 text-xs font-bold text-white">1</span>
                        ) : i === 1 ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-gray-300 text-xs font-bold text-white">2</span>
                        ) : i === 2 ? (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-700 text-xs font-bold text-white">3</span>
                        ) : (
                          <span className="text-sm text-gray-400">{i + 1}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-gray-800">{p.nombre}</p>
                        <div className="mt-1 h-1.5 w-full rounded-full bg-gray-100">
                          <div
                            className="h-1.5 rounded-full"
                            style={{ width: `${(p.total_vendido / maxVendido) * 100}%`, backgroundColor: '#6366f1', opacity: 0.2 }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-500">{p.marca}</td>
                      <td className="px-4 py-3">
                        <span className="inline-block rounded-full bg-[#6366f1] px-2.5 py-0.5 text-xs font-medium text-white">
                          {p.total_vendido}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-gray-800">
                        {formatSoles(p.ingreso_total)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-32 items-center justify-center text-sm text-gray-400">
            No hay datos de ventas aún
          </div>
        )}
      </div>

      {/* ─── Margen por Producto ──────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-gray-700">Margen por Producto</h2>
            <p className="mt-0.5 text-xs text-gray-400">
              Margen bruto sobre venta ((margen / ingreso con costo) × 100). Las unidades sin costo unitario se excluyen del margen y se reportan aparte.
            </p>
          </div>
          <div className="flex items-center gap-1 text-sm text-gray-400">
            <FileText className="h-4 w-4" />
            <span>Se incluirá en PDF y CSV</span>
          </div>
        </div>
        {totalUnidadesSinCosto > 0 && (
          <div
            role="status"
            className="mb-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <div>
              <p className="font-semibold">
                Fuera del cálculo de margen (sin costo registrado): {totalUnidadesSinCosto}{' '}
                {totalUnidadesSinCosto === 1 ? 'unidad' : 'unidades'} · {formatSoles(totalIngresoSinCosto)} de ingreso
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                Ventas totales del período en el reporte: {formatSoles(totalIngresoVentasMargen)} · Base con costo para margen: {formatSoles(totalIngresoConCosto)}. Las unidades sin costo no se asumen con costo cero.
              </p>
            </div>
          </div>
        )}
        {margenProductos.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-emerald-600 text-white">
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 font-medium">Marca</th>
                  <th className="px-4 py-3 font-medium">Categoría</th>
                  <th className="px-4 py-3 font-medium text-right">Vendido</th>
                  <th className="px-4 py-3 font-medium text-right">Ingreso con costo</th>
                  <th className="px-4 py-3 font-medium text-right">Costo</th>
                  <th className="px-4 py-3 font-medium text-right">Margen</th>
                  <th className="px-4 py-3 font-medium text-right">Margen s/ Venta %</th>
                  <th className="px-4 py-3 font-medium text-right">Sin costo</th>
                </tr>
              </thead>
              <tbody>
                {margenProductos.map((p, i) => {
                  const uCon = Number(p.unidades_con_costo ?? p.total_vendido) || 0;
                  const uSin = Number(p.unidades_sin_costo) || 0;
                  const ingCon = Number(p.ingreso_con_costo ?? p.ingreso_total) || 0;
                  const ingTotal = Number(p.ingreso_total) || 0;
                  const ingSin = Number(p.ingreso_sin_costo) || 0;
                  const margenVal = Number(p.margen ?? 0);
                  const tieneBaseMargen = ingCon > 0;
                  const positivo = margenVal > 0;
                  const negativo = margenVal < 0;
                  return (
                    <tr key={p.producto_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-3 font-medium text-gray-800">{p.nombre}</td>
                      <td className="px-4 py-3 text-gray-500">{p.marca}</td>
                      <td className="px-4 py-3 text-gray-500">{p.categoria || '—'}</td>
                      <td className="px-4 py-3 text-right text-gray-600">
                        {uSin > 0 ? (
                          <div>
                            <div className="font-medium text-gray-800">{p.total_vendido}</div>
                            <div className="text-xs text-amber-700">
                              {uCon} con costo / {uSin} sin costo
                            </div>
                          </div>
                        ) : (
                          p.total_vendido
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-800">
                        {uSin > 0 ? (
                          <div>
                            <div>{formatSoles(ingCon)}</div>
                            <div className="text-xs text-gray-400">
                              Total: {formatSoles(ingTotal)}
                            </div>
                          </div>
                        ) : (
                          formatSoles(ingCon)
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-500">{formatSoles(p.costo_total)}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold ${
                          !tieneBaseMargen
                            ? 'text-gray-400'
                            : positivo
                            ? 'text-emerald-600'
                            : negativo
                            ? 'text-red-600'
                            : 'text-gray-600'
                        }`}
                      >
                        {tieneBaseMargen ? formatSoles(margenVal) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.margen_pct != null ? (
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              positivo
                                ? 'bg-emerald-100 text-emerald-700'
                                : negativo
                                ? 'bg-red-100 text-red-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {Number(p.margen_pct).toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {uSin > 0 ? (
                          <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                            {uSin} {uSin === 1 ? 'ud' : 'uds'} · {formatSoles(ingSin)}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-32 flex-col items-center justify-center gap-2 text-sm text-gray-400">
            <span>No hay ventas completadas en el período.</span>
            <span className="text-xs">Registra ventas y el costo unitario al ingresar mercadería para ver el margen.</span>
          </div>
        )}
      </div>

      {/* ─── Ventas por día ──────────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="mb-4 font-semibold text-gray-700">Ventas por día</h2>
        {ventasPorDia.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#6366f1] text-white">
                  <th className="px-4 py-3 font-medium">Fecha</th>
                  <th className="px-4 py-3 font-medium">Ventas</th>
                  <th className="px-4 py-3 font-medium">Monto Total</th>
                </tr>
              </thead>
              <tbody>
                {ventasPorDia.map((v, i) => (
                  <tr key={v.fecha || i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3 text-gray-700">{formatFecha(v.fecha)}</td>
                    <td className="px-4 py-3 text-gray-600">{formatEntero(v.total_ventas)}</td>
                    <td className="px-4 py-3 font-semibold text-gray-800">{formatSoles(v.monto_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-32 items-center justify-center text-sm text-gray-400">
            No hay ventas en el período seleccionado
          </div>
        )}
      </div>

      {/* ─── Ventas por método de pago ────────────────────────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="mb-4 font-semibold text-gray-700">Ventas por método de pago</h2>
        {metodoPago.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#6366f1] text-white">
                  <th className="px-4 py-3 font-medium">Método de Pago</th>
                  <th className="px-4 py-3 font-medium">Ventas</th>
                  <th className="px-4 py-3 font-medium">Monto Total</th>
                  <th className="px-4 py-3 font-medium">Conciliación / Devoluciones</th>
                </tr>
              </thead>
              <tbody>
                {metodoPago.map((m, i) => (
                  <tr key={m.metodo_pago || i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3 font-medium text-gray-700">{m.metodo_pago}</td>
                    <td className="px-4 py-3 text-gray-600">{formatEntero(m.total_ventas)}</td>
                    <td className="px-4 py-3 font-semibold text-gray-800">{formatSoles(m.monto_total)}</td>
                    <td className="px-4 py-3">
                      {m.metodo_pago === 'Yape' ? (
                        <div className="flex flex-wrap gap-1.5 text-xs">
                          <span className="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-700">
                            Conciliado: {formatSoles(m.yape_conciliado)} ({formatEntero(m.cantidad_yape_conciliado)})
                          </span>
                          <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">
                            Pendiente de verificar: {formatSoles(m.yape_pendiente)} ({formatEntero(m.cantidad_yape_pendiente)})
                          </span>
                          {(Number(m.devuelto_yape_extorno) > 0 || Number(m.devuelto_efectivo) > 0) && (
                            <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 font-medium text-red-700">
                              Devuelto: Efec. {formatSoles(m.devuelto_efectivo)} · Extorno {formatSoles(m.devuelto_yape_extorno)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-gray-500">
                          {Number(m.devuelto_efectivo) > 0
                            ? `Devoluciones en efectivo: ${formatSoles(m.devuelto_efectivo)}`
                            : 'Sin devoluciones en el período'}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-32 items-center justify-center text-sm text-gray-400">
            No hay datos de ventas en el período seleccionado
          </div>
        )}
      </div>
      </>
      )}

      {/* ─── Stock Crítico (4 estados estrictos CHG-12) ───────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <h2 className="font-semibold text-gray-700">Stock Crítico</h2>
            <span className="text-xs text-gray-400">· Se incluirá en PDF y CSV</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-600">Umbral:</label>
            <input
              type="number"
              min="0"
              value={umbralInput}
              onChange={(e) => setUmbralInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && aplicarUmbral()}
              className="w-20 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-center focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <button
              type="button"
              onClick={aplicarUmbral}
              disabled={cargandoStock}
              className="flex items-center gap-1.5 rounded-lg bg-[#6366f1] px-3 py-1.5 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
            >
              {cargandoStock
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <RefreshCw className="h-3.5 w-3.5" />
              }
              Actualizar
            </button>
          </div>
        </div>

        {cargandoStock ? (
          <div className="flex h-32 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#6366f1]" />
          </div>
        ) : stockError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{stockError}</span>
            </div>
            <button
              type="button"
              onClick={() => cargarStockCritico(umbral, false)}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
            >
              Reintentar
            </button>
          </div>
        ) : stockCargado && stockCritico.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 py-6 text-sm font-medium text-emerald-700">
            <CheckCircle className="h-5 w-5" />
            ✓ Todo el stock está en orden
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#6366f1] text-white">
                  <th className="px-4 py-3 font-medium">Producto</th>
                  <th className="px-4 py-3 font-medium">Marca</th>
                  <th className="px-4 py-3 font-medium">Categoría</th>
                  <th className="px-4 py-3 font-medium">Stock vendible</th>
                  <th className="px-4 py-3 font-medium">Mínimo aplicado</th>
                </tr>
              </thead>
              <tbody>
                {stockCritico.map((p, i) => {
                  const stockVigente = p.stock_vigente ?? p.stock ?? 0;
                  const stockFisico = p.stock ?? stockVigente;
                  const stockVencido = p.stock_vencido ?? Math.max(0, stockFisico - stockVigente);
                  return (
                    <tr key={p.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-3 font-medium text-gray-800">{p.nombre}</td>
                      <td className="px-4 py-3 text-gray-500">{p.marca}</td>
                      <td className="px-4 py-3 text-gray-500">{p.categoria?.nombre || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stockVigente === 0 ? (
                            <span className="inline-block rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                              0 vendible
                            </span>
                          ) : (
                            <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                              {stockVigente} vendible
                            </span>
                          )}
                          {stockVencido > 0 && (
                            <span className="inline-block rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-800">
                              {stockFisico} físico ({stockVencido} venc.)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {p.umbral_aplicado}{p.stock_minimo == null && <span className="ml-1 text-xs text-gray-300">(global)</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-4 py-2 text-xs text-gray-400">
              Mostrando productos cuyo stock vendible (vigente) es menor o igual a su "Stock Mínimo" (si está definido) o al umbral global de {umbral}. Las unidades vencidas se muestran aparte pendientes de baja.
            </p>
          </div>
        )}
      </div>

      {/* ─── Mermas por Motivo ─────────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-gray-700">Mermas por Motivo</h2>
          <div className="flex items-center gap-1 text-sm text-gray-400">
            <FileText className="h-4 w-4" />
            <span>Se incluirá en PDF y CSV</span>
          </div>
        </div>
        {mermasPorMotivo.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-red-500 text-white">
                  <th className="px-4 py-3 font-medium">Motivo</th>
                  <th className="px-4 py-3 font-medium text-right">N° Bajas</th>
                  <th className="px-4 py-3 font-medium text-right">Cantidad Total</th>
                  <th className="px-4 py-3 font-medium text-right">Costo Valorizado</th>
                </tr>
              </thead>
              <tbody>
                {mermasPorMotivo.map((m, i) => (
                  <tr key={m.motivo || i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3 font-medium text-gray-800">{m.motivo}</td>
                    <td className="px-4 py-3 text-right text-gray-600">{formatEntero(m.num_bajas)}</td>
                    <td className="px-4 py-3 text-right text-gray-600">{formatEntero(m.cantidad_total)}</td>
                    <td className="px-4 py-3 text-right text-gray-800">{formatSoles(m.costo_valorizado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex h-32 items-center justify-center text-sm text-gray-400">
            No hay bajas de inventario en el período seleccionado
          </div>
        )}
      </div>
    </div>
  );
}
