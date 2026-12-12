import { leerCarrito, revisarCarrito, stockVendible } from '../../utils/carrito';
import { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Search, X, Trash2, Minus, Plus, Banknote,
  CheckCircle, Loader2, ShoppingCart, ChevronLeft, ChevronRight,
  ScanLine, ChevronDown, ChevronUp, FileText, AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStockSync } from '../../context/StockSyncContext';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import api from '../../utils/axios';
import { generarComprobantePDF, construirNumeroComprobante } from '../../utils/comprobante';
import { calcularMontosCaja, crearIdOperacionCaja } from '../../utils/caja';
import { propsMonto, leerMonto, REGLA_MONTO } from '../../utils/format';
import {
  rucValido, razonSocialValida, direccionValida,
  UMBRAL_IDENTIFICACION, TIPOS_DOCUMENTO, normalizarDocumento, documentoValido, nombreValido, referenciaValida, exigeIdentificacion,
} from '../../utils/documentos';

const ITEMS_PER_PAGE = 25;
const MONTO_RECIBIDO_MAX = 999999.9;
const TOTAL_VENTA_MAX = 99999999.9;

function ModalComprobante({ venta, pdfError, onCerrar, onDescargarPDF }) {
  const esFactura = venta?.tipo_comprobante === 'Factura';
  const numero = construirNumeroComprobante(venta);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="relative max-h-[94dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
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
          <p className="mt-1 text-sm text-gray-400">{esFactura ? 'Factura' : 'Boleta'} {numero}</p>
          <p className="mt-1 text-xs font-medium text-amber-800">Simulación académica · Sin valor tributario</p>
        </div>

        <div className="space-y-2">
          {(venta?.detalles || venta?.items || []).map((item, i) => (
            <div key={item.id ?? i} className="flex items-center justify-between text-sm">
              <span className="text-gray-600">
                {item.producto?.nombre || item.nombre} x{item.cantidad}
              </span>
              <span className="text-gray-800 font-medium">
                S/. {Number(item.subtotal || 0).toFixed(2)}
              </span>
            </div>
          ))}
        </div>

        <hr className="my-3 border-gray-100" />

        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600">Total</span>
          <span className="text-lg font-bold text-gray-800">
            S/. {Number(venta?.monto_total || venta?.total || 0).toFixed(2)}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            esFactura
              ? 'bg-amber-100 text-amber-700'
              : 'bg-indigo-100 text-indigo-700'
          }`}>
            {esFactura ? 'Factura' : venta.cliente_numero_documento ? 'Boleta con documento' : 'Boleta Simple'}
          </span>
          {venta.cliente_numero_documento && !esFactura && (
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">{venta.cliente_tipo_documento}: {venta.cliente_numero_documento}</span>
          )}
          {venta.cliente_ruc && (
            <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">RUC: {venta.cliente_ruc}</span>
          )}
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
            venta.metodo_pago !== 'Efectivo'
              ? 'bg-purple-100 text-purple-700'
              : 'bg-green-100 text-green-700'
          }`}>
            {venta.metodo_pago}
          </span>
        </div>
        {!esFactura && venta.cliente_nombre && <p className="mt-2 break-words text-center text-xs text-gray-600">{venta.cliente_nombre}</p>}
        {(venta.cliente_razon_social || venta.cliente_direccion) && (
          <div className="mt-2 break-words text-xs text-gray-500 text-center">
            {venta.cliente_razon_social && <p>{venta.cliente_razon_social}</p>}
            {venta.cliente_direccion && <p>{venta.cliente_direccion}</p>}
          </div>
        )}

        {venta?.monto_recibido > 0 && (
          <p className="text-sm text-gray-500 text-center">
            Monto recibido: S/. {Number(venta?.monto_recibido).toFixed(2)}
            {' '}— Vuelto: S/. {Number(venta?.vuelto || 0).toFixed(2)}
          </p>
        )}

        {venta?.pago_digital_verificado && (
          <div className="space-y-1 text-center text-sm text-emerald-700">
            <p>{venta.metodo_pago} verificado · S/ {Number(venta.monto_plin || venta.monto_yape).toFixed(1)}</p>
            {venta.depositos_yape?.length === 2 && (
              <p>Depósitos recibidos · S/ {venta.depositos_yape[0].toFixed(1)} + S/ {venta.depositos_yape[1].toFixed(1)}</p>
            )}
            {Number(venta.monto_efectivo) > 0 && <p>Efectivo · S/ {Number(venta.monto_efectivo).toFixed(1)}</p>}
            {Number(venta.devolucion_transferencia) > 0 && (
              <p>Excedente registrado para devolver en efectivo · S/ {Number(venta.devolucion_transferencia).toFixed(1)}</p>
            )}
          </div>
        )}

        {pdfError && (
          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-center text-xs text-red-600">
            {pdfError}
          </p>
        )}

        <button
          onClick={onDescargarPDF}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-600"
        >
          <FileText className="h-4 w-4" />
          Descargar PDF simulado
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

export default function VentasPage() {
  const { usuario } = useAuth();
  const { stockVersion, notificarCambioStock } = useStockSync();
  const { empresa } = useConfiguracion();
  const esSoloLectura = usuario?.rol === 'Gerente';
  const [productos, setProductos] = useState([]);
  const [carrito, setCarrito] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);
  const [metodoPago, setMetodoPago] = useState('Efectivo');
  const [montoRecibido, setMontoRecibido] = useState('');
  const [metodoDigital, setMetodoDigital] = useState('');
  const [montoDigital, setMontoDigital] = useState('');
  const [dosDispositivos, setDosDispositivos] = useState(false);
  const [segundoMonto, setSegundoMonto] = useState('');
  const [segundoConfirmado, setSegundoConfirmado] = useState(null);
  const [efectivoMixto, setEfectivoMixto] = useState('');
  const [depositoConfirmado, setDepositoConfirmado] = useState(null);
  const [confirmarExcedente, setConfirmarExcedente] = useState(false);
  const operacionVenta = useRef(null);

  const [tipoComprobante, setTipoComprobante] = useState('BoletaSimple');
  const [tipoDocumento, setTipoDocumento] = useState('DNI');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombreDocumento, setNombreDocumento] = useState('');
  const [referenciaPrimer, setReferenciaPrimer] = useState('');
  const [referenciaSegundo, setReferenciaSegundo] = useState('');
  const [clienteRuc, setClienteRuc] = useState('');
  const [clienteRazonSocial, setClienteRazonSocial] = useState('');
  const [clienteDireccion, setClienteDireccion] = useState('');
  const [dniValidado, setDniValidado] = useState(null);
  const [rucValidado, setRucValidado] = useState(null);
  const [verificandoDni, setVerificandoDni] = useState(false);
  const [verificandoRuc, setVerificandoRuc] = useState(false);
  const [errorDni, setErrorDni] = useState('');
  const [errorRuc, setErrorRuc] = useState('');
  const consultaDniActual = useRef(0);
  const consultaRucActual = useRef(0);

  const [loading, setLoading] = useState(false);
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

  // undefined = todavía cargando, null = no tiene turno abierto, objeto = turno activo.
  // Esto es solo una guía de UX (deshabilitar el botón, mostrar el aviso antes de
  // intentar vender); la validación real e infranqueable vive en el backend
  // (venta.controller.js), así que aunque este estado quede desactualizado la
  // venta jamás se procesa sin turno.
  const [turnoActivo, setTurnoActivo] = useState(undefined);

  const lecturaProductos = useRef(0);
  const lecturaTurno = useRef(0);
  const [catalogoListo, setCatalogoListo] = useState(false);
  const cargarProductos = () => {
    const lectura = ++lecturaProductos.current;
    api.get('/productos/activos').then(({ data }) => {
      if (lectura !== lecturaProductos.current) return;
      if (!Array.isArray(data)) throw new Error('Catálogo incompleto');
      setProductos(data);
      setCatalogoListo(true);
    }).catch((err) => {
      if (lectura !== lecturaProductos.current) return;
      setCatalogoListo(false);
      setError(err.response?.data?.mensaje || 'Error al cargar productos');
    });
  };

  const cargarTurno = () => {
    if (esSoloLectura) return;
    const lectura = ++lecturaTurno.current;
    api.get('/caja/activo').then(({ data }) => {
      if (lectura === lecturaTurno.current) setTurnoActivo(data);
    }).catch(() => {
      if (lectura !== lecturaTurno.current) return;
      setTurnoActivo(undefined);
      setError('No se pudo verificar el turno. Vuelve a consultar la caja antes de cobrar.');
    });
  };

  useEffect(() => { cargarProductos(); }, [stockVersion]);
  useEffect(() => { cargarTurno(); }, [esSoloLectura, stockVersion]);

  // Mantiene buscarRef siempre actualizado para usarlo desde el scanner sin closures stale
  useEffect(() => { buscarRef.current = buscarPorCodigo; });

  // Devuelve el foco al campo de barras cuando el usuario hace clic fuera de un input
  useEffect(() => {
    if (esSoloLectura) return;
    const handler = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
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

  const buscarPorCodigo = async (codigoParam = null) => {
    const codigo = (codigoParam !== null ? codigoParam : codigoBarras).trim();
    if (!codigo || loading || modalComprobante || buscandoCodigo) return;
    setBuscandoCodigo(true);
    setError('');
    try {
      const { data } = await api.get(`/productos/codigo/${encodeURIComponent(codigo)}`);
      if (data.activo === false) {
        setError('El producto está desactivado');
      } else if (stockVendible(data) <= 0) {
        setError('El producto no tiene unidades vigentes disponibles.');
      } else {
        agregarAlCarrito(data);
        cargarProductos();
        setCodigoBarras('');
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
          p.marca?.toLowerCase().includes(q)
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

  // El borrador y la operación pertenecen a la misma pestaña y al mismo cajero.
  const carritoStorageKey = usuario ? `pos_carrito_${usuario.id}` : null;
  const ventaOperacionStorageKey = usuario ? `pos_operacion_venta_${usuario.id}` : null;
  const [turnoCarrito, setTurnoCarrito] = useState(null);
  const [borradorLeido, setBorradorLeido] = useState(null);

  useEffect(() => {
    if (!carritoStorageKey || esSoloLectura) return;
    try {
      const local = sessionStorage.getItem(carritoStorageKey);
      const anterior = local == null ? localStorage.getItem(carritoStorageKey) : null;
      const guardado = leerCarrito(local ?? anterior);
      setCarrito(guardado.items);
      setTurnoCarrito(guardado.turno);
      operacionVenta.current = sessionStorage.getItem(ventaOperacionStorageKey);
      if (anterior != null) {
        sessionStorage.setItem(carritoStorageKey, JSON.stringify(guardado));
        localStorage.removeItem(carritoStorageKey);
      }
    } catch { /* Sin almacenamiento se conserva el carrito en memoria. */ }
    setBorradorLeido(carritoStorageKey);
  }, [carritoStorageKey, ventaOperacionStorageKey, esSoloLectura]);

  useEffect(() => {
    if (!carritoStorageKey || borradorLeido !== carritoStorageKey || esSoloLectura) return;
    const turno = carrito.length ? turnoCarrito ?? turnoActivo?.id ?? null : null;
    if (turnoCarrito !== turno) setTurnoCarrito(turno);
    try {
      if (carrito.length && !ventaExitosa) {
        sessionStorage.setItem(carritoStorageKey, JSON.stringify({ items: carrito, turno }));
      } else sessionStorage.removeItem(carritoStorageKey);
    } catch { /* Almacenamiento bloqueado. */ }
  }, [carrito, carritoStorageKey, esSoloLectura, turnoActivo?.id, turnoCarrito, borradorLeido, ventaExitosa]);

  const revision = useMemo(() => revisarCarrito(carrito, productos, turnoCarrito, turnoActivo?.id),
    [carrito, productos, turnoCarrito, turnoActivo?.id]);
  const requiereRevision = catalogoListo && revision.cambios.length > 0;
  const actualizarCarrito = () => {
    setCarrito(revision.actualizado);
    setTurnoCarrito(turnoActivo?.id ?? null);
    setMontoRecibido('');
    setDepositoConfirmado(null);
    setSegundoConfirmado(null);
    setConfirmarExcedente(false);
    setError('');
  };

  // Agrega 1 unidad del producto (click rápido en la tarjeta o escaneo de
  // código de barras). Si el producto ya está en el carrito, solo incrementa
  // la cantidad de esa fila.
  const agregarAlCarrito = (producto) => {
    if (loading || modalComprobante || requiereRevision || stockVendible(producto) <= 0) return;
    setCarrito((prev) => {
      const existente = prev.find((item) => item.id === producto.id);
      if (existente) {
        const max = stockVendible(producto);
        return prev.map((item) =>
          item.id === producto.id
            ? { ...item, cantidad: Math.min(item.cantidad + 1, max || item.cantidad) }
            : item
        );
      }
      return [...prev, { ...producto, cantidad: 1 }];
    });
  };

  const cambiarCantidad = (id, nuevaCantidad) => {
    const prod = productos.find((p) => p.id === id);
    if (loading || !prod || stockVendible(prod) <= 0 || requiereRevision) return;
    setCarrito((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const max = stockVendible(prod);
        return { ...item, cantidad: Math.max(1, Math.min(nuevaCantidad, max)) };
      })
    );
  };

  const eliminarDelCarrito = (id) => {
    if (loading) return;
    setCarrito((prev) => prev.filter((item) => item.id !== id));
  };

  const precioInvalido = carrito.find((item) => {
    const precio = leerMonto(String(Number(item.precio)));
    return !Number.isFinite(precio) || precio <= 0;
  });
  const totalDecimos = precioInvalido ? null : carrito.reduce(
    (sum, item) => sum + Math.round(Number(item.precio) * 10) * item.cantidad, 0
  );
  const total = totalDecimos === null ? null : totalDecimos / 10;
  const totalExcedeMaximo = total > TOTAL_VENTA_MAX;
  const esDigital = metodoPago !== 'Efectivo';
  const yapeDividido = metodoDigital === 'Yape' && dosDispositivos;
  const primerImporte = leerMonto(montoDigital);
  const segundoImporte = yapeDividido ? leerMonto(segundoMonto) : 0;
  const primerDepositoDecimos = Math.round(primerImporte * 10);
  const digitalDecimos = primerDepositoDecimos + Math.round(segundoImporte * 10);
  const efectivoAplicado = metodoPago === 'Mixto' ? leerMonto(efectivoMixto) : 0;
  const saldoDigital = totalDecimos - Math.round(efectivoAplicado * 10);
  const diferenciaDigital = digitalDecimos - saldoDigital;
  const excedente = saldoDigital > 0 && diferenciaDigital > 0 ? diferenciaDigital / 10 : 0;
  const ambosImportesValidos = primerImporte > 0 && (!yapeDividido || segundoImporte > 0);
  const digitalExcedeMaximo = digitalDecimos > Math.round(TOTAL_VENTA_MAX * 10);
  const montosDigitalesValidos = totalDecimos !== null && saldoDigital > 0 &&
    ambosImportesValidos && !digitalExcedeMaximo &&
    (metodoPago !== 'Mixto' || efectivoAplicado > 0) &&
    (diferenciaDigital === 0 || (excedente > 0 && confirmarExcedente));
  const contextoDepositos = JSON.stringify([
    turnoActivo?.id, metodoPago, metodoDigital, efectivoMixto, total, yapeDividido,
    carrito.map(item => [item.id, item.ficha_venta, item.cantidad]),
  ]);
  useEffect(() => {
    setConfirmarExcedente(false);
    setDepositoConfirmado(null);
    setSegundoConfirmado(null);
  }, [contextoDepositos]);
  const datosPrimerDeposito = `${contextoDepositos}|${montoDigital}`;
  const datosSegundoDeposito = `${contextoDepositos}|${segundoMonto}`;
  const primeroConfirmado = depositoConfirmado === datosPrimerDeposito;
  const segundoVerificado = segundoConfirmado === datosSegundoDeposito;
  const referenciasValidas = referenciaValida(referenciaPrimer) &&
    (!yapeDividido || (referenciaValida(referenciaSegundo) &&
      normalizarDocumento(referenciaPrimer) !== normalizarDocumento(referenciaSegundo)));
  const pagoDigitalValido = Boolean(empresa.qrPago && metodoDigital && montosDigitalesValidos &&
    primeroConfirmado && (!yapeDividido || segundoVerificado) && referenciasValidas);
  const recibido = leerMonto(montoRecibido);
  const montoValido = Number.isFinite(recibido) && recibido <= MONTO_RECIBIDO_MAX;
  const vuelto = montoValido && totalDecimos !== null
    ? (Math.round(recibido * 10) - totalDecimos) / 10
    : null;

  // Efectivo disponible ahora mismo en el turno (apertura + movimientos en
  // efectivo) — solo una guía de UX, igual que turnoActivo: el backend
  // vuelve a validarlo con el turno bloqueado antes de aceptar la venta.
  const efectivoDisponibleTurno = () => {
    if (!turnoActivo?.movimientos) return null;
    return calcularMontosCaja(turnoActivo.movimientos).efectivo;
  };

  const efectivoDisponible = efectivoDisponibleTurno();
  const salidaEfectivo = esDigital ? Number((excedente - efectivoAplicado).toFixed(1)) : vuelto;
  const vueltoInsuficiente = salidaEfectivo > 0 && efectivoDisponible != null && efectivoDisponible < salidaEfectivo;

  // SUNAT: una boleta de más de S/ 700 debe identificar al comprador.
  const requiereIdentificacion = total !== null && exigeIdentificacion(total);
  const identificacionPendiente = requiereIdentificacion && tipoComprobante === 'BoletaSimple';

  const consultarDni = async () => {
    const dni = numeroDocumento;
    if (tipoDocumento !== 'DNI' || !/^\d{8}$/.test(dni)) {
      setErrorDni('Ingresa un DNI válido de 8 dígitos.');
      return;
    }

    const consulta = ++consultaDniActual.current;
    setVerificandoDni(true);
    setDniValidado(null);
    setNombreDocumento('');
    setErrorDni('');
    try {
      const { data } = await api.get(`/consulta/dni/${dni}`);
      if (consulta !== consultaDniActual.current) return;
      const dniConsultado = String(data.dni || data.numero_documento || data.document_number || '').replace(/\D/g, '');
      const nombreOficial = String(data.nombre_completo || data.full_name || '').trim().replace(/\s+/g, ' ');
      if (dniConsultado !== dni || !nombreValido(nombreOficial)) {
        setErrorDni('La consulta no confirmó una identidad válida para este DNI. Intenta nuevamente.');
        return;
      }
      setDniValidado({ dni, nombre: nombreOficial });
      setNombreDocumento(nombreOficial);
    } catch (err) {
      if (consulta === consultaDniActual.current) {
        setDniValidado(null);
        setErrorDni(err.response?.data?.mensaje || 'No se pudo validar el DNI en este momento.');
      }
    } finally {
      if (consulta === consultaDniActual.current) setVerificandoDni(false);
    }
  };

  const consultarRuc = async () => {
    const ruc = clienteRuc;
    if (!rucValido(ruc)) {
      setErrorRuc('Ingresa un RUC válido de 11 dígitos.');
      return;
    }

    const consulta = ++consultaRucActual.current;
    setVerificandoRuc(true);
    setRucValidado(null);
    setClienteRazonSocial('');
    setClienteDireccion('');
    setErrorRuc('');
    try {
      const { data } = await api.get(`/consulta/ruc/${ruc}`);
      if (consulta !== consultaRucActual.current) return;
      const rucConsultado = String(data.ruc || data.numero_documento || '').replace(/\D/g, '');
      const razonSocial = String(data.razon_social || '').trim().replace(/\s+/g, ' ');
      const direccion = String(data.direccion || '').trim().replace(/\s+/g, ' ');
      const estado = String(data.estado || '').trim().toUpperCase();
      const condicion = String(data.condicion || '').trim().toUpperCase();
      if (rucConsultado !== ruc || !razonSocial || !direccion) {
        setErrorRuc('La consulta SUNAT no devolvió una identidad completa para este RUC.');
        return;
      }
      if (estado !== 'ACTIVO' || condicion !== 'HABIDO') {
        setErrorRuc(`El RUC debe figurar ACTIVO y HABIDO (recibido: ${estado || 'sin estado'} / ${condicion || 'sin condición'}).`);
        return;
      }
      setRucValidado({ ruc, razonSocial, direccion, estado, condicion });
      setClienteRazonSocial(razonSocial);
      setClienteDireccion(direccion);
    } catch (err) {
      if (consulta === consultaRucActual.current) {
        setRucValidado(null);
        setErrorRuc(err.response?.data?.mensaje || 'No se pudo validar el RUC en este momento.');
      }
    } finally {
      if (consulta === consultaRucActual.current) setVerificandoRuc(false);
    }
  };

  const datosClienteValidos = () => {
    if (tipoComprobante === 'BoletaSimple') return !requiereIdentificacion;
    if (tipoComprobante === 'BoletaDocumento') {
      const documentoYNombreValidos = documentoValido(tipoDocumento, numeroDocumento) && nombreValido(nombreDocumento);
      if (!documentoYNombreValidos) return false;
      if (tipoDocumento === 'DNI') {
        return dniValidado?.dni === numeroDocumento && dniValidado.nombre === nombreDocumento;
      }
      return true;
    }
    if (tipoComprobante === 'Factura') {
      return rucValido(clienteRuc) && razonSocialValida(clienteRazonSocial) && direccionValida(clienteDireccion) &&
        rucValidado?.ruc === clienteRuc && rucValidado.razonSocial === clienteRazonSocial && rucValidado.direccion === clienteDireccion;
    }
    return false;
  };

  // Mientras se confirma el turno, solo se permite preparar el carrito.
  const sinTurno = !esSoloLectura && turnoActivo === null;

  const puedeVender =
    !!turnoActivo?.id && catalogoListo && !requiereRevision && !buscandoCodigo &&
    carrito.length > 0 &&
    !precioInvalido &&
    !totalExcedeMaximo &&
    (metodoPago !== 'Efectivo' || (vuelto !== null && vuelto >= 0)) &&
    !vueltoInsuficiente &&
    (!esDigital || pagoDigitalValido) &&
    datosClienteValidos();

  const resetear = () => {
    setCarrito([]);
    setTurnoCarrito(null);
    setMontoRecibido('');
    setMetodoDigital('');
    setMontoDigital('');
    setDosDispositivos(false);
    setSegundoMonto('');
    setSegundoConfirmado(null);
    setEfectivoMixto('');
    setDepositoConfirmado(null);
    setConfirmarExcedente(false);
    setMetodoPago('Efectivo');
    operacionVenta.current = null;
    if (ventaOperacionStorageKey) {
      try { sessionStorage.removeItem(ventaOperacionStorageKey); } catch { /* storage no disponible */ }
    }
    setVentaExitosa(null);
    setBusqueda('');
    setCategoriaFiltro('');
    setPaginaActual(1);
    setCodigoBarras('');
    setTipoComprobante('BoletaSimple');
    setTipoDocumento('DNI');
    setNumeroDocumento('');
    setNombreDocumento('');
    setReferenciaPrimer('');
    setReferenciaSegundo('');
    setClienteRuc('');
    setClienteRazonSocial('');
    setClienteDireccion('');
    setError('');
    setPdfError('');
    inputCodigoRef.current?.focus();
  };

  const realizarVenta = async () => {
    // Guardia síncrona (no basta con el `disabled={loading}` del botón):
    // dos clics en el mismo tick antes del re-render podían colarse los dos
    // y registrar la misma venta dos veces. Envuelve toda la función en un
    // try/finally externo para liberar el ref en cualquier salida temprana
    // (turno cerrado, vuelto insuficiente, datos de cliente inválidos, sin
    // stock), no solo al final del caso feliz.
    if (enviandoVentaRef.current || !turnoActivo?.id || !catalogoListo || requiereRevision || buscandoCodigo || modalComprobante) return;
    enviandoVentaRef.current = true;

    try {
      setError('');

      if (precioInvalido) {
        setError(`Corrige el precio de "${precioInvalido.nombre}" antes de cobrar. ${REGLA_MONTO}`);
        return;
      }

      if (totalExcedeMaximo || (esDigital && !pagoDigitalValido)) return;

      if (metodoPago === 'Efectivo' && (vuelto === null || vuelto < 0)) {
        setError(montoValido ? 'Monto recibido insuficiente.' : REGLA_MONTO);
        return;
      }

      if (vueltoInsuficiente) {
        setError(`Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/. ${efectivoDisponible.toFixed(2)}. Registra un ingreso en Caja antes de continuar.`);
        return;
      }

      if (!datosClienteValidos()) {
        if (identificacionPendiente) {
          setError(`Las compras mayores a S/ ${UMBRAL_IDENTIFICACION} requieren identificar al cliente o emitir factura con RUC.`);
        } else if (tipoComprobante === 'BoletaDocumento') {
          setError(`Revisa el número de ${TIPOS_DOCUMENTO[tipoDocumento].etiqueta} y los apellidos y nombres del cliente`);
        } else if (tipoComprobante === 'Factura') {
          setError('Revisa el RUC, la razón social y la dirección del comprador.');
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

      if (!puedeVender) return;
      setLoading(true);

      try {
        if (!operacionVenta.current && ventaOperacionStorageKey) {
          try { operacionVenta.current = sessionStorage.getItem(ventaOperacionStorageKey); } catch { /* storage no disponible */ }
        }
        operacionVenta.current ??= crearIdOperacionCaja();
        if (ventaOperacionStorageKey) {
          try { sessionStorage.setItem(ventaOperacionStorageKey, operacionVenta.current); } catch { /* storage no disponible */ }
        }
        const body = {
          operacion_id: operacionVenta.current,
          turno_id: turnoActivo.id,
          metodo_pago: esDigital ? metodoDigital : 'Efectivo',
          total_esperado: total,
          monto_recibido: metodoPago === 'Efectivo' ? recibido : null,
          ...(esDigital && {
            ...(yapeDividido ? {
              depositos_yape: [
                { monto: primerImporte, verificado: primeroConfirmado, referencia: normalizarDocumento(referenciaPrimer) },
                { monto: segundoImporte, verificado: segundoVerificado, referencia: normalizarDocumento(referenciaSegundo) },
              ],
            } : { monto_digital: primerImporte, pago_digital_verificado: primeroConfirmado, referencia_digital: normalizarDocumento(referenciaPrimer) }),
            monto_efectivo: efectivoAplicado,
            devolucion_transferencia: excedente,
          }),
          items: carrito.map((item) => ({
            producto_id: item.id,
            ficha_venta: item.ficha_venta,
            cantidad: item.cantidad,
          })),
          tipo_comprobante: tipoComprobante === 'Factura' ? 'Factura' : 'Boleta',
          ...(tipoComprobante === 'BoletaDocumento' && {
            cliente_tipo_documento: tipoDocumento,
            cliente_numero_documento: normalizarDocumento(numeroDocumento),
            cliente_nombre: nombreDocumento.trim(),
          }),
          ...(tipoComprobante === 'Factura' && {
            cliente_ruc: clienteRuc,
            cliente_razon_social: clienteRazonSocial.trim(),
            cliente_direccion: clienteDireccion.trim(),
          }),
        };

        const { data } = await api.post('/ventas', body);
        // El cobro ya quedó registrado aunque se recargue la pantalla antes de cerrar el modal.
        try {
          sessionStorage.removeItem(carritoStorageKey);
          sessionStorage.removeItem(ventaOperacionStorageKey);
        } catch { /* Almacenamiento bloqueado. */ }
        operacionVenta.current = null;
        setVentaExitosa(data);
        setModalComprobante(true);
        generarYDescargarComprobante(data);
        notificarCambioStock();
      } catch (err) {
        cargarProductos();
        cargarTurno();
        if (!err.response) {
          setError('Sin respuesta del servidor. Verifique si la venta fue registrada antes de reintentar.');
        } else {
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
      await generarComprobantePDF(venta);
    } catch (err) {
      setPdfError(err.message || 'Error al generar el comprobante PDF');
    }
  };

  const descargarPDF = async () => {
    if (!ventaExitosa) return;
    try {
      const { data } = await api.get(`/ventas/${ventaExitosa.id}`);
      if (data.estado === 'Anulada') {
        setPdfError('La venta fue anulada. Consulta el historial antes de continuar.');
        return;
      }
      await generarYDescargarComprobante(data);
    } catch {
      setPdfError('No se pudo verificar el estado de la venta. Reintenta desde el historial.');
    }
  };

  const cerrarComprobante = () => {
    setModalComprobante(false);
    resetear();
  };

  return (
    <div className="flex h-full gap-4">
      <div className="flex-1 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-gray-800">Punto de Venta</h1>
          {esSoloLectura && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-700">
              Modo consulta
            </span>
          )}
        </div>

        {sinTurno && (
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

        {!esSoloLectura && (
          <>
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
          </>
        )}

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
                      S/. {Number(item.precio).toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => cambiarCantidad(item.id, item.cantidad - 1)}
                          className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          value={item.cantidad}
                          min={1}
                          max={stockVendible(productos.find(p => p.id === item.id)) || item.cantidad}
                          onChange={(e) => {
                            const valor = e.target.value;
                            if (valor === '' || /^\d+$/.test(valor)) cambiarCantidad(item.id, Number(valor) || 1);
                          }}
                          className="w-12 rounded border border-gray-200 py-1 text-center text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                        />
                        <button
                          onClick={() => cambiarCantidad(item.id, item.cantidad + 1)}
                          className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">
                      S/. {(item.precio * item.cantidad).toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => eliminarDelCarrito(item.id)}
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

        {carrito.length > 0 && (
          <div className="text-right text-xl font-bold text-gray-800">
            Total {total === null ? '--' : `S/ ${total.toFixed(1)}`}
          </div>
        )}

        <button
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
                            : esSoloLectura
                              ? 'border-gray-200 bg-white'
                              : enCarrito
                                ? 'border-indigo-300 bg-indigo-50 shadow-sm'
                                : 'border-gray-200 bg-white hover:border-indigo-200 hover:shadow-sm'
                      } ${!esSoloLectura && !sinStock ? 'cursor-pointer transition-all' : ''}`}
                      onClick={() => !esSoloLectura && !sinStock && agregarAlCarrito(p)}
                      title={vencidoTotal ? 'Todo el stock de este producto está vencido' : vencidoParcial ? `Solo ${disponible} unidad(es) vigente(s); el resto está vencido` : undefined}
                    >
                      <span className="font-medium text-gray-800 leading-tight">{p.nombre}</span>
                      <span className="mt-0.5 text-gray-400 text-xs">{p.marca}</span>
                      <div className="mt-2 flex w-full items-center justify-between">
                        <span className="font-semibold text-indigo-600">
                          S/. {Number(p.precio).toFixed(2)}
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
                  onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                  disabled={paginaSegura <= 1}
                  className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </button>
                {Array.from({ length: totalPaginas }, (_, i) => i + 1).map((pag) => (
                  <button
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

      {esSoloLectura ? (
        <div className="w-80">
          <div className="sticky top-4 rounded-2xl border border-gray-100 bg-amber-50 p-5 shadow-sm">
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <span className="text-3xl">🔍</span>
              <p className="text-sm font-medium text-amber-800">Modo consulta</p>
              <p className="text-xs text-amber-600">
                Puedes navegar los productos, pero no realizar ventas.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="w-80">
          <div className="sticky top-4 space-y-3">
            <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <h3 className="mb-3 font-semibold text-gray-700">Resumen de Venta</h3>
              <hr className="border-gray-100" />
              {requiereRevision && !modalComprobante && (
                <div role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  <strong>Revisa el carrito</strong>
                  <ul className="my-2 max-h-32 list-disc overflow-auto break-words pl-4">
                    {revision.cambios.map((texto, i) => <li key={i}>{texto}</li>)}
                  </ul>
                  <button type="button" disabled={loading} onClick={actualizarCarrito}
                    className="font-semibold underline">Aplicar cambios y revisar pago</button>
                </div>
              )}
              {(!catalogoListo || turnoActivo === undefined) && (
                <button type="button" className="mt-2 text-sm font-medium text-indigo-700 underline"
                  onClick={() => { cargarProductos(); cargarTurno(); }}>Volver a verificar el catálogo y la caja</button>
              )}

              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-gray-500">Subtotal</span>
                  <span className="text-gray-800">{total === null ? '--' : `S/ ${total.toFixed(1)}`}</span>
                </div>
                <div className="flex items-center justify-between text-lg font-bold text-gray-800">
                  <span>Total</span>
                  <span>{total === null ? '--' : `S/ ${total.toFixed(1)}`}</span>
                </div>
              </div>

              <hr className="my-3 border-gray-100" />

              <div className="mb-3">
                <label className="mb-1 block text-sm font-medium text-gray-700">Tipo de comprobante</label>
                <select
                  value={tipoComprobante}
                  aria-label="Tipo de comprobante"
                  onChange={(e) => {
                    setTipoComprobante(e.target.value);
                    setTipoDocumento('DNI');
                    setNumeroDocumento('');
                    setNombreDocumento('');
                    setClienteRuc('');
                    setClienteRazonSocial('');
                    setClienteDireccion('');
                    consultaDniActual.current += 1;
                    consultaRucActual.current += 1;
                    setDniValidado(null);
                    setRucValidado(null);
                    setVerificandoDni(false);
                    setVerificandoRuc(false);
                    setErrorDni('');
                    setErrorRuc('');
                    setError('');
                  }}
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                >
                  <option value="BoletaSimple">Boleta simple</option>
                  <option value="BoletaDocumento">Boleta con documento</option>
                  <option value="Factura">Factura</option>
                </select>
                <p className="mt-1 text-xs text-slate-600">
                  PDF simulado sin valor tributario. El DNI y el RUC se validan con el servicio configurado; el comprobante no se envía a SUNAT.
                </p>
              </div>

              {identificacionPendiente && (
                <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Para compras mayores a S/ {UMBRAL_IDENTIFICACION}, selecciona boleta con documento o factura.
                </p>
              )}

              {tipoComprobante === 'BoletaDocumento' && (
                <div className="mb-3">
                  <label className="mb-1 block text-sm font-medium text-gray-700">Tipo de documento</label>
                  <select
                    aria-label="Tipo de documento"
                    value={tipoDocumento}
                    onChange={(e) => {
                      consultaDniActual.current += 1;
                      setTipoDocumento(e.target.value);
                      setNumeroDocumento('');
                      setNombreDocumento('');
                      setDniValidado(null);
                      setVerificandoDni(false);
                      setErrorDni('');
                    }}
                    className="mb-3 w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    {Object.entries(TIPOS_DOCUMENTO).map(([clave, { etiqueta }]) => (
                      <option key={clave} value={clave}>{etiqueta}</option>
                    ))}
                  </select>
                </div>
              )}

              {tipoComprobante === 'BoletaDocumento' && (
                <div className="mb-3 space-y-2">
                  <input
                    type="text"
                    aria-label="Número de documento"
                    inputMode={tipoDocumento === 'DNI' ? 'numeric' : 'text'}
                    value={numeroDocumento}
                    onChange={(e) => {
                      setNumeroDocumento(tipoDocumento === 'DNI'
                        ? e.target.value.replace(/\D/g, '').slice(0, 8)
                        : e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15));
                      setNombreDocumento('');
                      consultaDniActual.current += 1;
                      setDniValidado(null);
                      setVerificandoDni(false);
                      setErrorDni('');
                    }}
                    placeholder={tipoDocumento === 'DNI' ? 'DNI de 8 dígitos' : 'Número de documento'}
                    className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  {numeroDocumento && !documentoValido(tipoDocumento, numeroDocumento) && (
                    <p className="text-xs text-red-600">Revisa el formato del documento.</p>
                  )}
                  {tipoDocumento === 'DNI' && (
                    <button
                      type="button"
                      onClick={consultarDni}
                      disabled={!/^\d{8}$/.test(numeroDocumento) || verificandoDni}
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {verificandoDni && <Loader2 className="h-4 w-4 animate-spin" />}
                      {verificandoDni ? 'Consultando RENIEC…' : 'Consultar DNI en RENIEC'}
                    </button>
                  )}
                  <input
                    type="text"
                    aria-label="Apellidos y nombres"
                    value={nombreDocumento}
                    maxLength={150}
                    onChange={(e) => setNombreDocumento(e.target.value)}
                    readOnly={tipoDocumento === 'DNI'}
                    placeholder="Apellidos y nombres"
                    className={`w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 ${tipoDocumento === 'DNI' ? 'bg-slate-50 text-slate-700' : ''}`}
                  />
                  {tipoDocumento === 'DNI' && dniValidado?.dni === numeroDocumento && (
                    <p className="text-xs text-emerald-700">Identidad confirmada por RENIEC. Los nombres están bloqueados.</p>
                  )}
                  {tipoDocumento !== 'DNI' && (
                    <p className="text-xs text-slate-600">Para este documento, ingresa los nombres manualmente; la consulta RENIEC disponible valida DNI.</p>
                  )}
                  {errorDni && <p className="text-xs text-red-600">{errorDni}</p>}
                  {nombreDocumento && !nombreValido(nombreDocumento) && (
                    <p className="text-xs text-red-600">Escribe los nombres y apellidos sin números, con al menos 3 caracteres.</p>
                  )}
                </div>
              )}

              {tipoComprobante === 'Factura' && (
                <div className="mb-3 space-y-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="RUC del comprador"
                    value={clienteRuc}
                    onChange={(e) => {
                      setClienteRuc(e.target.value.replace(/\D/g, '').slice(0, 11));
                      setClienteRazonSocial('');
                      setClienteDireccion('');
                      consultaRucActual.current += 1;
                      setRucValidado(null);
                      setVerificandoRuc(false);
                      setErrorRuc('');
                    }}
                    placeholder="RUC del comprador (11 dígitos)"
                    className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  {clienteRuc && !rucValido(clienteRuc) && (
                    <p className="text-xs text-red-600">Revisa los 11 dígitos del RUC y el dígito verificador.</p>
                  )}
                  <button
                    type="button"
                    onClick={consultarRuc}
                    disabled={!rucValido(clienteRuc) || verificandoRuc}
                    className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {verificandoRuc && <Loader2 className="h-4 w-4 animate-spin" />}
                    {verificandoRuc ? 'Consultando SUNAT…' : 'Consultar RUC en SUNAT'}
                  </button>
                  <input
                    type="text"
                    aria-label="Razón social"
                    value={clienteRazonSocial}
                    maxLength={150}
                    readOnly
                    placeholder="Razón social o nombre completo"
                    className="w-full rounded-lg border border-gray-200 bg-slate-50 px-4 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  {clienteRazonSocial && !razonSocialValida(clienteRazonSocial) && (
                    <p className="text-xs text-red-600">Revisa la razón social. Debe incluir letras y al menos 2 caracteres.</p>
                  )}
                  <input
                    type="text"
                    aria-label="Dirección del comprador"
                    value={clienteDireccion}
                    maxLength={200}
                    readOnly
                    placeholder="Dirección del comprador"
                    className="w-full rounded-lg border border-gray-200 bg-slate-50 px-4 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  {rucValidado?.ruc === clienteRuc && (
                    <p className="text-xs text-emerald-700">RUC {rucValidado.estado} y {rucValidado.condicion}. Razón social y domicilio fiscal bloqueados.</p>
                  )}
                  {errorRuc && <p className="text-xs text-red-600">{errorRuc}</p>}
                  {clienteDireccion && !direccionValida(clienteDireccion) && (
                    <p className="text-xs text-red-600">Revisa la dirección. Debe incluir letras y al menos 3 caracteres.</p>
                  )}
                </div>
              )}

              <select
                value={metodoPago}
                aria-label="Método de pago"
                onChange={(e) => {
                  setMetodoPago(e.target.value);
                  setDepositoConfirmado(null);
                  setSegundoConfirmado(null);
                  setConfirmarExcedente(false);
                }}
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                <option value="Efectivo">Efectivo</option>
                <option value="Digital">Pago digital</option>
                <option value="Mixto">Efectivo + pago digital</option>
              </select>

              {esDigital && !precioInvalido && !totalExcedeMaximo && (
                <div className="mt-3 space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm">
                  {empresa.qrPago ? (
                    <div className="text-center">
                      <img src={empresa.qrPago} alt="QR de cobro del negocio" className="mx-auto h-48 w-48 rounded-lg bg-white object-contain p-2" />
                      <p className="mt-2 text-gray-600">El cliente escanea el QR. Verifica el depósito en el celular del negocio.</p>
                      {saldoDigital > 0 && <p className="font-semibold text-violet-800">Importe a transferir · S/ {(saldoDigital / 10).toFixed(1)}</p>}
                    </div>
                  ) : (
                    <p className="text-amber-800">El administrador debe cargar el QR del negocio en Configuración.</p>
                  )}
                  {metodoPago === 'Mixto' && (
                    <label className="block">
                      <span className="mb-1 block font-medium">Efectivo (S/)</span>
                      <input {...propsMonto(efectivoMixto, (valor) => {
                        setEfectivoMixto(valor);
                        setDepositoConfirmado(null);
                        setSegundoConfirmado(null);
                        setConfirmarExcedente(false);
                      })} placeholder="0.0" className="w-full rounded-lg border border-gray-200 px-3 py-2" />
                    </label>
                  )}
                  <label className="block">
                    <span className="mb-1 block font-medium">App que usó el cliente</span>
                    <select value={metodoDigital} onChange={(e) => {
                      setMetodoDigital(e.target.value);
                      setDepositoConfirmado(null);
                      setSegundoConfirmado(null);
                      setDosDispositivos(false);
                      setSegundoMonto('');
                      setConfirmarExcedente(false);
                    }} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2">
                      <option value="">Selecciona la app</option>
                      <option value="Yape">Yape</option>
                      <option value="Plin">Plin</option>
                    </select>
                  </label>
                  {metodoDigital === 'Yape' && (
                    <label className="flex items-start gap-2 font-medium">
                      <input type="checkbox" checked={yapeDividido} onChange={(e) => {
                        setDosDispositivos(e.target.checked);
                        setSegundoMonto('');
                        setDepositoConfirmado(null);
                        setSegundoConfirmado(null);
                        setConfirmarExcedente(false);
                      }} />
                      Pago Yape desde dos celulares
                    </label>
                  )}
                  {yapeDividido && (
                    <p className="text-gray-700">Los dos celulares escanean el mismo QR. En la cuenta del negocio, verifica que aparezcan dos operaciones distintas, aunque los montos sean iguales.</p>
                  )}
                  <label className="block">
                    <span className="mb-1 block font-medium">
                      {yapeDividido ? 'Primer depósito Yape (S/)' : `Monto recibido por ${metodoDigital || 'transferencia'} (S/)`}
                    </span>
                    <input {...propsMonto(montoDigital, (valor) => {
                      setMontoDigital(valor);
                      setDepositoConfirmado(null);
                      setConfirmarExcedente(false);
                    })} placeholder="0.0" className="w-full rounded-lg border border-gray-200 px-3 py-2" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-medium">{yapeDividido ? 'Nº de operación del primer depósito' : 'Nº de operación'}</span>
                    <input type="text" value={referenciaPrimer} maxLength={30}
                      onChange={(e) => { setReferenciaPrimer(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setDepositoConfirmado(null); }}
                      placeholder="Como aparece en la app del negocio" className="w-full rounded-lg border border-gray-200 px-3 py-2" />
                  </label>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" checked={primeroConfirmado}
                      disabled={!empresa.qrPago || !metodoDigital || !(primerImporte > 0)}
                      onChange={(e) => setDepositoConfirmado(e.target.checked ? datosPrimerDeposito : null)}
                    />
                    {yapeDividido ? 'Confirmo el primer depósito en la cuenta del negocio' : 'Confirmo que vi el depósito en la cuenta del negocio'}
                  </label>
                  {yapeDividido && (
                    <>
                      <label className="block">
                        <span className="mb-1 block font-medium">Segundo depósito Yape (S/)</span>
                        <input {...propsMonto(segundoMonto, (valor) => {
                          setSegundoMonto(valor);
                          setSegundoConfirmado(null);
                          setConfirmarExcedente(false);
                        })} placeholder="0.0" className="w-full rounded-lg border border-gray-200 px-3 py-2" />
                      </label>
                      <label className="block">
                        <span className="mb-1 block font-medium">Nº de operación del segundo depósito</span>
                        <input type="text" value={referenciaSegundo} maxLength={30}
                          onChange={(e) => { setReferenciaSegundo(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setSegundoConfirmado(null); }}
                          className="w-full rounded-lg border border-gray-200 px-3 py-2" />
                      </label>
                      <label className="flex items-start gap-2">
                        <input type="checkbox" checked={segundoVerificado}
                          disabled={!empresa.qrPago || !(segundoImporte > 0)}
                          onChange={(e) => setSegundoConfirmado(e.target.checked ? datosSegundoDeposito : null)}
                        />
                        Confirmo un segundo depósito distinto en la cuenta del negocio
                      </label>
                    </>
                  )}
                  {metodoPago === 'Mixto' && efectivoMixto && !(efectivoAplicado > 0 && saldoDigital > 0) && (
                    <p className="text-red-700">Ingresa un efectivo mayor a cero y menor al total. {REGLA_MONTO}</p>
                  )}
                  {((montoDigital && !(primerImporte > 0)) || (yapeDividido && segundoMonto && !(segundoImporte > 0))) && (
                    <p className="text-red-700">Cada depósito debe ser mayor a cero. {REGLA_MONTO}</p>
                  )}
                  {digitalExcedeMaximo && <p className="text-red-700">La suma de los depósitos excede el importe máximo.</p>}
                  {yapeDividido && primeroConfirmado && !segundoMonto && saldoDigital > primerDepositoDecimos && (
                    <p className="text-violet-800">Saldo por transferir · S/ {((saldoDigital - primerDepositoDecimos) / 10).toFixed(1)}</p>
                  )}
                  {diferenciaDigital < 0 && ambosImportesValidos && (
                    <p className="text-red-700">Faltan S/ {(-diferenciaDigital / 10).toFixed(1)} para completar la venta.</p>
                  )}
                  {excedente > 0 && (
                    <label className="flex items-start gap-2 text-amber-800">
                      <input type="checkbox" checked={confirmarExcedente} onChange={(e) => {
                        setConfirmarExcedente(e.target.checked);
                      }} />
                      Registrar devolución en efectivo de S/ {excedente.toFixed(1)} por transferencia de más
                    </label>
                  )}
                  {confirmarExcedente && excedente > 0 && (
                    <p className="text-violet-800">Pago digital aplicado · S/ {(saldoDigital / 10).toFixed(1)}</p>
                  )}
                  {vueltoInsuficiente && <p className="text-red-700">Efectivo insuficiente para entregar el excedente.</p>}
                </div>
              )}

              {metodoPago === 'Efectivo' && !precioInvalido && (
                <div className="mt-3 space-y-2">
                  <div className="relative">
                    <Banknote className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                    <input
                      {...propsMonto(montoRecibido, setMontoRecibido)}
                      aria-invalid={Boolean(montoRecibido && !montoValido)}
                      placeholder="Monto recibido (ej. 10.1)"
                      className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                  </div>
                  {montoRecibido && !montoValido && (
                    <p className="text-xs text-red-600">{REGLA_MONTO} El monto debe ser menor a S/ 1000000.</p>
                  )}
                  {vuelto !== null && (
                    <div className="flex items-center justify-between text-sm">
                      {vuelto >= 0 ? (
                        <>
                          <span className="text-gray-500">Vuelto</span>
                          <span className="font-medium text-green-600">S/. {vuelto.toFixed(1)}</span>
                        </>
                      ) : (
                        <>
                          <span className="font-medium text-red-500">Faltan</span>
                          <span className="font-bold text-red-500">S/. {Math.abs(vuelto).toFixed(1)}</span>
                        </>
                      )}
                    </div>
                  )}
                  {vueltoInsuficiente && (
                    <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Monto en caja insuficiente para el vuelto. Disponible: S/. {efectivoDisponible.toFixed(2)}
                    </div>
                  )}
                </div>
              )}

              {precioInvalido && (
                <p className="mt-3 text-sm text-red-600">
                  Corrige el precio de "{precioInvalido.nombre}" antes de cobrar. {REGLA_MONTO}
                </p>
              )}

              {totalExcedeMaximo && (
                <p className="mt-3 text-sm text-red-600">El total excede el importe máximo de una venta.</p>
              )}
              {error && (
                <div className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">
                  {error}
                  {error.includes('Este identificador ya corresponde a una solicitud de venta') && (
                    <button type="button" onClick={() => {
                      operacionVenta.current = null;
                      if (ventaOperacionStorageKey) {
                        try { sessionStorage.removeItem(ventaOperacionStorageKey); } catch { /* storage no disponible */ }
                      }
                      setError('Se generará otro identificador. Confirma en Historial que la solicitud anterior no creó una venta antes de volver a cobrar.');
                    }} className="mt-2 block font-semibold underline">
                      Revisé el historial y quiero iniciar otro cobro
                    </button>
                  )}
                </div>
              )}

              <button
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

              <button
                onClick={resetear}
                disabled={loading}
                className="mt-2 w-full rounded-lg border border-gray-200 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50"
              >
                Vaciar carrito
              </button>
            </div>

          </div>
        </div>
      )}
      {modalComprobante && ventaExitosa && (
        <ModalComprobante venta={ventaExitosa} pdfError={pdfError} onCerrar={cerrarComprobante} onDescargarPDF={descargarPDF} />
      )}

    </div>
  );
}
