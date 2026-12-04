import { useState, useEffect } from 'react';
import { Settings, Search, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import api from '../../utils/axios';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import { propsMonto, esMontoMultiploDiezCentimos } from '../../utils/format';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';

const FACTORES_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const REGIMENES_TRIBUTARIOS = ['NRUS', 'RER', 'RMT', 'Régimen General'];
const TELEFONO_REGEX = /^(9\d{8}|0\d{1,3}-?\d{6,7})$/;
const SERIE_BOLETA_REGEX = /^B\d{3}$/;
const SERIE_FACTURA_REGEX = /^F\d{3}$/;

function validarRucPeruLocal(ruc) {
  const valor = typeof ruc === 'string' ? ruc.trim() : '';
  if (!/^\d{11}$/.test(valor)) {
    return { ok: false, error: 'El RUC debe tener exactamente 11 dígitos numéricos' };
  }
  const prefijo = valor.slice(0, 2);
  if (prefijo !== '10' && prefijo !== '20') {
    return {
      ok: false,
      error: 'El RUC debe iniciar con 10 (persona natural con negocio) o 20 (persona jurídica)',
    };
  }
  let suma = 0;
  for (let i = 0; i < 10; i += 1) {
    suma += Number(valor[i]) * FACTORES_RUC[i];
  }
  const complemento = 11 - (suma % 11);
  const digitoEsperado = complemento === 10 ? 0 : complemento === 11 ? 1 : complemento;
  if (Number(valor[10]) !== digitoEsperado) {
    return { ok: false, error: 'El RUC no es válido (dígito verificador SUNAT incorrecto)' };
  }
  return { ok: true, error: null };
}

export default function ConfiguracionPage() {
  const {
    config,
    cargando,
    error: errorCarga,
    recargar,
    actualizarConfiguracion,
  } = useConfiguracion();

  const [form, setForm] = useState({
    nombre_empresa: '',
    ruc: '',
    direccion: '',
    telefono: '',
    igv: '18',
    monto_minimo_apertura: '100.00',
    regimen_tributario: 'Régimen General',
    emite_factura: true,
    serie_boleta: 'B001',
    serie_factura: 'F001',
  });
  const [guardando, setGuardando] = useState(false);
  const [buscandoRuc, setBuscandoRuc] = useState(false);
  const [exito, setExito] = useState('');
  const [error, setError] = useState('');
  const [nombreDesdeSunat, setNombreDesdeSunat] = useState(false);
  // Snapshot de los campos vinculados al RUC guardado para restaurarlos todos al cancelar
  // un cambio de RUC (DEC-CFG-01: restaura ruc, nombre_empresa y direccion).
  const [datosOriginales, setDatosOriginales] = useState({
    ruc: '',
    nombre_empresa: '',
    direccion: '',
  });
  const [confirmarCambioRuc, setConfirmarCambioRuc] = useState(false);

  useEffect(() => {
    if (!config) return;
    const regimen = config.regimen_tributario || 'Régimen General';
    const emiteFactura = regimen === 'NRUS' ? false : config.emite_factura !== false;
    setForm({
      nombre_empresa: config.nombre_empresa || '',
      ruc: config.ruc || '',
      direccion: config.direccion || '',
      telefono: config.telefono || '',
      igv: String(config.igv ?? 18),
      monto_minimo_apertura: Number(config.monto_minimo_apertura ?? 100).toFixed(2),
      regimen_tributario: regimen,
      emite_factura: emiteFactura,
      serie_boleta: config.serie_boleta || 'B001',
      serie_factura: config.serie_factura || 'F001',
    });
    setDatosOriginales({
      ruc: config.ruc || '',
      nombre_empresa: config.nombre_empresa || '',
      direccion: config.direccion || '',
    });
    setNombreDesdeSunat(false);
    setConfirmarCambioRuc(false);
  }, [config]);

  const cambiar = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((f) => {
      if (name === 'regimen_tributario') {
        return {
          ...f,
          regimen_tributario: value,
          emite_factura: value === 'NRUS' ? false : f.emite_factura,
        };
      }
      return { ...f, [name]: type === 'checkbox' ? checked : value };
    });
    setExito('');
    setError('');
  };

  const rucValidacion = validarRucPeruLocal(form.ruc);
  const esNrus = form.regimen_tributario === 'NRUS';

  const buscarRuc = async () => {
    if (!rucValidacion.ok) return;
    setBuscandoRuc(true);
    setError('');
    setExito('');
    try {
      const { data } = await api.get(`/consulta/ruc/${form.ruc}`);
      setForm((f) => ({
        ...f,
        nombre_empresa: data.razon_social || f.nombre_empresa,
        direccion: data.direccion || f.direccion,
      }));
      if (data.razon_social) setNombreDesdeSunat(true);
    } catch (err) {
      setError(err.response?.data?.mensaje || 'No se encontró información para ese RUC');
    } finally {
      setBuscandoRuc(false);
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    if (!config) return;
    setError('');
    setExito('');

    if (!form.nombre_empresa.trim()) {
      return setError('El nombre de empresa es requerido');
    }

    const rucCheck = validarRucPeruLocal(form.ruc);
    if (!rucCheck.ok) {
      return setError(rucCheck.error);
    }

    if (!form.direccion.trim()) {
      return setError('La dirección es requerida');
    }

    if (!form.telefono.trim()) {
      return setError('El teléfono es requerido');
    }
    if (!TELEFONO_REGEX.test(form.telefono.trim())) {
      return setError(
        'El teléfono debe ser un celular (9XXXXXXXX) o un fijo con código de área (ej. 044-123456)'
      );
    }

    const igvTexto = String(form.igv).trim();
    if (!/^\d+$/.test(igvTexto)) {
      return setError('El IGV debe ser un número entero entre 0 y 100');
    }
    const igvNum = Number(igvTexto);
    if (!Number.isInteger(igvNum) || igvNum < 0 || igvNum > 100) {
      return setError('El IGV debe ser un número entero entre 0 y 100');
    }

    const montoTexto = String(form.monto_minimo_apertura).trim();
    if (!/^\d+(?:\.\d0?)?$/.test(montoTexto) || !esMontoMultiploDiezCentimos(montoTexto)) {
      return setError(
        'El fondo mínimo de apertura debe ser un monto válido en múltiplos de S/ 0.10 mayor o igual a S/ 0.00'
      );
    }
    const montoMinimoNum = Number(montoTexto);
    if (!Number.isFinite(montoMinimoNum) || montoMinimoNum < 0) {
      return setError('El fondo mínimo de apertura no puede ser menor a S/ 0.00');
    }

    const serieBoleta = form.serie_boleta.trim().toUpperCase();
    const serieFactura = form.serie_factura.trim().toUpperCase();
    if (!SERIE_BOLETA_REGEX.test(serieBoleta)) {
      return setError('La serie de boleta debe tener el formato B seguido de 3 dígitos (ej. B001)');
    }
    if (!SERIE_FACTURA_REGEX.test(serieFactura)) {
      return setError('La serie de factura debe tener el formato F seguido de 3 dígitos (ej. F001)');
    }

    if (form.regimen_tributario === 'NRUS' && form.emite_factura) {
      return setError('El Nuevo RUS (NRUS) no permite emitir Facturas');
    }

    if (form.ruc !== datosOriginales.ruc && !confirmarCambioRuc) {
      setConfirmarCambioRuc(true);
      return;
    }

    setGuardando(true);
    try {
      const guardada = await actualizarConfiguracion({
        nombre_empresa: form.nombre_empresa.trim(),
        ruc: form.ruc.trim(),
        direccion: form.direccion.trim(),
        telefono: form.telefono.trim(),
        igv: igvNum,
        monto_minimo_apertura: montoMinimoNum,
        regimen_tributario: form.regimen_tributario,
        emite_factura: esNrus ? false : Boolean(form.emite_factura),
        serie_boleta: serieBoleta,
        serie_factura: serieFactura,
      });
      setDatosOriginales({
        ruc: guardada?.ruc || form.ruc.trim(),
        nombre_empresa: guardada?.nombre_empresa || form.nombre_empresa.trim(),
        direccion: guardada?.direccion || form.direccion.trim(),
      });
      setConfirmarCambioRuc(false);
      setExito('Configuración guardada correctamente');
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al guardar configuración');
    } finally {
      setGuardando(false);
    }
  };

  const cancelarCambioRuc = () => {
    setForm((f) => ({
      ...f,
      ruc: datosOriginales.ruc,
      nombre_empresa: datosOriginales.nombre_empresa,
      direccion: datosOriginales.direccion,
    }));
    setNombreDesdeSunat(false);
    setConfirmarCambioRuc(false);
    setError('');
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Configuración' }]} />

      <div className="flex items-center gap-3">
        <Settings className="h-6 w-6 text-indigo-500" />
        <h1 className="text-xl font-bold text-gray-800">Datos del Negocio</h1>
      </div>

      {cargando && !config ? (
        <Spinner texto="Cargando configuración..." />
      ) : errorCarga && !config ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-red-500" />
          <h2 className="mt-2 text-base font-semibold text-red-800">
            No se pudo cargar la configuración del negocio
          </h2>
          <p className="mt-1 text-sm text-red-700">{errorCarga}</p>
          <p className="mt-2 text-xs text-red-600">
            La edición y el guardado permanecen bloqueados hasta recuperar los datos reales desde el servidor.
          </p>
          <button
            type="button"
            onClick={recargar}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700"
          >
            <RefreshCw className="h-4 w-4" />
            Reintentar
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
          <p className="mb-5 text-sm text-gray-500">
            Estos datos se aplican en los comprobantes internos de venta, la apertura de caja y el
            control tributario del negocio.
          </p>

          <form onSubmit={guardar} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Nombre de la empresa <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="nombre_empresa"
                value={form.nombre_empresa}
                onChange={cambiar}
                readOnly={nombreDesdeSunat}
                required
                className={`w-full rounded-lg border px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                  nombreDesdeSunat ? 'border-gray-200 bg-gray-50 text-gray-600' : 'border-gray-200'
                }`}
              />
              {nombreDesdeSunat ? (
                <p className="mt-1 text-xs text-gray-400">
                  Nombre oficial según SUNAT — no editable.{' '}
                  <button
                    type="button"
                    onClick={() => setNombreDesdeSunat(false)}
                    className="font-medium text-indigo-500 hover:underline"
                  >
                    Editar manualmente
                  </button>
                </p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                RUC (10 o 20) <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  name="ruc"
                  value={form.ruc}
                  onChange={(e) => {
                    cambiar({
                      target: {
                        name: 'ruc',
                        value: e.target.value.replace(/\D/g, '').slice(0, 11),
                      },
                    });
                    setNombreDesdeSunat(false);
                    setConfirmarCambioRuc(false);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), buscarRuc())}
                  maxLength={11}
                  required
                  placeholder="10123456789 o 20123456789"
                  className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="button"
                  onClick={buscarRuc}
                  disabled={!rucValidacion.ok || buscandoRuc}
                  title="Consultar SUNAT"
                  className="rounded-lg bg-indigo-500 px-3 py-2 text-white transition-colors hover:bg-indigo-600 disabled:opacity-50"
                >
                  {buscandoRuc ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </button>
              </div>
              {form.ruc.length > 0 && !rucValidacion.ok && (
                <p className="mt-1 text-xs text-red-500">{rucValidacion.error}</p>
              )}
              {form.ruc.length === 0 && (
                <p className="mt-1 text-xs text-gray-400">
                  Admite RUC 10 (persona natural con negocio) y RUC 20 (persona jurídica) con dígito verificador SUNAT.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Dirección <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="direccion"
                value={form.direccion}
                onChange={cambiar}
                required
                placeholder="Av. Ejemplo 123, Trujillo"
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Teléfono <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="telefono"
                value={form.telefono}
                onChange={cambiar}
                required
                placeholder="044-123456 o 987654321"
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              <p className="mt-1 text-xs text-gray-400">
                Celular (9XXXXXXXX) o fijo con código de área (ej. 044-123456)
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Régimen tributario <span className="text-red-500">*</span>
                </label>
                <select
                  name="regimen_tributario"
                  value={form.regimen_tributario}
                  onChange={cambiar}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                >
                  {REGIMENES_TRIBUTARIOS.map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  IGV (%) <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  name="igv"
                  value={form.igv}
                  onChange={cambiar}
                  min={0}
                  max={100}
                  step={1}
                  required
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <p className="mt-1 text-xs text-gray-400">Entero 0–100 (en Perú: 18%)</p>
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
              <label className="flex items-start gap-2.5 text-sm text-gray-700">
                <input
                  type="checkbox"
                  name="emite_factura"
                  checked={esNrus ? false : Boolean(form.emite_factura)}
                  onChange={cambiar}
                  disabled={esNrus}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <span>
                  <span className="font-medium">Habilitar emisión de Facturas</span>
                  <span className="mt-0.5 block text-xs text-gray-500">
                    {esNrus
                      ? 'Deshabilitado automáticamente: el Nuevo RUS (NRUS) no permite emitir Facturas.'
                      : 'Permite seleccionar Factura con RUC en el Punto de Venta.'}
                  </span>
                </span>
              </label>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Fondo mínimo de apertura de caja (S/) <span className="text-red-500">*</span>
              </label>
              <input
                name="monto_minimo_apertura"
                {...propsMonto(form.monto_minimo_apertura, (valor) => {
                  setForm((f) => ({ ...f, monto_minimo_apertura: valor }));
                  setExito('');
                  setError('');
                })}
                required
                placeholder="100.00"
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
              <p className="mt-1 text-xs text-gray-400">
                Efectivo mínimo requerido al abrir turno en Mi Caja, en múltiplos de S/ 0.10 (valor por defecto: S/ 100.00).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Serie de boleta <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="serie_boleta"
                  value={form.serie_boleta}
                  onChange={(e) =>
                    cambiar({
                      target: {
                        name: 'serie_boleta',
                        value: e.target.value.toUpperCase().slice(0, 4),
                      },
                    })
                  }
                  maxLength={4}
                  required
                  placeholder="B001"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Serie de factura <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="serie_factura"
                  value={form.serie_factura}
                  onChange={(e) =>
                    cambiar({
                      target: {
                        name: 'serie_factura',
                        value: e.target.value.toUpperCase().slice(0, 4),
                      },
                    })
                  }
                  maxLength={4}
                  required
                  placeholder="F001"
                  className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
            </div>
            <p className="-mt-3 text-xs text-gray-400">
              Formato SUNAT: B + 3 dígitos para boleta (ej. B001) y F + 3 dígitos para factura (ej.
              F001). Una serie con ventas ya emitidas queda protegida contra modificaciones.
            </p>

            {error && (
              <div className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</div>
            )}
            {exito && (
              <div className="rounded-lg bg-green-50 px-4 py-2 text-sm text-green-600">{exito}</div>
            )}

            {confirmarCambioRuc && (
              <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
                <p className="font-medium">¿Este RUC ({form.ruc}) es el de tu negocio?</p>
                <p className="mt-1 text-xs text-yellow-700">
                  Vas a reemplazar el RUC actual ({datosOriginales.ruc}) por uno distinto. Si
                  cancelas, se restaurarán el RUC, el nombre de la empresa y la dirección originales.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="submit"
                    className="rounded-lg bg-yellow-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-yellow-700"
                  >
                    Sí, guardar este RUC
                  </button>
                  <button
                    type="button"
                    onClick={cancelarCambioRuc}
                    className="rounded-lg border border-yellow-300 px-3 py-1.5 text-xs text-yellow-800 hover:bg-yellow-100"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={guardando || !config}
              className="w-full rounded-lg bg-[#6366f1] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {guardando ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
