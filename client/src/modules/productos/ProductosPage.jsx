import { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Pencil, EyeOff, Eye, X, Trash2, AlertTriangle, Loader2, Package, ScanLine, Layers, RefreshCw } from 'lucide-react';
import api from '../../utils/axios';
import { formatStock, formatFecha, sanitizarMonto, handlePasteMonto } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import { rolSatisface } from '../../utils/roles';
import { useStockSync } from '../../context/StockSyncContext';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';
import ConfirmDialog from '../../components/ConfirmDialog';
import Toast from '../../components/Toast';
import useToast from '../../hooks/useToast';

// Símbolo monetario oficial S/ (Ley N.° 30381 / DEC-MSG-01).
function formatSoles(valor) {
  const num = Number(valor ?? 0);
  return `S/ ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
}

// Valores que puede traer la URL en ?alerta=... (ej. al llegar desde el
// Dashboard) mapeados al valor interno de filtroAlerta. Cualquier otro valor
// (o ausencia del parámetro) deja el filtro en su default ("Todos").
const ALERTA_POR_QUERY = {
  critico: 'Crítico',
  agotado: 'Agotado',
  stockBajo: 'Stock bajo',
  vencido: 'Vencido',
  porVencer: 'Por vencer',
};
const PRECIO_MAX = 999999.99;

// Fecha de HOY en zona horaria oficial de Perú (America/Lima) en formato YYYY-MM-DD.
function hoyPeruISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}

function sumarDiasISO(fechaStr, dias) {
  const [anio, mes, dia] = fechaStr.split('-').map(Number);
  const d = new Date(Date.UTC(anio, mes - 1, dia + dias));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function esCancelacion(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError';
}

function obtenerStockVendible(producto) {
  if (!producto) return 0;
  return producto.stock_vigente != null ? Number(producto.stock_vigente) : Number(producto.stock || 0);
}

function obtenerStockVencido(producto) {
  if (!producto) return 0;
  if (producto.stock_vencido != null) return Number(producto.stock_vencido);
  return Math.max(0, Number(producto.stock || 0) - obtenerStockVendible(producto));
}

// Normaliza coma decimal (",") a punto ("."), elimina caracteres no numéricos
// y limita a 6 dígitos enteros + 2 decimales.
function sanitizarPrecio(valor) {
  return sanitizarMonto(valor);
}

function ModalProducto({ abierto, onCerrar, onGuardar, productoEditando, categorias, productos, onProductoExistente }) {
  const [nombre, setNombre] = useState('');
  const [marca, setMarca] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [precio, setPrecio] = useState('');
  const [stockMinimo, setStockMinimo] = useState('');
  const [manejaVencimiento, setManejaVencimiento] = useState(true);
  const [codigoBarras, setCodigoBarras] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [buscandoCodigo, setBuscandoCodigo] = useState(false);
  const [barcodeFocused, setBarcodeFocused] = useState(false);
  const [yaExiste, setYaExiste] = useState(null);
  const [imagenPreview, setImagenPreview] = useState(null);
  const [autocompletado, setAutocompletado] = useState(false);
  const [mensajeBusqueda, setMensajeBusqueda] = useState(null);
  const inputCodigoRef = useRef(null);
  const buscarAbortRef = useRef(null);
  const esCreacion = !productoEditando;

  useEffect(() => {
    if (abierto) {
      if (productoEditando) {
        setNombre(productoEditando.nombre || '');
        setMarca(productoEditando.marca || '');
        setCategoriaId(productoEditando.categoria?.id ?? productoEditando.categoria_id ?? productoEditando.categoriaId ?? '');
        setPrecio(productoEditando.precio != null ? String(productoEditando.precio) : '');
        setStockMinimo(productoEditando.stock_minimo ?? '');
        setManejaVencimiento(productoEditando.maneja_vencimiento !== false);
        setCodigoBarras(productoEditando.codigo_barras ?? '');
      } else {
        setNombre('');
        setMarca('');
        setCategoriaId(categorias.length > 0 ? categorias[0].id : '');
        setPrecio('');
        setStockMinimo('10');
        setManejaVencimiento(true);
        setCodigoBarras('');
      }
      setError('');
      setBuscandoCodigo(false);
      setYaExiste(null);
      setImagenPreview(null);
      setAutocompletado(false);
      setMensajeBusqueda(null);
    } else {
      buscarAbortRef.current?.abort();
    }

    return () => {
      buscarAbortRef.current?.abort();
    };
    // categorias se usa solo para el valor por defecto al crear; no debe
    // re-disparar este efecto cuando el padre la recarga en segundo plano
    // (si no, se borraría el formulario a mitad de que el usuario lo llena).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, productoEditando]);

  if (!abierto) return null;

  const handleBuscarCodigo = async () => {
    const codigo = codigoBarras.trim();
    if (!codigo || buscandoCodigo) return;

    buscarAbortRef.current?.abort();
    const controller = new AbortController();
    buscarAbortRef.current = controller;

    setBuscandoCodigo(true);
    setYaExiste(null);
    setMensajeBusqueda(null);
    try {
      const { data } = await api.get(`/productos/buscar-codigo/${encodeURIComponent(codigo)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (data.ya_existe) {
        setYaExiste(data.producto);
      } else if (data.estado === 'encontrado' || data.encontrado) {
        if (data.nombre) setNombre(data.nombre);
        if (data.marca) setMarca(data.marca);
        if (data.categoria_id_sugerido) setCategoriaId(String(data.categoria_id_sugerido));
        setImagenPreview(data.imagen_url || null);
        setAutocompletado(true);
        setMensajeBusqueda({
          tipo: 'exito',
          estado: 'encontrado',
          texto: 'Datos completados automáticamente. Verifica antes de guardar.',
        });
      } else if (data.estado === 'servicio_no_disponible') {
        // DEC-QA-01: conserva todos los campos ya escritos y distingue caída del servicio externo.
        setMensajeBusqueda({
          tipo: 'advertencia',
          estado: 'servicio_no_disponible',
          texto: data.mensaje || 'El servicio externo de códigos de barras no está disponible temporalmente. Puedes reintentar o completar los datos manualmente.',
        });
      } else {
        // DEC-QA-01: al menos una fuente respondió confirmando ausencia; preserva borrador actual.
        setMensajeBusqueda({
          tipo: 'info',
          estado: 'no_encontrado',
          texto: data.mensaje || 'No se encontró información para este código en los catálogos externos. Completa los datos manualmente.',
        });
      }
    } catch (err) {
      if (esCancelacion(err)) return;
      const status = err.response?.status;
      const mensajeSrv = err.response?.data?.mensaje || err.response?.data?.message;
      if (status === 400) {
        // DEC-QA-01: muestra el error real de formato (6-14 dígitos) sin sobrescribir borrador.
        setMensajeBusqueda({
          tipo: 'error',
          estado: 'formato_invalido',
          texto: mensajeSrv || 'Código de barras inválido. Debe tener entre 6 y 14 dígitos numéricos.',
        });
      } else {
        setMensajeBusqueda({
          tipo: 'advertencia',
          estado: 'servicio_no_disponible',
          texto: mensajeSrv || 'El servicio externo de códigos de barras no está disponible en este momento. Puedes reintentar o completar los datos manualmente.',
        });
      }
    } finally {
      if (!controller.signal.aborted) {
        setBuscandoCodigo(false);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const nombreLimpio = nombre.trim();
    const marcaLimpia = marca.trim();
    if (!nombreLimpio) {
      setError('El nombre del producto es requerido');
      return;
    }
    if (!marcaLimpia) {
      setError('La marca es requerida');
      return;
    }

    const precioNormalizado = sanitizarPrecio(precio);
    const precioNum = Number(precioNormalizado);
    if (!precioNormalizado || !Number.isFinite(precioNum) || precioNum <= 0) {
      setError('El precio debe ser mayor a 0');
      return;
    }
    if (precioNum > PRECIO_MAX) {
      setError(`El precio no puede superar ${PRECIO_MAX.toFixed(2)}`);
      return;
    }

    if (stockMinimo !== '' && stockMinimo !== null && stockMinimo !== undefined) {
      const stockMinStr = String(stockMinimo).trim();
      if (!/^\d+$/.test(stockMinStr)) {
        setError('El stock mínimo debe ser un número entero mayor o igual a 0');
        return;
      }
    }

    // Chequeo local antes de golpear al backend (mismo criterio: sin
    // mayúsculas/espacios) para feedback instantáneo, igual que ya hacen
    // Categorías y Proveedores.
    const duplicado = productos?.some(
      (p) =>
        p.id !== productoEditando?.id &&
        p.nombre.trim().toLowerCase() === nombreLimpio.toLowerCase() &&
        p.marca.trim().toLowerCase() === marcaLimpia.toLowerCase()
    );
    if (duplicado) {
      setError('Ya existe un producto con ese nombre y marca');
      return;
    }

    setLoading(true);

    try {
      const codigoLimpio = codigoBarras.trim();
      const payload = {
        nombre: nombreLimpio,
        marca: marcaLimpia,
        categoria_id: categoriaId,
        precio: precioNum,
        codigo_barras: codigoLimpio || null,
        stock_minimo: stockMinimo !== '' && stockMinimo !== null ? parseInt(String(stockMinimo), 10) : null,
        maneja_vencimiento: manejaVencimiento,
      };

      if (esCreacion) {
        await api.post('/productos', payload);
      } else {
        await api.put(`/productos/${productoEditando.id}`, payload);
      }
      onGuardar();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al guardar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6 pb-4">
          <h2 className="text-lg font-bold text-gray-800">
            {esCreacion ? 'Nuevo Producto' : 'Editar Producto'}
          </h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-6">
          {esCreacion ? (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Código de Barras</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <ScanLine className={`absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transition-colors ${barcodeFocused ? 'text-green-500' : 'text-gray-400'}`} />
                  <input
                    ref={inputCodigoRef}
                    type="text"
                    value={codigoBarras}
                    onChange={(e) => {
                      buscarAbortRef.current?.abort();
                      setBuscandoCodigo(false);
                      setCodigoBarras(e.target.value);
                      setMensajeBusqueda(null);
                      setYaExiste(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleBuscarCodigo())}
                    onFocus={() => setBarcodeFocused(true)}
                    onBlur={() => setBarcodeFocused(false)}
                    placeholder={barcodeFocused ? 'Escanea o escribe 6–14 dígitos...' : 'Haz clic aquí para escanear'}
                    autoFocus
                    className={`w-full rounded-lg border-2 px-4 py-2 pl-10 focus:outline-none focus:ring-2 transition-colors ${
                      barcodeFocused ? 'border-green-400 focus:ring-green-100' : 'border-gray-200 focus:border-indigo-400 focus:ring-indigo-100'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleBuscarCodigo}
                  disabled={!codigoBarras.trim() || buscandoCodigo}
                  title="Buscar / Reintentar código de barras"
                  className="flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {buscandoCodigo ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : mensajeBusqueda?.estado === 'servicio_no_disponible' ? (
                    <RefreshCw className="h-4 w-4" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  {buscandoCodigo
                    ? 'Buscando...'
                    : mensajeBusqueda?.estado === 'servicio_no_disponible'
                    ? 'Reintentar'
                    : 'Buscar'}
                </button>
              </div>
              {imagenPreview && (
                <div className="mt-2 flex items-center gap-2">
                  <img src={imagenPreview} alt="Vista previa" className="h-14 w-14 rounded-lg border border-gray-200 object-cover" />
                  <span className="text-xs text-gray-400">Vista previa (no se guarda)</span>
                </div>
              )}
              {mensajeBusqueda && (
                <div
                  role={mensajeBusqueda.tipo === 'error' ? 'alert' : 'status'}
                  className={`mt-2 rounded-lg px-3 py-2 text-xs ${
                    mensajeBusqueda.tipo === 'exito'
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                      : mensajeBusqueda.tipo === 'error'
                      ? 'border border-red-200 bg-red-50 text-red-700'
                      : mensajeBusqueda.tipo === 'advertencia'
                      ? 'border border-amber-200 bg-amber-50 text-amber-800'
                      : 'border border-gray-200 bg-gray-50 text-gray-600'
                  }`}
                >
                  {mensajeBusqueda.texto}
                </div>
              )}
              {yaExiste && (
                <div className="mt-2 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                  <p className="text-amber-800">
                    Este producto ya está registrado: <span className="font-medium">{yaExiste.nombre} - {yaExiste.marca}</span> (Stock: {yaExiste.stock})
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onProductoExistente?.(yaExiste)}
                      className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-amber-600"
                    >
                      Editar producto existente
                    </button>
                    <button
                      type="button"
                      onClick={() => { setYaExiste(null); setCodigoBarras(''); inputCodigoRef.current?.focus(); }}
                      className="rounded-lg border border-amber-300 px-3 py-1 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-100"
                    >
                      Escanear otro código
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Código de Barras</label>
              <input
                type="text"
                value={codigoBarras}
                onChange={(e) => setCodigoBarras(e.target.value)}
                placeholder="Opcional"
                className="w-full rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Nombre</label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => { setNombre(e.target.value); setAutocompletado(false); }}
              required
              className={`w-full rounded-lg border px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                autocompletado ? 'border-l-4 border-l-emerald-400 border-gray-200' : 'border-gray-200'
              }`}
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Marca</label>
            <input
              type="text"
              value={marca}
              onChange={(e) => { setMarca(e.target.value); setAutocompletado(false); }}
              required
              className={`w-full rounded-lg border px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                autocompletado ? 'border-l-4 border-l-emerald-400 border-gray-200' : 'border-gray-200'
              }`}
            />
            {autocompletado && (
              <p className="mt-1 text-xs text-emerald-600">Verifica que estos datos sean correctos</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Categoría</label>
            <select
              value={categoriaId}
              onChange={(e) => setCategoriaId(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Seleccionar...</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Precio</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">S/</span>
              <input
                type="text"
                inputMode="decimal"
                value={precio}
                onChange={(e) => setPrecio(sanitizarPrecio(e.target.value))}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                }}
                onPaste={(e) => handlePasteMonto(e, precio, setPrecio)}
                required
                className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <input
                id="maneja_vencimiento"
                type="checkbox"
                checked={manejaVencimiento}
                onChange={(e) => setManejaVencimiento(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              <label htmlFor="maneja_vencimiento" className="text-sm font-medium text-gray-700">
                Este producto maneja fecha de vencimiento
              </label>
            </div>
            <p className="mt-1 text-xs text-gray-400">
              Desmárcalo para productos que no caducan (Encendedor, cepillos, productos no perecederos, etc.): sus entradas de inventario no pedirán fecha de vencimiento.
            </p>
          </div>

        {esCreacion && (
          <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 text-xs text-indigo-700">
            El producto se crea con <b>stock 0</b>. Para registrar el primer lote (cantidad,
            proveedor, fecha de vencimiento), ve a <b>Inventario → Entradas</b> después de guardar.
          </div>
        )}

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Stock Mínimo {!esCreacion && <span className="text-gray-400 text-xs">(opcional)</span>}
            </label>
            <input
              type="number"
              min="0"
              value={stockMinimo}
              onChange={(e) => setStockMinimo(e.target.value)}
              disabled={esCreacion}
              placeholder="Umbral global si se deja vacío"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 disabled:bg-gray-50 disabled:text-gray-400"
            />
            <p className="mt-1 text-xs text-gray-400">
              {esCreacion
                ? 'Valor preestablecido (10). Se puede ajustar más adelante editando el producto.'
                : 'Punto de reorden propio de este producto para el reporte de Stock Crítico.'}
            </p>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>
          )}
        </div>

          <div className="flex justify-end gap-3 border-t border-gray-100 p-6 pt-4">
            <button
              type="button"
              onClick={onCerrar}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
            >
              {loading && <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              Guardar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Muestra los lotes (EntradaMercaderia) de un producto uno por uno —
// cantidad restante, vencimiento y estado — para que se pueda verificar a
// simple vista qué hay detrás del stock total y evitar confusiones cuando
// coexisten lotes vencidos y vigentes del mismo producto.
function ModalLotes({ abierto, onCerrar, producto }) {
  const [lotes, setLotes] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierto || !producto) return undefined;
    const controller = new AbortController();
    setCargando(true);
    setError('');
    api.get('/inventario/entradas', {
      params: { producto_id: producto.id },
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setLotes(Array.isArray(data) ? data : []);
        }
      })
      .catch((err) => {
        if (esCancelacion(err)) return;
        if (err.response?.status === 403) {
          setError(err.response?.data?.mensaje || 'Tu rol no tiene permisos para consultar el detalle de lotes.');
        } else {
          setError(err.response?.data?.mensaje || 'Error al cargar los lotes de este producto');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCargando(false);
        }
      });

    return () => controller.abort();
  }, [abierto, producto]);

  if (!abierto || !producto) return null;

  const hoy = hoyPeruISO();

  const estadoLote = (l) => {
    if (l.cantidad_restante === 0) return { texto: 'Agotado', clase: 'bg-gray-100 text-gray-500' };
    if (!l.fecha_vencimiento) return { texto: 'Sin vencimiento', clase: 'bg-gray-100 text-gray-600' };
    if (l.fecha_vencimiento <= hoy) return { texto: 'Vencido', clase: 'bg-red-100 text-red-700' };
    return { texto: 'Vigente', clase: 'bg-green-100 text-green-700' };
  };

  // Mismo orden que usa el sistema al vender (FEFO): vencimiento más próximo
  // primero, sin vencimiento al final, y los agotados siempre al fondo.
  const lotesOrdenados = [...lotes].sort((a, b) => {
    if ((a.cantidad_restante === 0) !== (b.cantidad_restante === 0)) {
      return a.cantidad_restante === 0 ? 1 : -1;
    }
    const fa = a.fecha_vencimiento || '9999-99-99';
    const fb = b.fecha_vencimiento || '9999-99-99';
    if (fa !== fb) return fa < fb ? -1 : 1;
    return new Date(a.createdAt) - new Date(b.createdAt);
  });

  const totalRestante = lotes.reduce((s, l) => s + l.cantidad_restante, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6 pb-4">
          <div>
            <h2 className="text-lg font-bold text-gray-800">Lotes de {producto.nombre}</h2>
            <p className="text-xs text-gray-400">{producto.marca}</p>
          </div>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {cargando ? (
            <Spinner texto="Cargando lotes..." />
          ) : error ? (
            <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</div>
          ) : lotes.length === 0 ? (
            <div className="py-10 text-center text-sm text-gray-400">
              Este producto no tiene entradas de inventario registradas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-gray-400">
                    <th className="px-3 py-2 font-medium">Lote</th>
                    <th className="px-3 py-2 font-medium">Vencimiento</th>
                    <th className="px-3 py-2 font-medium">Restante</th>
                    <th className="px-3 py-2 font-medium">Original</th>
                    <th className="px-3 py-2 font-medium">Proveedor</th>
                    <th className="px-3 py-2 font-medium">Ingreso</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {lotesOrdenados.map((l) => {
                    const est = estadoLote(l);
                    return (
                      <tr
                        key={l.id}
                        className={`border-t border-gray-50 ${l.cantidad_restante === 0 ? 'text-gray-300' : 'text-gray-700'}`}
                      >
                        <td className="px-3 py-2">{l.codigo_lote || '—'}</td>
                        <td className="px-3 py-2">{l.fecha_vencimiento ? formatFecha(l.fecha_vencimiento) : '—'}</td>
                        <td className="px-3 py-2 font-medium">{l.cantidad_restante}</td>
                        <td className="px-3 py-2 text-gray-400">{l.cantidad}</td>
                        <td className="px-3 py-2">{l.proveedor?.nombre || '—'}</td>
                        <td className="px-3 py-2">{formatFecha(l.createdAt)}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${est.clase}`}>
                            {est.texto}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-right text-xs text-gray-400">
                Suma de restantes: <span className="font-semibold text-gray-600">{totalRestante}</span> — el orden de la tabla es el que usa el sistema al vender (FEFO)
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-gray-100 p-6 pt-4">
          <button
            onClick={onCerrar}
            className="rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-200"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalSolicitud({ abierto, onCerrar, producto, proveedores, onCreada }) {
  const [cantidad, setCantidad] = useState('');
  const [proveedorId, setProveedorId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (abierto && producto) {
      setCantidad('');
      setProveedorId(producto.proveedor?.id ?? '');
      setError('');
    }
  }, [abierto, producto]);

  if (!abierto || !producto) return null;

  const vendible = obtenerStockVendible(producto);
  const vencido = obtenerStockVencido(producto);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setError('');
    try {
      await api.post('/inventario/solicitudes', {
        producto_id: producto.id,
        cantidad: parseInt(cantidad, 10),
        proveedor_id: proveedorId || undefined,
      });
      onCreada();
    } catch (err) {
      setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al crear solicitud');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onCerrar}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Solicitar Reposición</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {producto.nombre} - {producto.marca}</p>
          <p>
            <span className="font-medium text-gray-700">Stock vendible:</span> {vendible} und(s)
            {vencido > 0 && (
              <span className="ml-2 text-xs text-red-600">({producto.stock} físico · {vencido} venc.)</span>
            )}
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Cantidad a solicitar</label>
            <input
              type="number" min="1" value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Proveedor</label>
            <select
              value={proveedorId}
              onChange={(e) => setProveedorId(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="">Seleccionar...</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre}</option>
              ))}
            </select>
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

const MOTIVOS_BAJA = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];

function ModalBaja({ abierto, onCerrar, producto, onRegistrada }) {
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState('Vencido');
  const [entradaId, setEntradaId] = useState('');
  const [observacion, setObservacion] = useState('');
  const [lotes, setLotes] = useState([]);
  const [cargandoLotes, setCargandoLotes] = useState(false);
  const [errorLotes, setErrorLotes] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!abierto || !producto) return undefined;
    const controller = new AbortController();
    const tieneVencido = obtenerStockVencido(producto) > 0;
    setMotivo(tieneVencido ? 'Vencido' : 'Dañado');
    setEntradaId('');
    setCantidad('1');
    setObservacion('');
    setError('');
    setErrorLotes('');
    setLotes([]);
    setCargandoLotes(true);

    api.get('/inventario/entradas', {
      params: { producto_id: producto.id },
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const hoy = hoyPeruISO();
        const activos = (Array.isArray(data) ? data : [])
          .filter((l) => Number(l.cantidad_restante) > 0)
          .map((l) => ({
            ...l,
            vencido: Boolean(l.fecha_vencimiento && l.fecha_vencimiento <= hoy),
          }))
          .sort((a, b) => {
            const fa = a.fecha_vencimiento || '9999-99-99';
            const fb = b.fecha_vencimiento || '9999-99-99';
            if (fa !== fb) return fa < fb ? -1 : 1;
            return new Date(a.createdAt) - new Date(b.createdAt);
          });
        setLotes(activos);
      })
      .catch((err) => {
        if (esCancelacion(err)) return;
        setErrorLotes('No se pudieron cargar los lotes del producto');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCargandoLotes(false);
        }
      });

    return () => controller.abort();
  }, [abierto, producto]);

  if (!abierto || !producto) return null;

  const lotesVencidos = lotes.filter((l) => l.vencido);
  const lotesVigentes = lotes.filter((l) => !l.vencido);
  const lotesElegibles = motivo === 'Vencido' ? lotesVencidos : lotesVigentes;
  const loteSeleccionado = lotesElegibles.find((l) => String(l.id) === String(entradaId)) || null;

  const totalVencido = cargandoLotes
    ? obtenerStockVencido(producto)
    : lotesVencidos.reduce((acc, l) => acc + Number(l.cantidad_restante || 0), 0);
  const totalVigente = cargandoLotes
    ? obtenerStockVendible(producto)
    : lotesVigentes.reduce((acc, l) => acc + Number(l.cantidad_restante || 0), 0);

  const saldoElegible = loteSeleccionado
    ? Number(loteSeleccionado.cantidad_restante || 0)
    : motivo === 'Vencido'
      ? totalVencido
      : totalVigente;

  const handleMotivoChange = (nuevoMotivo) => {
    setMotivo(nuevoMotivo);
    setEntradaId('');
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (motivo === 'Dañado' && !entradaId) {
      setError('Para dar de baja un producto dañado debes seleccionar el lote específico afectado');
      return;
    }

    const c = parseInt(cantidad, 10);
    if (!Number.isInteger(c) || c <= 0) {
      setError('La cantidad debe ser un número entero mayor a 0');
      return;
    }
    if (saldoElegible <= 0) {
      setError(
        motivo === 'Vencido'
          ? 'No existen unidades vencidas disponibles para dar de baja'
          : 'No existen unidades vigentes disponibles para este motivo'
      );
      return;
    }
    if (c > saldoElegible) {
      setError(`La cantidad excede el saldo elegible (${saldoElegible} und(s))`);
      return;
    }

    setEnviando(true);
    try {
      const detalleLimpio = observacion.trim() || null;
      const payload = {
        producto_id: producto.id,
        cantidad: c,
        motivo,
        observacion: detalleLimpio,
        motivo_detalle: detalleLimpio,
      };
      if (entradaId) {
        payload.entrada_id = Number(entradaId);
      }
      await api.post('/inventario/bajas', payload);
      onRegistrada();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al registrar baja');
    } finally {
      setEnviando(false);
    }
  };

  const vendible = obtenerStockVendible(producto);
  const vencido = obtenerStockVencido(producto);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800">Dar de Baja</h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 space-y-1 rounded-lg bg-gray-50 p-3 text-sm">
          <p><span className="font-medium text-gray-700">Producto:</span> {producto.nombre}</p>
          <p>
            <span className="font-medium text-gray-700">Stock físico:</span> {producto.stock} und(s)
            <span className="ml-2 text-xs text-gray-500">
              ({vendible} vendible{vencido > 0 ? ` · ${vencido} venc.` : ''})
            </span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Motivo</label>
            <select
              value={motivo}
              onChange={(e) => handleMotivoChange(e.target.value)}
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              {MOTIVOS_BAJA.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Lote {motivo === 'Dañado' ? <span className="text-red-500">*</span> : <span className="text-xs text-gray-400">(opcional)</span>}
            </label>
            {cargandoLotes ? (
              <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Cargando lotes del producto...
              </div>
            ) : errorLotes ? (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">{errorLotes}</div>
            ) : (
              <select
                value={entradaId}
                onChange={(e) => { setEntradaId(e.target.value); setError(''); }}
                required={motivo === 'Dañado'}
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="">
                  {motivo === 'Dañado'
                    ? 'Seleccionar lote vigente afectado...'
                    : motivo === 'Vencido'
                      ? `Todos los lotes vencidos (${totalVencido} und(s))`
                      : `Automático FEFO solo stock vigente (${totalVigente} und(s))`}
                </option>
                {lotesElegibles.map((l) => (
                  <option key={l.id} value={l.id}>
                    {`${l.codigo_lote || `Lote #${l.id}`} — ${l.fecha_vencimiento ? `Vence ${formatFecha(l.fecha_vencimiento)}` : 'Sin venc.'} (Disp: ${l.cantidad_restante})`}
                  </option>
                ))}
              </select>
            )}
            {!cargandoLotes && !errorLotes && lotesElegibles.length === 0 && (
              <p className="mt-1 text-xs text-amber-600">
                {motivo === 'Vencido'
                  ? 'No hay lotes vencidos con saldo restante para este producto.'
                  : 'No hay lotes vigentes con saldo restante para este producto.'}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Cantidad</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={saldoElegible > 0 ? saldoElegible : undefined}
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                onKeyDown={(e) => { if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault(); }}
                required
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              {saldoElegible > 0 && (
                <button
                  type="button"
                  onClick={() => setCantidad(String(saldoElegible))}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50"
                  title={`Usar todo el saldo elegible (${saldoElegible})`}
                >
                  Todo ({saldoElegible})
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-400">
              Saldo elegible para "{motivo}": <span className="font-medium text-gray-600">{saldoElegible} und(s)</span>
            </p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Observación <span className="text-gray-400 text-xs">(opcional)</span>
            </label>
            <input
              type="text"
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder="Ej: Lote vencido o empaque roto"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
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
              disabled={enviando || cargandoLotes || saldoElegible <= 0}
              className="flex items-center gap-2 rounded-lg bg-[#ef4444] px-4 py-2 text-sm text-white transition-colors hover:bg-red-600 disabled:opacity-70"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar Baja
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductosPage() {
  const { usuario } = useAuth();
  const { toast, mostrarExito, mostrarError, cerrar } = useToast();
  const { stockVersion, notificarCambioStock } = useStockSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const [productos, setProductos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [advertenciasCarga, setAdvertenciasCarga] = useState([]);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [productoEditando, setProductoEditando] = useState(null);
  // Se leen una sola vez al entrar (ej. llegando desde el Dashboard con
  // ?alerta=stockBajo&buscar=Coca+Cola): el inicializador de useState solo
  // corre en el primer render, así que cambios posteriores del usuario en
  // estos filtros nunca vuelven a competir con la URL.
  const [busqueda, setBusqueda] = useState(() => searchParams.get('buscar') || '');
  const [filtroCategoria, setFiltroCategoria] = useState('Todas');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [confirmarEstado, setConfirmarEstado] = useState(null);
  const [modalBaja, setModalBaja] = useState(null);
  const [modalSolicitud, setModalSolicitud] = useState(null);
  const [modalLotes, setModalLotes] = useState(null);
  const [proveedores, setProveedores] = useState([]);
  const [datosVencimiento, setDatosVencimiento] = useState([]);
  const [filtroAlerta, setFiltroAlerta] = useState(
    () => ALERTA_POR_QUERY[searchParams.get('alerta')] || 'Todos'
  );
  const [paginaActual, setPaginaActual] = useState(1);

  // Una vez consumidos, se limpian de la URL — así un refresh posterior no
  // vuelve a forzar el mismo filtro si el usuario ya lo cambió a mano.
  useEffect(() => {
    if (searchParams.toString()) {
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ITEMS_POR_PAGINA = 12;
  const rol = usuario?.rol;
  const esSoloLectura = rol === 'Gerente';
  const puedeDarBaja = !esSoloLectura && rolSatisface(rol, ['Almacenero', 'Administrador']);

  const cargarDatos = async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    if (!silencioso) setError('');
    setAdvertenciasCarga([]);
    try {
      const solicitudes = [
        api.get('/productos'),
        api.get('/categorias'),
        api.get('/productos/vencer?dias=30'),
      ];
      if (!esSoloLectura) {
        solicitudes.push(api.get('/proveedores?soloActivos=true'));
      }

      const [resProductos, resCategorias, resVenc, resProv] = await Promise.allSettled(solicitudes);

      if (resProductos.status === 'rejected' || resCategorias.status === 'rejected') {
        const fallo = resProductos.status === 'rejected' ? resProductos.reason : resCategorias.reason;
        if (!silencioso) {
          setError(fallo?.response?.data?.mensaje || 'Error al cargar datos de productos');
        }
        return false;
      }

      setProductos(Array.isArray(resProductos.value.data) ? resProductos.value.data : []);
      setCategorias(Array.isArray(resCategorias.value.data) ? resCategorias.value.data : []);

      const avisos = [];
      if (resVenc.status === 'fulfilled') {
        setDatosVencimiento(Array.isArray(resVenc.value.data) ? resVenc.value.data : []);
      } else {
        setDatosVencimiento([]);
        avisos.push('No se pudieron cargar las alertas de vencimiento (/productos/vencer).');
      }

      if (!esSoloLectura && resProv) {
        if (resProv.status === 'fulfilled') {
          setProveedores(Array.isArray(resProv.value.data) ? resProv.value.data : []);
        } else {
          setProveedores([]);
          avisos.push('No se pudo cargar la lista de proveedores activos (/proveedores).');
        }
      }

      setAdvertenciasCarga(avisos);
      return true;
    } catch (err) {
      if (!silencioso) setError(err.response?.data?.mensaje || 'Error al cargar datos');
      return false;
    } finally {
      if (!silencioso) setLoading(false);
    }
  };

  const primeraCargaRef = useRef(true);
  useEffect(() => {
    cargarDatos(!primeraCargaRef.current);
    primeraCargaRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stockVersion]);

  const abrirCrear = () => {
    if (esSoloLectura) return;
    setProductoEditando(null);
    setModalAbierto(true);
  };
  const abrirEditar = (p) => {
    if (esSoloLectura) return;
    setProductoEditando(p);
    setModalAbierto(true);
  };

  const handleGuardar = async () => {
    setModalAbierto(false);
    setProductoEditando(null);
    const recargado = await cargarDatos(true);
    if (!recargado) {
      mostrarError('Guardado correctamente, pero no se pudo actualizar la lista');
    }
  };

  const esActivo = (p) => p.activo === true || p.activo == null;

  const toggleEstado = async () => {
    if (!confirmarEstado || esSoloLectura) return;
    const p = confirmarEstado;
    const activo = esActivo(p);
    const accion = activo ? 'desactivar' : 'reactivar';
    const participio = activo ? 'desactivado' : 'reactivado';
    setConfirmarEstado(null);

    try {
      await api.patch(`/productos/${p.id}/${accion}`);
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || `Error al ${accion} producto`);
      return;
    }

    const recargado = await cargarDatos(true);
    if (recargado) {
      mostrarExito(`Producto ${participio} correctamente`);
    } else {
      mostrarError(`Producto ${participio} correctamente, pero no se pudo actualizar la lista`);
    }
  };

  // DEC-INV-01 + DEC-PRO-20: evaluar agotados y stock bajo sobre stock_vigente
  // (vendible) frente a stock_minimo ?? 5 — nunca sobre stock físico vencido.
  const umbralStockBajo = (p) => p.stock_minimo ?? 5;
  const esAgotado = (p) => esActivo(p) && obtenerStockVendible(p) === 0;
  const esStockBajo = (p) => {
    const vendible = obtenerStockVendible(p);
    return esActivo(p) && vendible > 0 && vendible <= umbralStockBajo(p);
  };

  const conteoAlertas = useMemo(() => {
    const hoy = hoyPeruISO();
    const limite = sumarDiasISO(hoy, 30);

    const idsVencEntrada = new Set(datosVencimiento.filter((d) => d.stock_vencido > 0).map((d) => d.id));
    const idsPorVencerEntrada = new Set(datosVencimiento.filter((d) => d.stock_por_vencer > 0).map((d) => d.id));

    const idsVencProducto = new Set();
    const idsPorVencerProducto = new Set();
    for (const p of productos) {
      if (obtenerStockVencido(p) > 0) {
        idsVencProducto.add(p.id);
      }
      if (!p.proxima_fecha_vencimiento) continue;
      const fv = p.proxima_fecha_vencimiento;
      if (fv <= hoy) idsVencProducto.add(p.id);
      else if (fv <= limite) idsPorVencerProducto.add(p.id);
    }

    const agotado = productos.filter(esAgotado).length;
    const stockBajo = productos.filter(esStockBajo).length;
    const idsVencidos = new Set([...idsVencEntrada, ...idsVencProducto]);
    const idsPorVencer = new Set([...idsPorVencerEntrada, ...idsPorVencerProducto]);
    return { agotado, stockBajo, idsVencidos, idsPorVencer };
  }, [productos, datosVencimiento]);

  const hoyActual = hoyPeruISO();
  const limiteActual = sumarDiasISO(hoyActual, 30);

  const filtrados = productos.filter((p) => {
    const fvProd = p.proxima_fecha_vencimiento || null;

    const coincideTexto =
      p.nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
      p.marca?.toLowerCase().includes(busqueda.toLowerCase());
    const prodCategoriaId = p.categoria?.id ?? p.categoria_id;
    const coincideCategoria =
      filtroCategoria === 'Todas' || String(prodCategoriaId) === String(filtroCategoria);
    const coincideEstado =
      filtroEstado === 'Todos' ||
      (filtroEstado === 'Activo' && esActivo(p)) ||
      (filtroEstado === 'Inactivo' && !esActivo(p));
    const coincideAlerta =
      filtroAlerta === 'Todos' ||
      (filtroAlerta === 'Crítico' && (esAgotado(p) || esStockBajo(p))) ||
      (filtroAlerta === 'Agotado' && esAgotado(p)) ||
      (filtroAlerta === 'Stock bajo' && esStockBajo(p)) ||
      (filtroAlerta === 'Vencido' && (conteoAlertas.idsVencidos.has(p.id) || (fvProd && fvProd <= hoyActual))) ||
      (filtroAlerta === 'Por vencer' && (conteoAlertas.idsPorVencer.has(p.id) || (fvProd && fvProd > hoyActual && fvProd <= limiteActual)));
    return coincideTexto && coincideCategoria && coincideEstado && coincideAlerta;
  });

  useEffect(() => { setPaginaActual(1); }, [busqueda, filtroCategoria, filtroEstado, filtroAlerta]);

  const totalPaginas = Math.ceil(filtrados.length / ITEMS_POR_PAGINA);
  const productosPagina = filtrados.slice(
    (paginaActual - 1) * ITEMS_POR_PAGINA,
    paginaActual * ITEMS_POR_PAGINA
  );

  const stockColor = (p) => {
    const vendible = obtenerStockVendible(p);
    if (vendible === 0) return 'bg-red-50';
    if (vendible <= umbralStockBajo(p)) return 'bg-amber-50';
    return '';
  };

  return (
    <div className="space-y-6">
      <Toast mensaje={toast.mensaje} tipo={toast.tipo} visible={toast.visible} onCerrar={cerrar} />
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Productos' }]} />

      {advertenciasCarga.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-0.5">
              <p className="font-medium">Carga parcial de datos secundarios</p>
              {advertenciasCarga.map((aviso, idx) => (
                <p key={idx} className="text-xs text-amber-700">{aviso}</p>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => cargarDatos(false)}
            className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100"
          >
            Reintentar
          </button>
        </div>
      )}

      {(conteoAlertas.agotado > 0 || conteoAlertas.stockBajo > 0 || conteoAlertas.idsVencidos.size > 0 || conteoAlertas.idsPorVencer.size > 0) && (
        <div className="flex flex-wrap gap-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          {conteoAlertas.agotado > 0 && (
            <button
              onClick={() => setFiltroAlerta(filtroAlerta === 'Agotado' ? 'Todos' : 'Agotado')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filtroAlerta === 'Agotado'
                  ? 'bg-red-200 text-red-900'
                  : 'bg-red-100 text-red-700 hover:bg-red-200'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {conteoAlertas.agotado} producto{conteoAlertas.agotado !== 1 ? 's' : ''} agotado{conteoAlertas.agotado !== 1 ? 's' : ''}
            </button>
          )}
          {conteoAlertas.stockBajo > 0 && (
            <button
              onClick={() => setFiltroAlerta(filtroAlerta === 'Stock bajo' ? 'Todos' : 'Stock bajo')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filtroAlerta === 'Stock bajo'
                  ? 'bg-amber-200 text-amber-900'
                  : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {conteoAlertas.stockBajo} producto{conteoAlertas.stockBajo !== 1 ? 's' : ''} con stock bajo
            </button>
          )}
          {conteoAlertas.idsVencidos.size > 0 && (
            <button
              onClick={() => setFiltroAlerta(filtroAlerta === 'Vencido' ? 'Todos' : 'Vencido')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filtroAlerta === 'Vencido'
                  ? 'bg-red-200 text-red-900'
                  : 'bg-red-100 text-red-700 hover:bg-red-200'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {conteoAlertas.idsVencidos.size} producto{conteoAlertas.idsVencidos.size !== 1 ? 's' : ''} vencido{conteoAlertas.idsVencidos.size !== 1 ? 's' : ''}
            </button>
          )}
          {conteoAlertas.idsPorVencer.size > 0 && (
            <button
              onClick={() => setFiltroAlerta(filtroAlerta === 'Por vencer' ? 'Todos' : 'Por vencer')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filtroAlerta === 'Por vencer'
                  ? 'bg-yellow-200 text-yellow-900'
                  : 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              {conteoAlertas.idsPorVencer.size} producto{conteoAlertas.idsPorVencer.size !== 1 ? 's' : ''} por vencer
            </button>
          )}
        </div>
      )}

      {esSoloLectura && (
        <div
          role="status"
          className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
        >
          Modo solo lectura (<span className="font-semibold">Gerente</span>): puedes consultar el catálogo, filtrar alertas de stock y revisar lotes sin modificar productos.
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Productos</h1>
        {!esSoloLectura && (
          <button
            onClick={abrirCrear}
            className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600"
          >
            <Plus className="h-4 w-4" />
            Nuevo Producto
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o marca..."
            className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>

        <select
          value={filtroCategoria}
          onChange={(e) => setFiltroCategoria(e.target.value)}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="Todas">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}</option>
          ))}
        </select>

        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="Todos">Todos los estados</option>
          <option value="Activo">Activo</option>
          <option value="Inactivo">Inactivo</option>
        </select>

        <select
          value={filtroAlerta}
          onChange={(e) => setFiltroAlerta(e.target.value)}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="Todos">Sin filtro</option>
          <option value="Crítico">Crítico (agotado + bajo)</option>
          <option value="Agotado">Agotado (sin stock)</option>
          <option value="Stock bajo">Stock bajo</option>
          <option value="Vencido">Vencido</option>
          <option value="Por vencer">Por vencer</option>
        </select>
      </div>

      {loading ? (
        <Spinner texto="Cargando productos..." />
      ) : error ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => cargarDatos(false)}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-gray-400">
          {productos.length === 0
            ? 'No hay productos registrados'
            : 'No se encontraron productos con los filtros actuales'}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-gray-100 shadow-sm">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#6366f1] text-white">
                  <th className="px-4 py-3 font-medium">Nombre</th>
                  <th className="px-4 py-3 font-medium">Marca</th>
                  <th className="px-4 py-3 font-medium">Categoría</th>
                  <th className="px-4 py-3 font-medium">Precio</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                  <th className="px-4 py-3 font-medium">Stock Mín.</th>
                  <th className="px-4 py-3 font-medium">Vencimiento</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {productosPagina.map((p, i) => {
                  const vendible = obtenerStockVendible(p);
                  const vencido = obtenerStockVencido(p);
                  const bgFila = stockColor(p) || (i % 2 === 0 ? 'bg-white' : 'bg-gray-50/40');
                  return (
                  <tr key={p.id} className={bgFila}>
                    <td className="px-4 py-3 text-gray-800">{p.nombre}</td>
                    <td className="px-4 py-3 text-gray-500">{p.marca}</td>
                    <td className="px-4 py-3 text-gray-500">
                      {p.categoria?.nombre || categorias.find((c) => String(c.id) === String(p.categoria?.id))?.nombre || '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-800">{formatSoles(p.precio)}</td>
                    <td className="px-4 py-3 text-gray-600">
                      <div className="flex flex-col gap-0.5">
                        <span className={vendible === 0 ? 'font-semibold text-red-600' : 'text-gray-700'}>
                          {vencido > 0 ? `${vendible} vendible` : formatStock(vendible)}
                        </span>
                        {vencido > 0 && (
                          <span className="inline-flex w-fit items-center rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
                            {p.stock} físico ({vencido} venc.)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{p.stock_minimo != null ? p.stock_minimo : '—'}</td>
                    <td className="px-4 py-3 text-gray-600">{p.proxima_fecha_vencimiento ? formatFecha(p.proxima_fecha_vencimiento) : '-'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          esActivo(p)
                            ? 'bg-green-100 text-green-700'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {esActivo(p) ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {!esSoloLectura && (
                          <button
                            onClick={() => abrirEditar(p)}
                            className="rounded-lg p-1.5 text-[#6366f1] transition-colors hover:bg-indigo-50"
                            title="Editar"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => setModalLotes(p)}
                          className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100"
                          title="Ver lotes"
                        >
                          <Layers className="h-4 w-4" />
                        </button>
                        {!esSoloLectura && (
                          <button
                            onClick={() => setConfirmarEstado(p)}
                            className={`rounded-lg p-1.5 transition-colors ${
                              esActivo(p)
                                ? 'text-red-500 hover:bg-red-50'
                                : 'text-green-500 hover:bg-green-50'
                            }`}
                            title={esActivo(p) ? 'Desactivar' : 'Reactivar'}
                          >
                            {esActivo(p) ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        )}
                        {!esSoloLectura && puedeDarBaja && esActivo(p) && (p.stock || 0) > 0 && (
                          <button
                            onClick={() => setModalBaja(p)}
                            className="rounded-lg p-1.5 text-red-500 transition-colors hover:bg-red-50"
                            title="Dar de baja"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        {!esSoloLectura && esActivo(p) && vendible <= umbralStockBajo(p) && (
                          <button
                            onClick={() => setModalSolicitud(p)}
                            className="rounded-lg p-1.5 text-amber-600 transition-colors hover:bg-amber-50"
                            title="Solicitar reposición"
                          >
                            <Package className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-6 text-xs text-gray-500">
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm bg-red-100 border border-red-200" />
                Sin stock vendible
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm bg-amber-100 border border-amber-200" />
                Stock bajo (&le; mín. / 5)
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-block h-3 w-3 rounded-sm bg-white border border-gray-300" />
                Stock normal
              </div>
            </div>

            {totalPaginas > 1 && (
              <div className="flex items-center gap-2 text-sm">
                <button
                  onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                  disabled={paginaActual === 1}
                  className="rounded-lg border border-gray-200 px-3 py-1 text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anterior
                </button>
                <span className="px-2 text-gray-500">
                  Pág. {paginaActual} de {totalPaginas}
                </span>
                <button
                  onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                  disabled={paginaActual === totalPaginas}
                  className="rounded-lg border border-gray-200 px-3 py-1 text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {!esSoloLectura && (
        <ModalProducto
          abierto={modalAbierto}
          onCerrar={() => { setModalAbierto(false); setProductoEditando(null); }}
          onGuardar={handleGuardar}
          productoEditando={productoEditando}
          categorias={categorias}
          productos={productos}
          onProductoExistente={abrirEditar}
        />
      )}

      {!esSoloLectura && (
        <ModalBaja
          abierto={!!modalBaja}
          onCerrar={() => setModalBaja(null)}
          producto={modalBaja}
          onRegistrada={() => {
            setModalBaja(null);
            mostrarExito('Baja registrada correctamente');
            cargarDatos();
            notificarCambioStock();
          }}
        />
      )}

      <ModalLotes
        abierto={!!modalLotes}
        onCerrar={() => setModalLotes(null)}
        producto={modalLotes}
      />

      {!esSoloLectura && (
        <ModalSolicitud
          abierto={!!modalSolicitud}
          onCerrar={() => setModalSolicitud(null)}
          producto={modalSolicitud}
          proveedores={proveedores}
          onCreada={() => {
            setModalSolicitud(null);
            mostrarExito('Solicitud de reposición creada');
            cargarDatos();
          }}
        />
      )}

      {!esSoloLectura && (
        <ConfirmDialog
          abierto={!!confirmarEstado}
          titulo={confirmarEstado ? `${esActivo(confirmarEstado) ? 'Desactivar' : 'Reactivar'} producto` : ''}
          mensaje={confirmarEstado ? `¿${esActivo(confirmarEstado) ? 'Desactivar' : 'Reactivar'} producto "${confirmarEstado.nombre}"?` : ''}
          onConfirmar={toggleEstado}
          onCancelar={() => setConfirmarEstado(null)}
          colorConfirmar={confirmarEstado && esActivo(confirmarEstado) ? '#ef4444' : '#10b981'}
        />
      )}
    </div>
  );
}
