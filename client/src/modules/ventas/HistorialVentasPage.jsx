import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, X, ChevronLeft, ChevronRight, Eye, FileText, CheckCircle, XCircle,
  Banknote, Smartphone, Loader2, Ban, ShieldCheck, ArrowRightLeft,
} from 'lucide-react';
import api from '../../utils/axios';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';
import { useAuth } from '../../context/AuthContext';
import { rolSatisface } from '../../utils/roles';
import { useStockSync } from '../../context/StockSyncContext';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import { generarComprobantePDF, construirNumeroComprobante } from '../../utils/comprobante';

const ESTADOS_REEMBOLSO_FLOW = {
  created: 'Solicitud creada',
  accepted: 'Solicitud aceptada, pendiente de devolución',
  rejected: 'Rechazado por Flow',
  canceled: 'Cancelado por Flow',
  refunded: 'Dinero devuelto',
  por_conciliar: 'Pendiente de conciliación',
};

function estadoReembolsoFlow(venta) {
  return ESTADOS_REEMBOLSO_FLOW[venta.flow_reembolso_estado] || 'Pendiente de conciliación';
}

const MOTIVOS_PERDIDA = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];

const OPCIONES_DEVOLUCION_FLOW = [
  {
    value: 'Reembolso_Flow',
    label: 'Reembolso digital vía Flow Perú (conserva gaveta)',
    descripcion: 'Solicita el reembolso a la pasarela Flow sin sacar efectivo físico de la gaveta.',
  },
  {
    value: 'Efectivo',
    label: 'Devolución en Efectivo (baja gaveta)',
    descripcion: 'Se entrega efectivo físico de la gaveta al cliente (requiere saldo disponible).',
  },
];

const OPCIONES_DEVOLUCION_YAPE = [
  {
    value: 'Efectivo',
    label: 'Devolución en Efectivo (baja gaveta)',
    descripcion: 'Se entrega efectivo físico de la gaveta al cliente. El abono queda devuelto y no puede reutilizarse.',
  },
  {
    value: 'Extorno_Yape',
    label: 'Extorno digital Yape/Plin (conserva gaveta)',
    descripcion: 'Se revierte digitalmente en Yape/Plin sin sacar efectivo de la gaveta. El abono queda devuelto y no puede reutilizarse.',
  },
  {
    value: 'Reutilizar_Abono',
    label: 'Corregir venta sin devolución (abono sigue vigente)',
    descripcion: 'Se anula esta venta errónea sin devolver dinero; la referencia queda vigente para vincularse a la venta de reemplazo.',
  },
];

function BadgesAbonoYape({ venta }) {
  const badges = [];

  if (venta.venta_reemplazada_id || venta.ventaReemplazada) {
    const idOrig = venta.ventaReemplazada?.id ?? venta.venta_reemplazada_id;
    badges.push(
      <span
        key="reemplaza"
        className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
      >
        <ArrowRightLeft className="h-3 w-3" />
        Reemplaza a Venta #{idOrig}
      </span>
    );
  }

  if (venta.estado === 'Anulada' && venta.metodo_pago === 'Yape') {
    if (venta.estado_abono_yape === 'devuelto' && venta.metodo_devolucion === 'Efectivo') {
      badges.push(
        <span key="dev-efec" className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
          Abono devuelto · Efectivo
        </span>
      );
    } else if (venta.estado_abono_yape === 'devuelto' && venta.metodo_devolucion === 'Extorno_Yape') {
      badges.push(
        <span key="dev-yape" className="inline-flex items-center rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-medium text-orange-700">
          Abono devuelto · Extorno Yape
        </span>
      );
    } else if (venta.estado_abono_yape === 'vigente') {
      badges.push(
        <span key="vigente" className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
          Abono vigente (reutilizable)
        </span>
      );
    } else if (venta.estado_abono_yape === 'reutilizado') {
      const idReemp = venta.ventaReemplazo?.id;
      badges.push(
        <span key="reutilizado" className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-medium text-purple-700">
          <ArrowRightLeft className="h-3 w-3" />
          {idReemp ? `Reemplazado por Venta #${idReemp}` : 'Abono reutilizado'}
        </span>
      );
    }
  }

  if (badges.length === 0) return null;
  return <div className="mt-1 flex flex-wrap justify-center gap-1">{badges}</div>;
}

export default function HistorialVentasPage() {
  const { usuario } = useAuth();
  const { notificarCambioStock } = useStockSync();

  const cfgHook = useConfiguracion();
  const usaNuevoHookCfg = Boolean(cfgHook && Object.prototype.hasOwnProperty.call(cfgHook, 'config'));
  const configData = usaNuevoHookCfg ? cfgHook.config : null;
  const empresa = configData
    ? {
        nombre: configData.nombre_empresa,
        ruc: configData.ruc,
        direccion: configData.direccion,
        telefono: configData.telefono,
        serieBoleta: configData.serie_boleta || 'B001',
        serieFactura: configData.serie_factura || 'F001',
      }
    : (usaNuevoHookCfg ? null : cfgHook?.empresa || null);
  const igv = configData?.igv != null ? Number(configData.igv) / 100 : (cfgHook?.igv ?? 0.18);

  const puedeAnular = rolSatisface(usuario?.rol, ['Administrador', 'Gerente']);
  const puedeConciliarYape = rolSatisface(usuario?.rol, ['Administrador', 'Gerente']);
  const { toast, mostrarExito, mostrarError, cerrar } = useToast();

  const [ventas, setVentas] = useState([]);
  const navegar = useNavigate();
  const [esperas, setEsperas] = useState([]);
  const [conflictos, setConflictos] = useState([]);
  const [errorRevision, setErrorRevision] = useState('');
  const [procesando, setProcesando] = useState(false);
  const revisar = useCallback(async () => {
    try {
      const { data } = await api.get('/pagos/flow/config', { params: { revision: 1 } });
      setConflictos(data.conflictos || []);
      setEsperas(data.ordenes_en_espera || []);
      setErrorRevision('');
    } catch {
      setErrorRevision('No se pudieron consultar los cobros pendientes de devolución.');
    }
  }, []);
  useEffect(() => { revisar(); }, [revisar]);
  async function verificarEspera(pago) {
    setProcesando(true);
    try {
      const { data } = await api.post(`/pagos/flow/${encodeURIComponent(pago.flow_token)}/confirmar`);
      mostrarExito(`Orden #${pago.id} · ${data.estado}`);
    } catch (error) {
      mostrarError(error.response?.data?.mensaje || 'No se pudo consultar la orden. Reintenta antes de entregar.');
    } finally {
      await revisar();
      await cargarVentas();
      setProcesando(false);
    }
  }
  async function cambiarMedioEnEspera(pago) {
    const id = usuario.id;
    if (procesando || localStorage.getItem('pos_cobro_' + id)) {
      mostrarError('Recupera primero el cobro pendiente de esta caja en Ventas.');
      return;
    }
    const carrito = localStorage.getItem('pos_carrito_' + id);
    const cambioPendiente = localStorage.getItem('pos_cambio_mp_' + id);
    if ((carrito && carrito !== '[]') || (cambioPendiente && cambioPendiente !== String(pago.id))) {
      mostrarError('Resuelve o vacía el carrito activo en Ventas antes de recuperar otra orden.');
      return;
    }
    if (!window.confirm(`¿Cambiar el medio de la orden #${pago.id} por S/ ${Number(pago.monto).toFixed(2)}? Verifica que sea el mismo cliente.`)) return;
    setProcesando(true);
    try {
      const { data } = await api.post(`/pagos/flow/mercadopago/${encodeURIComponent(pago.flow_token)}/cancelar`);
      if (data.estado !== 'Anulado') {
        mostrarError('Espera la cancelación confirmada antes de recibir dinero.');
        return;
      }
      localStorage.setItem('pos_cambio_mp_' + id, String(pago.id));
      navegar('/ventas');
    } catch (error) {
      mostrarError(error.response?.data?.mensaje || 'Consulta la orden y reintenta antes de cobrar.');
    } finally {
      await revisar();
      setProcesando(false);
    }
  }

  async function devolverCobro(pago) {
    if (!window.confirm(`¿Devolver S/ ${Number(pago.monto).toFixed(2)} por Mercado Pago para la orden #${pago.id}?`)) return;
    setProcesando(true);
    try {
      const { data } = await api.post(`/pagos/flow/${encodeURIComponent(pago.flow_token)}/reembolsar`);
      if (data.estado === 'Reembolsado') mostrarExito('Mercado Pago confirmó la devolución.');
      else mostrarError(data.mensaje || 'La devolución sigue pendiente de confirmación.');
    } catch (error) {
      mostrarError(error.response?.data?.mensaje || 'No se pudo confirmar la devolución.');
    } finally {
      await revisar();
      setProcesando(false);
    }
  }
  const [pagination, setPagination] = useState({ total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [errorDetalle, setErrorDetalle] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [filtroMetodo, setFiltroMetodo] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [detalleVenta, setDetalleVenta] = useState(null);
  const [descargandoComprobante, setDescargandoComprobante] = useState(false);
  const [conciliandoId, setConciliandoId] = useState(null);
  const [ventaAAnular, setVentaAAnular] = useState(null);
  const [motivoAnular, setMotivoAnular] = useState('');
  const [metodoDevolucionYape, setMetodoDevolucionYape] = useState('');
  const [metodoDevolucionFlow, setMetodoDevolucionFlow] = useState('');
  const [anulando, setAnulando] = useState(false);
  const anulandoRef = useRef(false);
  const [decisionesRepo, setDecisionesRepo] = useState({});

  const abrirModalAnular = (venta) => {
    setVentaAAnular(venta);
    setMetodoDevolucionYape('');
    setMetodoDevolucionFlow('');
    const iniciales = {};
    for (const detalle of venta.detalles || []) {
      iniciales[detalle.id] = { reponer: true, motivo: '', detalle: '' };
    }
    setDecisionesRepo(iniciales);
  };

  const cerrarModalAnular = () => {
    setVentaAAnular(null);
    setMotivoAnular('');
    setMetodoDevolucionYape('');
    setMetodoDevolucionFlow('');
    setDecisionesRepo({});
  };

  const actualizarDecision = (detalleId, cambios) => {
    setDecisionesRepo((prev) => ({ ...prev, [detalleId]: { ...prev[detalleId], ...cambios } }));
  };

  const rangoFechaInvalido = Boolean(fechaInicio && fechaHasta && fechaInicio > fechaHasta);

  const cargarVentas = useCallback(async () => {
    if (fechaInicio && fechaHasta && fechaInicio > fechaHasta) {
      setError('La fecha "Desde" no puede ser posterior a la fecha "Hasta"');
      setVentas([]);
      setPagination({ total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setErrorDetalle('');
    try {
      const params = { pagina: paginaActual, limite: 25 };
      if (fechaInicio) params.fecha_inicio = fechaInicio;
      if (fechaHasta) params.fecha_hasta = fechaHasta;
      if (filtroMetodo) params.metodo_pago = filtroMetodo;

      const { data } = await api.get('/ventas', { params });
      setVentas(data.data || []);
      setPagination(data.pagination || { total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cargar historial');
    } finally {
      setLoading(false);
    }
  }, [paginaActual, fechaInicio, fechaHasta, filtroMetodo]);

  useEffect(() => { cargarVentas(); }, [cargarVentas]);

  const handleFiltrar = () => {
    if (paginaActual === 1) {
      cargarVentas();
    } else {
      setPaginaActual(1);
    }
  };
  const handleLimpiar = () => { setFechaInicio(''); setFechaHasta(''); setFiltroMetodo(''); setPaginaActual(1); };

  const verDetalle = async (id) => {
    setErrorDetalle('');
    try {
      const { data } = await api.get(`/ventas/${id}`);
      setDetalleVenta(data);
    } catch (err) {
      setErrorDetalle(err.response?.data?.mensaje || 'Error al cargar detalle de venta');
    }
  };

  const conciliarYape = async (venta) => {
    if (conciliandoId) return;
    setConciliandoId(venta.id);
    try {
      const { data } = await api.patch(`/ventas/${venta.id}/verificar-yape`);
      setVentas((prev) => prev.map((item) => (item.id === data.id ? data : item)));
      if (detalleVenta?.id === data.id) {
        setDetalleVenta(data);
      }
      mostrarExito(`Pago Yape de la venta #${String(data.id).padStart(6, '0')} conciliado correctamente.`);
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || 'No se pudo conciliar el pago Yape');
    } finally {
      setConciliandoId(null);
    }
  };

  const descargarComprobante = async () => {
    if (!detalleVenta) return;
    setDescargandoComprobante(true);
    try {
      await generarComprobantePDF(detalleVenta, empresa, igv);
    } catch (err) {
      mostrarError(err.message || 'Error al generar el comprobante PDF');
    } finally {
      setDescargandoComprobante(false);
    }
  };

  const resolverReembolsoMercadoPago = async (venta) => {
    if (anulandoRef.current) return;
    anulandoRef.current = true;
    setAnulando(true);
    try {
      const { data } = await api.patch(`/ventas/${venta.id}/anular`, {});
      if (data.flow_reembolso_estado === 'refunded') mostrarExito('Mercado Pago confirmó el reembolso.');
      else mostrarError('Mercado Pago todavía no confirma el reembolso.');
      await cargarVentas();
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || 'No se pudo consultar el reembolso.');
    } finally {
      anulandoRef.current = false;
      setAnulando(false);
    }
  };

  const confirmarAnular = async () => {
    if (anulandoRef.current) return;
    if (!motivoAnular.trim()) {
      mostrarError('Debes indicar un motivo de anulación');
      return;
    }
    if (ventaAAnular.metodo_pago === 'Yape' && !metodoDevolucionYape) {
      mostrarError('Debes seleccionar cómo se gestionará el abono Yape');
      return;
    }
    if (ventaAAnular.metodo_pago === 'Flow' && ventaAAnular.proveedor_pago !== 'MercadoPago' && !metodoDevolucionFlow) {
      mostrarError('Debes seleccionar cómo se devolverá el pago Flow Perú');
      return;
    }
    for (const detalle of ventaAAnular.detalles || []) {
      const decision = decisionesRepo[detalle.id];
      if (!decision.reponer && !decision.motivo) {
        mostrarError(`Indica el motivo por el que "${detalle.producto_nombre_snapshot || detalle.producto?.nombre}" no vuelve a stock`);
        return;
      }
    }
    anulandoRef.current = true;
    setAnulando(true);
    try {
      const detallesPayload = (ventaAAnular.detalles || []).map((detalle) => {
        const decision = decisionesRepo[detalle.id];
        return {
          id: detalle.id,
          reponer_stock: decision.reponer,
          motivo_perdida: decision.reponer ? undefined : decision.motivo,
          motivo_perdida_detalle: decision.reponer ? undefined : (decision.detalle.trim() || undefined),
        };
      });
      const { data: anulada } = await api.patch(`/ventas/${ventaAAnular.id}/anular`, {
        motivo: motivoAnular.trim(),
        detalles: detallesPayload,
        metodo_devolucion:
          ventaAAnular.metodo_pago === 'Yape'
            ? metodoDevolucionYape
            : ventaAAnular.metodo_pago === 'Flow'
              ? ventaAAnular.proveedor_pago === 'MercadoPago' ? 'Reembolso_Flow' : metodoDevolucionFlow
              : 'Efectivo',
      });
      const detalleFlow = anulada.metodo_devolucion === 'Reembolso_Flow'
        ? ' · ' + (anulada.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow') + ' · ' + estadoReembolsoFlow(anulada)
        : '';
      mostrarExito(`Venta #${String(ventaAAnular.id).padStart(6, '0')} anulada${detalleFlow}`);
      cerrarModalAnular();
      cargarVentas();
      notificarCambioStock();
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || 'Error al anular la venta');
    } finally {
      anulandoRef.current = false;
      setAnulando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Historial de Ventas</h1>
      </div>

      {errorRevision && <p role="alert">{errorRevision} <button className="underline" onClick={revisar}>Reintentar</button></p>}
      {esperas.length > 0 && (
        <section aria-label="Órdenes de agente" className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Órdenes de agente y cambios de medio</h2>
            <button onClick={revisar} disabled={procesando} className="px-3 py-3 underline">Actualizar órdenes</button>
          </div>
          <p>Compara la referencia del cliente. Se muestran las pendientes y las últimas 50 resueltas.</p>
          <div className="max-h-72 space-y-2 overflow-auto">
            {esperas.map(pago => (
              <div key={pago.id} className="rounded-lg bg-white p-3">
                <strong>Orden #{pago.id} · Turno #{pago.turno_id} · S/ {Number(pago.monto).toFixed(2)} · {pago.estado}</strong>
                {pago.venta_alternativa_id && <p>Cambio de medio · Venta #{pago.venta_alternativa_id}</p>}
                {pago.estado === 'Pendiente' && <p>Sin acreditación confirmada. No entregar. {pago.flow_token ? '' : 'Pide al supervisor verificar la orden.'}</p>}
                {pago.estado === 'Pendiente' && pago.flow_token && (
                  <button disabled={procesando || Boolean(errorRevision)} onClick={() => verificarEspera(pago)}
                    className="mt-2 rounded-lg bg-sky-800 px-4 py-3 text-white disabled:opacity-50">Verificar acreditación</button>
                )}
                {pago.puede_cambiar_medio && (
                  <button disabled={procesando || Boolean(errorRevision)} onClick={() => cambiarMedioEnEspera(pago)}
                    className="mt-2 rounded-lg px-4 py-3 text-sky-900 underline disabled:opacity-50">
                    {pago.estado === 'Anulado' ? 'Continuar cambio de medio' : 'Cancelar para cambiar de medio'}
                  </button>
                )}
                {pago.estado === 'Pagado' && <p>Venta #{pago.venta_id} acreditada. Comprueba con el responsable si ya se entregó.</p>}
                {pago.estado === 'Conflicto' && <p>Dinero por devolver. No entregar. Solicita la devolución al gerente o administrador.</p>}
                {pago.estado === 'Reembolsado' && <p>Devolución digital confirmada.</p>}
                {pago.estado === 'ReembolsoPendiente' && <p>El supervisor debe confirmar la devolución en la venta.</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Filtros */}
      {puedeAnular && conflictos.length > 0 && <section aria-label="Cobros en revisión" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
        <h2 className="font-semibold">Cobros de Mercado Pago en revisión</h2>

        {conflictos.map(pago => <div key={pago.id} className="rounded-lg bg-white p-3">
          <strong>Orden #{pago.id} · Turno #{pago.turno_id} · S/ {Number(pago.monto).toFixed(2)}</strong>
          <p>{pago.motivo_conflicto}</p>
          {pago.flow_reembolso_estado === 'por_conciliar' && <p>Devolución sin confirmar. Consulta antes de volver a pagar al cliente.</p>}
          <button className="mt-2 rounded-lg bg-indigo-700 px-4 py-3 text-white" disabled={procesando || Boolean(errorRevision)} onClick={() => devolverCobro(pago)}>{pago.flow_reembolso_estado === 'por_conciliar' ? 'Consultar devolución' : 'Solicitar devolución'}</button>
        </div>)}
      </section>}
      <div className="flex flex-wrap items-end gap-3 rounded-xl bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Desde</label>
          <input
            type="date"
            value={fechaInicio}
            max={fechaHasta || undefined}
            onChange={(e) => setFechaInicio(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Hasta</label>
          <input
            type="date"
            value={fechaHasta}
            min={fechaInicio || undefined}
            onChange={(e) => setFechaHasta(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Método de pago</label>
          <select
            value={filtroMetodo}
            onChange={(e) => setFiltroMetodo(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Todos</option>
            <option value="Efectivo">Efectivo</option>
            <option value="Flow">Pasarela digital</option>
            <option value="Yape">Yape/Plin</option>
          </select>
        </div>
        <button
          onClick={handleFiltrar}
          disabled={rangoFechaInvalido}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Search className="mr-1 inline h-4 w-4" />
          Filtrar
        </button>
        <button
          onClick={handleLimpiar}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
        >
          <X className="mr-1 inline h-4 w-4" />
          Limpiar
        </button>
        {rangoFechaInvalido && (
          <p className="w-full text-xs text-red-500">
            La fecha "Desde" no puede ser posterior a la fecha "Hasta"
          </p>
        )}
      </div>

      {errorDetalle && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{errorDetalle}</span>
          <button
            onClick={() => setErrorDetalle('')}
            className="rounded p-1 text-red-500 hover:bg-red-100"
            aria-label="Cerrar error de detalle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Tabla */}
      <div className="overflow-hidden rounded-xl bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
          </div>
        ) : error ? (
          <div className="px-6 py-4 text-sm text-red-600">{error}</div>
        ) : ventas.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">No se encontraron ventas</div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">N°</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Fecha / Hora</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Cajero</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Método</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-600">Monto</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Conciliación Yape</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Estado</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {ventas.map((v) => (
                    <tr key={v.id} className="border-b border-gray-50 transition-colors hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-800">
                        <div>#{String(v.id).padStart(6, '0')}</div>
                        {v.referencia_pago && (
                          <div className="text-[11px] font-mono text-gray-400">Ref. {v.referencia_pago}</div>
                        )}
                        {v.flow_order && (
                          <div className="text-[11px] font-mono text-sky-600">Flow #{v.flow_order}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        <div>{new Date(v.createdAt).toLocaleDateString('es-PE')}</div>
                        <div className="text-xs text-gray-400">{new Date(v.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{v.usuario?.nombre || '-'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          v.metodo_pago === 'Flow'
                            ? 'bg-sky-100 text-sky-700'
                            : v.metodo_pago === 'Yape'
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-green-100 text-green-700'
                        }`}>
                          {v.metodo_pago === 'Yape' ? <Smartphone className="h-3 w-3" /> : v.metodo_pago === 'Flow' ? <ShieldCheck className="h-3 w-3" /> : <Banknote className="h-3 w-3" />}
                          {v.metodo_pago === 'Flow' ? (v.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow Perú') : v.metodo_pago}
                        </span>
                      </td>
                      <td className={`px-4 py-3 text-right font-medium ${v.estado === 'Anulada' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
                        S/ {Number(v.monto_total).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {v.metodo_pago === 'Yape' ? (
                          <div className="flex flex-col items-center">
                            {v.yape_verificado ? (
                              <span
                                className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
                                title={
                                  [
                                    v.verificadorYape?.nombre ? `Por ${v.verificadorYape.nombre}` : '',
                                    v.yape_verificado_en ? new Date(v.yape_verificado_en).toLocaleString('es-PE') : '',
                                  ].filter(Boolean).join(' · ')
                                }
                              >
                                <CheckCircle className="h-3.5 w-3.5" />
                                Conciliado
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                <XCircle className="h-3.5 w-3.5" />
                                Pendiente de verificar
                              </span>
                            )}
                            <BadgesAbonoYape venta={v} />
                          </div>
                        ) : v.metodo_pago === 'Flow' ? (
                          <div className="flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Verificado por Flow
                            </span>
                            {v.estado === 'Anulada' && v.metodo_devolucion === 'Reembolso_Flow' && (
                              <span className="inline-flex items-center rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                Reembolso Flow · {estadoReembolsoFlow(v)}
                              </span>
                            )}
                            {v.estado === 'Anulada' && v.metodo_devolucion === 'Efectivo' && (
                              <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                                Devuelto · Efectivo
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {v.estado === 'Anulada' ? (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700"
                            title={v.motivo_anulacion || ''}
                          >
                            <Ban className="h-3 w-3" />
                            Anulada
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            Completada
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1">
                          <button
                            onClick={() => verDetalle(v.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detalle
                          </button>
                          {puedeConciliarYape && v.metodo_pago === 'Yape' && v.estado === 'Completada' && !v.yape_verificado && (
                            <button
                              onClick={() => conciliarYape(v)}
                              disabled={conciliandoId === v.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {conciliandoId === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                              Conciliar Yape
                            </button>
                          )}
                          {puedeAnular && v.estado !== 'Anulada' && (
                            <button
                              onClick={() => abrirModalAnular(v)}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Anular
                            </button>
                          )}
                          {puedeAnular && v.estado === 'Anulada' && v.proveedor_pago === 'MercadoPago' &&
                            v.flow_reembolso_estado === 'por_conciliar' && (
                            <button type="button" disabled={anulando} onClick={() => resolverReembolsoMercadoPago(v)} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600">
                              Resolver reembolso
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Paginación */}
            {pagination.totalPaginas > 1 && (
              <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
                <span className="text-sm text-gray-500">
                  Mostrando {(pagination.pagina - 1) * pagination.limite + 1}–{Math.min(pagination.pagina * pagination.limite, pagination.total)} de {pagination.total} ventas
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                    disabled={paginaActual === 1}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-sm text-gray-600">{paginaActual} / {pagination.totalPaginas}</span>
                  <button
                    onClick={() => setPaginaActual((p) => Math.min(pagination.totalPaginas, p + 1))}
                    disabled={paginaActual === pagination.totalPaginas}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal detalle */}
      {detalleVenta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setDetalleVenta(null)}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-800">Venta #{String(detalleVenta.id).padStart(6, '0')}</h2>
                <p className="text-xs text-gray-400">
                  {detalleVenta.tipo_comprobante === 'Factura' ? 'Factura Interna' : 'Boleta Interna'} {construirNumeroComprobante(detalleVenta, empresa)}
                </p>
              </div>
              <button onClick={() => setDetalleVenta(null)} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              {detalleVenta.estado === 'Anulada' && (
                <div className="rounded-lg bg-red-50 p-3 text-red-700">
                  <p className="text-xs font-semibold uppercase tracking-wide">Venta anulada</p>
                  <p className="mt-1">{detalleVenta.motivo_anulacion}</p>
                  <p className="mt-1 text-xs text-red-500">
                    Por {detalleVenta.anulado_por?.nombre || '-'}
                    {detalleVenta.anulado_en ? ` el ${new Date(detalleVenta.anulado_en).toLocaleString('es-PE')}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <BadgesAbonoYape venta={detalleVenta} />
                  </div>
                </div>
              )}

              {(detalleVenta.venta_reemplazada_id || detalleVenta.ventaReemplazada) && detalleVenta.estado !== 'Anulada' && (
                <div className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800">
                  <ArrowRightLeft className="mr-1 inline h-3.5 w-3.5" />
                  Esta venta reutilizó el abono vigente de la{' '}
                  <strong>Venta #{detalleVenta.ventaReemplazada?.id ?? detalleVenta.venta_reemplazada_id}</strong>.
                </div>
              )}

              {(detalleVenta.emisor_nombre_snapshot || empresa?.nombre) && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 text-xs text-gray-700">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    Emisor histórico del comprobante
                  </p>
                  <p className="mt-1 font-semibold text-gray-800">
                    {detalleVenta.emisor_nombre_snapshot || empresa?.nombre}
                  </p>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-gray-600">
                    {(detalleVenta.emisor_ruc_snapshot || empresa?.ruc) && (
                      <span>RUC: {detalleVenta.emisor_ruc_snapshot || empresa?.ruc}</span>
                    )}
                    <span>
                      IGV:{' '}
                      {detalleVenta.igv_porcentaje_snapshot != null
                        ? `${detalleVenta.igv_porcentaje_snapshot}%`
                        : `${Math.round(igv * 100)}%`}
                    </span>
                  </div>
                  {(detalleVenta.emisor_direccion_snapshot || empresa?.direccion) && (
                    <p className="mt-0.5 text-gray-500">
                      {detalleVenta.emisor_direccion_snapshot || empresa?.direccion}
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3">
                <div>
                  <span className="text-xs text-gray-500">Fecha</span>
                  <p className="font-medium">
                    {new Date(detalleVenta.createdAt).toLocaleDateString('es-PE')}{' '}
                    {new Date(detalleVenta.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-gray-500">Cajero</span>
                  <p className="font-medium">{detalleVenta.usuario?.nombre || '-'}</p>
                </div>
                <div>
                  <span className="text-xs text-gray-500">Método de pago</span>
                  <p className="font-medium">{detalleVenta.metodo_pago}</p>
                </div>
                <div>
                  <span className="text-xs text-gray-500">Monto total</span>
                  <p className="font-bold text-gray-800">S/ {Number(detalleVenta.monto_total).toFixed(2)}</p>
                </div>

                {/* Datos de adquirente / cliente */}
                {(detalleVenta.cliente_ruc || detalleVenta.cliente_doc || detalleVenta.cliente_dni) && (
                  <div className="col-span-2 border-t border-gray-200 pt-2">
                    <span className="text-xs text-gray-500">
                      {detalleVenta.tipo_comprobante === 'Factura' ? 'Cliente (Factura)' : 'Adquirente (Art. 8.3.10)'}
                    </span>
                    <p className="font-medium">
                      {detalleVenta.cliente_tipo_doc || (detalleVenta.cliente_ruc ? 'RUC' : 'DNI')}:{' '}
                      {detalleVenta.cliente_ruc || detalleVenta.cliente_doc || detalleVenta.cliente_dni}
                    </p>
                    {detalleVenta.cliente_razon_social && (
                      <p className="text-xs text-gray-600">{detalleVenta.cliente_razon_social}</p>
                    )}
                    {(detalleVenta.cliente_nombres || detalleVenta.cliente_apellidos) && (
                      <p className="text-xs text-gray-600">
                        {[detalleVenta.cliente_nombres, detalleVenta.cliente_apellidos].filter(Boolean).join(' ')}
                      </p>
                    )}
                  </div>
                )}

                {detalleVenta.metodo_pago === 'Yape' && (
                  <>
                    <div>
                      <span className="text-xs text-gray-500">Monto Yape</span>
                      <p className="font-medium">S/ {Number(detalleVenta.monto_yape || detalleVenta.monto_total).toFixed(2)}</p>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500">Conciliación</span>
                      <p className="flex items-center gap-1 font-medium">
                        {detalleVenta.yape_verificado ? (
                          <><CheckCircle className="h-3.5 w-3.5 text-emerald-500" /> Conciliado</>
                        ) : (
                          <><XCircle className="h-3.5 w-3.5 text-amber-500" /> Pendiente de verificar</>
                        )}
                      </p>
                    </div>
                    {detalleVenta.yape_verificado && (detalleVenta.verificadorYape || detalleVenta.yape_verificado_en) && (
                      <div className="col-span-2">
                        <span className="text-xs text-gray-500">Conciliado por</span>
                        <p className="font-medium">
                          {detalleVenta.verificadorYape?.nombre || 'Supervisor'}
                          {detalleVenta.yape_verificado_en ? ` · ${new Date(detalleVenta.yape_verificado_en).toLocaleString('es-PE')}` : ''}
                        </p>
                      </div>
                    )}
                    {detalleVenta.referencia_pago && (
                      <div className="col-span-2">
                        <span className="text-xs text-gray-500">Referencia de la operación</span>
                        <p className="font-mono font-medium">{detalleVenta.referencia_pago}</p>
                      </div>
                    )}
                  </>
                )}

                {detalleVenta.metodo_pago === 'Flow' && (
                  <>
                    <div>
                      <span className="text-xs text-gray-500">Pasarela</span>
                      <p className="font-medium text-sky-700">
                        {detalleVenta.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow Perú'} {detalleVenta.flow_order ? `(Orden #${detalleVenta.flow_order})` : ''}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500">Medio / Estado</span>
                      <p className="font-medium">
                        {detalleVenta.flow_medio_pago || 'Verificado por la pasarela'}
                        {detalleVenta.flow_reembolso_id ? ` · Reembolso #${detalleVenta.flow_reembolso_id}` : ''}
                        {detalleVenta.metodo_devolucion === 'Reembolso_Flow' && ` · ${estadoReembolsoFlow(detalleVenta)}`}
                      </p>
                    </div>
                  </>
                )}

                {detalleVenta.metodo_pago === 'Efectivo' && (
                  <>
                    <div>
                      <span className="text-xs text-gray-500">Recibido</span>
                      <p className="font-medium">S/ {Number(detalleVenta.monto_recibido || 0).toFixed(2)}</p>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500">Vuelto</span>
                      <p className="font-medium">S/ {Number(detalleVenta.vuelto || 0).toFixed(2)}</p>
                    </div>
                  </>
                )}
              </div>

              <h3 className="font-semibold text-gray-700">Productos</h3>
              <div className="divide-y divide-gray-100">
                {(detalleVenta.detalles || []).map((d, i) => (
                  <div key={i} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-medium text-gray-700">
                        {d.producto_nombre_snapshot || d.producto?.nombre || 'Producto'}
                      </p>
                      <p className="text-xs text-gray-400">
                        {d.producto_marca_snapshot || d.producto?.marca || ''} x{d.cantidad}
                      </p>
                    </div>
                    <span className="font-medium text-gray-800">S/ {Number(d.subtotal).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <p className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-center text-xs font-medium text-gray-600">
                Comprobante interno de venta — Sin validez tributaria SUNAT
              </p>

              <div className="flex flex-col gap-2">
                {puedeConciliarYape && detalleVenta.metodo_pago === 'Yape' && detalleVenta.estado === 'Completada' && !detalleVenta.yape_verificado && (
                  <button
                    onClick={() => conciliarYape(detalleVenta)}
                    disabled={conciliandoId === detalleVenta.id}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {conciliandoId === detalleVenta.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    Conciliar Yape
                  </button>
                )}

                <button
                  onClick={descargarComprobante}
                  disabled={descargandoComprobante}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
                    detalleVenta.estado === 'Anulada'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-indigo-600 hover:bg-indigo-700'
                  }`}
                >
                  {descargandoComprobante ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {detalleVenta.estado === 'Anulada'
                    ? 'Descargar copia ANULADA PDF'
                    : detalleVenta.tipo_comprobante === 'Factura'
                      ? 'Descargar Factura Interna PDF'
                      : 'Descargar Boleta Interna PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal anular venta / devolución (DEC-VEN-03) */}
      {ventaAAnular && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => { if (!anulando) cerrarModalAnular(); }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-2 text-lg font-bold text-gray-800">
              Anular venta #{String(ventaAAnular.id).padStart(6, '0')}
            </h2>
            <p className="mb-4 text-sm text-gray-500">
              Monto: <strong>S/ {Number(ventaAAnular.monto_total).toFixed(2)}</strong> ({ventaAAnular.metodo_pago}).
              Se anula la venta completa y se ajusta el turno abierto. Cada decisión afecta a todas las unidades de la línea. Si solo devuelven una parte, cancela este diálogo.
            </p>

            {/* Selector explícito de opciones para ventas Flow Perú */}
            {ventaAAnular.proveedor_pago === 'MercadoPago' && (
              <p className="mb-4 text-sm text-gray-600">Se solicita la devolución a Mercado Pago. El egreso digital se registra cuando la pasarela confirma el reembolso.</p>
            )}
            {ventaAAnular.metodo_pago === 'Flow' && ventaAAnular.proveedor_pago !== 'MercadoPago' && (
              <div className="mb-4 space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
                  Gestión de devolución Flow Perú <span className="text-red-500">*</span>
                </label>
                {OPCIONES_DEVOLUCION_FLOW.map((op) => (
                  <label
                    key={op.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                      metodoDevolucionFlow === op.value
                        ? 'border-indigo-500 bg-indigo-50/60'
                        : 'border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="metodo_devolucion_flow"
                      value={op.value}
                      checked={metodoDevolucionFlow === op.value}
                      onChange={(e) => setMetodoDevolucionFlow(e.target.value)}
                      className="mt-0.5 h-4 w-4 text-indigo-600 focus:ring-indigo-400"
                    />
                    <div>
                      <p className="text-sm font-medium text-gray-800">{op.label}</p>
                      <p className="text-xs text-gray-500">{op.descripcion}</p>
                    </div>
                  </label>
                ))}
              </div>
            )}

            {/* Selector explícito de 3 opciones para ventas Yape (DEC-VEN-03) */}
            {ventaAAnular.metodo_pago === 'Yape' && (
              <div className="mb-4 space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wide text-gray-600">
                  Gestión del abono Yape/Plin <span className="text-red-500">*</span>
                </label>
                {OPCIONES_DEVOLUCION_YAPE.map((op) => (
                  <label
                    key={op.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                      metodoDevolucionYape === op.value
                        ? 'border-indigo-500 bg-indigo-50/60'
                        : 'border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="metodo_devolucion_yape"
                      value={op.value}
                      checked={metodoDevolucionYape === op.value}
                      onChange={(e) => setMetodoDevolucionYape(e.target.value)}
                      className="mt-0.5 h-4 w-4 text-indigo-600 focus:ring-indigo-400"
                    />
                    <div>
                      <p className="text-sm font-medium text-gray-800">{op.label}</p>
                      <p className="text-xs text-gray-500">{op.descripcion}</p>
                    </div>
                  </label>
                ))}
              </div>
            )}

            <label className="mb-1 block text-xs font-medium text-gray-500">
              Motivo de anulación <span className="text-red-500">*</span>
            </label>
            <textarea
              value={motivoAnular}
              onChange={(e) => setMotivoAnular(e.target.value)}
              rows={2}
              autoFocus
              className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="Ej: producto incorrecto, cliente se arrepintió, error de cobro..."
            />

            <p className="mb-2 text-xs font-medium text-gray-500">Productos de la venta</p>
            <div className="mb-4 space-y-2">
              {(ventaAAnular.detalles || []).map((detalle) => {
                const decision = decisionesRepo[detalle.id] || { reponer: true, motivo: '', detalle: '' };
                return (
                  <div key={detalle.id} className="rounded-lg border border-gray-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-gray-700">
                        {detalle.producto_nombre_snapshot || detalle.producto?.nombre}{' '}
                        <span className="text-gray-400">x{detalle.cantidad}</span>
                      </span>
                      <label className="flex shrink-0 items-center gap-1.5 text-xs text-gray-600">
                        <input
                          type="checkbox"
                          checked={decision.reponer}
                          onChange={(e) => actualizarDecision(detalle.id, { reponer: e.target.checked, motivo: '' })}
                          className="h-4 w-4 rounded border-gray-300 text-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        Repone stock
                      </label>
                    </div>
                    {!decision.reponer && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <select
                          value={decision.motivo}
                          onChange={(e) => actualizarDecision(detalle.id, { motivo: e.target.value })}
                          className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-400"
                        >
                          <option value="">Motivo de la pérdida...</option>
                          {MOTIVOS_PERDIDA.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={decision.detalle}
                          onChange={(e) => actualizarDecision(detalle.id, { detalle: e.target.value })}
                          placeholder="Detalle (opcional)"
                          className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-400"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={cerrarModalAnular}
                disabled={anulando}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarAnular}
                disabled={anulando}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                {anulando && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirmar anulación
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast mensaje={toast.mensaje} tipo={toast.tipo} visible={toast.visible} onCerrar={cerrar} />
    </div>
  );
}
