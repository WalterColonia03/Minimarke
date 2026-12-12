import { useState, useEffect } from 'react';
import { Settings } from 'lucide-react';
import { rucValido } from '../../utils/documentos';
import api from '../../utils/axios';
import { notificarConfiguracionActualizada } from '../../hooks/useConfiguracion';
import { leerMonto, propsMonto, REGLA_MONTO } from '../../utils/format';

export default function ConfiguracionPage() {
  const [form, setForm] = useState({
    nombre_empresa: '',
    ruc: '',
    direccion: '',
    telefono: '',
    igv: '',
    monto_minimo_apertura: '',
    serie_boleta: '',
    serie_factura: '',
  });
  const [cargando, setCargando] = useState(true);
  const [qrGuardado, setQrGuardado] = useState(null);
  const [qrArchivo, setQrArchivo] = useState(null);
  const [guardandoQr, setGuardandoQr] = useState(false);
  const [mensajeQr, setMensajeQr] = useState('');
  const [errorQr, setErrorQr] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [exito, setExito] = useState('');
  const [error, setError] = useState('');
  const [rucOriginal, setRucOriginal] = useState('');
  const [confirmarCambioRuc, setConfirmarCambioRuc] = useState(false);

  useEffect(() => {
    api.get('/configuracion')
      .then(({ data }) => {
        setQrGuardado(data.qr_pago || null);
        setForm({
          nombre_empresa: data.nombre_empresa,
          ruc: data.ruc,
          direccion: data.direccion,
          telefono: data.telefono,
          igv: '18',
          monto_minimo_apertura: String(Number(data.monto_minimo_apertura ?? 500)),
          serie_boleta: data.serie_boleta || 'B001',
          serie_factura: data.serie_factura || 'F001',
        });
        setRucOriginal(data.ruc);
      })
      .catch(() => setError('Error al cargar la configuración'))
      .finally(() => setCargando(false));
  }, []);

  const cambiar = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setExito('');
    setError('');
  };

  const TELEFONO_REGEX = /^(9\d{8}|0\d{1,3}-?\d{6,7})$/;

  const guardar = async (e) => {
    e.preventDefault();
    setError('');
    setExito('');

    if (!/\p{L}/u.test(form.nombre_empresa) || !/\p{L}/u.test(form.direccion) || form.direccion.trim().length < 3) {
      return setError('Ingresa un nombre y una dirección del negocio con letras.');
    }
    if (!rucValido(form.ruc) || !/^(10|20)/.test(form.ruc)) {
      return setError('Revisa el RUC del emisor y su dígito de control.');
    }

    if (!TELEFONO_REGEX.test(form.telefono.trim())) {
      return setError('El teléfono debe ser un celular (9XXXXXXXX) o un fijo con código de área (ej. 044-123456)');
    }

    const igvNum = 18;
    const minimoApertura = leerMonto(form.monto_minimo_apertura);
    if (!Number.isFinite(minimoApertura) || minimoApertura < 0 || minimoApertura > 5000) {
      return setError(`El monto mínimo de apertura debe estar entre S/ 0 y S/ 5000. ${REGLA_MONTO}`);
    }

    if (!/^B[A-Z0-9]{3}$/.test(form.serie_boleta) || !/^F[A-Z0-9]{3}$/.test(form.serie_factura)) {
      return setError('Usa B para boletas y F para facturas, seguidas de tres letras o dígitos.');
    }

    // El RUC cambió respecto al guardado: no hay forma de verificar que el
    // nuevo número realmente pertenezca a este negocio, así que se pide
    // confirmación explícita antes de sobreescribirlo (una sola vez; si el
    // usuario ya confirmó, se procede directo al guardado).
    if (form.ruc !== rucOriginal && !confirmarCambioRuc) {
      setConfirmarCambioRuc(true);
      return;
    }

    setGuardando(true);
    try {
      await api.put('/configuracion', { ...form, igv: igvNum, monto_minimo_apertura: minimoApertura });
      setExito('Configuración guardada correctamente');
      setRucOriginal(form.ruc);
      setConfirmarCambioRuc(false);
      // Avisa a cualquier otra pestaña/pantalla con useConfiguracion ya
      // montada (ej. Ventas) para que refresque IGV/series sin recargar.
      notificarConfiguracionActualizada();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al guardar configuración');
    } finally {
      setGuardando(false);
    }
  };

  const guardarQr = async (e) => {
    e.preventDefault();
    if (!qrArchivo || guardandoQr) return;
    setGuardandoQr(true);
    setMensajeQr('');
    setErrorQr('');
    try {
      const imagen = await createImageBitmap(qrArchivo);
      const escala = Math.min(1, 512 / Math.max(imagen.width, imagen.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(imagen.width * escala));
      canvas.height = Math.max(1, Math.round(imagen.height * escala));
      const contexto = canvas.getContext('2d', { alpha: false });
      contexto.fillStyle = '#fff';
      contexto.fillRect(0, 0, canvas.width, canvas.height);
      contexto.drawImage(imagen, 0, 0, canvas.width, canvas.height);
      imagen.close();
      const { BrowserQRCodeReader } = await import('@zxing/browser');
      try {
        new BrowserQRCodeReader().decodeFromCanvas(canvas);
      } catch {
        setErrorQr('No se pudo leer el QR. Elige una imagen nítida donde se vea el código completo.');
        return;
      }

      const png = canvas.toDataURL('image/png');
      const qrPago = png.length <= 90000 ? png : canvas.toDataURL('image/jpeg', 0.85);
      const { data } = await api.put('/configuracion/qr-pago', { qr_pago: qrPago });
      setQrGuardado(data.qr_pago);
      setMensajeQr('QR guardado.');
      notificarConfiguracionActualizada();
    } catch (err) {
      setErrorQr(err.response?.data?.mensaje || 'No se pudo leer o guardar la imagen del QR.');
    } finally {
      setGuardandoQr(false);
    }
  };

  const cancelarCambioRuc = () => {
    setForm((f) => ({ ...f, ruc: rucOriginal }));
    setConfirmarCambioRuc(false);
  };

  if (cargando) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-400 text-sm">
        Cargando...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-6 flex items-center gap-3">
        <Settings className="h-6 w-6 text-indigo-500" />
        <h1 className="text-xl font-bold text-gray-800">Datos del Negocio</h1>
      </div>

      <form onSubmit={guardarQr} className="mb-5 space-y-3 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <h2 className="font-semibold text-gray-800">QR de cobro del negocio</h2>
        <p className="text-sm text-gray-600">Carga la imagen del QR de la cuenta del dueño que escanearán los clientes.</p>
        {qrGuardado && <img src={qrGuardado} alt="QR de cobro guardado" className="mx-auto h-44 w-44 object-contain" />}
        <label className="block text-sm font-medium text-gray-700">
          Imagen del QR
          <input type="file" accept="image/png,image/jpeg" disabled={guardandoQr}
            onChange={(e) => { setQrArchivo(e.target.files?.[0] || null); setMensajeQr(''); setErrorQr(''); }}
            className="mt-1 block w-full text-sm" />
        </label>
        {mensajeQr && <p role="status" className="text-sm text-emerald-700">{mensajeQr}</p>}
        {errorQr && <p role="alert" className="text-sm text-red-700">{errorQr}</p>}
        <button type="submit" disabled={!qrArchivo || guardandoQr}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {guardandoQr ? 'Guardando…' : 'Guardar QR'}
        </button>
      </form>

      <div className="rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
        <p className="mb-5 text-sm text-gray-500">
          Los PDF son simulaciones académicas sin valor tributario. Usa datos ficticios. Los cambios solo afectan a ventas futuras.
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
              required maxLength={255}
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              RUC <span className="text-red-500">*</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                name="ruc"
                value={form.ruc}
                onChange={(e) => {
                  cambiar({ target: { name: 'ruc', value: e.target.value } });
                  setConfirmarCambioRuc(false);
                }}
                required
                placeholder="20999999981"
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
            {form.ruc.length > 0 && form.ruc.length < 11 && (
              <p className="mt-1 text-xs text-red-500">El RUC debe tener 11 dígitos</p>
            )}
            {form.ruc.length === 11 && !/^(10|20)/.test(form.ruc) && (
              <p className="mt-1 text-xs text-red-500">El RUC debe empezar con 10 (persona natural) o 20 (persona jurídica)</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Dirección <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="direccion" maxLength={255}
              value={form.direccion}
              onChange={cambiar}
              required
              placeholder="Av. Ejemplo 123, Trujillo"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Teléfono</label>
            <input
              type="text"
              name="telefono"
              value={form.telefono}
              onChange={cambiar}
              placeholder="044-123456"
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <p className="mt-1 text-xs text-gray-400">Celular (9XXXXXXXX) o fijo con código de área (ej. 044-123456)</p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              IGV (%) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              name="igv"
              value={form.igv} readOnly
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-4 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-gray-500">Tasa general. Marca las excepciones en cada ficha de producto.</p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">
              Monto mínimo de apertura de caja (S/) <span className="text-red-500">*</span>
            </label>
            <input
              {...propsMonto(form.monto_minimo_apertura, (valor) => {
                setForm((f) => ({ ...f, monto_minimo_apertura: valor }));
                setExito('');
                setError('');
              })}
              name="monto_minimo_apertura"
              required
              className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            <p className="mt-1 text-xs text-gray-400">Efectivo mínimo con el que un vendedor puede abrir turno, para tener sencillo desde la primera venta.</p>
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
                  cambiar({ target: { name: 'serie_boleta', value: e.target.value.toUpperCase() } })
                }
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
                  cambiar({ target: { name: 'serie_factura', value: e.target.value.toUpperCase() } })
                }
                required
                placeholder="F001"
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>
          <p className="-mt-3 text-xs text-gray-400">Usa B para boletas y F para facturas, seguidas de tres letras o dígitos. Cada serie conserva su propia numeración.</p>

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
                Vas a reemplazar el RUC actual ({rucOriginal}) por uno distinto. El sistema no puede
                verificar la titularidad, así que confirma antes de continuar.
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
            disabled={guardando}
            className="w-full rounded-lg bg-[#6366f1] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
          >
            {guardando ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </form>
      </div>
    </div>
  );
}
