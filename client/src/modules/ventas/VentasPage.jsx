import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, X, Trash2, Minus, Plus, Banknote, RefreshCw,
  CheckCircle, Loader2, ShoppingCart, ChevronLeft, ChevronRight,
  ScanLine, ChevronDown, ChevronUp, FileText, QrCode, AlertTriangle, Clock,
  CreditCard, ExternalLink, ShieldCheck,
} from 'lucide-react';
import ConsultaVerifik from './ConsultaVerifik';
import { useAuth } from '../../context/AuthContext';
import { useStockSync } from '../../context/StockSyncContext';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import api from '../../utils/axios';
import { generarComprobantePDF, construirNumeroComprobante } from '../../utils/comprobante';
import { calcularMontosCaja } from '../../utils/caja';
import { aCentavos, desdeCentavos, sanitizarMonto, handlePasteMonto } from '../../utils/format';

const ITEMS_PER_PAGE = 25;
const MONTO_RECIBIDO_MAX_CENTAVOS = 99999999; // S/ 999,999.99
const UMBRAL_ART_8_3_10_CENTAVOS = 70000; // S/ 700.00 exactos
const REGEX_DNI = /^\d{8}$/;
const REGEX_CE_PASAPORTE = /^[A-Za-z0-9-]{6,15}$/;

function parsearMontoRecibidoCentavos(valor) {
  if (!valor || typeof valor !== 'string') return 0;
  const centavos = aCentavos(valor);
  if (!Number.isFinite(centavos) || centavos < 0) return 0;
  return Math.min(centavos, MONTO_RECIBIDO_MAX_CENTAVOS);
}

const referenciaPagoValida = (valor) => /^[A-Z0-9][A-Z0-9-]{0,31}$/i.test(valor.trim());

function generarIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ven-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function ModalComprobante({ venta, empresa, pdfError, onCerrar, onDescargarPDF }) {
  const esFactura = venta?.tipo_comprobante === 'Factura';
  const numero = construirNumeroComprobante(venta, empresa);
  const docBoleta = venta?.cliente_doc || venta?.cliente_dni || '';
  const tipoDocBoleta = venta?.cliente_tipo_doc || (docBoleta ? 'DNI' : '');
  const nombreAdquirente = [venta?.cliente_nombres, venta?.cliente_apellidos].filter(Boolean).join(' ').trim();
  const emisorNombre = venta?.emisor_nombre_snapshot || empresa?.nombre || '';
  const emisorRuc = venta?.emisor_ruc_snapshot || empresa?.ruc || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <button
          onClick={onCerrar}
          className="absolute right-3 top-3 rounded-full p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
          title="Cerrar"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="mb-4 text-center">
          <CheckCircle className="mx-auto h-12 w-12 text-green-500" />
          <h2 className="mt-3 text-lg font-bold text-gray-800">¡Venta realizada!</h2>
          <p className="mt-1 text-sm text-gray-500">
            {esFactura ? 'Factura Interna' : 'Boleta Interna'} {numero}
          </p>
          {emisorNombre && (
            <p className="mt-1 text-xs text-gray-500">
              {emisorNombre}{emisorRuc ? ` · RUC ${emisorRuc}` : ''}
            </p>
          )}
        </div>

        <div className="space-y-2">
          {(venta?.detalles || venta?.items || []).map((item, i) => (
            <div key={item.id ?? i} className="flex items-center justify-between text-sm">
              <span className="text-gray-600">
                {item.producto_nombre_snapshot || item.producto?.nombre || item.nombre} x{item.cantidad}
              </span>
              <span className="text-gray-800 font-medium">
                S/ {Number(item.subtotal || 0).toFixed(2)}
              </span>
            </div>
          ))}
        </div>

        <hr className="my-3 border-gray-100" />

        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600">Total</span>
          <span className="text-lg font-bold text-gray-800">
            S/ {Number(venta?.monto_total || venta?.total || 0).toFixed(2)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            esFactura
              ? 'bg-amber-100 text-amber-700'
              : 'bg-indigo-100 text-indigo-700'
          }`}>
            {esFactura ? 'Factura Interna' : docBoleta ? `Boleta con ${tipoDocBoleta}` : 'Boleta Simple'}
          </span>
          {docBoleta && !esFactura && (
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
              {tipoDocBoleta}: {docBoleta}
            </span>
          )}
          {venta.cliente_ruc && (
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
              RUC: {venta.cliente_ruc}
            </span>
          )}
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            venta.metodo_pago === 'Flow'
              ? 'bg-sky-100 text-sky-700'
              : venta.metodo_pago === 'Yape'
                ? 'bg-purple-100 text-purple-700'
                : 'bg-green-100 text-green-700'
          }`}>
            {venta.metodo_pago === 'Flow'
              ? (venta.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow Perú')
              : venta.metodo_pago === 'Yape' ? 'Yape/Plin' : venta.metodo_pago}
          </span>
        </div>

        {(nombreAdquirente || venta.cliente_razon_social || venta.cliente_direccion) && (
          <div className="mt-2 text-xs text-gray-500 text-center">
            {nombreAdquirente && !esFactura && <p>{nombreAdquirente}</p>}
            {venta.cliente_razon_social && <p>{venta.cliente_razon_social}</p>}
            {venta.cliente_direccion && <p>{venta.cliente_direccion}</p>}
          </div>
        )}

        {venta?.monto_recibido > 0 && (
          <p className="mt-2 text-sm text-gray-500 text-center">
            Monto recibido: S/ {Number(venta?.monto_recibido).toFixed(2)}
            {' '}— Vuelto: S/ {Number(venta?.vuelto || 0).toFixed(2)}
          </p>
        )}

        {venta?.metodo_pago === 'Flow' && (
          <p className="mt-2 rounded-lg bg-sky-50 px-3 py-1.5 text-center text-xs font-medium text-sky-800">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5" />
            Pago verificado por {venta.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow Perú'} — S/ {Number(venta?.monto_total || 0).toFixed(2)}
            {venta?.flow_order && ` · Orden #${venta.flow_order}`}
            {venta?.flow_medio_pago && ` (${venta.flow_medio_pago})`}
          </p>
        )}

        {venta?.metodo_pago === 'Yape' && (
          venta.yape_verificado ? (
            <p className="mt-2 text-center text-xs text-emerald-600">
              <CheckCircle className="mr-1 inline h-3 w-3" />
              Yape/Plin conciliado — S/ {Number(venta?.monto_total || 0).toFixed(2)}
              {venta?.referencia_pago && ` — Referencia: ${venta.referencia_pago}`}
            </p>
          ) : (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-center text-xs text-amber-800">
              <Clock className="mr-1 inline h-3 w-3" />
              Referencia Yape/Plin declarada — pendiente de conciliación
              {venta?.referencia_pago && ` (Ref. ${venta.referencia_pago})`}
            </p>
          )
        )}

        {pdfError && (
          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-600">
            {pdfError}
          </p>
        )}

        <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-center text-[11px] font-medium text-gray-600">
          Comprobante interno de venta — Sin validez tributaria SUNAT
        </p>

        <button
          onClick={onDescargarPDF}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600"
        >
          <FileText className="h-4 w-4" />
          {esFactura ? 'Descargar Factura Interna PDF' : 'Descargar Boleta Interna PDF'}
        </button>

        <button
          onClick={onCerrar}
          className="mt-2 w-full rounded-lg bg-[#6366f1] py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-600"
        >
          Nueva Venta
        </button>
      </div>
    </div>
  );
}

// Vista limpia de consulta exclusiva para Gerente (DEC-USU-01):
// sin carrito vacío, sin escáner ni panel de cobro.
function VistaConsultaGerente({
  productos,
  cargandoProductos,
  errorProductos,
  onReintentarProductos,
  busqueda,
  setBusqueda,
  categoriaFiltro,
  setCategoriaFiltro,
  categorias,
  productosFiltrados,
  productosPagina,
  paginaSegura,
  totalPaginas,
  setPaginaActual,
  stockVendible,
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Consulta de Productos para Venta</h1>
          <p className="text-xs text-gray-500">
            Vista de solo lectura para Gerencia (precios vigentes y disponibilidad real por lotes).
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
          Solo lectura · Gerente
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPaginaActual(1); }}
            placeholder="Buscar producto por nombre, marca o código..."
            className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <select
          value={categoriaFiltro}
          onChange={(e) => { setCategoriaFiltro(e.target.value); setPaginaActual(1); }}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="">Todas las categorías</option>
          {categorias.map((cat) => (
            <option key={cat.id} value={cat.id}>{cat.nombre}</option>
          ))}
        </select>
        <span className="ml-auto text-sm text-gray-500">
          {productosFiltrados.length} producto{productosFiltrados.length !== 1 ? 's' : ''}
        </span>
      </div>

      {cargandoProductos ? (
        <div className="flex items-center justify-center rounded-2xl border border-gray-100 bg-white py-16">
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
        </div>
      ) : errorProductos ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          <span>{errorProductos}</span>
          <button
            type="button"
            onClick={onReintentarProductos}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : productos.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-white py-14 text-center text-sm text-gray-400">
          No hay productos activos registrados en el catálogo.
        </div>
      ) : productosPagina.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-white py-14 text-center text-sm text-gray-400">
          No se encontraron productos con los filtros aplicados.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-xs font-semibold uppercase text-gray-500">
                  <th className="px-4 py-3">Producto</th>
                  <th className="px-4 py-3">Categoría</th>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3 text-right">Precio</th>
                  <th className="px-4 py-3 text-right">Stock vendible</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {productosPagina.map((p) => {
                  const disponible = stockVendible(p);
                  const vencidoTotal = p.stock > 0 && disponible === 0;
                  const vencidoParcial = disponible > 0 && disponible < p.stock;
                  return (
                    <tr key={p.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-gray-800">{p.nombre}</p>
                        {p.marca && <p className="text-xs text-gray-400">{p.marca}</p>}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{p.categoria?.nombre || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-500">{p.codigo_barras || '—'}</td>
                      <td className="px-4 py-3 text-right font-semibold text-indigo-600">
                        S/ {Number(p.precio).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {vencidoTotal ? (
                          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                            Vencido (0 vig.)
                          </span>
                        ) : disponible === 0 ? (
                          <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-500">
                            Sin stock
                          </span>
                        ) : vencidoParcial ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                            {disponible} vig. / {p.stock} total
                          </span>
                        ) : (
                          <span className="font-medium text-gray-700">{disponible} ud.</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPaginas > 1 && (
            <div className="flex items-center justify-center gap-2 border-t border-gray-100 px-4 py-3">
              <button
                type="button"
                onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                disabled={paginaSegura <= 1}
                className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
              <span className="px-2 text-sm text-gray-600">{paginaSegura} / {totalPaginas}</span>
              <button
                type="button"
                onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                disabled={paginaSegura >= totalPaginas}
                className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function VentasPage() {
  const { usuario } = useAuth();
  const { stockVersion, notificarCambioStock } = useStockSync();

  // Adaptador compatible tanto con la nueva forma de useConfiguracion()
  // ({ config, cargando, error, recargar }) como con la anterior ({ empresa, igv, cargando }).
  const cfgHook = useConfiguracion();
  const usaNuevoHookCfg = Boolean(cfgHook && Object.prototype.hasOwnProperty.call(cfgHook, 'config'));
  const configCargando = Boolean(cfgHook?.cargando);
  const configError = cfgHook?.error || '';
  const recargarConfig = cfgHook?.recargar || null;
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
  const igv = configData?.igv != null
    ? Number(configData.igv) / 100
    : (cfgHook?.igv ?? 0.18);
  const emiteFactura = configData ? configData.emite_factura !== false : true;
  const configBloqueada = usaNuevoHookCfg && !configCargando && (Boolean(configError) || !configData);

  const esSoloLectura = usuario?.rol === 'Gerente';
  const [productos, setProductos] = useState([]);
  const [cargandoProductos, setCargandoProductos] = useState(true);
  const [errorProductos, setErrorProductos] = useState('');
  const [carrito, setCarrito] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [metodoPago, setMetodoPago] = useState('Efectivo');
  const [montoRecibido, setMontoRecibido] = useState('');
  const [yapeConfirmado, setYapeConfirmado] = useState(false);
  const [avisoYapeInvalidado, setAvisoYapeInvalidado] = useState(false);

  // Abono recibido por QR del comercio, registrado para conciliación.
  const [referenciaAbono, setReferenciaAbono] = useState('');

  // Flow se muestra como medio nuevo solo en los ensayos explícitos de cobros históricos.
  const [flowConfig, setFlowConfig] = useState({ habilitado: false, proveedor_pago: 'MercadoPago', moneda: 'PEN', ambiente: 'sandbox' });
  const esMercadoPago = flowConfig.proveedor_pago === 'MercadoPago' || flowConfig.cobros_historicos !== true;
  const nombrePasarela = esMercadoPago ? 'Mercado Pago' : 'Flow Perú';
  const [flowEmailPagador, setFlowEmailPagador] = useState('');
  const [flowOrden, setFlowOrden] = useState(null);
  const cobroMercadoPagoAbierto = flowOrden?.proveedor_pago === 'MercadoPago';
  const mostrarPasarela = !flowConfig.cobros_historicos || flowConfig.habilitado || Boolean(flowOrden);
  const [qrGenerado, setQrGenerado] = useState(null);
  const flowQrDataUrl = qrGenerado && qrGenerado.enlace === flowOrden?.checkout_url ? qrGenerado.imagen : '';
  const [verificandoFlow, setVerificandoFlow] = useState(false);
  const [flowMensajeEstado, setFlowMensajeEstado] = useState('');
  const [permiteEspera, setPermiteEspera] = useState(false);
  const [avisoEspera, setAvisoEspera] = useState('');
  const cambioKey = 'pos_cambio_mp_' + usuario?.id;
  const [ordenCancelada, setOrdenCancelada] = useState(() => localStorage.getItem(cambioKey));
  const [avisoFlowInvalidado, setAvisoFlowInvalidado] = useState(false);
  const verificandoFlowRef = useRef(false);
  const tokenCancelacionPendienteRef = useRef(null);

  // Tipo de comprobante ('Boleta' | 'Factura') y datos Art. 8.3.10 SUNAT (DEC-VEN-02)
  const [tipoComprobante, setTipoComprobante] = useState('Boleta');
  const [identificacionSolicitada, setIdentificacionSolicitada] = useState(false);
  const [clienteTipoDoc, setClienteTipoDoc] = useState('DNI');
  const [clienteDoc, setClienteDoc] = useState('');
  const [clienteApellidos, setClienteApellidos] = useState('');
  const [clienteNombres, setClienteNombres] = useState('');
  const [pruebaConsulta, setPruebaConsulta] = useState('');
  const [pruebaIdentidad, setPruebaIdentidad] = useState('');
  const [confirmandoIdentidad, setConfirmandoIdentidad] = useState(false);
  const confirmacionAbortRef = useRef(null);
  const [clienteRuc, setClienteRuc] = useState('');
  const [clienteRazonSocial, setClienteRazonSocial] = useState('');
  const [clienteDireccion, setClienteDireccion] = useState('');

  const [loading, setLoading] = useState(false);
  const carritoBloqueado = cobroMercadoPagoAbierto || loading;
  const [error, setError] = useState('');
  const [modalComprobante, setModalComprobante] = useState(false);
  const [ventaExitosa, setVentaExitosa] = useState(null);
  const [pdfError, setPdfError] = useState('');
  const [codigoBarras, setCodigoBarras] = useState('');
  const [buscandoCodigo, setBuscandoCodigo] = useState(false);
  const [mostrarLista, setMostrarLista] = useState(false);
  const [barcodeFocused, setBarcodeFocused] = useState(false);
  const inputCodigoRef = useRef(null);
  const buscarRef = useRef(null);
  const enviandoVentaRef = useRef(false);
  const idempotencyKeyRef = useRef(null);
  const dniReqSeqRef = useRef(0);
  const dniAbortRef = useRef(null);
  const rucReqSeqRef = useRef(0);
  const rucAbortRef = useRef(null);

  const [buscandoDni, setBuscandoDni] = useState(false);
  const [buscandoRuc, setBuscandoRuc] = useState(false);
  const [rucValidado, setRucValidado] = useState(false);
  const [rucInfo, setRucInfo] = useState(null);
  const [clienteNombreNoCoincide, setClienteNombreNoCoincide] = useState(false);

  // Máquina de 4 estados para el turno activo (DEC-CAJ-02):
  // 'cargando' | 'error_consulta' | 'sin_turno' | 'abierto'
  const [estadoTurno, setEstadoTurno] = useState(esSoloLectura ? 'abierto' : 'cargando');
  const [turnoActivo, setTurnoActivo] = useState(null);
  const [errorTurno, setErrorTurno] = useState('');

  const cargarProductos = useCallback(() => {
    setCargandoProductos(true);
    setErrorProductos('');
    api.get('/productos/activos').then(({ data }) => {
      setProductos(Array.isArray(data) ? data : []);
    }).catch((err) => {
      const msg = err.response?.data?.mensaje || 'Error al cargar productos';
      setErrorProductos(msg);
      if (!esSoloLectura) setError(msg);
    }).finally(() => {
      setCargandoProductos(false);
    });
  }, [esSoloLectura]);

  const cargarTurno = useCallback(() => {
    if (esSoloLectura) return;
    setEstadoTurno('cargando');
    setErrorTurno('');
    api.get('/caja/activo').then(({ data }) => {
      if (data && data.estado === 'Abierto') {
        setTurnoActivo(data);
        setEstadoTurno('abierto');
      } else {
        setTurnoActivo(null);
        setEstadoTurno('sin_turno');
      }
    }).catch((err) => {
      // DEC-CAJ-02: preservar carrito, NO asumir "sin turno", mostrar error + Reintentar.
      setTurnoActivo(null);
      setErrorTurno(
        err.response?.data?.mensaje ||
          'No se pudo verificar si tienes un turno de caja abierto. Tu carrito se mantiene intacto.'
      );
      setEstadoTurno('error_consulta');
    });
  }, [esSoloLectura]);

  useEffect(() => { cargarProductos(); }, [stockVersion, cargarProductos]);
  useEffect(() => { cargarTurno(); }, [cargarTurno]);

  useEffect(() => {
    if (esSoloLectura) return;
    api.get('/pagos/flow/config')
      .then(({ data }) => {
        if (data && typeof data === 'object') {
          const cobrosHistoricos = data.cobros_historicos === true;
          const reconocePasarela = data.proveedor_pago === 'MercadoPago' || cobrosHistoricos;
          setFlowConfig({ ...data, cobros_historicos: cobrosHistoricos, habilitado: reconocePasarela && data.habilitado === true });
        }
        if (data?.orden_abierta) {
          setMetodoPago('Flow');
          setFlowOrden(data.orden_abierta);
          setTipoComprobante(data.orden_abierta.tipo_comprobante === 'Factura' ? 'Factura' : 'Boleta');
        }
      })
      .catch(() => {
        // Mantiene fallback silencioso; el backend validará al crear la orden
      });
  }, [esSoloLectura]);

  // Si la configuración deshabilita Factura, regresar a Boleta automáticamente.
  useEffect(() => {
    if (!cobroMercadoPagoAbierto && !emiteFactura && tipoComprobante === 'Factura') {
      setTipoComprobante('Boleta');
    }
  }, [cobroMercadoPagoAbierto, emiteFactura, tipoComprobante]);

  // DEC-VEN-01: invalidar automáticamente la confirmación Yape o la orden Flow
  // pendiente si cambian los ítems o cantidades del carrito.
  const firmaCarrito = useMemo(
    () => carrito.map((i) => `${i.id}:${i.cantidad}`).join('|'),
    [carrito]
  );
  const firmaAnteriorRef = useRef(firmaCarrito);
  useEffect(() => {
    if (firmaAnteriorRef.current !== firmaCarrito) {
      firmaAnteriorRef.current = firmaCarrito;
      if (yapeConfirmado) {
        setYapeConfirmado(false);
        setAvisoYapeInvalidado(true);
      } else if (carrito.length === 0) {
        setAvisoYapeInvalidado(false);
      }
      if (flowOrden && flowOrden.proveedor_pago !== 'MercadoPago') {
        setFlowOrden(null);
        setQrGenerado(null);
        setFlowMensajeEstado('');
        setAvisoFlowInvalidado(carrito.length > 0);
      }
    }
  }, [firmaCarrito, yapeConfirmado, flowOrden, carrito.length]);

  // Reinicia la clave de idempotencia ante cualquier cambio de intención de cobro.
  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [
    carrito,
    metodoPago,
    montoRecibido,
    tipoComprobante,
    identificacionSolicitada,
    clienteTipoDoc,
    clienteDoc,
    clienteApellidos,
    clienteNombres,
    clienteRuc,
    referenciaAbono,
  ]);

  useEffect(() => () => {
    dniAbortRef.current?.abort();
    rucAbortRef.current?.abort();
    confirmacionAbortRef.current?.abort();
  }, []);

  const invalidarIdentidad = useCallback(() => {
    confirmacionAbortRef.current?.abort();
    confirmacionAbortRef.current = null;
    setConfirmandoIdentidad(false);
    setPruebaConsulta('');
    setPruebaIdentidad('');
  }, []);

  const cancelarConsultaDni = useCallback(() => {
    dniReqSeqRef.current += 1;
    dniAbortRef.current?.abort();
    dniAbortRef.current = null;
    setBuscandoDni(false);
  }, []);

  const cancelarConsultaRuc = () => {
    rucReqSeqRef.current += 1;
    rucAbortRef.current?.abort();
    rucAbortRef.current = null;
    setBuscandoRuc(false);
  };

  useEffect(() => { buscarRef.current = buscarPorCodigo; });

  useEffect(() => {
    if (esSoloLectura) return;
    const handler = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'LABEL') return;
      setTimeout(() => {
        const active = document.activeElement;
        const activeTag = active?.tagName;
        if (!active || (activeTag !== 'INPUT' && activeTag !== 'TEXTAREA' && activeTag !== 'SELECT')) {
          inputCodigoRef.current?.focus();
        }
      }, 120);
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [esSoloLectura]);

  const stockVendible = (p) => p?.stock_vigente ?? p?.stock ?? 0;

  const buscarPorCodigo = async (codigoParam = null) => {
    const codigo = (codigoParam !== null ? codigoParam : codigoBarras).trim();
    if (!codigo) return;
    setBuscandoCodigo(true);
    setError('');
    try {
      const { data } = await api.get(`/productos/codigo/${encodeURIComponent(codigo)}`);
      if (data.activo === false) {
        setError('El producto está desactivado');
      } else {
        const disponible = stockVendible(data);
        if (disponible <= 0) {
          setError(
            data.stock > 0
              ? `"${data.nombre}" no tiene unidades vigentes disponibles (stock vencido).`
              : `"${data.nombre}" no tiene stock disponible.`
          );
          setCodigoBarras('');
        } else {
          const enCarrito = carrito.find((item) => item.id === data.id);
          if (enCarrito && enCarrito.cantidad >= disponible) {
            setError(`No hay más stock vigente disponible para "${data.nombre}" (máximo ${disponible}).`);
            setCodigoBarras('');
          } else {
            agregarAlCarrito(data);
            setCodigoBarras('');
          }
        }
        inputCodigoRef.current?.focus();
      }
    } catch (err) {
      if (err.response?.status === 404) {
        setError('Código de barras no registrado');
      } else {
        setError(err.response?.data?.mensaje || 'Error al buscar producto');
      }
    } finally {
      setBuscandoCodigo(false);
      inputCodigoRef.current?.focus();
    }
  };

  const categorias = useMemo(() => {
    const cats = new Map();
    productos.forEach((p) => {
      if (p.categoria) cats.set(p.categoria.id, p.categoria.nombre);
    });
    return Array.from(cats, ([id, nombre]) => ({ id, nombre }));
  }, [productos]);

  const productosFiltrados = useMemo(() => {
    let filtrados = productos;
    if (busqueda) {
      const q = busqueda.toLowerCase();
      filtrados = filtrados.filter(
        (p) =>
          p.nombre?.toLowerCase().includes(q) ||
          p.marca?.toLowerCase().includes(q) ||
          p.codigo_barras?.toLowerCase().includes(q)
      );
    }
    if (categoriaFiltro) {
      filtrados = filtrados.filter(
        (p) => p.categoria?.id === Number(categoriaFiltro)
      );
    }
    return filtrados;
  }, [productos, busqueda, categoriaFiltro]);

  const totalPaginas = Math.max(1, Math.ceil(productosFiltrados.length / ITEMS_PER_PAGE));
  const paginaSegura = Math.min(paginaActual, totalPaginas);
  const inicio = (paginaSegura - 1) * ITEMS_PER_PAGE;
  const productosPagina = productosFiltrados.slice(inicio, inicio + ITEMS_PER_PAGE);

  // Caché del carrito en localStorage
  const carritoStorageKey = usuario ? `pos_carrito_${usuario.id}` : null;
  const cobroKey = 'pos_cobro_' + usuario?.id;
  const [consultaPendiente, setConsultaPendiente] = useState(() => Boolean(localStorage.getItem(cobroKey)));
  const [consultando, setConsultando] = useState(false);
  const recuperarCobro = async () => {
    const clave = localStorage.getItem(cobroKey);
    if (!clave || consultando) return;
    setConsultando(true);
    try {
      const { data } = await api.get('/ventas', { headers: { 'Idempotency-Key': clave } });
      if (data.venta) {
        resetear();
        setVentaExitosa(data.venta);
        setModalComprobante(true);
        cargarProductos();
        cargarTurno();
      } else {
        setError('Sin venta confirmada. Reintenta la misma compra con los datos originales. Se conservará su referencia.');
      }
      setConsultaPendiente(false);
    } catch {
      setError('No se pudo recuperar el cobro. Consulta otra vez antes de recibir dinero.');
    } finally {
      setConsultando(false);
    }
  };
  const carritoRestaurado = useRef(false);
  const carritoReconciliado = useRef(false);

  useEffect(() => {
    if (!carritoStorageKey || esSoloLectura || carritoRestaurado.current) return;
    carritoRestaurado.current = true;
    try {
      const guardado = JSON.parse(localStorage.getItem(carritoStorageKey) || '[]');
      if (Array.isArray(guardado) && guardado.length > 0) setCarrito(guardado);
    } catch {
      // localStorage corrupto o inaccesible
    }
  }, [carritoStorageKey, esSoloLectura]);

  useEffect(() => {
    if (carritoReconciliado.current || productos.length === 0 || carrito.length === 0) return;
    carritoReconciliado.current = true;
    setCarrito((prev) =>
      prev
        .map((item) => {
          const actual = productos.find((p) => p.id === item.id);
          if (!actual || actual.activo === false) return null;
          const max = stockVendible(actual);
          if (max <= 0) return null;
          const cantidadPrevia = item.cantidad ?? 1;
          return { ...actual, cantidad: Math.min(cantidadPrevia, max) };
        })
        .filter(Boolean)
    );
  }, [productos]);

  useEffect(() => {
    if (!carritoStorageKey || esSoloLectura) return;
    localStorage.setItem(carritoStorageKey, JSON.stringify(carrito));
  }, [carrito, carritoStorageKey, esSoloLectura]);

  const agregarAlCarrito = (producto) => {
    if (carritoBloqueado) return;
    const max = stockVendible(producto);
    if (max <= 0) {
      setError(
        producto.stock > 0
          ? `"${producto.nombre}" no tiene unidades vigentes disponibles (stock vencido).`
          : `"${producto.nombre}" no tiene stock disponible.`
      );
      return;
    }
    setCarrito((prev) => {
      const existente = prev.find((item) => item.id === producto.id);
      if (existente) {
        return prev.map((item) =>
          item.id === producto.id
            ? { ...item, cantidad: Math.min(item.cantidad + 1, max) }
            : item
        );
      }
      return [...prev, { ...producto, cantidad: 1 }];
    });
  };

  const cambiarCantidad = (id, nuevaCantidad) => {
    if (carritoBloqueado) return;
    const prod = productos.find((p) => p.id === id);
    const itemActual = carrito.find((i) => i.id === id);
    const stockActual = prod ? stockVendible(prod) : stockVendible(itemActual);
    if (stockActual <= 0) {
      if (itemActual) {
        setError(`"${itemActual.nombre}" no tiene stock vigente disponible.`);
      }
      return;
    }
    setCarrito((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return { ...item, cantidad: Math.max(1, Math.min(nuevaCantidad, stockActual)) };
      })
    );
  };

  const eliminarDelCarrito = (id) => {
    if (carritoBloqueado) return;
    setCarrito((prev) => prev.filter((item) => item.id !== id));
  };

  const totalCentavos = carrito.reduce(
    (sum, item) => sum + aCentavos(item.precio) * item.cantidad,
    0
  );
  const total = desdeCentavos(totalCentavos);
  const tieneMontoRecibido = montoRecibido.trim() !== '' && montoRecibido !== '.';
  const recibidoCentavos = tieneMontoRecibido ? parsearMontoRecibidoCentavos(montoRecibido) : 0;
  const diffCentavos = tieneMontoRecibido ? recibidoCentavos - totalCentavos : 0;
  const vueltoCentavos = diffCentavos > 0 ? diffCentavos : 0;
  const faltanteCentavos = tieneMontoRecibido && diffCentavos < 0 ? Math.abs(diffCentavos) : 0;

  const efectivoDisponibleTurno = () => {
    if (!turnoActivo?.movimientos) return null;
    return calcularMontosCaja(turnoActivo.movimientos).efectivo;
  };

  const efectivoDisponible = metodoPago === 'Efectivo' ? efectivoDisponibleTurno() : null;
  const efectivoDisponibleCentavos = efectivoDisponible != null ? aCentavos(efectivoDisponible) : null;
  const vueltoInsuficiente =
    metodoPago === 'Efectivo' &&
    vueltoCentavos > 0 &&
    efectivoDisponibleCentavos != null &&
    efectivoDisponibleCentavos < vueltoCentavos;

  // Reglas Art. 8.3.10 R.S. 007-99/SUNAT (DEC-VEN-02)
  const supera700 = tipoComprobante === 'Boleta' && totalCentavos > UMBRAL_ART_8_3_10_CENTAVOS;
  const requiereIdentificacionBoleta =
    tipoComprobante === 'Boleta' && (supera700 || identificacionSolicitada);

  useEffect(() => {
    if (requiereIdentificacionBoleta) return;
    cancelarConsultaDni();
    setClienteTipoDoc('DNI');
    setClienteDoc('');
    setClienteApellidos('');
    setClienteNombres('');
    invalidarIdentidad();
    setClienteNombreNoCoincide(false);
  }, [requiereIdentificacionBoleta, cancelarConsultaDni, invalidarIdentidad]);

  const docBoletaValido = () => {
    const docLimpio = clienteDoc.trim();
    if (clienteTipoDoc === 'DNI') return REGEX_DNI.test(docLimpio);
    return REGEX_CE_PASAPORTE.test(docLimpio);
  };

  const datosClienteValidos = () => {
    if (tipoComprobante === 'Boleta') {
      if (!requiereIdentificacionBoleta) return true;
      return (
        ['DNI', 'CE', 'Pasaporte'].includes(clienteTipoDoc) &&
        docBoletaValido() &&
        Boolean(pruebaIdentidad) &&
        Boolean(clienteApellidos.trim()) &&
        Boolean(clienteNombres.trim())
      );
    }
    if (tipoComprobante === 'Factura') {
      return emiteFactura && /^\d{11}$/.test(clienteRuc) && rucValidado && Boolean(pruebaIdentidad);
    }
    return false;
  };

  const turnoConfirmadoAbierto = !esSoloLectura && estadoTurno === 'abierto';

  const puedeVender =
    turnoConfirmadoAbierto && !consultaPendiente &&
    !configBloqueada &&
    !configCargando &&
    carrito.length > 0 &&
    (metodoPago !== 'Efectivo' || (tieneMontoRecibido && recibidoCentavos >= totalCentavos)) &&
    !vueltoInsuficiente &&
    (metodoPago !== 'Yape' || (yapeConfirmado && referenciaPagoValida(referenciaAbono))) &&
    datosClienteValidos();

  const resetear = () => {
    cancelarConsultaDni();
    cancelarConsultaRuc();
    idempotencyKeyRef.current = null;
    setCarrito([]);
    localStorage.removeItem(cobroKey);
    localStorage.removeItem(cambioKey);
    tokenCancelacionPendienteRef.current = null;
    setOrdenCancelada(null);
    setPermiteEspera(false);
    if (carritoStorageKey) localStorage.removeItem(carritoStorageKey);
    setMontoRecibido('');
    setYapeConfirmado(false);
    setAvisoYapeInvalidado(false);
    setVentaExitosa(null);
    setBusqueda('');
    setCategoriaFiltro('');
    setPaginaActual(1);
    setCodigoBarras('');
    setTipoComprobante('Boleta');
    setIdentificacionSolicitada(false);
    setClienteTipoDoc('DNI');
    setClienteDoc('');
    setClienteApellidos('');
    setClienteNombres('');
    invalidarIdentidad();
    setClienteRuc('');
    setClienteRazonSocial('');
    setClienteDireccion('');
    setRucValidado(false);
    setRucInfo(null);
    setClienteNombreNoCoincide(false);
    setError('');
    setPdfError('');
    setReferenciaAbono('');
    setFlowEmailPagador('');
    setFlowOrden(null);
    setQrGenerado(null);
    setFlowMensajeEstado('');
    setAvisoFlowInvalidado(false);
    inputCodigoRef.current?.focus();
  };

  const buscarDni = async () => {
    if (clienteTipoDoc !== 'DNI' || clienteDoc.length !== 8) return;
    const dniConsultado = clienteDoc;
    dniAbortRef.current?.abort();
    const controller = new AbortController();
    dniAbortRef.current = controller;
    const reqSeq = ++dniReqSeqRef.current;

    setBuscandoDni(true);
    setClienteApellidos('');
    setClienteNombres('');
    invalidarIdentidad();
    setClienteNombreNoCoincide(false);
    setError('');
    try {
      const { data } = await api.get(`/consulta/dni/${dniConsultado}`, { signal: controller.signal });
      if (reqSeq !== dniReqSeqRef.current) return;

      const apellidosReniec = data.apellidos;
      const nombresReniec = data.nombres;
      setClienteApellidos(apellidosReniec);
      setClienteNombres(nombresReniec);
      setPruebaConsulta(data.prueba_identidad);

      const nombreCompletoReniec =
        data.nombre_completo || `${nombresReniec} ${apellidosReniec}`.trim();

      try {
        const { data: cliente } = await api.get(`/clientes/dni/${dniConsultado}`, { signal: controller.signal });
        if (reqSeq !== dniReqSeqRef.current) return;
        setClienteNombreNoCoincide(
          Boolean(
            cliente?.existe &&
              nombreCompletoReniec &&
              cliente.nombre?.trim().toLowerCase() !== nombreCompletoReniec.trim().toLowerCase()
          )
        );
      } catch (errCliente) {
        if (reqSeq !== dniReqSeqRef.current) return;
        if (errCliente?.code === 'ERR_CANCELED' || errCliente?.name === 'CanceledError' || errCliente?.name === 'AbortError') return;
        setClienteNombreNoCoincide(false);
      }
    } catch (err) {
      if (reqSeq !== dniReqSeqRef.current) return;
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
      const status = err.response?.status;
      if (status === 404) {
        setError(err.response?.data?.mensaje || 'No se encontró información para ese DNI en RENIEC. Revisa el número.');
      } else if (status === 400) {
        setError(err.response?.data?.mensaje || 'El DNI ingresado no es válido');
      } else {
        setError(err.response?.data?.mensaje || 'El servicio de consulta RENIEC no está disponible. Reintenta antes de cobrar.');
      }
    } finally {
      if (reqSeq === dniReqSeqRef.current) {
        setBuscandoDni(false);
      }
    }
  };

  const buscarRuc = async (rucValue) => {
    const ruc = rucValue ?? clienteRuc;
    if (ruc.length !== 11 || confirmacionAbortRef.current) return;
    rucAbortRef.current?.abort();
    const controller = new AbortController();
    rucAbortRef.current = controller;
    const reqSeq = ++rucReqSeqRef.current;

    setBuscandoRuc(true);
    invalidarIdentidad();
    setRucValidado(false);
    setRucInfo(null);
    setClienteRazonSocial('');
    setClienteDireccion('');
    setError('');
    try {
      const { data } = await api.get(`/consulta/ruc/${ruc}`, { signal: controller.signal, params: { uso: 'venta' } });
      if (reqSeq !== rucReqSeqRef.current) return;

      const estadoSunat = typeof data.estado === 'string' ? data.estado.trim().toUpperCase() : '';
      const condicionSunat = typeof data.condicion === 'string' ? data.condicion.trim().toUpperCase() : '';
      if (estadoSunat !== 'ACTIVO') {
        setError(`RUC no habilitado en SUNAT (estado: ${data.estado || 'SIN ESTADO'})`);
        return;
      }
      if (condicionSunat !== 'HABIDO') {
        setError(`RUC con domicilio no acreditado en SUNAT (condición: ${data.condicion || 'SIN CONDICIÓN'})`);
        return;
      }

      if (data.razon_social) setClienteRazonSocial(data.razon_social);
      if (data.direccion) setClienteDireccion(data.direccion);
      setRucValidado(true);
      setPruebaConsulta(data.prueba_identidad);
      setRucInfo({ razon_social: data.razon_social, condicion: data.condicion, estado: data.estado });
    } catch (err) {
      if (reqSeq !== rucReqSeqRef.current) return;
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
      const status = err.response?.status;
      if (status === 404) {
        setError(err.response?.data?.mensaje || 'No se encontró información para ese RUC en SUNAT');
      } else if (status === 400) {
        setError(err.response?.data?.mensaje || 'El RUC ingresado no es válido');
      } else {
        setError(err.response?.data?.mensaje || 'El servicio de consulta SUNAT no está disponible en este momento. Intenta nuevamente.');
      }
    } finally {
      if (reqSeq === rucReqSeqRef.current) {
        setBuscandoRuc(false);
      }
    }
  };

  const descartarDatosComprador = () => {
    invalidarIdentidad();
    cancelarConsultaDni();
    cancelarConsultaRuc();
    setClienteDoc('');
    setClienteNombres('');
    setClienteApellidos('');
    setClienteRuc('');
    setClienteRazonSocial('');
    setClienteDireccion('');
    setRucInfo(null);
    setRucValidado(false);
    setClienteNombreNoCoincide(false);
    setError('');
  };

  const confirmarDatosComprador = async () => {
    if (!pruebaConsulta || confirmacionAbortRef.current) return;
    const controlador = new AbortController();
    confirmacionAbortRef.current = controlador;
    setConfirmandoIdentidad(true);
    setError('');
    const factura = tipoComprobante === 'Factura';
    try {
      const { data } = await api.post('/consulta/confirmar-identidad', {
        tipo: factura ? 'RUC' : clienteTipoDoc,
        numero: factura ? clienteRuc : clienteDoc.trim(),
        nombres: factura ? clienteRazonSocial : clienteNombres.trim(),
        apellidos: factura ? clienteDireccion : clienteApellidos.trim(),
        prueba_identidad: pruebaConsulta,
      }, { signal: controlador.signal });
      if (!controlador.signal.aborted) setPruebaIdentidad(data.prueba_identidad);
    } catch (err) {
      if (!controlador.signal.aborted) {
        if (err.response?.data?.codigo === 'IDENTIDAD_NO_VERIFICADA') invalidarIdentidad();
        setError(err.response?.data?.mensaje || 'No se pudo confirmar la identificación del comprador. Reintenta.');
      }
    } finally {
      if (confirmacionAbortRef.current === controlador) {
        confirmacionAbortRef.current = null;
        setConfirmandoIdentidad(false);
      }
    }
  };

  const realizarVenta = async () => {
    if (enviandoVentaRef.current || consultaPendiente) return;
    enviandoVentaRef.current = true;

    try {
      setError('');

      if (configBloqueada || configCargando) {
        setError('No se puede emitir comprobantes mientras la configuración del negocio no esté disponible.');
        return;
      }

      if (estadoTurno !== 'abierto') {
        setError(
          estadoTurno === 'error_consulta'
            ? 'No se ha confirmado tu turno de caja activo. Reintenta la verificación antes de cobrar.'
            : 'No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.'
        );
        return;
      }

      if (tipoComprobante === 'Factura' && !emiteFactura) {
        setError('La configuración tributaria actual no habilita la emisión de Facturas.');
        return;
      }

      if (metodoPago === 'Efectivo' && (!tieneMontoRecibido || recibidoCentavos < totalCentavos)) {
        setError('Monto recibido insuficiente');
        return;
      }

      if (vueltoInsuficiente) {
        setError(`Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/ ${efectivoDisponible.toFixed(2)}. Registra un ingreso en Caja antes de continuar.`);
        return;
      }

      if (!datosClienteValidos()) {
        if (tipoComprobante === 'Boleta' && requiereIdentificacionBoleta) {
          if (!docBoletaValido()) {
            setError(
              clienteTipoDoc === 'DNI'
                ? 'El DNI del adquirente debe tener exactamente 8 dígitos numéricos.'
                : `El número de ${clienteTipoDoc} debe tener entre 6 y 15 caracteres alfanuméricos o guiones.`
            );
          } else if (!pruebaIdentidad) {
            setError('Consulta el documento del comprador antes de cobrar.');
          } else if (!clienteApellidos.trim()) {
            setError('Los apellidos del adquirente son obligatorios (Art. 8.3.10 R.S. N.° 007-99/SUNAT).');
          } else if (!clienteNombres.trim()) {
            setError('Los nombres del adquirente son obligatorios (Art. 8.3.10 R.S. N.° 007-99/SUNAT).');
          }
        } else if (tipoComprobante === 'Factura') {
          if (!/^\d{11}$/.test(clienteRuc)) {
            setError('El RUC debe tener exactamente 11 dígitos');
          } else if (!rucValidado) {
            setError('Debes verificar el RUC con SUNAT antes de continuar');
          }
        }
        return;
      }

      const itemSinStock = carrito.find((i) => i.cantidad > stockVendible(i));
      if (itemSinStock) {
        const disponible = stockVendible(itemSinStock);
        setError(
          disponible < itemSinStock.stock
            ? `"${itemSinStock.nombre}" tiene unidades vencidas: solo hay ${disponible} vigente(s) disponible(s)`
            : `Stock insuficiente para "${itemSinStock.nombre}". Disponible: ${disponible}`
        );
        return;
      }

      setLoading(true);

      try {
        if (!idempotencyKeyRef.current) {
          idempotencyKeyRef.current = generarIdempotencyKey();
        }
        const idempotencyKey = localStorage.getItem(cobroKey) || idempotencyKeyRef.current;
        localStorage.setItem(cobroKey, idempotencyKey);

        const docLimpio = clienteDoc.trim();
        const apellidosLimpios = clienteApellidos.trim();
        const nombresLimpios = clienteNombres.trim();
        const nombreCompuesto = `${nombresLimpios} ${apellidosLimpios}`.trim();

        const body = {
          metodo_pago: metodoPago,
          ...(ordenCancelada ? { orden_mp_cancelada_id: Number(ordenCancelada) } : {}),
          monto_recibido: metodoPago === 'Efectivo' ? desdeCentavos(recibidoCentavos) : null,
          referencia_pago: metodoPago === 'Yape' ? (referenciaAbono || null) : null,
          items: carrito.map((item) => ({
            producto_id: item.id,
            cantidad: item.cantidad,
          })),
          tipo_comprobante: tipoComprobante === 'Factura' ? 'Factura' : 'Boleta',
          ...(tipoComprobante === 'Boleta' && requiereIdentificacionBoleta
            ? {
                identificacion_solicitada: identificacionSolicitada,
                prueba_identidad: pruebaIdentidad,
                cliente_tipo_doc: clienteTipoDoc,
                cliente_doc: docLimpio,
                cliente_dni: clienteTipoDoc === 'DNI' ? docLimpio : null,
                cliente_apellidos: apellidosLimpios,
                cliente_nombres: nombresLimpios,
                cliente_nombre: nombreCompuesto,
              }
            : {}),
          ...(tipoComprobante === 'Factura'
            ? {
                cliente_ruc: clienteRuc,
                cliente_razon_social: clienteRazonSocial,
                cliente_direccion: clienteDireccion,
                prueba_identidad: pruebaIdentidad,
              }
            : {}),
        };

        const { data } = await api.post('/ventas', body, {
          headers: { 'Idempotency-Key': idempotencyKey },
        });
        resetear();
        setVentaExitosa(data);
        setModalComprobante(true);
        generarYDescargarComprobante(data);
        cargarProductos();
        cargarTurno();
        notificarCambioStock();
      } catch (err) {
        if (!err.response || err.response.status >= 500) {
          setConsultaPendiente(true);
          setError('Sin respuesta del servidor. Consulta el cobro antes de reintentar.');
        } else {
          localStorage.removeItem(cobroKey);
          if (err.response?.data?.codigo === 'IDENTIDAD_NO_VERIFICADA') invalidarIdentidad();
          setError(err.response?.data?.mensaje || err.response?.data?.message || 'Error al realizar venta');
        }
      } finally {
        setLoading(false);
      }
    } finally {
      enviandoVentaRef.current = false;
    }
  };

  const generarYDescargarComprobante = async (venta) => {
    setPdfError('');
    try {
      await generarComprobantePDF(venta, empresa, igv);
    } catch (err) {
      setPdfError(err.message || 'Error al generar el comprobante PDF');
    }
  };

  const descargarPDF = () => {
    if (ventaExitosa) generarYDescargarComprobante(ventaExitosa);
  };

  const construirPayloadVentaBase = useCallback(() => {
    const docLimpio = clienteDoc.trim();
    const apellidosLimpios = clienteApellidos.trim();
    const nombresLimpios = clienteNombres.trim();
    const nombreCompuesto = `${nombresLimpios} ${apellidosLimpios}`.trim();

    return {
      items: carrito.map((item) => ({
        producto_id: item.id,
        cantidad: item.cantidad,
      })),
      tipo_comprobante: tipoComprobante === 'Factura' ? 'Factura' : 'Boleta',
      ...(tipoComprobante === 'Boleta' && requiereIdentificacionBoleta
        ? {
            identificacion_solicitada: identificacionSolicitada,
            prueba_identidad: pruebaIdentidad,
            cliente_tipo_doc: clienteTipoDoc,
            cliente_doc: docLimpio,
            cliente_dni: clienteTipoDoc === 'DNI' ? docLimpio : null,
            cliente_apellidos: apellidosLimpios,
            cliente_nombres: nombresLimpios,
            cliente_nombre: nombreCompuesto,
          }
        : {}),
      ...(tipoComprobante === 'Factura'
        ? {
            cliente_ruc: clienteRuc,
            cliente_razon_social: clienteRazonSocial,
            cliente_direccion: clienteDireccion,
            prueba_identidad: pruebaIdentidad,
          }
        : {}),
    };
  }, [
    carrito,
    tipoComprobante,
    requiereIdentificacionBoleta,
    identificacionSolicitada,
    clienteTipoDoc,
    clienteDoc,
    clienteApellidos,
    clienteNombres,
    pruebaIdentidad,
    clienteRuc,
    clienteRazonSocial,
    clienteDireccion,
  ]);

  const registrarCancelacionMercadoPago = useCallback((id) => {
    tokenCancelacionPendienteRef.current = null;
    idempotencyKeyRef.current = null;
    localStorage.setItem(cambioKey, String(id));
    setOrdenCancelada(String(id));
    setFlowOrden(null);
    setQrGenerado(null);
    setPermiteEspera(false);
    setFlowMensajeEstado('');
    setError('');
  }, [cambioKey]);

  const confirmarOrdenFlow = useCallback(async (tokenFlow, { silencioso = false } = {}) => {
    if (!tokenFlow || verificandoFlowRef.current) return;
    verificandoFlowRef.current = true;
    if (!silencioso) setVerificandoFlow(true);
    try {
      const { data } = await api.post(`/pagos/flow/${encodeURIComponent(tokenFlow)}/confirmar`);
      setPermiteEspera(Boolean(data?.permite_espera));
      if (data?.estado === 'Pagado' && data?.venta) {
        resetear();
        setVentaExitosa(data.venta);
        setModalComprobante(true);
        generarYDescargarComprobante(data.venta);
        cargarProductos();
        cargarTurno();
        notificarCambioStock();
      } else if (data?.estado === 'Pendiente') {
        if (data.pago?.proveedor_pago === 'MercadoPago') setFlowOrden(data.pago);
        setFlowMensajeEstado(data.mensaje || `Pago aún pendiente en ${nombrePasarela}. Completa el pago en la pasarela y vuelve a verificar.`);
      } else if (data?.estado === 'Anulado' && data.pago?.id && tokenCancelacionPendienteRef.current === tokenFlow) {
        registrarCancelacionMercadoPago(data.pago.id);
      } else if (['Rechazado', 'Anulado', 'Reembolsado'].includes(data?.estado)) {
        setFlowOrden(null);
        setQrGenerado(null);
        setFlowMensajeEstado(data.estado === 'Reembolsado' ? 'La pasarela confirmó la devolución.' : '');
        if (data.estado !== 'Reembolsado') setError(`El pago en ${nombrePasarela} fue ${data.estado.toLowerCase()}.`);
      }
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.estado === 'Conflicto') {
        const pago = err.response.data.pago;
        setFlowOrden(pago?.proveedor_pago === 'MercadoPago' ? pago : null);
        setQrGenerado(null);
        setError(
          err.response?.data?.mensaje ||
            'Pago cobrado en Flow pero en conflicto de stock o turno. Solicita reembolso desde Historial/Flow.'
        );
      } else if (!silencioso) {
        setError(err.response?.data?.mensaje || 'No se pudo verificar el estado del pago en Flow Perú.');
      }
    } finally {
      verificandoFlowRef.current = false;
      if (!silencioso) setVerificandoFlow(false);
    }
  }, [cargarProductos, cargarTurno, notificarCambioStock, nombrePasarela, registrarCancelacionMercadoPago]);

  const crearOrdenFlow = async () => {
    if (enviandoVentaRef.current || !flowConfig.habilitado) return;
    enviandoVentaRef.current = true;
    try {
      setError('');
      setFlowMensajeEstado('');
      setAvisoFlowInvalidado(false);

      if (configBloqueada || configCargando) {
        setError('No se puede emitir comprobantes mientras la configuración del negocio no esté disponible.');
        return;
      }
      if (estadoTurno !== 'abierto') {
        setError(
          estadoTurno === 'error_consulta'
            ? 'No se ha confirmado tu turno de caja activo. Reintenta la verificación antes de cobrar.'
            : 'No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.'
        );
        return;
      }
      if (tipoComprobante === 'Factura' && !emiteFactura) {
        setError('La configuración tributaria actual no habilita la emisión de Facturas.');
        return;
      }
      if (!datosClienteValidos()) {
        setError('Completa y valida los datos obligatorios del comprobante antes de generar el cobro digital.');
        return;
      }
      const emailTrim = flowEmailPagador.trim();
      if (!esMercadoPago && (emailTrim.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim))) {
        setError('Ingresa el correo válido del comprador para el cobro digital.');
        return;
      }
      if (!carrito.length) {
        setError('Agrega al menos un producto al carrito.');
        return;
      }

      setLoading(true);
      try {
        if (!idempotencyKeyRef.current) {
          idempotencyKeyRef.current = generarIdempotencyKey();
        }
        const { data } = await api.post(
          '/pagos/flow/crear',
          {
            ...construirPayloadVentaBase(),
            ...(!esMercadoPago ? { email_pagador: emailTrim } : {}),
          },
          { headers: { 'Idempotency-Key': idempotencyKeyRef.current } }
        );
        idempotencyKeyRef.current = null;
        setPermiteEspera(false);
        setFlowOrden(data);
        setFlowMensajeEstado(`Orden creada en ${nombrePasarela}. Escanea el QR o abre el enlace para completar el pago.`);
      } catch (err) {
        if (err.response?.data?.codigo === 'IDENTIDAD_NO_VERIFICADA') invalidarIdentidad();
        setError(err.response?.data?.mensaje || `No se pudo iniciar el cobro con ${nombrePasarela}.`);
      } finally {
        setLoading(false);
      }
    } finally {
      enviandoVentaRef.current = false;
    }
  };

  useEffect(() => {
    if (!flowOrden?.checkout_url) return undefined;
    let vigente = true;
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(flowOrden.checkout_url, { errorCorrectionLevel: 'M', margin: 4, width: 384 }))
      .then((url) => { if (vigente) setQrGenerado({ enlace: flowOrden.checkout_url, imagen: url }); })
      .catch(() => { if (vigente) setQrGenerado(null); });
    return () => { vigente = false; };
  }, [flowOrden?.checkout_url]);

  const dejarEnEspera = async () => {
    if (verificandoFlowRef.current) return;
    verificandoFlowRef.current = true;
    setVerificandoFlow(true);
    try {
      // Tras un corte, la cesta anterior solo debe poder recuperarse como orden.
      localStorage.removeItem(carritoStorageKey);
      const { data } = await api.post(`/pagos/flow/mercadopago/${encodeURIComponent(flowOrden.flow_token)}/espera`);
      resetear();
      setMetodoPago('Efectivo');
      setAvisoEspera(`Orden #${data.id} · S/ ${Number(data.monto).toFixed(2)} · Consulta su estado en Historial Ventas antes de entregar.`);
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Verifica en Historial Ventas si la orden quedó en espera antes de continuar.');
    } finally {
      verificandoFlowRef.current = false;
      setVerificandoFlow(false);
    }
  };

  const cancelarMercadoPago = async () => {
    if (verificandoFlowRef.current) return;
    verificandoFlowRef.current = true;
    setVerificandoFlow(true);
    tokenCancelacionPendienteRef.current = flowOrden.flow_token;
    try {
      const { data } = await api.post(`/pagos/flow/mercadopago/${encodeURIComponent(flowOrden.flow_token)}/cancelar`);
      if (data.estado === 'Anulado') {
        registrarCancelacionMercadoPago(flowOrden.id);
      } else {
        setError('Mercado Pago aún no confirma la cancelación. Verifica el estado.');
      }
    } catch (err) {
      setError(err.response?.data?.mensaje || 'No se pudo cancelar la orden.');
    } finally {
      verificandoFlowRef.current = false;
      setVerificandoFlow(false);
    }
  };

  // Auto-polling mientras exista una orden digital pendiente en el POS
  useEffect(() => {
    if (!flowOrden?.flow_token || !flowOrden.checkout_url || flowOrden.estado !== 'Pendiente' || esSoloLectura) return undefined;
    const timer = setInterval(() => {
      confirmarOrdenFlow(flowOrden.flow_token, { silencioso: true });
    }, 4000);
    return () => clearInterval(timer);
  }, [flowOrden, esSoloLectura, confirmarOrdenFlow]);

  // Confirmar automáticamente cuando Flow redirige de vuelta a /ventas?flow_token=...
  const flowReturnHandledRef = useRef('');
  useEffect(() => {
    if (esSoloLectura || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tokenRetorno = params.get('flow_token') || params.get('token');
    const errorRetorno = params.get('flow_error');
    if (errorRetorno) {
      setError('El retorno desde Flow Perú llegó con un token inválido. Verifica el estado en el panel.');
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    if (tokenRetorno && flowReturnHandledRef.current !== tokenRetorno) {
      flowReturnHandledRef.current = tokenRetorno;
      setMetodoPago('Flow');
      window.history.replaceState({}, document.title, window.location.pathname);
      confirmarOrdenFlow(tokenRetorno, { silencioso: false });
    }
  }, [esSoloLectura, confirmarOrdenFlow]);

  const cerrarComprobante = () => {
    setModalComprobante(false);
    resetear();
  };

  // DEC-USU-01: Vista limpia de solo consulta para Gerente (sin carrito ni caja)
  if (esSoloLectura) {
    return (
      <VistaConsultaGerente
        productos={productos}
        cargandoProductos={cargandoProductos}
        errorProductos={errorProductos}
        onReintentarProductos={cargarProductos}
        busqueda={busqueda}
        setBusqueda={setBusqueda}
        categoriaFiltro={categoriaFiltro}
        setCategoriaFiltro={setCategoriaFiltro}
        categorias={categorias}
        productosFiltrados={productosFiltrados}
        productosPagina={productosPagina}
        paginaSegura={paginaSegura}
        totalPaginas={totalPaginas}
        setPaginaActual={setPaginaActual}
        stockVendible={stockVendible}
      />
    );
  }

  return (
    <div className="flex h-full gap-4">
      <div className="flex-1 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-800">Punto de Venta</h1>
        </div>

        {consultaPendiente && (
          <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            Hay un cobro sin respuesta. Consulta el resultado antes de volver a cobrar.
            <button className="ml-3 rounded-lg bg-amber-900 px-4 py-3 text-white" disabled={consultando} onClick={recuperarCobro}>
              {consultando ? 'Consultando…' : 'Recuperar cobro'}
            </button>
          </div>
        )}
        {avisoEspera && <p role="status" className="rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
          {avisoEspera} <Link className="underline" to="/ventas/historial">Ver órdenes</Link>
        </p>}
        {ordenCancelada && !cobroMercadoPagoAbierto && (
          <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            {metodoPago === 'Efectivo'
              ? <>Cambio de medio de la orden #{ordenCancelada} cancelada. Para vincular el efectivo, conserva los productos, cantidades y documento.</>
              : <>Orden #{ordenCancelada} cancelada. Genera otro cobro en Mercado Pago o elige Efectivo.</>}
          </p>
        )}

        {/* DEC-CFG-01: Bloqueo de emisión si falla la carga de configuración */}
        {configBloqueada && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="h-5 w-5 shrink-0 text-red-500" />
            <p className="flex-1">
              {configError || 'No se pudo cargar la configuración del negocio. La emisión de comprobantes está bloqueada hasta recuperarla.'}
            </p>
            {recargarConfig && (
              <button
                type="button"
                onClick={recargarConfig}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar
              </button>
            )}
          </div>
        )}

        {/* DEC-CAJ-02: Máquina de 4 estados para /api/caja/activo */}
        {estadoTurno === 'cargando' && (
          <div className="flex items-center gap-2 rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-700">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Verificando turno de caja activo...</span>
          </div>
        )}

        {estadoTurno === 'error_consulta' && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="flex-1">
              {errorTurno || 'No se pudo verificar el estado de tu turno de caja. Tu carrito se conserva intacto.'}
            </p>
            <button
              type="button"
              onClick={cargarTurno}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reintentar verificación
            </button>
          </div>
        )}

        {estadoTurno === 'sin_turno' && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-500" />
            <p className="flex-1">
              No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.
            </p>
            <Link
              to="/caja"
              className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-600"
            >
              Ir a Mi Caja
            </Link>
          </div>
        )}

        <div className="relative">
          <ScanLine className={`absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transition-colors ${barcodeFocused ? 'text-green-500' : 'text-gray-400'}`} />
          <input
            ref={inputCodigoRef}
            type="text"
            value={codigoBarras}
            onChange={(e) => setCodigoBarras(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && buscarPorCodigo()}
            onFocus={() => setBarcodeFocused(true)}
            onBlur={() => setBarcodeFocused(false)}
            placeholder={barcodeFocused ? 'Escanea o escribe el código...' : 'Haz clic aquí para escanear un producto'}
            autoFocus
            className={`w-full rounded-2xl border-2 bg-white px-4 py-3 pl-10 pr-36 text-base shadow-sm focus:outline-none focus:ring-2 transition-colors ${
              barcodeFocused
                ? 'border-green-400 focus:ring-green-100'
                : 'border-indigo-200 focus:border-indigo-400 focus:ring-indigo-100'
            }`}
          />
          {barcodeFocused && !buscandoCodigo && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 text-xs text-green-600 pointer-events-none">
              <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
              Listo para escanear
            </span>
          )}
          {buscandoCodigo && (
            <Loader2 className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-indigo-500" />
          )}
        </div>

        <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#6366f1] text-white">
                <th className="px-4 py-3 font-medium">Producto</th>
                <th className="px-4 py-3 font-medium">Precio Unit.</th>
                <th className="px-4 py-3 font-medium">Cantidad</th>
                <th className="px-4 py-3 font-medium">Subtotal</th>
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {carrito.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-sm text-gray-400">
                    <ShoppingCart className="mx-auto mb-2 h-8 w-8 text-gray-300" />
                    Escanea un producto para agregarlo al carrito
                  </td>
                </tr>
              ) : (
                carrito.map((item, i) => (
                  <tr key={item.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-800">{item.nombre}</span>
                      <span className="ml-1 text-gray-400">{item.marca}</span>
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      S/ {Number(item.precio).toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => cambiarCantidad(item.id, item.cantidad - 1)}
                          disabled={carritoBloqueado}
                          className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          value={item.cantidad}
                          min={1}
                          max={stockVendible(item)}
                          disabled={carritoBloqueado}
                          onChange={(e) =>
                            cambiarCantidad(item.id, parseInt(e.target.value, 10) || 1)
                          }
                          className="w-12 rounded border border-gray-200 py-1 text-center text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        <button
                          type="button"
                          onClick={() => cambiarCantidad(item.id, item.cantidad + 1)}
                          disabled={carritoBloqueado}
                          className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">
                      S/ {desdeCentavos(aCentavos(item.precio) * item.cantidad).toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => eliminarDelCarrito(item.id)}
                        disabled={carritoBloqueado}
                        className="rounded-lg p-1.5 text-red-500 transition-colors hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {carrito.length > 0 && !cobroMercadoPagoAbierto && (
          <div className="text-right text-xl font-bold text-gray-800">
            Total: S/ {total.toFixed(2)}
          </div>
        )}

        <button
          type="button"
          onClick={() => setMostrarLista(!mostrarLista)}
          className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-700 transition-colors"
        >
          {mostrarLista ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {mostrarLista ? 'Ocultar lista de productos' : 'Mostrar lista de productos'}
        </button>

        {mostrarLista && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => { setBusqueda(e.target.value); setPaginaActual(1); }}
                  placeholder="Buscar producto por nombre o marca..."
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
              <select
                value={categoriaFiltro}
                onChange={(e) => { setCategoriaFiltro(e.target.value); setPaginaActual(1); }}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="">Todas las categorías</option>
                {categorias.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.nombre}</option>
                ))}
              </select>
              <span className="text-sm text-gray-400">
                {productosFiltrados.length} producto{productosFiltrados.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-3">
              {productosPagina.length === 0 ? (
                <div className="col-span-5 py-10 text-center text-sm text-gray-400">
                  No se encontraron productos
                </div>
              ) : (
                productosPagina.map((p) => {
                  const disponible = stockVendible(p);
                  const vencidoTotal = p.stock > 0 && disponible === 0;
                  const vencidoParcial = disponible > 0 && disponible < p.stock;
                  const sinStock = disponible === 0;
                  const enCarrito = carrito.some((item) => item.id === p.id);
                  return (
                    <div
                      key={p.id}
                      className={`relative flex flex-col items-start rounded-xl border p-3 text-left text-sm ${
                        sinStock
                          ? 'border-gray-100 bg-gray-50 opacity-50'
                          : vencidoParcial
                            ? 'border-amber-200 bg-amber-50'
                            : enCarrito
                              ? 'border-indigo-300 bg-indigo-50 shadow-sm'
                              : 'border-gray-200 bg-white hover:border-indigo-200 hover:shadow-sm'
                      } ${!sinStock ? 'cursor-pointer transition-all' : ''}`}
                      onClick={() => !sinStock && agregarAlCarrito(p)}
                      title={vencidoTotal ? 'Todo el stock de este producto está vencido' : vencidoParcial ? `Solo ${disponible} unidad(es) vigente(s); el resto está vencido` : undefined}
                    >
                      <span className="font-medium text-gray-800 leading-tight">{p.nombre}</span>
                      <span className="mt-0.5 text-gray-400 text-xs">{p.marca}</span>
                      <div className="mt-2 flex w-full items-center justify-between">
                        <span className="font-semibold text-indigo-600">
                          S/ {Number(p.precio).toFixed(2)}
                        </span>
                        {vencidoTotal ? (
                          <span className="text-xs text-red-500 font-medium">Vencido</span>
                        ) : sinStock ? (
                          <span className="text-xs text-red-400 font-medium">Sin stock</span>
                        ) : vencidoParcial ? (
                          <span className="text-xs text-amber-600 font-medium">⚠ {disponible} vigente(s)</span>
                        ) : (
                          <span className="text-xs text-gray-400">{p.stock} ud.</span>
                        )}
                      </div>
                      {enCarrito && (
                        <span className="absolute right-2 top-2 rounded-full bg-indigo-500 px-1.5 py-0.5 text-xs text-white">
                          {carrito.find((item) => item.id === p.id)?.cantidad}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {totalPaginas > 1 && (
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                  disabled={paginaSegura <= 1}
                  className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </button>
                {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((pag) => (
                  <button
                    type="button"
                    key={pag}
                    onClick={() => setPaginaActual(pag)}
                    className={`h-8 w-8 rounded-lg text-sm font-medium transition-colors ${
                      pag === paginaSegura
                        ? 'bg-[#6366f1] text-white'
                        : 'text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {pag}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPaginaActual((p) => Math.min(totalPaginas, p + 1))}
                  disabled={paginaSegura >= totalPaginas}
                  className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Panel de Resumen y Cobro */}
      <div className="w-80">
        <div className="sticky top-4 space-y-3">
          <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <h3 className="mb-3 font-semibold text-gray-700">Resumen de Venta</h3>
            <hr className="border-gray-100" />

            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-gray-500">Subtotal</span>
                <span className="text-gray-800">S/ {total.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-lg font-bold text-gray-800">
                <span>Total</span>
                <span>S/ {total.toFixed(2)}</span>
              </div>
            </div>

            <hr className="my-3 border-gray-100" />

            <div className="mb-3">
              <label htmlFor="tipo-comprobante" className="mb-1 block text-sm font-medium text-gray-700">Tipo de comprobante</label>
              <select
                id="tipo-comprobante"
                value={tipoComprobante}
                disabled={carritoBloqueado || confirmandoIdentidad}
                onChange={(e) => {
                  cancelarConsultaDni();
                  cancelarConsultaRuc();
                  invalidarIdentidad();
                  setTipoComprobante(e.target.value);
                  setError('');
                }}
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="Boleta">Boleta Interna</option>
                <option value="Factura" disabled={!emiteFactura}>
                  {emiteFactura ? 'Factura Interna' : 'Factura (no habilitada por régimen tributario)'}
                </option>
              </select>
              {!emiteFactura && (
                <p className="mt-1 text-xs text-amber-700">
                  La configuración tributaria actual no habilita la emisión de Facturas.
                </p>
              )}
            </div>

            {/* DEC-VEN-02: Art. 8.3.10 R.S. 007-99/SUNAT para Boleta */}
            {tipoComprobante === 'Boleta' && (
              <fieldset className="mb-3 space-y-2.5" disabled={carritoBloqueado || confirmandoIdentidad}>
                <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={identificacionSolicitada}
                    onChange={(e) => setIdentificacionSolicitada(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-400"
                  />
                  <span>El comprador solicita identificación (Art. 8.3.10)</span>
                </label>

                {supera700 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Importe mayor a <strong>S/ 700.00</strong>: identificación obligatoria del adquirente (Art. 8.3.10 R.S. N.° 007-99/SUNAT).
                  </div>
                )}

                {requiereIdentificacionBoleta && (
                  <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        Tipo de documento <span className="text-red-500">*</span>
                      </label>
                      <select
                        value={clienteTipoDoc}
                        onChange={(e) => {
                          cancelarConsultaDni();
                          setClienteTipoDoc(e.target.value);
                          setClienteDoc('');
                          setClienteNombres('');
                          setClienteApellidos('');
                          invalidarIdentidad();
                          setClienteNombreNoCoincide(false);
                        }}
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      >
                        <option value="DNI">DNI (8 dígitos)</option>
                        <option value="CE">Carnet de Extranjería (CE)</option>
                        <option value="Pasaporte">Pasaporte</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        Número de {clienteTipoDoc} <span className="text-red-500">*</span>
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={clienteDoc}
                          readOnly={clienteTipoDoc === 'Pasaporte'}
                          onChange={(e) => {
                            cancelarConsultaDni();
                            const val =
                              clienteTipoDoc === 'DNI'
                                ? e.target.value.replace(/\D/g, '').slice(0, 8)
                                : e.target.value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 15);
                            if (val !== clienteDoc) {
                              setClienteNombres('');
                              setClienteApellidos('');
                              invalidarIdentidad();
                            }
                            setClienteDoc(val);
                            setClienteNombreNoCoincide(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && clienteTipoDoc === 'DNI') buscarDni();
                          }}
                          placeholder={clienteTipoDoc === 'DNI' ? '12345678' : 'Ej. 001234567'}
                          maxLength={clienteTipoDoc === 'DNI' ? 8 : 15}
                          className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        {clienteTipoDoc === 'DNI' && (
                          <button
                            type="button"
                            onClick={buscarDni}
                            disabled={clienteDoc.length !== 8 || buscandoDni}
                            title="Consultar RENIEC"
                            className="rounded-lg bg-indigo-500 px-3 py-1.5 text-white transition-colors hover:bg-indigo-600 disabled:opacity-50"
                          >
                            {buscandoDni ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                          </button>
                        )}
                      </div>
                      {clienteDoc.length > 0 && !docBoletaValido() && (
                        <p className="mt-1 text-xs text-red-500">
                          {clienteTipoDoc === 'DNI'
                            ? 'El DNI debe tener 8 dígitos numéricos'
                            : 'Debe tener entre 6 y 15 caracteres alfanuméricos o guiones'}
                        </p>
                      )}
                      {clienteNombreNoCoincide && (
                        <p className="mt-1 text-xs text-amber-600">
                          ⚠ Este DNI ya estaba registrado con otro nombre. Verifica que sea la persona correcta.
                        </p>
                      )}
                    </div>

                    {clienteTipoDoc !== 'DNI' && (
                      <ConsultaVerifik
                        key={clienteTipoDoc}
                        tipo={clienteTipoDoc}
                        numero={clienteDoc}
                        bloqueado={carritoBloqueado}
                        iniciarConsulta={() => {
                          invalidarIdentidad();
                          setClienteNombres('');
                          setClienteApellidos('');
                        }}
                        aplicarDatos={({ numero, nombres, apellidos, prueba_identidad }) => {
                          if (numero) setClienteDoc(numero);
                          setClienteNombres(nombres);
                          setClienteApellidos(apellidos);
                          setPruebaConsulta(prueba_identidad);
                        }}
                      />
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        Apellidos <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={clienteApellidos}
                        readOnly
                        placeholder="Apellidos del adquirente"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">
                        Nombres <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={clienteNombres}
                        readOnly
                        placeholder="Nombres del adquirente"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                      />
                    </div>
                  </div>
                )}
              </fieldset>
            )}

            {tipoComprobante === 'Factura' && (
              <fieldset className="mb-3 space-y-2" disabled={carritoBloqueado || confirmandoIdentidad}>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">RUC <span className="text-red-500">*</span></label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={clienteRuc}
                      onChange={(e) => {
                        cancelarConsultaRuc();
                        const val = e.target.value.replace(/\D/g, '').slice(0, 11);
                        setClienteRuc(val);
                        invalidarIdentidad();
                        setRucValidado(false);
                        setRucInfo(null);
                        setClienteRazonSocial('');
                        setClienteDireccion('');
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && buscarRuc()}
                      placeholder="20123456789"
                      maxLength={11}
                      className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                    <button
                      type="button"
                      onClick={() => buscarRuc()}
                      disabled={clienteRuc.length !== 11 || buscandoRuc}
                      title="Consultar SUNAT"
                      className="rounded-lg bg-indigo-500 px-3 py-2 text-white transition-colors hover:bg-indigo-600 disabled:opacity-50"
                    >
                      {buscandoRuc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    </button>
                  </div>
                  {clienteRuc.length > 0 && clienteRuc.length < 11 && (
                    <p className="mt-1 text-xs text-red-500">El RUC debe tener 11 dígitos</p>
                  )}
                  {rucValidado && rucInfo && (
                    <p className="mt-1 text-xs font-medium text-emerald-600">
                      ✓ {rucInfo.razon_social} — {rucInfo.estado} / {rucInfo.condicion}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Razón Social <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={clienteRazonSocial}
                    disabled
                    placeholder="Se completa al verificar el RUC con SUNAT"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">Dirección <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={clienteDireccion}
                    disabled
                    placeholder="Se completa al verificar el RUC con SUNAT"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-500"
                  />
                </div>
              </fieldset>
            )}

            {pruebaConsulta && (tipoComprobante === 'Factura' || requiereIdentificacionBoleta) && (
              <div className="mb-3 space-y-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
                {pruebaIdentidad ? (
                  <p role="status">Datos confirmados con el cliente.</p>
                ) : (
                  <>
                    <p>Lee los datos al cliente y confirma que le pertenecen.</p>
                    <button
                      type="button"
                      onClick={confirmarDatosComprador}
                      disabled={carritoBloqueado || confirmandoIdentidad}
                      className="rounded-lg bg-indigo-700 px-3 py-2 font-semibold text-white disabled:opacity-60"
                    >
                      {confirmandoIdentidad ? 'Confirmando datos…' : 'El cliente confirma sus datos'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={descartarDatosComprador}
                  disabled={carritoBloqueado || confirmandoIdentidad}
                  className="ml-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 font-medium disabled:opacity-60"
                >
                  Los datos no coinciden
                </button>
              </div>
            )}

            <select
              aria-label="Medio de pago"
              value={metodoPago}
              disabled={carritoBloqueado || consultaPendiente}
              onChange={(e) => {
                setMetodoPago(e.target.value);
                setYapeConfirmado(false);
                setAvisoYapeInvalidado(false);
                setReferenciaAbono('');
                setFlowOrden(null);
                setQrGenerado(null);
                setFlowMensajeEstado('');
                setAvisoFlowInvalidado(false);
                setError('');
              }}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="Efectivo">Efectivo</option>
              {flowConfig.cobros_historicos && <option value="Yape">Yape / Plin (QR del comercio)</option>}
              {mostrarPasarela && <option value="Flow">{nombrePasarela}</option>}
            </select>

            {metodoPago === 'Flow' && (
              <div className="mt-3 space-y-3">
                {avisoFlowInvalidado && !flowOrden && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>El carrito cambió: genera un nuevo cobro en {nombrePasarela} por S/ {total.toFixed(2)}.</span>
                  </div>
                )}

                {!flowOrden && !flowConfig.habilitado ? (
                  <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                    {nombrePasarela} no está disponible en esta caja. Puedes cobrar en efectivo.
                  </p>
                ) : !flowOrden ? (
                  <div className="space-y-3 rounded-xl border-2 border-dashed border-sky-200 bg-sky-50/70 p-4">
                    <div className="flex items-center justify-between gap-2 text-sky-800">
                      <span className="flex items-center gap-1.5 text-sm font-semibold">
                        <CreditCard className="h-4 w-4" />
                        Pasarela Digital {nombrePasarela}
                      </span>
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                        {flowConfig?.ambiente === 'produccion' ? 'Producción' : 'Sandbox'} · {flowConfig?.moneda || 'PEN'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600">
                      Genera un enlace de <strong>{nombrePasarela}</strong> y su QR por <strong>S/ {total.toFixed(2)}</strong>. La venta se registra únicamente cuando la pasarela confirma el pago.
                    </p>
                    {!esMercadoPago && <div>
                      <label htmlFor="correo-comprador-flow" className="mb-1 block text-xs font-medium text-gray-600">
                        Correo del comprador para el cobro digital (obligatorio)
                      </label>
                      <input
                        id="correo-comprador-flow"
                        type="email"
                        required
                        maxLength={255}
                        value={flowEmailPagador}
                        onChange={(e) => setFlowEmailPagador(e.target.value)}
                        placeholder="cliente@ejemplo.pe"
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                      />
                    </div>}
                    <button
                      type="button"
                      onClick={crearOrdenFlow}
                      disabled={
                        loading ||
                        !turnoConfirmadoAbierto ||
                        configBloqueada ||
                        configCargando ||
                        carrito.length === 0 ||
                        !datosClienteValidos()
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                      {loading ? `Conectando con ${nombrePasarela}...` : `Generar cobro en ${nombrePasarela}`}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/80 p-4">
                    <div className="flex items-center justify-between text-xs font-semibold text-sky-800">
                      <span>Orden {esMercadoPago ? 'Mercado Pago' : 'Flow'} #{flowOrden.flow_order || flowOrden.id}</span>
                      <span>S/ {Number(flowOrden.monto || total).toFixed(2)}</span>
                    </div>
                    {flowQrDataUrl && flowOrden.estado === 'Pendiente' && (
                      <div className="flex justify-center rounded-lg bg-white p-2">
                        <img src={flowQrDataUrl} alt={`QR de cobro ${nombrePasarela}`} className="h-auto w-full max-w-64" />
                      </div>
                    )}
                    {esMercadoPago && flowQrDataUrl && flowOrden.estado === 'Pendiente' && (
                      <p className="text-xs text-sky-900">Este QR abre Checkout Pro en el navegador. Elige el medio de pago allí.</p>
                    )}
                    {flowMensajeEstado && (
                      <p className="rounded-lg bg-white px-3 py-2 text-xs text-sky-900">
                        {flowMensajeEstado}
                      </p>
                    )}
                    {flowOrden.checkout_url && flowOrden.estado === 'Pendiente' && <a
                      href={flowOrden.checkout_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-sky-300 bg-white py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Abrir pasarela {esMercadoPago ? 'Mercado Pago' : 'Flow'}
                    </a>}
                    {!flowOrden.checkout_url && (
                      <p className="text-xs text-sky-900">La orden está guardada. Pulsa «Verificar pago» para recuperar el enlace.</p>
                    )}
                    {flowOrden.estado === 'Conflicto' && (
                      <p className="text-xs text-sky-900">Este cobro requiere conciliación. Después de que el supervisor lo resuelva, verifica el estado.</p>
                    )}
                    <button
                      type="button"
                      onClick={() => confirmarOrdenFlow(flowOrden.flow_token)}
                      disabled={verificandoFlow}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {verificandoFlow ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      {verificandoFlow ? `Verificando con ${nombrePasarela}...` : `Verificar pago en ${esMercadoPago ? 'Mercado Pago' : 'Flow'}`}
                    </button>
                    {esMercadoPago && permiteEspera && flowOrden.estado === 'Pendiente' && (
                      <div className="space-y-2 text-sm text-sky-950">
                        <p>Entrega al cliente la referencia #{flowOrden.id}. El código no reserva stock. Si paga después del cierre o se agota el producto, el supervisor debe devolver el dinero.</p>
                        <button type="button" disabled={verificandoFlow} onClick={dejarEnEspera}
                          className="w-full rounded-lg bg-indigo-700 px-3 py-3 font-semibold text-white disabled:opacity-50">
                          Dejar en espera y atender a otro cliente
                        </button>
                      </div>
                    )}
                    {flowOrden.estado === 'Pendiente' && <button
                      disabled={verificandoFlow}
                      type="button"
                      onClick={() => {
                        if (esMercadoPago) return cancelarMercadoPago();
                        setFlowOrden(null);
                        setQrGenerado(null);
                        setFlowMensajeEstado('');
                      }}
                      className="w-full rounded-lg border border-gray-200 bg-white py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                    >
                      {esMercadoPago ? 'Cancelar para cambiar de medio' : 'Cancelar orden actual'}
                    </button>}
                  </div>
                )}
              </div>
            )}

            {flowConfig.cobros_historicos && metodoPago === 'Yape' && (
              <div className="mt-3 space-y-3">
                {avisoYapeInvalidado && !yapeConfirmado && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>El carrito cambió: vuelve a confirmar el monto S/ {total.toFixed(2)} y la referencia del abono.</span>
                  </div>
                )}
                {yapeConfirmado ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-xs font-semibold">
                        Referencia Yape/Plin declarada — pendiente de conciliación
                      </p>
                      <p className="mt-0.5 text-xs text-amber-800">
                        Monto: S/ {total.toFixed(2)}
                        {referenciaAbono && ` · Ref. ${referenciaAbono}`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setYapeConfirmado(false)}
                        className="mt-1 text-xs font-medium text-indigo-600 underline hover:text-indigo-700"
                      >
                        Editar referencia
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-4">
                    <p className="text-sm text-violet-950">
                      Muestra el QR del comercio al cliente por <strong>S/ {total.toFixed(2)}</strong>. Revisa que el abono aparezca en los movimientos de la cuenta receptora antes de entregar.
                    </p>
                    <div>
                      <label htmlFor="referencia-billetera" className="mb-1 block text-xs font-medium text-gray-700">
                        Referencia de la operación
                      </label>
                      <input
                        id="referencia-billetera"
                        type="text"
                        autoComplete="off"
                        value={referenciaAbono}
                        onChange={(e) => setReferenciaAbono(e.target.value)}
                        placeholder="Ej. 004125"
                        maxLength={32}
                        aria-describedby="indicacion-billetera"
                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
                      />
                      <p id="indicacion-billetera" className="mt-1 text-xs text-gray-700">
                        Usa la referencia del abono. Acepta hasta 32 letras, números y guiones. Conserva los ceros iniciales.
                      </p>
                      {referenciaAbono && !referenciaPagoValida(referenciaAbono) && (
                        <p role="alert" className="mt-1 text-xs text-red-700">Revisa el formato de la referencia.</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setYapeConfirmado(true);
                        setAvisoYapeInvalidado(false);
                      }}
                      disabled={!referenciaPagoValida(referenciaAbono) || carrito.length === 0}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-violet-700 px-3 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle className="h-4 w-4" />
                      Declarar referencia Yape/Plin
                    </button>
                  </div>
                )}
              </div>
            )}

            {metodoPago === 'Efectivo' && (
              <div className="mt-3 space-y-2">
                <div className="relative">
                  <Banknote className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={montoRecibido}
                    onChange={(e) => setMontoRecibido(sanitizarMonto(e.target.value))}
                    onKeyDown={(e) => {
                      if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                    }}
                    onPaste={(e) => handlePasteMonto(e, montoRecibido, setMontoRecibido)}
                    placeholder="Monto recibido (S/)"
                    className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>
                <div className="flex items-center justify-between text-sm">
                  {faltanteCentavos > 0 ? (
                    <>
                      <span className="font-medium text-red-500">Faltan</span>
                      <span className="font-bold text-red-500">S/ {desdeCentavos(faltanteCentavos).toFixed(2)}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-gray-500">Vuelto</span>
                      <span className="font-medium text-green-600">S/ {desdeCentavos(vueltoCentavos).toFixed(2)}</span>
                    </>
                  )}
                </div>
                {vueltoInsuficiente && (
                  <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Monto en caja insuficiente para el vuelto. Disponible: S/ {efectivoDisponible.toFixed(2)}
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">
                {error}
              </div>
            )}

            {metodoPago !== 'Flow' && (
              <button
                type="button"
                onClick={realizarVenta}
                disabled={!puedeVender || loading}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[#6366f1] py-3 font-semibold text-white transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Procesando...
                  </>
                ) : (
                  'Realizar Venta'
                )}
              </button>
            )}

            <button
              type="button"
              onClick={resetear}
              disabled={carritoBloqueado || consultaPendiente}
              className="mt-2 w-full rounded-lg border border-gray-200 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50"
            >
              Vaciar carrito
            </button>
          </div>
        </div>
      </div>

      {modalComprobante && ventaExitosa && (
        <ModalComprobante
          venta={ventaExitosa}
          empresa={empresa}
          pdfError={pdfError}
          onCerrar={cerrarComprobante}
          onDescargarPDF={descargarPDF}
        />
      )}
    </div>
  );
}
