import { useState, useEffect, useRef } from 'react';
import { Plus, Search, Pencil, UserX, UserCheck, X, Loader2, AlertTriangle, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { parsePhoneNumberFromString, getCountryCallingCode } from 'libphonenumber-js';
import api from '../../utils/axios';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';
import ConfirmDialog from '../../components/ConfirmDialog';
import Toast from '../../components/Toast';
import { useAuth } from '../../context/AuthContext';
import { rolSatisface } from '../../utils/roles';
import useToast from '../../hooks/useToast';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FACTORES_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

const PAISES_TELEFONO = [
  { code: 'PE', nombre: 'Perú' },
  { code: 'CO', nombre: 'Colombia' },
  { code: 'EC', nombre: 'Ecuador' },
  { code: 'BO', nombre: 'Bolivia' },
  { code: 'CL', nombre: 'Chile' },
  { code: 'AR', nombre: 'Argentina' },
  { code: 'BR', nombre: 'Brasil' },
  { code: 'MX', nombre: 'México' },
  { code: 'US', nombre: 'Estados Unidos' },
  { code: 'ES', nombre: 'España' },
  { code: 'CN', nombre: 'China' },
];

// Valida RUC peruano (11 dígitos, prefijo 10 o 20 y dígito verificador SUNAT Módulo 11),
// idéntico a server/utils/ruc.js.
function validarRucPeruUI(ruc) {
  const valor = String(ruc ?? '').trim();
  if (!/^\d{11}$/.test(valor)) {
    return { ok: false, ruc: null, error: 'El RUC debe tener exactamente 11 dígitos numéricos' };
  }
  if (!valor.startsWith('10') && !valor.startsWith('20')) {
    return { ok: false, ruc: null, error: 'El RUC debe iniciar con 10 (persona natural) o 20 (persona jurídica)' };
  }
  let suma = 0;
  for (let i = 0; i < 10; i += 1) {
    suma += Number(valor[i]) * FACTORES_RUC[i];
  }
  const complemento = 11 - (suma % 11);
  const digitoEsperado = complemento === 10 ? 0 : complemento === 11 ? 1 : complemento;
  if (Number(valor[10]) !== digitoEsperado) {
    return { ok: false, ruc: null, error: 'El RUC no es válido (dígito verificador SUNAT incorrecto)' };
  }
  return { ok: true, ruc: valor, error: null };
}

function esCancelacion(err) {
  return err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'AbortError';
}

// Valida el correo; string vacío se considera válido (el campo es opcional).
function validarCorreo(valor) {
  const v = valor.trim();
  if (!v) return { ok: true, valor: '' };
  return EMAIL_REGEX.test(v) ? { ok: true, valor: v } : { ok: false, error: 'Correo electrónico inválido' };
}

// Valida el celular contra las reglas de numeración reales del país elegido
// (misma librería que usan WhatsApp/Google); no confirma que la línea esté
// activa, pero sí que el número podría existir de verdad para ese país.
function validarCelular(numero, pais) {
  const v = numero.trim();
  if (!v) return { ok: true, valor: '' };
  const telefono = parsePhoneNumberFromString(v, pais);
  if (!telefono || !telefono.isValid()) {
    return { ok: false, error: `Número de celular inválido para ${PAISES_TELEFONO.find((p) => p.code === pais)?.nombre || pais}` };
  }
  return { ok: true, valor: telefono.number };
}

function ModalProveedor({ abierto, onCerrar, onGuardar, proveedorEditando, proveedores }) {
  const [nombre, setNombre] = useState('');
  const [ruc, setRuc] = useState('');
  const [tipoContacto, setTipoContacto] = useState('celular');
  const [paisCelular, setPaisCelular] = useState('PE');
  const [numeroCelular, setNumeroCelular] = useState('');
  const [correoContacto, setCorreoContacto] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorRuc, setErrorRuc] = useState('');
  const [errorContacto, setErrorContacto] = useState('');
  const [verificandoRuc, setVerificandoRuc] = useState(false);
  const [rucValidado, setRucValidado] = useState(false);
  const [razonSocialRuc, setRazonSocialRuc] = useState('');
  const [nombreBloqueado, setNombreBloqueado] = useState(false);
  // Estados de consulta SUNAT (DEC-PRV-20):
  // 'inicial' | 'verificado' | 'bloqueado' | 'no_disponible'
  const [estadoConsulta, setEstadoConsulta] = useState('inicial');
  const [altaManual, setAltaManual] = useState(false);
  const [motivoAltaManual, setMotivoAltaManual] = useState('');
  const consultaAbortRef = useRef(null);
  const consultaSeqRef = useRef(0);
  const esCreacion = !proveedorEditando;

  useEffect(() => {
    if (abierto) {
      consultaAbortRef.current?.abort();
      consultaSeqRef.current += 1;
      setNombre(proveedorEditando?.nombre || '');
      setRuc(proveedorEditando?.ruc || '');

      const c = proveedorEditando?.contacto || '';
      if (c.includes('@')) {
        setTipoContacto('correo');
        setCorreoContacto(c);
        setPaisCelular('PE');
        setNumeroCelular('');
      } else {
        const telefono = c ? parsePhoneNumberFromString(c) : null;
        setTipoContacto('celular');
        setPaisCelular(telefono?.country || 'PE');
        setNumeroCelular(telefono ? telefono.nationalNumber : c.replace(/\D/g, ''));
        setCorreoContacto('');
      }

      // Un proveedor ya guardado conserva su estado; solo se exige re-verificación si cambia el RUC.
      const esPendientePrevio =
        proveedorEditando?.alta_manual ||
        proveedorEditando?.verificacion_sunat_estado === 'pendiente_verificacion';
      setRucValidado(!esCreacion);
      setNombreBloqueado(!esCreacion && !esPendientePrevio);
      setRazonSocialRuc('');
      setEstadoConsulta(esCreacion ? 'inicial' : (esPendientePrevio ? 'inicial' : 'verificado'));
      setAltaManual(false);
      setMotivoAltaManual('');
      setVerificandoRuc(false);
      setError('');
      setErrorRuc('');
      setErrorContacto('');
    } else {
      consultaAbortRef.current?.abort();
      consultaSeqRef.current += 1;
    }

    return () => {
      consultaAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, proveedorEditando]);

  if (!abierto) return null;

  const verificarRuc = async () => {
    setError('');
    setErrorRuc('');
    setRucValidado(false);
    setNombreBloqueado(false);
    setRazonSocialRuc('');
    setAltaManual(false);
    setMotivoAltaManual('');

    const validacion = validarRucPeruUI(ruc);
    if (!validacion.ok) {
      setEstadoConsulta('bloqueado');
      setErrorRuc(validacion.error);
      return;
    }

    consultaAbortRef.current?.abort();
    const controller = new AbortController();
    consultaAbortRef.current = controller;
    const seq = ++consultaSeqRef.current;

    setEstadoConsulta('inicial');
    setVerificandoRuc(true);

    try {
      const { data } = await api.get(`/consulta/ruc/${validacion.ruc}`, {
        signal: controller.signal,
      });
      if (seq !== consultaSeqRef.current || controller.signal.aborted) return;

      const estado = typeof data?.estado === 'string' ? data.estado.trim().toUpperCase() : '';
      const condicion = typeof data?.condicion === 'string' ? data.condicion.trim().toUpperCase() : '';

      if (estado !== 'ACTIVO') {
        setEstadoConsulta('bloqueado');
        setErrorRuc(
          data?.estado
            ? `RUC no habilitado en SUNAT (estado: ${data.estado}). No se puede registrar este proveedor.`
            : 'SUNAT no confirmó el estado ACTIVO del RUC. No se puede registrar este proveedor.'
        );
        return;
      }

      if (condicion !== 'HABIDO') {
        setEstadoConsulta('bloqueado');
        setErrorRuc(
          data?.condicion
            ? `RUC con domicilio no habilitado en SUNAT (condición: ${data.condicion}). No se puede registrar este proveedor.`
            : 'SUNAT no confirmó la condición HABIDO del RUC. No se puede registrar este proveedor.'
        );
        return;
      }

      const razonSocial = (data?.razon_social || data?.nombre || '').trim();
      setRazonSocialRuc(razonSocial);
      setRucValidado(true);
      setEstadoConsulta('verificado');
      if (razonSocial) {
        setNombre(razonSocial);
        setNombreBloqueado(true);
      }
    } catch (err) {
      if (esCancelacion(err) || seq !== consultaSeqRef.current) return;

      const status = err.response?.status;
      const codigo = err.response?.data?.codigo;
      const mensajeSrv = err.response?.data?.mensaje;

      // Indisponibilidad real del servicio SUNAT (503/502/504, código explícito o error de red/timeout)
      const esIndisponible =
        !err.response ||
        status === 503 ||
        status === 502 ||
        status === 504 ||
        codigo === 'SUNAT_NO_DISPONIBLE';

      if (esIndisponible) {
        setEstadoConsulta('no_disponible');
        setErrorRuc('');
        setNombreBloqueado(false);
        return;
      }

      // 404 (no encontrado) u otro rechazo definitivo: bloqueo estricto sin bypass manual
      setEstadoConsulta('bloqueado');
      setErrorRuc(mensajeSrv || 'RUC no encontrado en SUNAT. No se puede registrar este proveedor.');
    } finally {
      if (seq === consultaSeqRef.current) {
        setVerificandoRuc(false);
      }
    }
  };

  const puedeEnviarManual =
    estadoConsulta === 'no_disponible' &&
    altaManual &&
    motivoAltaManual.trim().length >= 5 &&
    nombre.trim().length > 0;

  const rucNoCambioEnEdicion = !esCreacion && ruc === proveedorEditando?.ruc;
  const puedeGuardar = !loading && !verificandoRuc && !errorContacto && (rucValidado || puedeEnviarManual || rucNoCambioEnEdicion);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validacionRuc = validarRucPeruUI(ruc);
    if (!validacionRuc.ok) {
      setErrorRuc(validacionRuc.error);
      return;
    }

    if (!rucValidado && !rucNoCambioEnEdicion) {
      if (estadoConsulta === 'no_disponible') {
        if (!altaManual) {
          setError('Activa la opción de alta manual excepcional e indica el motivo para continuar.');
          return;
        }
        if (motivoAltaManual.trim().length < 5) {
          setError('El motivo del alta manual excepcional debe tener al menos 5 caracteres.');
          return;
        }
      } else {
        setErrorRuc('Debes verificar el RUC con SUNAT antes de continuar');
        return;
      }
    }

    const resultadoContacto = tipoContacto === 'correo'
      ? validarCorreo(correoContacto)
      : validarCelular(numeroCelular, paisCelular);
    if (!resultadoContacto.ok) {
      setErrorContacto(resultadoContacto.error);
      return;
    }
    setErrorContacto('');

    const nombreLimpio = nombre.trim();
    if (!nombreLimpio) {
      setError('El nombre no puede estar vacío');
      return;
    }

    const duplicado = proveedores?.some(
      (p) => p.id !== proveedorEditando?.id && p.nombre.trim().toLowerCase() === nombreLimpio.toLowerCase()
    );
    if (duplicado) {
      setError('Ya existe un proveedor con ese nombre');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        nombre: nombreLimpio,
        ruc: validacionRuc.ruc,
        contacto: resultadoContacto.valor,
      };
      if (estadoConsulta === 'no_disponible' && altaManual) {
        payload.alta_manual = true;
        payload.motivo_alta_manual = motivoAltaManual.trim();
      }

      if (esCreacion) {
        await api.post('/proveedores', payload);
      } else {
        await api.put(`/proveedores/${proveedorEditando.id}`, payload);
      }
      onGuardar();
    } catch (err) {
      const status = err.response?.status;
      const codigo = err.response?.data?.codigo;
      const mensajeSrv = err.response?.data?.mensaje || err.response?.data?.message;

      if (status === 503 || codigo === 'SUNAT_NO_DISPONIBLE') {
        setEstadoConsulta('no_disponible');
        setRucValidado(false);
        setNombreBloqueado(false);
        setError(mensajeSrv || 'Servicio de verificación SUNAT no disponible temporalmente.');
      } else {
        setError(mensajeSrv || 'Error al guardar');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 p-6 pb-4">
          <h2 className="text-lg font-bold text-gray-800">
            {esCreacion ? 'Nuevo Proveedor' : 'Editar Proveedor'}
          </h2>
          <button onClick={onCerrar} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-4 overflow-y-auto p-6">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">RUC (10 o 20)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={11}
                  value={ruc}
                  onChange={(e) => {
                    const nuevoRuc = e.target.value.replace(/\D/g, '');
                    consultaAbortRef.current?.abort();
                    consultaSeqRef.current += 1;
                    setVerificandoRuc(false);
                    setRuc(nuevoRuc);
                    setRucValidado(false);
                    setNombreBloqueado(false);
                    setRazonSocialRuc('');
                    setErrorRuc('');
                    setEstadoConsulta('inicial');
                    setAltaManual(false);
                    setMotivoAltaManual('');
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), verificarRuc())}
                  required
                  placeholder="10XXXXXXXXX o 20XXXXXXXXX"
                  className="flex-1 rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="button"
                  onClick={verificarRuc}
                  disabled={ruc.length !== 11 || verificandoRuc}
                  title="Verificar RUC en SUNAT"
                  className="rounded-lg bg-indigo-500 px-3 py-2 text-white transition-colors hover:bg-indigo-600 disabled:opacity-50"
                >
                  {verificandoRuc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </button>
              </div>

              {estadoConsulta === 'verificado' && razonSocialRuc && (
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>SUNAT verificado (ACTIVO · HABIDO): <b>{razonSocialRuc}</b></span>
                </div>
              )}

              {estadoConsulta === 'bloqueado' && errorRuc && (
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{errorRuc}</span>
                </div>
              )}

              {estadoConsulta !== 'bloqueado' && errorRuc && (
                <p className="mt-1 text-xs text-red-500">{errorRuc}</p>
              )}

              {estadoConsulta === 'no_disponible' && (
                <div className="mt-2 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-semibold">Servicio de verificación SUNAT no disponible temporalmente</p>
                      <p className="mt-0.5 text-amber-700">
                        Puedes reintentar la consulta o registrar el proveedor de manera excepcional indicando el motivo. Quedará marcado con <b>verificación pendiente</b>.
                      </p>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 font-medium text-amber-900">
                    <input
                      type="checkbox"
                      checked={altaManual}
                      onChange={(e) => {
                        setAltaManual(e.target.checked);
                        setError('');
                      }}
                      className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                    />
                    Registrar con alta manual excepcional (verificación pendiente)
                  </label>

                  {altaManual && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-amber-900">
                        Motivo del alta manual excepcional <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={2}
                        maxLength={255}
                        value={motivoAltaManual}
                        onChange={(e) => {
                          setMotivoAltaManual(e.target.value);
                          setError('');
                        }}
                        required
                        placeholder="Ej: Caída del servicio SUNAT al recibir mercadería urgente con guía de remisión"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <p className="mt-0.5 text-[11px] text-amber-700">
                        Mínimo 5 caracteres ({motivoAltaManual.trim().length}/255).
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Nombre / Razón Social</label>
              <input
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                readOnly={nombreBloqueado}
                required
                className={`w-full rounded-lg border px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                  nombreBloqueado ? 'border-gray-200 bg-gray-50 text-gray-600' : 'border-gray-200'
                }`}
              />
              {nombreBloqueado && (
                <p className="mt-1 text-xs text-gray-400">
                  Nombre oficial según SUNAT — no editable.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Contacto</label>
              <div className="mb-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => { setTipoContacto('celular'); setErrorContacto(''); }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    tipoContacto === 'celular'
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  Celular
                </button>
                <button
                  type="button"
                  onClick={() => { setTipoContacto('correo'); setErrorContacto(''); }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    tipoContacto === 'correo'
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  Correo
                </button>
              </div>

              {tipoContacto === 'celular' ? (
                <div className="flex gap-2">
                  <select
                    value={paisCelular}
                    onChange={(e) => { setPaisCelular(e.target.value); setErrorContacto(''); }}
                    className="rounded-lg border border-gray-200 px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    {PAISES_TELEFONO.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.nombre} (+{getCountryCallingCode(p.code)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={numeroCelular}
                    onChange={(e) => { setNumeroCelular(e.target.value.replace(/\D/g, '')); setErrorContacto(''); }}
                    onBlur={() => {
                      const r = validarCelular(numeroCelular, paisCelular);
                      setErrorContacto(r.ok ? '' : r.error);
                    }}
                    placeholder="Número de celular"
                    className="flex-1 rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>
              ) : (
                <input
                  type="text"
                  value={correoContacto}
                  onChange={(e) => { setCorreoContacto(e.target.value); setErrorContacto(''); }}
                  onBlur={() => {
                    const r = validarCorreo(correoContacto);
                    setErrorContacto(r.ok ? '' : r.error);
                  }}
                  placeholder="proveedor@ejemplo.com"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              )}
              {errorContacto && (
                <p className="mt-1 text-xs text-red-500">{errorContacto}</p>
              )}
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
              disabled={!puedeGuardar}
              className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600 disabled:opacity-50"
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

export default function ProveedoresPage() {
  const { usuario } = useAuth();
  const { toast, mostrarExito, mostrarError, cerrar } = useToast();
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [proveedorEditando, setProveedorEditando] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [confirmarEstado, setConfirmarEstado] = useState(null);

  const cargarProveedores = async (silencioso = false) => {
    if (!silencioso) setError('');
    try {
      const { data } = await api.get('/proveedores');
      setProveedores(Array.isArray(data) ? data : []);
      return true;
    } catch (err) {
      if (!silencioso) setError(err.response?.data?.mensaje || 'Error al cargar proveedores');
      return false;
    } finally {
      if (!silencioso) setLoading(false);
    }
  };

  useEffect(() => { cargarProveedores(); }, []);

  const abrirCrear = () => { setProveedorEditando(null); setModalAbierto(true); };
  const abrirEditar = (p) => { setProveedorEditando(p); setModalAbierto(true); };

  const handleGuardar = async () => {
    setModalAbierto(false);
    setProveedorEditando(null);
    const recargado = await cargarProveedores(true);
    if (!recargado) {
      mostrarError('Guardado correctamente, pero no se pudo actualizar la lista');
    }
  };

  const esActivo = (p) => p.activo === true || p.activo == null;
  const esVerificacionPendiente = (p) =>
    Boolean(p.alta_manual) || p.verificacion_sunat_estado === 'pendiente_verificacion';

  const toggleEstado = async () => {
    if (!confirmarEstado) return;
    const p = confirmarEstado;
    const activo = esActivo(p);
    const accion = activo ? 'desactivar' : 'reactivar';
    const participio = activo ? 'desactivado' : 'reactivado';
    setConfirmarEstado(null);

    try {
      await api.patch(`/proveedores/${p.id}/${accion}`);
    } catch (err) {
      mostrarError(err.response?.data?.mensaje || `Error al ${accion} proveedor`);
      return;
    }

    const recargado = await cargarProveedores(true);
    if (recargado) {
      mostrarExito(`Proveedor ${participio} correctamente`);
    } else {
      mostrarError(`Proveedor ${participio} correctamente, pero no se pudo actualizar la lista`);
    }
  };

  const filtrados = proveedores.filter((p) => {
    const coincideTexto =
      p.nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
      p.ruc?.toLowerCase().includes(busqueda.toLowerCase());
    const coincideEstado =
      filtroEstado === 'Todos' ||
      (filtroEstado === 'Activo' && esActivo(p)) ||
      (filtroEstado === 'Inactivo' && !esActivo(p));
    return coincideTexto && coincideEstado;
  });

  return (
    <div className="space-y-6">
      <Toast mensaje={toast.mensaje} tipo={toast.tipo} visible={toast.visible} onCerrar={cerrar} />
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Proveedores' }]} />

      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Proveedores</h1>
        <button
          onClick={abrirCrear}
          className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm text-white transition-colors hover:bg-indigo-600"
        >
          <Plus className="h-4 w-4" />
          Nuevo Proveedor
        </button>
      </div>

      <div className="flex flex-wrap gap-4">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por nombre o RUC..."
            className="w-full rounded-lg border border-gray-200 px-4 py-2 pl-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>

        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
        >
          <option value="Todos">Todos los estados</option>
          <option value="Activo">Activo</option>
          <option value="Inactivo">Inactivo</option>
        </select>
      </div>

      {loading ? (
        <Spinner texto="Cargando proveedores..." />
      ) : error ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => { setLoading(true); cargarProveedores(); }}
            className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
          >
            Reintentar
          </button>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-gray-400">
          {proveedores.length === 0
            ? 'No hay proveedores registrados'
            : 'No se encontraron proveedores para ese filtro'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-100 shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#6366f1] text-white">
                <th className="px-4 py-3 font-medium">Nombre</th>
                <th className="px-4 py-3 font-medium">RUC</th>
                <th className="px-4 py-3 font-medium">Contacto</th>
                <th className="px-4 py-3 font-medium">Verificación SUNAT</th>
                <th className="px-4 py-3 font-medium">Estado</th>
                <th className="px-4 py-3 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p, i) => {
                const pendiente = esVerificacionPendiente(p);
                return (
                <tr key={p.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-4 py-3 text-gray-800">{p.nombre}</td>
                  <td className="px-4 py-3 text-gray-500">{p.ruc}</td>
                  <td className="px-4 py-3">
                    {p.contacto ? (
                      <span className="text-gray-500">{p.contacto}</span>
                    ) : (
                      <span className="text-gray-400">&mdash;</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {pendiente ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Verificación pendiente
                        </span>
                        {p.motivo_alta_manual && (
                          <p className="text-xs text-gray-600">
                            <span className="font-medium">Motivo:</span> {p.motivo_alta_manual}
                          </p>
                        )}
                        {p.autorizadorManual?.nombre && (
                          <p className="text-xs text-gray-500">
                            <span className="font-medium">Autorizado por:</span> {p.autorizadorManual.nombre}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                        Verificado
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        esActivo(p)
                          ? 'bg-green-100 text-green-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {esActivo(p) ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => abrirEditar(p)}
                        className="rounded-lg p-1.5 text-[#6366f1] transition-colors hover:bg-indigo-50"
                        title="Editar"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {rolSatisface(usuario?.rol, ['Administrador']) && (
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
                            <UserX className="h-4 w-4" />
                          ) : (
                            <UserCheck className="h-4 w-4" />
                          )}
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
      )}

      <ModalProveedor
        abierto={modalAbierto}
        onCerrar={() => { setModalAbierto(false); setProveedorEditando(null); }}
        onGuardar={handleGuardar}
        proveedorEditando={proveedorEditando}
        proveedores={proveedores}
      />

      <ConfirmDialog
        abierto={!!confirmarEstado}
        titulo={confirmarEstado ? `${esActivo(confirmarEstado) ? 'Desactivar' : 'Reactivar'} proveedor` : ''}
        mensaje={confirmarEstado ? `¿Deseas ${esActivo(confirmarEstado) ? 'desactivar' : 'reactivar'} a ${confirmarEstado.nombre}?` : ''}
        onConfirmar={toggleEstado}
        onCancelar={() => setConfirmarEstado(null)}
        colorConfirmar={confirmarEstado && esActivo(confirmarEstado) ? '#ef4444' : '#10b981'}
      />
    </div>
  );
}
