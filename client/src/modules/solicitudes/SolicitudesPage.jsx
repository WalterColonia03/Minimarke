import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, CheckCircle, XCircle, PackageCheck, Plus, X, Check } from 'lucide-react';
import api from '../../utils/axios';
import { formatFecha, fechaPeruISO, propsMonto } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import { useStockSync } from '../../context/StockSyncContext';
import { rolSatisface } from '../../utils/roles';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';

const ESTADOS = ['Todos', 'Pendiente', 'Aprobada', 'Rechazada', 'Completada', 'Cancelada'];

const BADGE_COLORS = {
  Pendiente: 'bg-[#fef3c7] text-[#92400e]',
  Aprobada: 'bg-[#d1fae5] text-[#065f46]',
  Rechazada: 'bg-[#fee2e2] text-[#991b1b]',
  Completada: 'bg-[#f3f4f6] text-[#6b7280]',
  Cancelada: 'bg-slate-100 text-slate-700',
};

function ModalCrearSolicitud({ abierto, onCerrar, productos, proveedores, onCreada, onConflicto }) {
  const [coincidencia, setCoincidencia] = useState(null);
  const [confirmado, setConfirmado] = useState(false);
  const [productoId, setProductoId] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [proveedorId, setProveedorId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  // Guardia síncrona contra doble clic/doble Enter en el mismo tick, antes
  // de que `disabled={enviando}` llegue a pintarse.
  const enviandoRef = useRef(false);

  const productoSeleccionado = productos.find((p) => p.id === Number(productoId));
  // Advertencia no bloqueante: el producto ya tiene un proveedor habitual
  // registrado (Producto.proveedor_id), pero no hay catálogo de "qué
  // productos maneja cada proveedor" en el modelo, así que no se puede
  // bloquear con certeza — un minimarket real a veces sí compra a un
  // proveedor alterno. Solo se avisa.
  const proveedorNoHabitual =
    productoSeleccionado?.proveedor && proveedorId && Number(proveedorId) !== productoSeleccionado.proveedor.id;

  useEffect(() => {
    setCoincidencia(null);
    setConfirmado(false);
    setError('');
  }, [abierto, productoId, cantidad, proveedorId]);

  useEffect(() => {
    if (abierto) {
      setProductoId('');
      setCantidad('');
      setProveedorId('');
      setError('');
    }
  }, [abierto]);

  // Al elegir un producto, precarga su proveedor habitual (si tiene uno
  // registrado) en vez de dejar el select en blanco.
  const handleProductoChange = (id) => {
    setProductoId(id);
    const producto = productos.find((p) => p.id === Number(id));
    setProveedorId(producto?.proveedor ? String(producto.proveedor.id) : '');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current || (coincidencia && !confirmado)) return;
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.post('/inventario/solicitudes', {
        producto_id: productoId,
        cantidad: Number(cantidad),
        proveedor_id: proveedorId || undefined,
        confirmado_sobre_id: confirmado ? coincidencia : undefined,
      });
      onCreada();
    } catch (err) {
      setCoincidencia(err.response?.data?.solicitud_abierta_id ?? null);
      if ([404, 409].includes(err.response?.status)) onConflicto();
      setConfirmado(false);
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al crear solicitud');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={enviando ? undefined : onCerrar}>
      <div className="max-h-[95dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Nueva Solicitud de Reposición</h2>
          <button disabled={enviando} onClick={onCerrar} aria-label="Cerrar" className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Producto</label>
            <select
              value={productoId}
              disabled={enviando}
              onChange={(e) => handleProductoChange(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Seleccionar...</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre} - {p.marca} · {p.codigo_barras || '#' + p.id} (Stock: {p.stock})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Cantidad solicitada</label>
            <input
              type="number" min="1" max="2147483647" disabled={enviando} value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Proveedor sugerido (opcional)</label>
            <select
              value={proveedorId}
              disabled={enviando}
              onChange={(e) => setProveedorId(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Seleccionar...</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
            {proveedorNoHabitual && (
              <p className="mt-1 text-xs text-amber-600">
                El proveedor habitual de este producto es {productoSeleccionado.proveedor.nombre}. Puedes continuar igual si corresponde.
              </p>
            )}
          </div>
          {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}
          {coincidencia && (
            <label className="flex items-start gap-2 text-sm text-gray-800">
              <input type="checkbox" className="mt-1" checked={confirmado} disabled={enviando}
                onChange={(e) => setConfirmado(e.target.checked)} />
              Necesito otro pedido además de la solicitud #{coincidencia}.
            </label>
          )}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando || (coincidencia && !confirmado)}
              className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              {coincidencia ? 'Crear pedido adicional' : 'Crear Solicitud'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ModalAprobar({ abierto, onCerrar, solicitud, productos, proveedores, onAprobada }) {
  const [proveedorId, setProveedorId] = useState('');
  const [fechaEstimada, setFechaEstimada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enviandoRef = useRef(false);

  // El include de /inventario/solicitudes no trae el proveedor_id del
  // producto, así que se cruza con la lista de productos ya cargada en la
  // página para saber cuál es su proveedor habitual.
  const productoCompleto = productos?.find((p) => p.id === solicitud?.producto?.id);
  const proveedorNoHabitual =
    productoCompleto?.proveedor && proveedorId && Number(proveedorId) !== productoCompleto.proveedor.id;

  useEffect(() => {
    if (abierto) {
      setProveedorId(solicitud?.proveedor ? String(solicitud.proveedor.id) : '');
      setFechaEstimada('');
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;
    if (!fechaEstimada || fechaEstimada < fechaPeruISO()) {
      setError('La fecha estimada no puede ser anterior a hoy');
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.patch(`/inventario/solicitudes/${solicitud.id}/aprobar`, {
        proveedor_id: proveedorId,
        fecha_estimada: fechaEstimada,
      });
      onAprobada();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al aprobar solicitud');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  if (!abierto || !solicitud) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Aprobar Solicitud</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {solicitud.producto?.nombre} - {solicitud.producto?.marca}</p>
          <p><span className="font-medium text-gray-700">Cantidad solicitada:</span> {solicitud.cantidad} und(s)</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Proveedor <span className="text-xs font-normal text-gray-400">(opcional)</span>
            </label>
            <select
              value={proveedorId}
              onChange={(e) => setProveedorId(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Sin proveedor registrado</option>
              {solicitud.proveedor?.activo === false && (
                <option value={solicitud.proveedor.id} disabled>{solicitud.proveedor.nombre} (inactivo)</option>
              )}
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
            {proveedorNoHabitual && (
              <p className="mt-1 text-xs text-amber-600">
                El proveedor habitual de este producto es {productoCompleto.proveedor.nombre}. Puedes continuar igual si corresponde.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Fecha estimada de llegada</label>
            <input
              type="date" value={fechaEstimada}
              onChange={(e) => setFechaEstimada(e.target.value)}
              min={fechaPeruISO()}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando || (solicitud.proveedor?.activo === false && proveedorId === String(solicitud.proveedor.id))}
              className="flex items-center gap-2 rounded-lg bg-[#10b981] px-4 py-2 text-sm text-white transition-colors hover:bg-emerald-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Aprobar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ModalCerrarSolicitud({ abierto, onCerrar, solicitud, onCerrada, cancelar }) {
  const accion = cancelar ? 'Cancelar' : 'Rechazar';
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (abierto) {
      setMotivo('');
      setError('');
    }
  }, [abierto]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current || !motivo.trim()) return;
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.patch(`/inventario/solicitudes/${solicitud.id}/${accion.toLowerCase()}`, {
        [cancelar ? 'motivo_cancelacion' : 'motivo_rechazo']: motivo.trim(),
      });
      onCerrada();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || `Error al ${accion.toLowerCase()} la solicitud`);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  if (!abierto || !solicitud) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">{accion} solicitud</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {solicitud.producto?.nombre} - {solicitud.producto?.marca}</p>
          <p><span className="font-medium text-gray-700">Cantidad solicitada:</span> {solicitud.cantidad} und(s)</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Motivo {cancelar ? 'de la cancelación' : 'del rechazo'}</label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              required
              maxLength={255}
              placeholder="Explica el motivo..."
              rows={4}
              className="w-full resize-none rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando || !motivo.trim()}
              className="flex items-center gap-2 rounded-lg bg-[#ef4444] px-4 py-2 text-sm text-white transition-colors hover:bg-red-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              {accion}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const DIAS_ALERTA_VENCIMIENTO_CERCANO = 7;

function ModalCompletar({ abierto, onCerrar, solicitud, onCompletada, onYaRecibida }) {
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [cantidadRecibida, setCantidadRecibida] = useState('');
  const [costoUnitario, setCostoUnitario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enviandoRef = useRef(false);

  const fechaHoy = fechaPeruISO();
  const fechaMinimaVencimiento = fechaPeruISO(new Date(Date.now() + 86400000));
  const manejaVencimiento = solicitud?.producto?.maneja_vencimiento !== false;
  // Advertencia no bloqueante para fechas muy próximas (posible error de
  // digitación), sin impedir registrar productos de vida corta legítimos.
  const diasParaVencer = fechaVencimiento
    ? Math.round((new Date(fechaVencimiento + 'T00:00:00') - new Date(fechaHoy + 'T00:00:00')) / 86400000)
    : null;

  useEffect(() => {
    if (abierto && solicitud) {
      setFechaVencimiento('');
      setCantidadRecibida('');
      setCostoUnitario('');
      setError('');
    }
  }, [abierto, solicitud]);

  if (!abierto || !solicitud) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;
    const cr = Number(cantidadRecibida);
    if (!Number.isInteger(cr) || cr < 1 || cr > solicitud.cantidad) {
      setError('Ingresa la cantidad recibida, entre 1 y la cantidad aprobada');
      return;
    }
    if (manejaVencimiento) {
      if (!fechaVencimiento) {
        setError('La fecha de vencimiento es obligatoria para este producto');
        return;
      }
      if (fechaVencimiento <= fechaPeruISO()) {
        setError('La fecha de vencimiento debe ser posterior a hoy');
        return;
      }
    }
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      const { data } = await api.patch(`/inventario/solicitudes/${solicitud.id}/completar`, {
        cantidad_recibida: cr,
        costo_unitario: costoUnitario || null,
        fecha_vencimiento: manejaVencimiento ? (fechaVencimiento || null) : null,
      });
      onCompletada(data);
    } catch (err) {
      if (err.response?.status === 409) {
        onYaRecibida(err.response.data.mensaje);
      } else {
        setError(err.response?.data?.mensaje || 'No se pudo confirmar la recepción. Puedes volver a intentarlo.');
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Registrar Entrada</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {solicitud.producto?.nombre}</p>
          <p><span className="font-medium text-gray-700">Cantidad solicitada:</span> {solicitud.cantidad} und(s)</p>
          {solicitud.proveedor && (
            <p><span className="font-medium text-gray-700">Proveedor:</span> {solicitud.proveedor.nombre}</p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Cantidad recibida
            </label>
            <input
              type="number"
              min="1"
              max={solicitud.cantidad}
              step="1"
              value={cantidadRecibida}
              onChange={(e) => setCantidadRecibida(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm"
            />
            {Number(cantidadRecibida) > 0 && Number(cantidadRecibida) < solicitud.cantidad && (
              <p className="mt-1 text-xs text-amber-800">
                Se creará una solicitud por las {solicitud.cantidad - Number(cantidadRecibida)} unidades faltantes.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Costo unitario (S/) <span className="text-xs font-normal text-gray-400">(opcional)</span>
            </label>
            <input
              {...propsMonto(costoUnitario, setCostoUnitario)}
              placeholder="0,0"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Fecha de vencimiento {manejaVencimiento && <span className="text-red-500">*</span>}
            </label>
            <input
              type="date"
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
              min={fechaMinimaVencimiento}
              required={manejaVencimiento}
              disabled={!manejaVencimiento}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-50 disabled:text-gray-400"
            />
            {!manejaVencimiento && (
              <p className="mt-1 text-xs text-gray-400">Este producto no maneja fecha de vencimiento.</p>
            )}
            {diasParaVencer !== null && diasParaVencer >= 0 && diasParaVencer < DIAS_ALERTA_VENCIMIENTO_CERCANO && (
              <p className="mt-1 text-xs text-amber-600">
                ⚠ Este producto vence muy pronto (en {diasParaVencer} día{diasParaVencer !== 1 ? 's' : ''}). Verifica la fecha.
              </p>
            )}
          </div>

          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onCerrar}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar Entrada
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SolicitudesPage() {
  const { usuario } = useAuth();
  const { toast, mostrarExito, mostrarError, cerrar } = useToast();
  const { stockVersion, notificarCambioStock } = useStockSync();
  const rol = usuario?.rol;
  const puedeDecidir = rolSatisface(rol, ['Administrador', 'Gerente']);
  const puedeRecibir = rolSatisface(rol, ['Almacenero', 'Administrador']);
  const [searchParams, setSearchParams] = useSearchParams();
  const solicitudFiltro = searchParams.get('solicitud');

  const [solicitudes, setSolicitudes] = useState([]);
  const [productos, setProductos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [modalCrear, setModalCrear] = useState(false);
  const [modalAprobar, setModalAprobar] = useState(false);
  const [accionCerrar, setAccionCerrar] = useState(null);
  const [solicitudSeleccionada, setSolicitudSeleccionada] = useState(null);
  const [modalCompletar, setModalCompletar] = useState(null);

  const cargarDatos = async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    setError('');
    try {
      const [rS, rP, rProv] = await Promise.all([
        api.get('/inventario/solicitudes'),
        api.get('/productos/activos'),
        api.get('/proveedores?soloActivos=true'),
      ]);
      setSolicitudes(Array.isArray(rS.data) ? rS.data : []);
      setProductos(Array.isArray(rP.data) ? rP.data : []);
      setProveedores(Array.isArray(rProv.data) ? rProv.data : []);
    } catch (err) {
      if (!silencioso) setError(err.response?.data?.mensaje || 'Error al cargar datos');
    } finally {
      if (!silencioso) setLoading(false);
    }
  };

  const primeraCargaRef = useRef(true);
  useEffect(() => {
    cargarDatos(!primeraCargaRef.current);
    primeraCargaRef.current = false;
  }, [stockVersion]);

  const solicitudesFiltradas = solicitudes.filter((s) =>
    (!solicitudFiltro || String(s.id) === solicitudFiltro) && (filtroEstado === 'Todos' || s.estado === filtroEstado)
  );

  const puedeCrear = rolSatisface(rol, ['Almacenero', 'Administrador']);

  if (loading) {
    return <Spinner texto="Cargando solicitudes..." />;
  }

  return (
    <div className="space-y-6">
      <Toast mensaje={toast.mensaje} tipo={toast.tipo} visible={toast.visible} onCerrar={cerrar} />
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Solicitudes' }]} />

      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Solicitudes de Reposición</h1>
        {puedeCrear && (
          <button
            onClick={() => setModalCrear(true)}
            className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600"
          >
            <Plus className="h-4 w-4" />
            Nueva Solicitud
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
      )}

      {solicitudFiltro && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium">Solicitud #{solicitudFiltro}</span>
          <button className="text-indigo-700 underline" onClick={() => setSearchParams({})}>Ver todas</button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {ESTADOS.map((est) => (
          <button
            key={est}
            onClick={() => { setSearchParams({}); setFiltroEstado(est); }}
            className={`rounded-lg px-4 py-1.5 text-sm transition-colors ${
              filtroEstado === est
                ? 'bg-[#6366f1] text-white'
                : 'border border-gray-200 bg-transparent text-gray-500 hover:border-gray-300'
            }`}
          >
            {est}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
        {solicitudesFiltradas.length === 0 ? (
          <div className="flex h-32 items-center justify-center text-sm text-gray-400">
            No hay solicitudes registradas
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#6366f1] text-white">
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 font-medium">Pedidas</th>
                <th className="px-4 py-3 font-medium">Recibidas</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Proveedor</th>
                <th className="px-4 py-3 font-medium">Fecha Est.</th>
                <th className="px-4 py-3 font-medium">Solicitante</th>
                <th className="px-4 py-3 font-medium">Aprobado por</th>
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {solicitudesFiltradas.map((s, i) => (
                <tr key={s.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-4 py-3 text-gray-800">
                    <div className="font-medium">#{s.id} · {s.producto?.nombre} - {s.producto?.marca}</div>
                    <div className="text-xs text-gray-500">Producto {s.producto?.codigo_barras || '#' + s.producto?.id}</div>
                    {s.producto?.activo === false && <span className="text-xs text-amber-800">Producto inactivo</span>}
                    {s.solicitud_origen_id && (
                      <Link className="block text-xs text-indigo-700 hover:underline" to={`/solicitudes?solicitud=${s.solicitud_origen_id}`}
                        onClick={() => setFiltroEstado('Todos')}>Seguimiento de #{s.solicitud_origen_id}</Link>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-800">{s.cantidad} und(s)</td>
                  <td className="px-4 py-3 text-gray-800">
                    {s.estado === 'Completada' ? (
                      <>
                        <div>{s.lotes?.length ? `${s.cantidad_recibida} und(s)` : 'Sin lote registrado'}</div>
                        {s.lotes?.length > 0 && (puedeRecibir ? (
                          <Link to={`/inventario?solicitud=${s.id}`} className="inline-block whitespace-nowrap py-1 text-xs text-indigo-700 hover:underline">Ver entradas</Link>
                        ) : (
                          <div className="text-xs text-gray-500">{s.lotes.map((l) => l.codigo_lote || '#' + l.id).join(', ')}</div>
                        ))}
                        {solicitudes.filter((seguimiento) => seguimiento.solicitud_origen_id === s.id).map((seguimiento) => (
                          <Link key={seguimiento.id} className="block text-xs text-indigo-700 hover:underline"
                            to={`/solicitudes?solicitud=${seguimiento.id}`} onClick={() => setFiltroEstado('Todos')}>
                            Faltante: #{seguimiento.id} ({seguimiento.cantidad})
                          </Link>
                        ))}
                      </>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE_COLORS[s.estado] || ''}`}>
                      {s.estado}
                    </span>
                    {s.estado === 'Cancelada' && (
                      <p className="mt-1 text-xs text-gray-600">{s.motivo_cancelacion} · {s.cancelador?.nombre}</p>
                    )}
                    {s.estado === 'Rechazada' && s.motivo_rechazo && (
                      <p className="mt-1 text-xs text-gray-400 italic">{s.motivo_rechazo}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.proveedor ? (
                      <span className="text-gray-800">{s.proveedor.nombre}</span>
                    ) : (
                      <span className="text-gray-400">&mdash;</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.fecha_estimada ? (
                      <span className="text-gray-800">{formatFecha(s.fecha_estimada)}</span>
                    ) : (
                      <span className="text-gray-400">&mdash;</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-500">{s.solicitante?.nombre}</td>
                  <td className="px-4 py-3 text-gray-500">
                    {s.aprobador?.nombre ? (
                      <span>{s.aprobador.nombre}</span>
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      {s.estado === 'Pendiente' && puedeDecidir && (
                        <>
                          <button
                            disabled={s.producto?.activo === false || s.solicitante?.id === usuario?.id}
                            aria-label="Aprobar"
                            onClick={() => { setSolicitudSeleccionada(s); setModalAprobar(true); }}
                            className="rounded p-1 text-[#10b981] transition-colors hover:bg-green-50 disabled:opacity-40"
                            title={s.producto?.activo === false ? 'Reactiva el producto' : s.solicitante?.id === usuario?.id ? 'Debe aprobar otra persona autorizada' : 'Aprobar'}
                          >
                            <CheckCircle className="h-5 w-5" />
                          </button>
                          <button
                            onClick={() => { setSolicitudSeleccionada(s); setAccionCerrar('rechazar'); }}
                            className="rounded p-1 text-[#ef4444] transition-colors hover:bg-red-50"
                            title="Rechazar"
                          >
                            <XCircle className="h-5 w-5" />
                          </button>
                        </>
                      )}
                      {s.estado === 'Aprobada' && puedeDecidir && (
                        <button type="button" title="Cancelar solicitud" className="rounded p-1 text-red-600 hover:bg-red-50"
                          onClick={() => { setSolicitudSeleccionada(s); setAccionCerrar('cancelar'); }}>
                          <XCircle className="h-5 w-5" />
                        </button>
                      )}
                      {s.estado === 'Aprobada' && puedeRecibir && (
                        <button
                          disabled={s.producto?.activo === false || s.proveedor?.activo === false}
                          aria-label="Completar"
                          onClick={() => setModalCompletar(s)}
                          className="rounded p-1 text-[#6366f1] transition-colors hover:bg-indigo-50 disabled:opacity-40"
                          title={s.producto?.activo === false || s.proveedor?.activo === false ? 'Producto o proveedor inactivo' : 'Completar'}
                        >
                          <PackageCheck className="h-5 w-5" />
                        </button>
                      )}
                      {s.estado === 'Completada' && (
                        <span className="rounded p-1 text-gray-400" title="Completada">
                          <Check className="h-5 w-5" />
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ModalCrearSolicitud
        abierto={modalCrear}
        onConflicto={() => cargarDatos(true)}
        onCerrar={() => setModalCrear(false)}
        productos={productos}
        proveedores={proveedores}
        onCreada={() => {
          setModalCrear(false);
          mostrarExito('Solicitud creada correctamente');
          cargarDatos();
          notificarCambioStock();
        }}
      />

      <ModalAprobar
        abierto={modalAprobar}
        onCerrar={() => { setModalAprobar(false); setSolicitudSeleccionada(null); }}
        solicitud={solicitudSeleccionada}
        productos={productos}
        proveedores={proveedores}
        onAprobada={() => {
          setModalAprobar(false);
          setSolicitudSeleccionada(null);
          mostrarExito('Solicitud aprobada correctamente');
          cargarDatos();
          notificarCambioStock();
        }}
      />

      <ModalCerrarSolicitud
        abierto={!!accionCerrar}
        cancelar={accionCerrar === 'cancelar'}
        onCerrar={() => { setAccionCerrar(null); setSolicitudSeleccionada(null); }}
        solicitud={solicitudSeleccionada}
        onCerrada={() => {
          mostrarExito(accionCerrar === 'cancelar' ? 'Solicitud cancelada' : 'Solicitud rechazada');
          setAccionCerrar(null);
          setSolicitudSeleccionada(null);
          cargarDatos();
          notificarCambioStock();
        }}
      />

      <ModalCompletar
        abierto={!!modalCompletar}
        onCerrar={() => setModalCompletar(null)}
        solicitud={modalCompletar}
        onYaRecibida={(mensaje) => {
          setModalCompletar(null);
          mostrarError(mensaje);
          cargarDatos();
          notificarCambioStock();
        }}
        onCompletada={(data) => {
          setModalCompletar(null);
          // Si llegó menos de lo pedido, el backend generó automáticamente
          // una solicitud "Pendiente" por el restante — se avisa acá para
          // que quede claro que el faltante no se perdió, sigue gestionable.
          mostrarExito(
            data?.solicitud_seguimiento
              ? `Mercadería registrada. Se creó una nueva solicitud pendiente por ${data.solicitud_seguimiento.cantidad} und(s) restante(s).`
              : 'Mercadería registrada y stock actualizado correctamente'
          );
          cargarDatos();
          notificarCambioStock();
        }}
      />
    </div>
  );
}
