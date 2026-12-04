import { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, CheckCircle, XCircle, PackageCheck, Plus, X, Check } from 'lucide-react';
import api from '../../utils/axios';
import { formatFecha, propsMonto } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import { useStockSync } from '../../context/StockSyncContext';
import { rolSatisface } from '../../utils/roles';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';

const ESTADOS = ['Todos', 'Pendiente', 'Aprobada', 'Rechazada', 'Completada'];
const DIAS_ALERTA_VENCIMIENTO_CERCANO = 7;

const BADGE_COLORS = {
  Pendiente: 'bg-[#fef3c7] text-[#92400e]',
  Aprobada: 'bg-[#d1fae5] text-[#065f46]',
  Rechazada: 'bg-[#fee2e2] text-[#991b1b]',
  Completada: 'bg-[#f3f4f6] text-[#6b7280]',
};

const hoyPeru = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

const mananaPeru = () => {
  const hoy = hoyPeru();
  const [anio, mes, dia] = hoy.split('-').map(Number);
  const dt = new Date(Date.UTC(anio, mes - 1, dia + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const generarCodigoLote = () => {
  const ahora = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const fecha = hoyPeru().replace(/-/g, '');
  const hora = `${pad(ahora.getHours())}${pad(ahora.getMinutes())}${pad(ahora.getSeconds())}`;
  return `L-${fecha}-${hora}`;
};

const parsearEnteroUI = (valor, { min = 1 } = {}) => {
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim();
  if (!/^\d+$/.test(limpio)) return null;
  const num = Number(limpio);
  if (!Number.isSafeInteger(num) || num < min) return null;
  return num;
};

const parsearCostoOpcionalUI = (valor) => {
  const limpio = String(valor ?? '').trim();
  if (limpio === '') return null;
  if (!/^\d+(?:\.\d0?)?$/.test(limpio)) return NaN;
  const num = Number(limpio);
  if (!Number.isFinite(num) || num < 0 || num > 99999999.90) return NaN;
  return num;
};

function ModalCrearSolicitud({ abierto, onCerrar, productos, proveedores, onCreada }) {
  const [productoId, setProductoId] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [proveedorId, setProveedorId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enviandoRef = useRef(false);

  const productoSeleccionado = productos.find((p) => p.id === Number(productoId));
  const proveedorNoHabitual =
    productoSeleccionado?.proveedor && proveedorId && Number(proveedorId) !== productoSeleccionado.proveedor.id;

  useEffect(() => {
    if (abierto) {
      setProductoId('');
      setCantidad('');
      setProveedorId('');
      setError('');
    }
  }, [abierto]);

  const handleProductoChange = (id) => {
    setProductoId(id);
    const producto = productos.find((p) => p.id === Number(id));
    setProveedorId(producto?.proveedor ? String(producto.proveedor.id) : '');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;

    const cantidadNum = parsearEnteroUI(cantidad, { min: 1 });
    if (cantidadNum === null) {
      setError('La cantidad debe ser un número entero mayor a 0');
      return;
    }

    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.post('/inventario/solicitudes', {
        producto_id: productoId,
        cantidad: cantidadNum,
        proveedor_id: proveedorId || undefined,
      });
      onCreada();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al crear solicitud');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  if (!abierto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Nueva Solicitud de Reposición</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Producto</label>
            <select
              value={productoId}
              onChange={(e) => handleProductoChange(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Seleccionar...</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre} - {p.marca} (Stock: {p.stock})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Cantidad solicitada</label>
            <input
              type="number"
              min="1"
              step="1"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              onKeyDown={(e) => { if (['e', 'E', '+', '-', '.', ','].includes(e.key)) e.preventDefault(); }}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Proveedor sugerido (opcional)</label>
            <select
              value={proveedorId}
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
          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando}
              className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Crear Solicitud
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

  const productoCompleto = productos?.find((p) => p.id === solicitud?.producto?.id);
  const proveedorNoHabitual =
    productoCompleto?.proveedor && proveedorId && Number(proveedorId) !== productoCompleto.proveedor.id;
  const fechaHoy = hoyPeru();

  // H-SOL-20: precargar solicitud.proveedor?.id primero (si existe), con respaldo al proveedor habitual del producto.
  useEffect(() => {
    if (abierto && solicitud) {
      const provInicial = solicitud.proveedor?.id ?? productoCompleto?.proveedor?.id ?? '';
      setProveedorId(provInicial ? String(provInicial) : '');
      setFechaEstimada('');
      setError('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, solicitud]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;
    if (fechaEstimada < hoyPeru()) {
      setError('La fecha estimada no puede ser anterior a hoy');
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.patch(`/inventario/solicitudes/${solicitud.id}/aprobar`, {
        proveedor_id: proveedorId || null,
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
          <h2 className="text-lg font-bold text-gray-800">Aprobar Solicitud #{solicitud.id}</h2>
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
              min={fechaHoy}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando}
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

function ModalRechazar({ abierto, onCerrar, solicitud, onRechazada }) {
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
    if (enviandoRef.current) return;
    const motivoLimpio = motivo.trim();
    if (!motivoLimpio) {
      setError('El motivo de rechazo es obligatorio');
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      await api.patch(`/inventario/solicitudes/${solicitud.id}/rechazar`, {
        motivo_rechazo: motivoLimpio,
      });
      onRechazada();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al rechazar solicitud');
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
          <h2 className="text-lg font-bold text-gray-800">Rechazar Solicitud #{solicitud.id}</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {solicitud.producto?.nombre} - {solicitud.producto?.marca}</p>
          <p><span className="font-medium text-gray-700">Cantidad solicitada:</span> {solicitud.cantidad} und(s)</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Motivo del rechazo</label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              required
              placeholder="Explica el motivo del rechazo..."
              rows={4}
              maxLength={255}
              className="w-full resize-none rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          {error && <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>}
          <div className="flex justify-end">
            <button
              type="submit" disabled={enviando}
              className="flex items-center gap-2 rounded-lg bg-[#ef4444] px-4 py-2 text-sm text-white transition-colors hover:bg-red-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Rechazar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ModalCompletar({ abierto, onCerrar, solicitud, onCompletada }) {
  const [cantidadRecibida, setCantidadRecibida] = useState('');
  const [costoUnitario, setCostoUnitario] = useState('');
  const [codigoLote, setCodigoLote] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const enviandoRef = useRef(false);

  // Recalculados dinámicamente en calendario oficial America/Lima (DEC-INV-01).
  const fechaHoy = hoyPeru();
  const fechaManana = mananaPeru();
  const manejaVencimiento = solicitud?.producto?.maneja_vencimiento !== false;

  const diasParaVencer = fechaVencimiento
    ? Math.round((new Date(fechaVencimiento + 'T00:00:00') - new Date(fechaHoy + 'T00:00:00')) / 86400000)
    : null;

  useEffect(() => {
    if (abierto && solicitud) {
      setCantidadRecibida(String(solicitud.cantidad));
      setCostoUnitario('');
      setCodigoLote(generarCodigoLote());
      setFechaVencimiento('');
      setError('');
    }
  }, [abierto, solicitud]);

  if (!abierto || !solicitud) return null;

  const crParsed = parsearEnteroUI(cantidadRecibida, { min: 1 });
  const excedeAprobada = crParsed !== null && crParsed > solicitud.cantidad;
  const esEntregaParcial = crParsed !== null && crParsed >= 1 && crParsed < solicitud.cantidad;
  const saldoRestante = esEntregaParcial ? solicitud.cantidad - crParsed : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (enviandoRef.current) return;

    const hoyActual = hoyPeru();

    if (crParsed === null) {
      setError('La cantidad recibida debe ser un número entero mayor a 0');
      return;
    }
    if (crParsed > solicitud.cantidad) {
      setError(`La cantidad recibida (${crParsed}) no puede superar la cantidad aprobada (${solicitud.cantidad})`);
      return;
    }

    const costoParsed = parsearCostoOpcionalUI(costoUnitario);
    if (Number.isNaN(costoParsed)) {
      setError('El costo unitario debe ser un monto válido mayor o igual a 0 en múltiplos de S/ 0.10');
      return;
    }

    const loteLimpio = codigoLote.trim();
    if (loteLimpio.length > 100) {
      setError('El código de lote no puede superar los 100 caracteres');
      return;
    }

    if (manejaVencimiento) {
      if (!fechaVencimiento) {
        setError('La fecha de vencimiento es obligatoria para este producto');
        return;
      }
      if (fechaVencimiento < hoyActual) {
        setError('La fecha de vencimiento no puede ser anterior a hoy');
        return;
      }
      if (fechaVencimiento === hoyActual) {
        setError('No se puede ingresar un lote que vence hoy; la fecha de vencimiento debe ser a partir de mañana');
        return;
      }
    }

    enviandoRef.current = true;
    setEnviando(true);
    setError('');
    try {
      const { data } = await api.patch(`/inventario/solicitudes/${solicitud.id}/completar`, {
        cantidad_recibida: crParsed,
        costo_unitario: costoParsed,
        codigo_lote: loteLimpio || null,
        fecha_vencimiento: manejaVencimiento ? fechaVencimiento : null,
      });
      onCompletada(data, crParsed);
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al completar solicitud');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Registrar Entrada — Solicitud #{solicitud.id}</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {solicitud.producto?.nombre}</p>
          <p><span className="font-medium text-gray-700">Cantidad aprobada:</span> {solicitud.cantidad} und(s)</p>
          {solicitud.proveedor && (
            <p><span className="font-medium text-gray-700">Proveedor:</span> {solicitud.proveedor.nombre}</p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Cantidad recibida <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              max={solicitud.cantidad}
              step="1"
              value={cantidadRecibida}
              onChange={(e) => setCantidadRecibida(e.target.value)}
              onKeyDown={(e) => { if (['e', 'E', '+', '-', '.', ','].includes(e.key)) e.preventDefault(); }}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            {excedeAprobada && (
              <p className="mt-1 text-xs text-red-600">
                No puede superar la cantidad aprobada ({solicitud.cantidad} und(s)).
              </p>
            )}
            {esEntregaParcial && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Se registrarán <strong>{crParsed}</strong> unidad(es) y se creará una solicitud pendiente por{' '}
                <strong>{saldoRestante}</strong> unidad(es).
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Costo unitario (S/) <span className="text-xs font-normal text-gray-400">(opcional)</span>
            </label>
            <input
              {...propsMonto(costoUnitario, setCostoUnitario)}
              placeholder="Opcional — dejar vacío si se desconoce"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Código de lote
            </label>
            <input
              type="text"
              value={codigoLote}
              onChange={(e) => setCodigoLote(e.target.value)}
              maxLength={100}
              placeholder="Ej: L-20260515-01"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm font-mono text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <p className="mt-1 text-xs text-gray-400">
              Sugerido automáticamente; puedes editarlo (máx. 100 caracteres).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Fecha de vencimiento {manejaVencimiento && <span className="text-red-500">*</span>}
            </label>
            <input
              type="date"
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
              min={fechaManana}
              required={manejaVencimiento}
              disabled={!manejaVencimiento}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-50 disabled:text-gray-400"
            />
            {!manejaVencimiento && (
              <p className="mt-1 text-xs text-gray-400">Este producto no maneja fecha de vencimiento.</p>
            )}
            {diasParaVencer !== null && diasParaVencer >= 1 && diasParaVencer < DIAS_ALERTA_VENCIMIENTO_CERCANO && (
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
              disabled={enviando || excedeAprobada}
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

  const [solicitudes, setSolicitudes] = useState([]);
  const [productos, setProductos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [modalCrear, setModalCrear] = useState(false);
  const [modalAprobar, setModalAprobar] = useState(false);
  const [modalRechazar, setModalRechazar] = useState(false);
  const [solicitudSeleccionada, setSolicitudSeleccionada] = useState(null);
  const [modalCompletar, setModalCompletar] = useState(null);

  const cargarDatos = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    if (!silencioso) setError('');
    try {
      const [rS, rP, rProv] = await Promise.all([
        api.get('/inventario/solicitudes'),
        api.get('/productos/activos'),
        api.get('/proveedores?soloActivos=true'),
      ]);
      setSolicitudes(Array.isArray(rS.data) ? rS.data : []);
      setProductos(Array.isArray(rP.data) ? rP.data : []);
      setProveedores(Array.isArray(rProv.data) ? rProv.data : []);
      return true;
    } catch (err) {
      if (!silencioso) setError(err.response?.data?.mensaje || 'Error al cargar datos');
      return false;
    } finally {
      if (!silencioso) setLoading(false);
    }
  }, []);

  // Separa el éxito de la escritura (POST/PATCH) de la recarga de lista (GET).
  const recargarTrasEscritura = async (mensajeExito, { notificarStock = false } = {}) => {
    const recargado = await cargarDatos(true);
    if (recargado) {
      mostrarExito(mensajeExito);
      if (notificarStock) notificarCambioStock();
    } else {
      mostrarError('Guardado correctamente, pero no se pudo actualizar la lista');
    }
  };

  const primeraCargaRef = useRef(true);
  useEffect(() => {
    cargarDatos(!primeraCargaRef.current);
    primeraCargaRef.current = false;
  }, [stockVersion, cargarDatos]);

  const solicitudesFiltradas = filtroEstado === 'Todos'
    ? solicitudes
    : solicitudes.filter((s) => s.estado === filtroEstado);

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
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => cargarDatos(false)}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {ESTADOS.map((est) => (
          <button
            key={est}
            onClick={() => setFiltroEstado(est)}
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
            {solicitudes.length === 0
              ? 'No hay solicitudes registradas'
              : 'No se encontraron solicitudes para el estado seleccionado'}
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#6366f1] text-white">
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 font-medium">Cantidad</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Proveedor</th>
                <th className="px-4 py-3 font-medium">Fecha Est.</th>
                <th className="px-4 py-3 font-medium">Solicitante</th>
                <th className="px-4 py-3 font-medium">Resuelto por</th>
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {solicitudesFiltradas.map((s, i) => (
                <tr key={s.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-4 py-3 text-gray-800">
                    <span className="mr-1.5 font-mono text-xs text-gray-400">#{s.id}</span>
                    {s.producto?.nombre} - {s.producto?.marca}
                    {s.solicitud_origen_id && (
                      <span
                        className="ml-2 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
                        title={`Generada por recepción parcial de la solicitud #${s.solicitud_origen_id}`}
                      >
                        Saldo de #{s.solicitud_origen_id}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-800">
                    <div>{s.cantidad} und(s)</div>
                    {s.estado === 'Completada' && s.cantidad_recibida != null && s.cantidad_recibida < s.cantidad && (
                      <div className="text-xs text-indigo-600">
                        Recibido: {s.cantidad_recibida} de {s.cantidad}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE_COLORS[s.estado] || ''}`}>
                      {s.estado}
                    </span>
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
                      {s.estado === 'Pendiente' && rolSatisface(rol, ['Administrador', 'Gerente']) && (
                        <>
                          <button
                            onClick={() => { setSolicitudSeleccionada(s); setModalAprobar(true); }}
                            className="rounded p-1 text-[#10b981] transition-colors hover:bg-green-50"
                            title="Aprobar"
                          >
                            <CheckCircle className="h-5 w-5" />
                          </button>
                          <button
                            onClick={() => { setSolicitudSeleccionada(s); setModalRechazar(true); }}
                            className="rounded p-1 text-[#ef4444] transition-colors hover:bg-red-50"
                            title="Rechazar"
                          >
                            <XCircle className="h-5 w-5" />
                          </button>
                        </>
                      )}
                      {s.estado === 'Aprobada' && rolSatisface(rol, ['Almacenero', 'Administrador']) && (
                        <button
                          onClick={() => setModalCompletar(s)}
                          className="rounded p-1 text-[#6366f1] transition-colors hover:bg-indigo-50"
                          title="Completar"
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
        onCerrar={() => setModalCrear(false)}
        productos={productos}
        proveedores={proveedores}
        onCreada={() => {
          setModalCrear(false);
          recargarTrasEscritura('Solicitud creada correctamente');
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
          recargarTrasEscritura('Solicitud aprobada correctamente');
        }}
      />

      <ModalRechazar
        abierto={modalRechazar}
        onCerrar={() => { setModalRechazar(false); setSolicitudSeleccionada(null); }}
        solicitud={solicitudSeleccionada}
        onRechazada={() => {
          setModalRechazar(false);
          setSolicitudSeleccionada(null);
          recargarTrasEscritura('Solicitud rechazada correctamente');
        }}
      />

      <ModalCompletar
        abierto={!!modalCompletar}
        onCerrar={() => setModalCompletar(null)}
        solicitud={modalCompletar}
        onCompletada={(data, cantidadIngresada) => {
          setModalCompletar(null);
          const hija = data?.solicitud_hija || data?.solicitud_seguimiento;
          const mensaje = hija
            ? `Se registraron ${cantidadIngresada} und(s) y se creó la solicitud pendiente #${hija.id} por ${hija.cantidad} und(s) restante(s).`
            : 'Mercadería registrada y stock actualizado correctamente';
          recargarTrasEscritura(mensaje, { notificarStock: true });
        }}
      />
    </div>
  );
}
