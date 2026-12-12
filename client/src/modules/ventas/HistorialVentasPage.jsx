import { useState, useEffect, useCallback } from 'react';
import { Search, X, ChevronLeft, ChevronRight, Eye, FileText, CheckCircle, XCircle, Banknote, Smartphone, Loader2, Ban } from 'lucide-react';
import api from '../../utils/axios';
import Breadcrumb from '../../components/Breadcrumb';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';
import { useAuth } from '../../context/AuthContext';
import { rolSatisface } from '../../utils/roles';
import { useStockSync } from '../../context/StockSyncContext';
import { afectaciones, generarComprobantePDF, construirNumeroComprobante } from '../../utils/comprobante';
import { obtenerEstadoDocumentoInterno } from '../../utils/estadoDocumento';

// Mismo catálogo que MOTIVOS_PERDIDA_DEVOLUCION en venta.controller.js.
const MOTIVOS_PERDIDA = ['Vencido', 'Dañado', 'Otro'];

export default function HistorialVentasPage() {
  const { usuario } = useAuth();
  const { notificarCambioStock } = useStockSync();
  const puedeAnular = rolSatisface(usuario?.rol, ['Administrador', 'Gerente', 'Vendedor']);
  const { toast, mostrarExito, mostrarError, cerrar } = useToast();

  const [ventas, setVentas] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [filtroMetodo, setFiltroMetodo] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [detalleVenta, setDetalleVenta] = useState(null);
  const [descargandoComprobante, setDescargandoComprobante] = useState(false);
  const [ventaAAnular, setVentaAAnular] = useState(null);
  const [motivoAnular, setMotivoAnular] = useState('');
  const [anulando, setAnulando] = useState(false);
  // Por cada línea de la venta: cuántas unidades no vuelven a stock vendible
  // (y con qué motivo) — clave = id de la línea (DetalleVenta).
  const [decisionesRepo, setDecisionesRepo] = useState({});
  const [referenciaReembolso, setReferenciaReembolso] = useState('');

  const [consultando, setConsultando] = useState(false);
  const abrirModalAnular = async (venta) => {
    if (consultando) return;
    setConsultando(true);
    try {
      const { data: plan } = await api.get('/ventas/' + venta.id + '/reembolso');
      if (plan.version !== venta.reembolsos.length) {
        mostrarError('Hay una devolución nueva. Revisa el historial actualizado.');
        cargarVentas();
        return;
      }
      setVentaAAnular({ ...venta, plan, detalles: venta.detalles.map(d => ({
        ...d, lotes: venta.lotes_disponibles?.[d.id] || [],
      })) });
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || 'No se pudo consultar la caja.');
      cargarVentas();
      return;
    } finally {
      setConsultando(false);
    }
    const iniciales = {};
    for (const detalle of venta.detalles || []) {
      iniciales[detalle.id] = { cantidad: '0', perdida: '', motivo: '', detalle: '' };
    }
    setDecisionesRepo(iniciales);
  };

  const cerrarModalAnular = () => {
    setVentaAAnular(null);
    setMotivoAnular('');
    setReferenciaReembolso('');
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

  const handleFiltrar = () => { setPaginaActual(1); };
  const handleLimpiar = () => { setFechaInicio(''); setFechaHasta(''); setFiltroMetodo(''); setPaginaActual(1); };

  const verDetalle = async (id) => {
    try {
      const { data } = await api.get(`/ventas/${id}`);
      setDetalleVenta(data);
    } catch (err) {
      setError('Error al cargar el detalle de venta');
    }
  };

  const descargarComprobante = async () => {
    if (!detalleVenta) return;
    setDescargandoComprobante(true);
    try {
      const { data: estadoActualizado } = await api.get(`/ventas/${detalleVenta.id}`);
      setDetalleVenta(estadoActualizado);
      if (estadoActualizado.estado === 'Anulada') {
        mostrarError('La venta fue anulada. La descarga como documento vigente quedó inhabilitada.');
        return;
      }
      await generarComprobantePDF(estadoActualizado);
    } catch (err) {
      mostrarError(err.message || 'Error al generar el comprobante PDF');
    } finally {
      setDescargandoComprobante(false);
    }
  };

  const lineas = (ventaAAnular?.detalles || []).map(d => {
    const disponible = d.cantidad - (ventaAAnular.devueltas[d.id] || 0);
    const decision = decisionesRepo[d.id];
    if (d.lotes.length > 1) {
      const lotes = d.lotes.map(c => {
        const fila = decision.reparto?.[c.entrada_id] ?? { cantidad: '0', baja: '' };
        const cantidad = Number(fila.cantidad);
        const baja = Number(fila.baja);
        const valida = /^\d+$/.test(fila.cantidad) && cantidad <= c.cantidad &&
          (cantidad === 0 || (/^\d+$/.test(fila.baja) && baja <= cantidad));
        return { entrada_id: c.entrada_id, cantidad, baja, valida };
      });
      const cantidad = lotes.reduce((s, l) => s + l.cantidad, 0);
      const perdida = lotes.reduce((s, l) => s + l.baja, 0);
      const valida = cantidad <= disponible && lotes.every(l => l.valida);
      return { ...d, disponible, cantidad, valida, lotesElegidos: lotes.filter(l => l.cantidad > 0),
        decision: { ...decision, cantidad: String(cantidad), perdida: String(perdida) },
        importe: valida ? cantidad * Math.round(Number(d.precio_unitario) * 100) : 0 };
    }
    const cantidad = Number(decision?.cantidad);
    const valida = /^\d+$/.test(decision?.cantidad) && cantidad <= disponible;
    return { ...d, disponible, decision, cantidad, valida,
      importe: valida ? cantidad * Math.round(Number(d.precio_unitario) * 100) : 0 };
  });
  const elegido = lineas.reduce((s, l) => s + l.importe, 0);
  const saldo = Math.round((ventaAAnular?.plan.saldo || 0) * 100);
  const efectivo = Math.min(elegido, Math.round((ventaAAnular?.plan.devoluciones.Efectivo || 0) * 100));
  const reintegro = elegido === saldo ? Math.round((ventaAAnular?.plan.reintegroEfectivo || 0) * 100) : 0;
  const digital = elegido - efectivo + reintegro;
  const faltaEfectivo = efectivo - reintegro > Math.round((ventaAAnular?.plan.disponible || 0) * 100);
  const seleccionValida = elegido > 0 && elegido <= saldo && lineas.every(l => l.valida) && !faltaEfectivo;
  const soles = centimos => 'S/ ' + (centimos / 100).toFixed(2);

  const confirmarAnular = async () => {
    if (!seleccionValida || anulando) return;
    if (!/(?:\p{L}.*){3}/su.test(motivoAnular)) {
      mostrarError('Describe el motivo con al menos tres letras.');
      return;
    }
    const pagoDigital = digital > 0;
    if (pagoDigital && !/^[A-Za-z0-9]{6,30}$/.test(referenciaReembolso.trim())) {
      mostrarError('Ingresa el número de operación de la devolución por transferencia');
      return;
    }
    for (const detalle of lineas) {
      if (!detalle.cantidad) continue;
      const decision = detalle.decision;
      if (!/^\d+$/.test(decision.perdida) || Number(decision.perdida) > detalle.cantidad) {
        mostrarError('Indica cuántas unidades retirar de cada producto.');
        return;
      }
      if (decision.motivo === 'Otro' && !/\p{L}/u.test(decision.detalle)) {
        mostrarError('Escribe la causa de la baja.');
        return;
      }
      if (decision.perdida > 0 && !decision.motivo) {
        mostrarError(`Indica el motivo por el que "${detalle.producto?.nombre}" no vuelve a stock`);
        return;
      }
    }
    setAnulando(true);
    try {
      const detallesPayload = lineas.map((detalle) => {
        const decision = detalle.decision;
        return {
          id: detalle.id,
          cantidad_devuelta: Number(decision.cantidad),
          lotes: detalle.lotesElegidos,
          cantidad_perdida: Number(decision.perdida),
          motivo_perdida: decision.perdida > 0 ? decision.motivo : undefined,
          motivo_perdida_detalle: decision.perdida > 0 ? (decision.detalle.trim() || undefined) : undefined,
        };
      });
      const { data: actualizada } = await api.patch(`/ventas/${ventaAAnular.id}/anular`, {
        turno_id: ventaAAnular.plan.turno_id,
        version: ventaAAnular.plan.version,
        motivo: motivoAnular.trim(),
        detalles: detallesPayload,
        referencia_reembolso: pagoDigital ? referenciaReembolso.trim() : undefined,
      });
      mostrarExito(actualizada.estado === 'Anulada' ? 'Venta anulada. Reembolso registrado.' :
        'Reembolso de ' + soles(elegido) + '. Venta vigente por ' + soles(saldo - elegido) + '.');
      cerrarModalAnular();
      cargarVentas();
      notificarCambioStock();
    } catch (err) {
      if (err.response?.status === 409) {
        cerrarModalAnular();
        cargarVentas();
        mostrarError(err.response.data?.mensaje || 'Actualiza la venta.');
      } else if (!err.response || err.response.status >= 500) {
        cerrarModalAnular();
        cargarVentas();
        mostrarError('Revisa el historial y la caja antes de repetir el reembolso.');
      } else mostrarError(err.response.data?.mensaje || 'No se pudo anular la venta.');
    } finally {
      setAnulando(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Historial de Ventas</h1>
      </div>

      {/* Filtros */}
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
            <option value="Yape">Yape</option>
            <option value="Plin">Plin</option>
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
              <table className="w-full text-sm max-xl:[&_td]:px-2 max-xl:[&_th]:px-2 max-lg:[&_tr>*:nth-child(3)]:hidden max-xl:[&_tr>*:nth-child(6)]:hidden">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">N°</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Fecha / Hora</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Cajero</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Método</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-600">Monto</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Depósito verif.</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Estado</th>
                    <th className="sticky right-0 bg-gray-50 px-4 py-3 text-center font-semibold text-gray-600">Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {ventas.map((v) => (
                    <tr key={v.id} className="border-b border-gray-50 transition-colors hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-800">#{String(v.id).padStart(6, '0')}</td>
                      <td className="px-4 py-3 text-gray-600">
                        <div>{new Date(v.createdAt).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}</div>
                        <div className="text-xs text-gray-400">{new Date(v.createdAt).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })}</div>
                      </td>
                      <td className="px-4 py-3 text-gray-600">{v.usuario?.nombre || '-'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          v.metodo_pago !== 'Efectivo'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-green-100 text-green-700'
                        }`}>
                          {v.metodo_pago !== 'Efectivo' ? <Smartphone className="h-3 w-3" /> : <Banknote className="h-3 w-3" />}
                          {v.metodo_pago}{v.metodo_pago !== 'Efectivo' && Number(v.monto_efectivo) > 0 ? ' + efectivo' : ''}
                        </span>
                      </td>
                      <td className={`px-4 py-3 text-right font-medium ${v.estado === 'Anulada' ? 'text-gray-400 line-through' : 'text-gray-800'}`}>S/. {Number(v.estado === 'Anulada' ? v.monto_total : v.monto_neto).toFixed(2)}</td>
                      <td className="px-4 py-3 text-center">
                        {v.metodo_pago !== 'Efectivo' ? (
                          v.pago_digital_verificado ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600" title={v.yape_verificado_en ? `Verificado: ${new Date(v.yape_verificado_en).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : ''}>
                              <CheckCircle className="h-3.5 w-3.5" />
                              Sí
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                              <XCircle className="h-3.5 w-3.5" />
                              Pendiente
                            </span>
                          )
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
                            {v.reembolsos?.length ? 'Reembolso parcial' : 'Completada'}
                          </span>
                        )}
                      </td>
                      <td className="sticky right-0 bg-white px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1 max-xl:flex-col">
                          <button
                            onClick={() => verDetalle(v.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Detalle
                          </button>
                          {puedeAnular && v.estado !== 'Anulada' && (
                            <button
                              disabled={consultando}
                              onClick={() => abrirModalAnular(v)}
                              className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Reembolsar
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setDetalleVenta(null)}>
          <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-800">Venta #{String(detalleVenta.id).padStart(6, '0')}</h2>
                <p className="text-xs text-gray-400">
                  {detalleVenta.tipo_comprobante === 'Factura' ? 'Factura' : 'Boleta'} {construirNumeroComprobante(detalleVenta)}
                  {detalleVenta.tipo_comprobante !== 'Factura' && detalleVenta.cliente_numero_documento
                    ? ` · ${detalleVenta.cliente_tipo_documento} ${detalleVenta.cliente_numero_documento} · ${detalleVenta.cliente_nombre || ''}`
                    : ''}
                </p>
              </div>
              <button onClick={() => setDetalleVenta(null)} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              {detalleVenta.emision ? (
                <div className="break-words rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
                  <p className="font-semibold">{detalleVenta.emision.empresa.nombre}</p>
                  <p>RUC {detalleVenta.emision.empresa.ruc} · IGV total S/ {(detalleVenta.emision.igv_centimos / 100).toFixed(2)}</p>
                </div>
              ) : (
                <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                  Registro histórico parcial. Faltan el emisor y el IGV originales. Los nombres del vendedor y los productos provienen de las fichas actuales.
                </p>
              )}
              <p className="text-xs font-medium text-amber-800">Comprobante interno sin valor tributario.</p>
              {detalleVenta.tipo_comprobante === 'Factura' && (
                <div className="break-words text-xs text-gray-700">
                  <p className="font-semibold">{detalleVenta.cliente_razon_social} · RUC {detalleVenta.cliente_ruc}</p>
                  <p>{detalleVenta.cliente_direccion}</p>
                </div>
              )}
              {!!detalleVenta.reembolsos?.length && (
                <section className="space-y-2 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-950">
                  <strong>Venta neta · S/ {Number(detalleVenta.monto_neto).toFixed(2)}</strong>
                  {detalleVenta.reembolsos.map((op, i) => (
                    <div key={i} className="break-words border-t border-indigo-100 pt-2 text-xs">
                      <p className="font-semibold">Reembolso {soles(op.importe)} · {op.motivo}</p>
                      <p>{new Date(op.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' })} · {op.responsable} · Turno #{op.turno_id}</p>
                      {op.lineas.map(l => <p key={l.id}>{l.cantidad} × {detalleVenta.detalles.find(d => d.id === l.id)?.producto.nombre} · {soles(l.importe)}{l.baja > 0 && ' · Baja de ' + l.baja + ' (' + l.motivo + ')'}
                        {l.lotes?.map(c => <span key={c.entrada_id} className="block pl-2">ENT-{String(c.entrada_id).padStart(6, '0')}{c.codigo_lote && ' · ' + c.codigo_lote} · Repuestas {c.cantidad - c.baja} · Baja {c.baja}{c.bloqueado && c.cantidad > c.baja && ' · Inmovilizado al devolver'}</span>)}
                      </p>)}
                      <p>{Object.entries(op.pagos).filter(([,m]) => m > 0).map(([medio,m]) => medio + ' S/ ' + m.toFixed(2)).join(' · ')} {op.referencia}</p>
                      {op.reintegro > 0 && <p>Excedente recuperado S/ {op.reintegro.toFixed(2)}</p>}
                    </div>
                  ))}
                </section>
              )}
              {detalleVenta.estado === 'Anulada' && (
                <div className="rounded-lg bg-red-50 p-3 text-red-700">
                  <p className="text-xs font-semibold uppercase tracking-wide">Venta y {detalleVenta.tipo_comprobante === 'Factura' ? 'factura' : 'boleta'} interna anuladas</p>
                  <p className="mt-1">{detalleVenta.motivo_anulacion}</p>
                  <p className="mt-1 text-xs text-red-500">
                    Por {detalleVenta.anulado_por?.nombre || '-'}
                    {detalleVenta.anulado_en ? ` el ${new Date(detalleVenta.anulado_en).toLocaleString('es-PE', { timeZone: 'America/Lima' })}` : ''}
                  </p>
                  <p className="mt-2 text-xs font-semibold">{obtenerEstadoDocumentoInterno(detalleVenta).etiqueta} · descarga como vigente inhabilitada.</p>
                  <p className="mt-1 text-xs">La anulación solo afecta al registro interno.</p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3">
                <div>
                  <span className="text-xs text-gray-500">Fecha</span>
                  <p className="font-medium">{new Date(detalleVenta.createdAt).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })} {new Date(detalleVenta.createdAt).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })}</p>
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
                  <p className="font-bold text-gray-800">S/. {Number(detalleVenta.monto_total).toFixed(2)}</p>
                </div>
                {detalleVenta.metodo_pago !== 'Efectivo' && (
                  <>
                    <div>
                      <span className="text-xs text-gray-500">{detalleVenta.metodo_pago} aplicado</span>
                      <p className="font-medium">S/. {Number(detalleVenta.monto_plin || detalleVenta.monto_yape || detalleVenta.monto_total).toFixed(2)}</p>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500">Verificado</span>
                      <p className="flex items-center gap-1 font-medium">
                        {detalleVenta.pago_digital_verificado ? (
                          <><CheckCircle className="h-3.5 w-3.5 text-emerald-500" /> Sí</>
                        ) : (
                          <><XCircle className="h-3.5 w-3.5 text-amber-500" /> Pendiente</>
                        )}
                      </p>
                    </div>
                    {detalleVenta.depositos_yape?.length === 2 && detalleVenta.depositos_yape.map((monto, indice) => (
                      <div key={indice}>
                        <span className="text-xs text-gray-500">Depósito Yape {indice + 1} recibido</span>
                        <p className="font-medium">S/ {monto.toFixed(1)}</p>
                      </div>
                    ))}
                    {detalleVenta.yape_verificado_en && (
                      <div className="col-span-2">
                        <span className="text-xs text-gray-500">Verificado el</span>
                        <p className="font-medium">{new Date(detalleVenta.yape_verificado_en).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</p>
                      </div>
                    )}
                    {Number(detalleVenta.monto_efectivo) > 0 && (
                      <div>
                        <span className="text-xs text-gray-500">Efectivo aplicado</span>
                        <p className="font-medium">S/ {Number(detalleVenta.monto_efectivo).toFixed(1)}</p>
                      </div>
                    )}
                    {Number(detalleVenta.devolucion_transferencia) > 0 && (
                      <div>
                        <span className="text-xs text-gray-500">Excedente devuelto en efectivo</span>
                        <p className="font-medium">S/ {Number(detalleVenta.devolucion_transferencia).toFixed(1)}</p>
                      </div>
                    )}
                  </>
                )}
                {detalleVenta.metodo_pago === 'Efectivo' && (
                  <>
                    <div>
                      <span className="text-xs text-gray-500">Recibido</span>
                      <p className="font-medium">S/. {Number(detalleVenta.monto_recibido || 0).toFixed(2)}</p>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500">Vuelto</span>
                      <p className="font-medium">S/. {Number(detalleVenta.vuelto || 0).toFixed(2)}</p>
                    </div>
                  </>
                )}
              </div>

              <h3 className="font-semibold text-gray-700">Productos</h3>
              <div className="divide-y divide-gray-100">
                {(detalleVenta.detalles || []).map((d, i) => (
                  <div key={i} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-medium text-gray-700">{d.producto?.nombre || 'Producto'}</p>
                      <p className="text-xs text-gray-400">{d.producto?.marca || ''} x{d.cantidad}{detalleVenta.devueltas[d.id] > 0 && ' · Devueltas ' + detalleVenta.devueltas[d.id]}</p>
                      {detalleVenta.lotes_disponibles?.[d.id]?.map(l => (
                        <p key={l.entrada_id} className="break-words text-xs text-gray-600">
                          ENT-{String(l.entrada_id).padStart(6, '0')} · {l.codigo_lote || 'Sin lote informado'} · Sin devolver {l.cantidad}
                        </p>
                      ))}
                      {d.tributo && <p className="text-xs text-gray-600">{afectaciones[d.tributo.codigo]} · IGV {d.tributo.porcentaje}% · S/ {(d.tributo.igv_centimos / 100).toFixed(2)}</p>}
                    </div>
                    <span className="font-medium text-gray-800">S/. {Number(d.subtotal).toFixed(2)}</span>
                  </div>
                ))}
              </div>

              {detalleVenta.estado === 'Anulada' ? (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg bg-gray-200 py-2 text-sm font-semibold text-gray-500"
                  title="El registro interno está anulado"
                >
                  <Ban className="h-4 w-4" />
                  {detalleVenta.tipo_comprobante === 'Factura' ? 'Factura anulada · descarga inhabilitada' : 'Boleta anulada · descarga inhabilitada'}
                </button>
              ) : (
                <button
                  onClick={descargarComprobante}
                  disabled={descargandoComprobante}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
                >
                  {descargandoComprobante ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {detalleVenta.tipo_comprobante === 'Factura' ? 'Descargar factura simulada (PDF)' : 'Descargar boleta simulada (PDF)'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal anular venta / devolución */}
      {ventaAAnular && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => { if (!anulando) cerrarModalAnular(); }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-2 text-lg font-bold text-gray-800">
              Reembolsar venta #{String(ventaAAnular.id).padStart(6, '0')}
            </h2>
            <div className="mb-3 flex items-center justify-between gap-2 text-sm">
              <span>Turno #{ventaAAnular.plan.turno_id} · Disponible {soles(saldo)}</span>
              <button type="button" className="font-medium text-indigo-700" onClick={() => {
                setReferenciaReembolso('');
                setDecisionesRepo(Object.fromEntries(lineas.map(l => [l.id, {
                  cantidad: String(l.disponible), perdida: '', motivo: '', detalle: '',
                  reparto: Object.fromEntries(l.lotes.map(c => [c.entrada_id, { cantidad: String(c.cantidad), baja: '' }])),
                }])));
              }}>Devolver todo</button>
            </div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Motivo de devolución</label>
            <textarea
              aria-label="Motivo de devolución"
              value={motivoAnular}
              onChange={(e) => setMotivoAnular(e.target.value)}
              rows={2}
              maxLength={255}
              autoFocus
              className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="Ej. Envase roto al recibir el pedido"
            />

            <p className="mb-2 text-xs font-medium text-gray-500">Elige las unidades a devolver. Retira las dañadas o vencidas.</p>
            <div className="mb-4 space-y-2">
              {lineas.filter(d => d.disponible > 0).map((detalle) => {
                const { decision } = detalle;
                return (
                  <div key={detalle.id} className="rounded-lg border border-gray-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm text-gray-800">
                        <strong>{detalle.producto.nombre}</strong>
                        <p className="text-xs text-gray-500">{detalle.disponible} disponibles · S/ {Number(detalle.precio_unitario).toFixed(2)} c/u</p>
                      </div>
                      {detalle.lotes.length <= 1 && <label className="flex items-center gap-2 text-xs">
                        Devolver
                        <input type="number" min={0} max={detalle.disponible} step={1}
                          value={decision.cantidad}
                          onFocus={e => e.target.select()}
                          onChange={e => {
                            setReferenciaReembolso('');
                            actualizarDecision(detalle.id, {
                              cantidad: e.target.value, perdida: '', motivo: '', detalle: '',
                            });
                          }}
                          className="w-16 rounded-md border px-2 py-1" />
                      </label>}
                    </div>
                    {detalle.lotes.map(lote => {
                      const fila = decision.reparto?.[lote.entrada_id] ?? { cantidad: '0', baja: '' };
                      const cambiar = cambios => {
                        setReferenciaReembolso('');
                        actualizarDecision(detalle.id, {
                          reparto: { ...decision.reparto, [lote.entrada_id]: { ...fila, ...cambios } },
                          motivo: '', detalle: '',
                        });
                      };
                      return (
                        <div key={lote.entrada_id} className="mt-2 rounded-lg bg-gray-50 p-2 text-xs">
                          <p className="break-words">ENT-{String(lote.entrada_id).padStart(6, '0')} · {lote.codigo_lote || 'Sin lote informado'}
                            {lote.historico && ' (registro anterior)'} · {lote.cantidad} unidades
                            {lote.fecha_vencimiento && ' · Vence ' + lote.fecha_vencimiento}</p>
                          {lote.bloqueado && <p className="text-amber-800">Inmovilizado. Las unidades repuestas seguirán fuera de venta.</p>}
                          {detalle.lotes.length > 1 && <div className="mt-2 flex flex-wrap gap-3">
                            <label>Devolver <input type="number" min="0" max={lote.cantidad} step="1" value={fila.cantidad}
                              onChange={e => cambiar({ cantidad: e.target.value, baja: '' })} className="w-16 rounded border p-1" /></label>
                            {Number(fila.cantidad) > 0 && <label>Retirar <input type="number" min="0" max={fila.cantidad} step="1" value={fila.baja}
                              onChange={e => cambiar({ baja: e.target.value })} className="w-16 rounded border p-1" /></label>}
                          </div>}
                        </div>
                      );
                    })}
                    {detalle.lotes.length > 1 && <p className="mt-1 text-xs">Verifica el envase. En Retirar escribe 0 si todas las unidades vuelven al inventario.</p>}
                    {detalle.lotes.length > 1 && !detalle.valida && <p className="text-xs text-red-700">Completa y revisa las cantidades por lote.</p>}
                    {detalle.lotes.length <= 1 && !detalle.valida && <p className="text-xs text-red-700">Ingresa un entero de 0 a {detalle.disponible}.</p>}
                    {detalle.lotes.length <= 1 && detalle.valida && detalle.cantidad > 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>{soles(detalle.importe)} · Escribe 0 si todas vuelven al stock.</span>
                      <label className="flex items-center gap-2">
                        Retirar
                        <input
                          type="number"
                          min={0}
                          max={detalle.cantidad}
                          step={1}
                          value={decision.perdida}
                          onChange={(e) => {
                            const valor = e.target.value;
                            actualizarDecision(detalle.id, { perdida: valor, ...(Number(valor) === 0 && { motivo: '', detalle: '' }) });
                          }}
                          className="w-16 rounded-md border border-gray-200 px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                      </label>
                    </div>)}
                    {decision.perdida > 0 && (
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
                          maxLength={255}
                          placeholder={decision.motivo === 'Otro' ? 'Indica la causa' : 'Detalle opcional'}
                          className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-red-400"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mb-3 space-y-1 rounded-lg bg-slate-50 p-3 text-sm" aria-live="polite">
              <strong>Reembolso · {soles(elegido)}</strong>
              {efectivo > 0 && <p>Efectivo · {soles(efectivo)}</p>}
              {digital > 0 && <p>{ventaAAnular.metodo_pago} · {soles(digital)}</p>}
              {reintegro > 0 && <p>Recuperar excedente en efectivo · {soles(reintegro)}</p>}
              {faltaEfectivo && <p className="text-red-700">Efectivo insuficiente en caja.</p>}
              {elegido === saldo ? <p className="text-red-700">Se anulará la venta completa.</p> :
                <p>Venta vigente · {soles(saldo - elegido)}</p>}
            </div>
            {digital > 0 && (
              <>
                <label className="mb-1 block text-xs font-medium text-gray-500">Número de operación de la devolución por {ventaAAnular.metodo_pago}</label>
                <input
                  type="text"
                  aria-label="Número de operación de la devolución"
                  value={referenciaReembolso}
                  onChange={(e) => setReferenciaReembolso(e.target.value)}
                  className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </>
            )}

            <p className="mb-3 text-xs text-slate-600">Este registro no transfiere dinero. Verifica el pago antes de confirmar.</p>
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
                disabled={anulando || !seleccionValida}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-50"
              >
                {anulando && <Loader2 className="h-4 w-4 animate-spin" />}
                {elegido === saldo ? 'Reembolsar y anular' : 'Registrar reembolso'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast mensaje={toast.mensaje} tipo={toast.tipo} visible={toast.visible} onCerrar={cerrar} />
    </div>
  );
}
