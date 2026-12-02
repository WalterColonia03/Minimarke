import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingCart, DollarSign, TrendingUp, Package,
  AlertTriangle, ClipboardList, Loader2, RefreshCw, X, ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { useStockSync } from '../../context/StockSyncContext';
import api from '../../utils/axios';
import Breadcrumb from '../../components/Breadcrumb';
import { formatFecha, formatFechaHora, fechaLocalISO } from '../../utils/format';

// Tope de años hacia atrás para el filtro de fechas: bloquea valores
// absurdos tecleados a mano (ej. 13/4/1978) sin depender de que el
// navegador respete min/max en un <input type="date"> escrito a mano.
// Mismo criterio que en reportes/ReportesPage.jsx.
const AÑOS_HISTORIAL_MAXIMO = 10;

// Umbral para avisar que un turno "Abierto" probablemente fue olvidado por
// el cajero — mismo valor documentado en HistorialCajaPage.jsx (no hay
// config compartida cliente/servidor en este proyecto).
const HORAS_ALERTA_TURNO_ABIERTO = 16;
const horasAbierto = (turno) => (Date.now() - new Date(turno.fecha_apertura).getTime()) / 3_600_000;

// Símbolo oficial peruano S/ (Ley N.° 30381 / DEC-MSG-01).
const formatSoles = (valor) => {
  const num = Number(valor ?? 0);
  return `S/ ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
};

// H-DAS-20: asegura que KPIs y conteos enteros nunca muestren ".00".
const formatEntero = (valor) => {
  const num = Number(valor);
  return Number.isFinite(num) ? Math.round(num) : 0;
};

// DEC-DAS-02: stock vendible (vigente) vs stock físico vencido pendiente de baja.
const obtenerStockVigente = (p) => {
  if (p?.stock_vigente !== undefined && p?.stock_vigente !== null) {
    return formatEntero(p.stock_vigente);
  }
  return formatEntero(p?.stock);
};

const obtenerStockVencido = (p) => {
  if (p?.stock_vencido !== undefined && p?.stock_vencido !== null) {
    return formatEntero(p.stock_vencido);
  }
  return Math.max(0, formatEntero(p?.stock) - obtenerStockVigente(p));
};

function KpiCard({ titulo, valor, icono: Icono, color, prefijo, badge, onClick }) {
  const esMoneda = Boolean(prefijo);
  const valorFormateado = esMoneda
    ? (Number.isFinite(Number(valor)) ? Number(valor).toFixed(2) : '0.00')
    : formatEntero(valor);

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative w-full rounded-2xl border border-gray-100 bg-white p-5 text-left shadow-sm transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      style={{ borderLeft: `4px solid ${color}`, '--tw-ring-color': color }}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-gray-500">{titulo}</p>
          <p className="mt-1 text-3xl font-bold text-gray-800">
            {prefijo && <span className="text-lg">{prefijo} </span>}
            {valorFormateado}
          </p>
          {badge && (
            <span className="mt-1.5 inline-block rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-medium text-orange-800">
              {badge}
            </span>
          )}
          <p
            className="mt-2 flex items-center gap-0.5 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100"
            style={{ color }}
          >
            Ver detalle <ChevronRight className="h-3 w-3" />
          </p>
        </div>
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: `${color}1A` }}
        >
          <Icono className="h-5 w-5" style={{ color }} />
        </div>
      </div>
    </button>
  );
}

// ─── Modal de detalle genérico ────────────────────────────────────────────────
function ModalDetalle({ abierto, onCerrar, onReintentar, titulo, icono: Icono, color, cargando, error, children }) {
  useEffect(() => {
    if (!abierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [abierto, onCerrar]);

  if (!abierto) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onCerrar}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 p-6 pb-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-full"
              style={{ backgroundColor: `${color}1A` }}
            >
              <Icono className="h-5 w-5" style={{ color }} />
            </div>
            <h2 className="text-lg font-bold text-gray-800">{titulo}</h2>
          </div>
          <button type="button" onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {cargando ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-[#6366f1]" />
            </div>
          ) : error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
              <span>{error}</span>
              {onReintentar && (
                <button
                  type="button"
                  onClick={onReintentar}
                  className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                >
                  Reintentar
                </button>
              )}
            </div>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Contenidos de cada detalle ───────────────────────────────────────────────

function TablaVentas({ ventas, notaSuperior, textoVacio }) {
  if (!ventas || ventas.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-gray-400">
        {textoVacio || 'No hay ventas registradas en el período seleccionado.'}
      </div>
    );
  }
  return (
    <div>
      {notaSuperior}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-gray-400">
              <th className="px-3 py-2 font-medium">Fecha</th>
              <th className="px-3 py-2 font-medium">Cliente / Vendedor</th>
              <th className="px-3 py-2 font-medium">Método</th>
              <th className="px-3 py-2 font-medium">Monto</th>
              <th className="px-3 py-2 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {ventas.map((v) => (
              <tr key={v.id} className="border-t border-gray-50">
                <td className="px-3 py-2 text-gray-500">{formatFechaHora(v.createdAt)}</td>
                <td className="px-3 py-2 text-gray-700">
                  {v.cliente?.nombre || v.usuario?.nombre || '—'}
                </td>
                <td className="px-3 py-2 text-gray-500">{v.metodo_pago}</td>
                <td className="px-3 py-2 font-medium text-gray-800">{formatSoles(v.monto_total)}</td>
                <td className="px-3 py-2">
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                      v.estado === 'Anulada' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                    }`}
                  >
                    {v.estado}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablaIngresosPorMetodo({ datos, textoVacio }) {
  if (!datos || datos.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-gray-400">
        {textoVacio || 'No hay ingresos registrados en el período seleccionado.'}
      </div>
    );
  }
  const total = datos.reduce((s, d) => s + Number(d.monto_total || 0), 0);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase text-gray-400">
            <th className="px-3 py-2 font-medium">Método de pago</th>
            <th className="px-3 py-2 font-medium">N° ventas</th>
            <th className="px-3 py-2 font-medium">Monto</th>
          </tr>
        </thead>
        <tbody>
          {datos.map((d) => (
            <tr key={d.metodo_pago} className="border-t border-gray-50">
              <td className="px-3 py-2 text-gray-700">
                <div>{d.metodo_pago}</div>
                {d.metodo_pago === 'Yape' && (d.yape_conciliado !== undefined || d.yape_pendiente !== undefined) && (
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
                      Conciliado: {formatSoles(d.yape_conciliado)}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                      Pendiente: {formatSoles(d.yape_pendiente)}
                    </span>
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-gray-500">{formatEntero(d.total_ventas)}</td>
              <td className="px-3 py-2 font-medium text-gray-800">{formatSoles(d.monto_total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-gray-200 font-semibold text-gray-800">
            <td className="px-3 py-2">Total</td>
            <td className="px-3 py-2">{datos.reduce((s, d) => s + formatEntero(d.total_ventas), 0)}</td>
            <td className="px-3 py-2">{formatSoles(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function TablaProductos({ productos, soloSinStock }) {
  const lista = soloSinStock
    ? productos.filter((p) => obtenerStockVigente(p) === 0)
    : productos;
  if (!lista || lista.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-gray-400">
        {soloSinStock ? 'No hay productos sin stock vendible. ✓' : 'No hay productos activos.'}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase text-gray-400">
            <th className="px-3 py-2 font-medium">Producto</th>
            <th className="px-3 py-2 font-medium">Categoría</th>
            <th className="px-3 py-2 font-medium">Stock vendible</th>
            <th className="px-3 py-2 font-medium">Precio</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => {
            const vigente = obtenerStockVigente(p);
            const vencido = obtenerStockVencido(p);
            const minimo = p.stock_minimo ?? 5;
            return (
              <tr key={p.id} className="border-t border-gray-50">
                <td className="px-3 py-2 text-gray-700">
                  {p.nombre} <span className="text-gray-400">{p.marca}</span>
                </td>
                <td className="px-3 py-2 text-gray-500">{p.categoria?.nombre || '—'}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${
                        vigente === 0
                          ? 'bg-red-100 text-red-700'
                          : vigente <= minimo
                          ? 'bg-yellow-100 text-yellow-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {vigente === 0 ? '0 vendible' : `${vigente} und.`}
                    </span>
                    {vencido > 0 && (
                      <span className="inline-block rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-800">
                        {vencido} {vencido === 1 ? 'vencida' : 'vencidas'} en almacén
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2 text-gray-700">{formatSoles(p.precio)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TablaSolicitudes({ solicitudes }) {
  if (!solicitudes || solicitudes.length === 0) {
    return <div className="py-10 text-center text-sm text-gray-400">No hay solicitudes pendientes. ✓</div>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase text-gray-400">
            <th className="px-3 py-2 font-medium">Producto</th>
            <th className="px-3 py-2 font-medium">Cantidad</th>
            <th className="px-3 py-2 font-medium">Proveedor sugerido</th>
            <th className="px-3 py-2 font-medium">Solicitante</th>
            <th className="px-3 py-2 font-medium">Fecha</th>
          </tr>
        </thead>
        <tbody>
          {solicitudes.map((s) => (
            <tr key={s.id} className="border-t border-gray-50">
              <td className="px-3 py-2 text-gray-700">
                {s.producto?.nombre} <span className="text-gray-400">{s.producto?.marca}</span>
              </td>
              <td className="px-3 py-2 text-gray-500">{formatEntero(s.cantidad)} und(s)</td>
              <td className="px-3 py-2 text-gray-500">{s.proveedor?.nombre || '—'}</td>
              <td className="px-3 py-2 text-gray-500">{s.solicitante?.nombre}</td>
              <td className="px-3 py-2 text-gray-400">{formatFecha(s.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const date = label ? new Date(label + 'T00:00:00') : null;
  const dia = date
    ? `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`
    : label;
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-md">
      <p className="text-sm font-medium text-gray-600">{dia}</p>
      <p className="text-sm font-bold text-[#6366f1]">
        {formatSoles(payload[0].value)}
      </p>
    </div>
  );
}

// Título/ícono/color base de cada modal de detalle.
const MODAL_CONFIG = {
  ventas:      { titulo: 'Detalle de Ventas', icono: ShoppingCart, color: '#6366f1' },
  ingresos:    { titulo: 'Ingresos por Método de Pago', icono: DollarSign, color: '#10b981' },
  ticket:      { titulo: 'Ticket Promedio', icono: TrendingUp, color: '#f59e0b' },
  productos:   { titulo: 'Productos Activos', icono: Package, color: '#3b82f6' },
  sinStock:    { titulo: 'Productos Sin Stock', icono: AlertTriangle, color: '#ef4444' },
  solicitudes: { titulo: 'Solicitudes Pendientes', icono: ClipboardList, color: '#8b5cf6' },
};

function formatFechaEje(dia) {
  const date = new Date(dia + 'T00:00:00');
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function primerDiaDelMes() {
  const hoy = new Date();
  return fechaLocalISO(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
}

export default function DashboardPage() {
  const { usuario } = useAuth();
  const { stockVersion } = useStockSync();
  const navigate = useNavigate();
  const [kpis, setKpis] = useState(null);
  const [inventario, setInventario] = useState(null);
  const [ventasPorDia, setVentasPorDia] = useState([]);
  const [stockCritico, setStockCritico] = useState([]);
  const [stockCriticoCargado, setStockCriticoCargado] = useState(false);
  const [stockCriticoError, setStockCriticoError] = useState('');
  const [productosTop, setProductosTop] = useState([]);
  const [turnosAbiertos, setTurnosAbiertos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [fechaInicio, setFechaInicio] = useState(primerDiaDelMes());
  const [fechaHasta, setFechaHasta] = useState(fechaLocalISO(new Date()));
  const [fechaInicioInput, setFechaInicioInput] = useState(fechaInicio);
  const [fechaHastaInput, setFechaHastaInput] = useState(fechaHasta);

  const fechaHoy = fechaLocalISO(new Date());
  const fechaMinima = (() => {
    const hoy = new Date();
    return fechaLocalISO(new Date(hoy.getFullYear() - AÑOS_HISTORIAL_MAXIMO, hoy.getMonth(), hoy.getDate()));
  })();

  // Detalle por tarjeta: cacheado bajo demanda e invalidado en Actualizar, focus, stockVersion y cambio de rango (H-DAS-21).
  const [modalActivo, setModalActivo] = useState(null);
  const [detalleCargando, setDetalleCargando] = useState(false);
  const [detalleError, setDetalleError] = useState('');
  const [ventasDelMes, setVentasDelMes] = useState(null);
  const [ventasPorMetodo, setVentasPorMetodo] = useState(null);
  const [productosActivosDetalle, setProductosActivosDetalle] = useState(null);
  const [solicitudesPendientesDetalle, setSolicitudesPendientesDetalle] = useState(null);
  const [cacheVersion, setCacheVersion] = useState(0);

  const limpiarCachesModales = useCallback(() => {
    setVentasDelMes(null);
    setVentasPorMetodo(null);
    setProductosActivosDetalle(null);
    setSolicitudesPendientesDetalle(null);
    setCacheVersion((v) => v + 1);
  }, []);

  const fetchData = useCallback(async (esRefresco = false) => {
    if (fechaInicio && fechaHasta && fechaInicio > fechaHasta) {
      setError('La fecha "Desde" no puede ser posterior a la fecha "Hasta"');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if ((fechaInicio && (fechaInicio < fechaMinima || fechaInicio > fechaHoy)) ||
        (fechaHasta && (fechaHasta < fechaMinima || fechaHasta > fechaHoy))) {
      setError(`Las fechas deben estar entre ${fechaMinima} y ${fechaHoy}`);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (esRefresco) setRefreshing(true);
    setError('');
    setStockCriticoError('');

    try {
      const rango = { fecha_inicio: fechaInicio, fecha_hasta: fechaHasta };
      const [resVentas, resInventario, resPorDia, resStock, resTop, resTurnos] = await Promise.allSettled([
        api.get('/reportes/ventas/resumen', { params: rango }),
        api.get('/reportes/inventario/resumen'),
        api.get('/reportes/ventas/por-dia', { params: rango }),
        api.get('/reportes/inventario/stock-critico', { params: { umbral: 5 } }),
        api.get('/reportes/ventas/productos-top', { params: { ...rango, limite: 5 } }),
        api.get('/caja/historial', { params: { estado: 'Abierto' } }),
      ]);

      // Si fallan los indicadores principales de ventas/inventario, mostrar estado de error global honesto.
      const falloCore = [resVentas, resInventario, resPorDia, resTop].find((r) => r.status === 'rejected');
      if (falloCore) {
        setError(falloCore.reason?.response?.data?.mensaje || 'Error al cargar dashboard');
      } else {
        setKpis(resVentas.value.data);
        setInventario(resInventario.value.data);
        setVentasPorDia(Array.isArray(resPorDia.value.data) ? resPorDia.value.data : []);
        setProductosTop(Array.isArray(resTop.value.data) ? resTop.value.data : []);
      }

      // Stock crítico (CHG-12): nunca mostrar "Todo el stock está en orden" si su consulta falló.
      if (resStock.status === 'fulfilled') {
        setStockCritico(Array.isArray(resStock.value.data) ? resStock.value.data : []);
        setStockCriticoCargado(true);
        setStockCriticoError('');
      } else {
        setStockCritico([]);
        setStockCriticoCargado(false);
        setStockCriticoError(
          resStock.reason?.response?.data?.mensaje || 'No se pudo cargar el stock crítico'
        );
      }

      if (resTurnos.status === 'fulfilled') {
        setTurnosAbiertos(Array.isArray(resTurnos.value.data) ? resTurnos.value.data : []);
      } else {
        setTurnosAbiertos([]);
      }
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cargar dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fechaInicio, fechaHasta, fechaMinima, fechaHoy]);

  // H-DAS-21: invalidar los 4 cachés de modales al cambiar stockVersion o rango.
  useEffect(() => {
    limpiarCachesModales();
    fetchData();
  }, [fetchData, stockVersion, limpiarCachesModales]);

  // H-DAS-21: invalidar los 4 cachés de modales al volver el foco a la pestaña.
  useEffect(() => {
    const refetchOnFocus = () => {
      limpiarCachesModales();
      fetchData(true);
    };
    window.addEventListener('focus', refetchOnFocus);
    return () => window.removeEventListener('focus', refetchOnFocus);
  }, [fetchData, limpiarCachesModales]);

  const aplicarFiltroFecha = () => {
    setFechaInicio(fechaInicioInput);
    setFechaHasta(fechaHastaInput);
    limpiarCachesModales();
  };

  const limpiarFiltroFecha = () => {
    const inicio = primerDiaDelMes();
    const hasta = fechaLocalISO(new Date());
    setFechaInicioInput(inicio);
    setFechaHastaInput(hasta);
    setFechaInicio(inicio);
    setFechaHasta(hasta);
    limpiarCachesModales();
  };

  const cargarDetalleActivo = useCallback(async (tipoModal, { forzar = false } = {}) => {
    if (!tipoModal) return;
    setDetalleCargando(true);
    setDetalleError('');
    try {
      if ((tipoModal === 'ventas' || tipoModal === 'ticket') && (forzar || !ventasDelMes)) {
        const { data } = await api.get('/ventas', {
          params: { fecha_inicio: fechaInicio, fecha_hasta: fechaHasta, estado: 'Completada', limite: 100 },
        });
        setVentasDelMes(Array.isArray(data.data) ? data.data : []);
      } else if (tipoModal === 'ingresos' && (forzar || !ventasPorMetodo)) {
        const { data } = await api.get('/reportes/ventas/por-metodo-pago', {
          params: { fecha_inicio: fechaInicio, fecha_hasta: fechaHasta },
        });
        setVentasPorMetodo(Array.isArray(data) ? data : []);
      } else if ((tipoModal === 'productos' || tipoModal === 'sinStock') && (forzar || !productosActivosDetalle)) {
        const { data } = await api.get('/productos/activos');
        setProductosActivosDetalle(Array.isArray(data) ? data : []);
      } else if (tipoModal === 'solicitudes' && (forzar || !solicitudesPendientesDetalle)) {
        const { data } = await api.get('/inventario/solicitudes', { params: { estado: 'Pendiente' } });
        setSolicitudesPendientesDetalle(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      setDetalleError(err.response?.data?.mensaje || 'Error al cargar el detalle');
    } finally {
      setDetalleCargando(false);
    }
  }, [
    fechaInicio,
    fechaHasta,
    ventasDelMes,
    ventasPorMetodo,
    productosActivosDetalle,
    solicitudesPendientesDetalle,
  ]);

  useEffect(() => {
    if (!modalActivo) return;
    cargarDetalleActivo(modalActivo);
    // Se dispara al abrir un modal o tras invalidar cachés (`cacheVersion`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalActivo, cacheVersion]);

  const cerrarModal = useCallback(() => setModalActivo(null), []);

  // Navega a Productos con el filtro de estado de stock ya aplicado (DEC-DAS-01:
  // ahora también accesible en modo solo lectura para Gerente).
  const irAProductos = (alerta, buscar) => {
    const params = new URLSearchParams();
    if (alerta) params.set('alerta', alerta);
    if (buscar) params.set('buscar', buscar);
    const query = params.toString();
    navigate(query ? `/productos?${query}` : '/productos');
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#6366f1]" />
          <span className="text-sm text-gray-400">Cargando dashboard...</span>
        </div>
      </div>
    );
  }

  const hoy = new Date();
  const fechaActual = hoy.toLocaleDateString('es-PE', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  const topVendido = productosTop.length > 0 ? Math.max(...productosTop.map((p) => formatEntero(p.total_vendido))) : 1;

  // Etiqueta dinámica compartida entre KPIs y modales (H-DAS-21).
  const esRangoMesActual = fechaInicio === primerDiaDelMes() && fechaHasta === fechaLocalISO(new Date());
  const etiquetaPeriodo = esRangoMesActual ? 'del Mes' : 'del Período';
  const frasePeriodo = esRangoMesActual
    ? 'este mes'
    : `del ${formatFecha(fechaInicio)} al ${formatFecha(fechaHasta)}`;
  const totalVentasPeriodo = formatEntero(kpis?.total_ventas);
  const esGerente = usuario?.rol === 'Gerente';

  const turnosOlvidados = turnosAbiertos.filter((t) => horasAbierto(t) > HORAS_ALERTA_TURNO_ABIERTO);

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Dashboard' }]} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Dashboard</h1>
          <p className="mt-1 text-sm text-gray-500">
            Bienvenido, {usuario?.nombre} — {fechaActual}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            limpiarCachesModales();
            fetchData(true);
          }}
          disabled={refreshing}
          className="flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {turnosOlvidados.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />
          <p className="flex-1">
            {turnosOlvidados.length === 1 ? (
              <>El turno de <strong>{turnosOlvidados[0].cajero?.nombre}</strong> lleva {Math.floor(horasAbierto(turnosOlvidados[0]))}h abierto — probablemente se olvidó de cerrarlo.</>
            ) : (
              <>{turnosOlvidados.length} turnos llevan más de {HORAS_ALERTA_TURNO_ABIERTO}h abiertos — probablemente se olvidaron de cerrarlos.</>
            )}
          </p>
          <button
            type="button"
            onClick={() => navigate('/caja/historial?estado=Abierto')}
            className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600"
          >
            Ir a Historial de Caja
          </button>
        </div>
      )}

      {/* Filtro de fecha */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Desde</label>
          <input
            type="date"
            value={fechaInicioInput}
            min={fechaMinima}
            max={fechaHastaInput || fechaHoy}
            onChange={(e) => setFechaInicioInput(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Hasta</label>
          <input
            type="date"
            value={fechaHastaInput}
            min={fechaInicioInput || fechaMinima}
            max={fechaHoy}
            onChange={(e) => setFechaHastaInput(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={aplicarFiltroFecha}
          className="rounded-lg bg-[#6366f1] px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-600"
        >
          Aplicar
        </button>
        <button
          type="button"
          onClick={limpiarFiltroFecha}
          className="rounded-lg border border-gray-200 px-4 py-1.5 text-sm text-gray-500 transition-colors hover:bg-gray-100"
        >
          Este mes
        </button>
        <span className="text-xs text-gray-400">
          Mostrando ventas del {formatFecha(fechaInicio)} al {formatFecha(fechaHasta)}
        </span>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => { limpiarCachesModales(); fetchData(true); }}
            disabled={refreshing}
            className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Mientras haya un error de filtro/carga principal, no se muestran KPIs con datos obsoletos. */}
      {!error && (
      <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          titulo={`Total Ventas ${etiquetaPeriodo}`}
          valor={kpis?.total_ventas}
          icono={ShoppingCart}
          color="#6366f1"
          onClick={() => setModalActivo('ventas')}
        />
        <KpiCard
          titulo={`Ingresos ${etiquetaPeriodo}`}
          valor={kpis?.monto_total}
          icono={DollarSign}
          color="#10b981"
          prefijo="S/"
          onClick={() => setModalActivo('ingresos')}
        />
        <KpiCard
          titulo="Ticket Promedio"
          valor={kpis?.promedio_venta}
          icono={TrendingUp}
          color="#f59e0b"
          prefijo="S/"
          onClick={() => setModalActivo('ticket')}
        />
        <KpiCard
          titulo="Productos Activos"
          valor={inventario?.total_productos}
          icono={Package}
          color="#3b82f6"
          onClick={() => setModalActivo('productos')}
        />
        <KpiCard
          titulo="Sin Stock"
          valor={inventario?.sin_stock ?? inventario?.productos_sin_stock}
          badge={
            formatEntero(inventario?.unidades_vencidas) > 0
              ? `${formatEntero(inventario.unidades_vencidas)} ${formatEntero(inventario.unidades_vencidas) === 1 ? 'vencida' : 'vencidas'} en almacén`
              : null
          }
          icono={AlertTriangle}
          color="#ef4444"
          onClick={() => setModalActivo('sinStock')}
        />
        <KpiCard
          titulo="Solicitudes Pendientes"
          valor={inventario?.solicitudes_pendientes}
          icono={ClipboardList}
          color="#8b5cf6"
          onClick={() => setModalActivo('solicitudes')}
        />
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="mb-4 font-semibold text-gray-700">Ventas por día</h2>
        {ventasPorDia.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={ventasPorDia} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
              <defs>
                <linearGradient id="ventasGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis
                dataKey="fecha"
                tickFormatter={formatFechaEje}
                tick={{ fontSize: 12, fill: '#9ca3af' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 12, fill: '#9ca3af' }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `S/ ${v}`}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="monto_total"
                stroke="#6366f1"
                strokeWidth={2}
                fill="url(#ventasGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-60 items-center justify-center text-sm text-gray-400">
            No hay ventas registradas en el período seleccionado
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="mb-4 font-semibold text-gray-700">Top 5 productos</h2>
          {productosTop.length > 0 ? (
            <ul className="space-y-4">
              {productosTop.map((p, i) => (
                <li key={p.producto_id ?? i}>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-medium text-gray-700">
                      {p.nombre} <span className="font-normal text-gray-400">{p.marca}</span>
                    </span>
                    <span className="rounded-full bg-[#6366f1] px-2 py-0.5 text-xs font-medium text-white">
                      {formatEntero(p.total_vendido)} und.
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-gray-100">
                    <div
                      className="h-1.5 rounded-full"
                      style={{
                        width: `${(formatEntero(p.total_vendido) / (topVendido || 1)) * 100}%`,
                        backgroundColor: '#6366f1',
                        opacity: 0.4,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex h-40 items-center justify-center text-sm text-gray-400">
              No hay ventas registradas en el período seleccionado
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-gray-700">Stock crítico</h2>
            {!stockCriticoError && stockCritico.length > 0 && (
              <button
                type="button"
                onClick={() => irAProductos('critico')}
                className="flex items-center gap-0.5 text-xs font-medium text-[#6366f1] hover:underline"
              >
                Ver todos en Productos <ChevronRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {stockCriticoError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{stockCriticoError}</span>
              </div>
              <button
                type="button"
                onClick={() => fetchData(true)}
                className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                Reintentar
              </button>
            </div>
          ) : stockCritico.length > 0 ? (
            <ul className="space-y-1">
              {stockCritico.slice(0, 5).map((p, i) => {
                const vigente = obtenerStockVigente(p);
                const vencido = obtenerStockVencido(p);
                return (
                  <li key={p.id ?? i}>
                    <button
                      type="button"
                      onClick={() => irAProductos(vigente === 0 ? 'agotado' : 'stockBajo', p.nombre)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-gray-50"
                      title={`Ver "${p.nombre}" en Productos`}
                    >
                      <span className="text-sm text-gray-700">{p.nombre}</span>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            vigente === 0
                              ? 'bg-red-100 text-red-700'
                              : 'bg-yellow-100 text-yellow-700'
                          }`}
                        >
                          {vigente === 0 ? 'Sin stock' : `${vigente} vendible`}
                        </span>
                        {vencido > 0 && (
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-800">
                            {vencido} {vencido === 1 ? 'vencida' : 'vencidas'} en almacén
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : stockCriticoCargado ? (
            <div className="flex h-40 items-center justify-center gap-2 text-sm text-green-600">
              <span className="text-lg">✓</span> Todo el stock está en orden
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#6366f1]" />
            </div>
          )}
        </div>
      </div>
      </>
      )}

      {modalActivo && (
        <ModalDetalle
          abierto
          onCerrar={cerrarModal}
          onReintentar={() => cargarDetalleActivo(modalActivo, { forzar: true })}
          titulo={
            modalActivo === 'ventas' ? `Detalle de Ventas ${etiquetaPeriodo}`
            : modalActivo === 'ingresos' ? `Ingresos ${etiquetaPeriodo} por Método de Pago`
            : modalActivo === 'ticket' ? `Ticket Promedio ${etiquetaPeriodo}`
            : MODAL_CONFIG[modalActivo].titulo
          }
          icono={MODAL_CONFIG[modalActivo].icono}
          color={MODAL_CONFIG[modalActivo].color}
          cargando={detalleCargando}
          error={detalleError}
        >
          {modalActivo === 'ventas' && (
            <TablaVentas
              ventas={ventasDelMes}
              textoVacio={`No hay ventas registradas ${frasePeriodo}.`}
              notaSuperior={
                <p className="mb-3 text-sm text-gray-500">
                  {totalVentasPeriodo} venta{totalVentasPeriodo === 1 ? '' : 's'} completada{totalVentasPeriodo === 1 ? '' : 's'} {frasePeriodo}.
                  {ventasDelMes && totalVentasPeriodo > ventasDelMes.length && (
                    <> Mostrando las últimas {ventasDelMes.length} de {totalVentasPeriodo} (límite de muestra: 100).</>
                  )}
                </p>
              }
            />
          )}
          {modalActivo === 'ticket' && (
            <TablaVentas
              ventas={ventasDelMes ? [...ventasDelMes].sort((a, b) => Number(b.monto_total) - Number(a.monto_total)) : null}
              textoVacio={`No hay ventas registradas ${frasePeriodo}.`}
              notaSuperior={
                <div className="mb-3 space-y-1 text-sm text-gray-500">
                  <p>
                    Promedio {etiquetaPeriodo.toLowerCase()} ({frasePeriodo}):{' '}
                    <strong className="text-gray-700">{formatSoles(kpis?.promedio_venta ?? 0)}</strong> sobre {totalVentasPeriodo} venta(s) completada(s).
                  </p>
                  <p className="text-xs text-gray-400">
                    {ventasDelMes && totalVentasPeriodo > ventasDelMes.length
                      ? `El listado ordena de mayor a menor una muestra máxima de 100 ventas recientes (mostrando ${ventasDelMes.length} de ${totalVentasPeriodo}); el ticket promedio del KPI considera todas las ventas del período.`
                      : 'Ordenadas de mayor a menor monto (muestra de hasta 100 ventas recientes del período).'}
                  </p>
                </div>
              }
            />
          )}
          {modalActivo === 'ingresos' && (
            <TablaIngresosPorMetodo
              datos={ventasPorMetodo}
              textoVacio={`No hay ingresos registrados ${frasePeriodo}.`}
            />
          )}
          {modalActivo === 'productos' && <TablaProductos productos={productosActivosDetalle || []} />}
          {modalActivo === 'sinStock' && (
            <>
              <TablaProductos productos={productosActivosDetalle || []} soloSinStock />
              {(productosActivosDetalle || []).some((p) => obtenerStockVigente(p) === 0) && (
                <button
                  type="button"
                  onClick={() => { cerrarModal(); irAProductos('agotado'); }}
                  className="mt-4 flex items-center gap-0.5 text-sm font-medium text-[#6366f1] hover:underline"
                >
                  {esGerente ? 'Ver en Productos' : 'Ver y gestionar en Productos'} <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
          {modalActivo === 'solicitudes' && <TablaSolicitudes solicitudes={solicitudesPendientesDetalle} />}
        </ModalDetalle>
      )}
    </div>
  );
}
