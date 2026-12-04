import { useState, useEffect, useCallback, useRef } from 'react';
import {
  DollarSign, Clock, Plus, X, CheckCircle, AlertCircle, Loader, RefreshCw, ArrowDownCircle, ArrowUpCircle,
} from 'lucide-react';
import api from '../../utils/axios';
import { useAuth } from '../../context/AuthContext';
import { useConfiguracion } from '../../hooks/useConfiguracion';
import { rolSatisface } from '../../utils/roles';
import { propsMonto, aCentavos, desdeCentavos, esMontoMultiploDiezCentimos } from '../../utils/format';
import { calcularMontosCaja } from '../../utils/caja';

const fmt = (n) =>
  n == null ? '—' : `S/ ${parseFloat(n).toFixed(2)}`;

const TIPO_COLOR = {
  Apertura:  'bg-blue-100 text-blue-700',
  Venta:     'bg-green-100 text-green-700',
  Ingreso:   'bg-emerald-100 text-emerald-700',
  Egreso:    'bg-red-100 text-red-700',
  Anulacion: 'bg-red-100 text-red-700',
};

const ES_NEGATIVO = (tipo) => tipo === 'Egreso' || tipo === 'Anulacion';
const MONTO_MAXIMO_MOVIMIENTO = 5000;

export default function CajaPage() {
  const { usuario } = useAuth();
  const cfgHook = useConfiguracion();
  const configData = cfgHook && Object.prototype.hasOwnProperty.call(cfgHook, 'config') ? cfgHook.config : null;
  const montoMinimoApertura =
    configData?.monto_minimo_apertura != null && Number.isFinite(Number(configData.monto_minimo_apertura))
      ? Number(configData.monto_minimo_apertura)
      : 100;

  const puedeRegistrarEgreso = rolSatisface(usuario?.rol, ['Administrador']);

  // Máquina de 4 estados (DEC-CAJ-02): 'cargando' | 'error_consulta' | 'sin_turno' | 'abierto'
  const [estadoTurno, setEstadoTurno] = useState('cargando');
  const [turno, setTurno]             = useState(null);
  const [turnoCerrado, setTurnoCerrado] = useState(null);
  const [errorConsulta, setErrorConsulta] = useState('');
  const [error, setError]             = useState('');
  const [exito, setExito]             = useState('');

  // Modales
  const [modalAbrir, setModalAbrir]           = useState(false);
  const [modalCerrar, setModalCerrar]         = useState(false);
  const [modalMovimiento, setModalMovimiento] = useState(false);

  // Formulario apertura
  const [montoApertura, setMontoApertura] = useState('');

  // Formulario movimiento manual (Ingreso / Egreso)
  const [tipoMovimiento, setTipoMovimiento] = useState('Ingreso');
  const [montoMovimiento, setMontoMovimiento] = useState('');
  const [descripcionMovimiento, setDescripcionMovimiento] = useState('');

  // Formulario cierre
  const [contadoEfectivo, setContadoEfectivo] = useState('');
  const [contadoYape, setContadoYape]         = useState('');
  const [observaciones, setObservaciones]     = useState('');

  const [enviando, setEnviando] = useState(false);
  const enviandoAbrirRef = useRef(false);
  const enviandoCerrarRef = useRef(false);
  const enviandoMovRef = useRef(false);

  const cargarTurno = useCallback(async () => {
    setEstadoTurno('cargando');
    setErrorConsulta('');
    try {
      const { data } = await api.get('/caja/activo');
      if (data && data.estado === 'Abierto') {
        setTurno(data);
        setTurnoCerrado(null);
        setEstadoTurno('abierto');
      } else {
        setTurno(null);
        setEstadoTurno('sin_turno');
      }
    } catch (err) {
      setTurno(null);
      setErrorConsulta(
        err.response?.data?.mensaje ||
          'No se pudo verificar el estado de tu turno de caja. Reintenta para continuar.'
      );
      setEstadoTurno('error_consulta');
    }
  }, []);

  useEffect(() => { cargarTurno(); }, [cargarTurno]);

  // ─── Abrir turno (DEC-CAJ-01) ───────────────────────────────────────────────
  const handleAbrir = async (e) => {
    e.preventDefault();
    if (enviandoAbrirRef.current) return;
    setError('');
    setExito('');
    const montoCentavos = aCentavos(montoApertura);
    const minimoCentavos = aCentavos(montoMinimoApertura);
    if (!montoApertura.trim() || !/^\d+(?:\.\d0?)?$/.test(montoApertura.trim()) || !esMontoMultiploDiezCentimos(montoApertura)) {
      setError('El monto de apertura debe estar en múltiplos de S/ 0.10.');
      return;
    }
    if (!Number.isFinite(montoCentavos) || montoCentavos < minimoCentavos) {
      setError(`El monto mínimo de apertura es S/ ${montoMinimoApertura.toFixed(2)}.`);
      return;
    }
    enviandoAbrirRef.current = true;
    setEnviando(true);
    try {
      const { data } = await api.post('/caja/abrir', {
        monto_apertura: desdeCentavos(montoCentavos),
      });
      setTurno(data);
      setTurnoCerrado(null);
      setEstadoTurno('abierto');
      setModalAbrir(false);
      setMontoApertura('');
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al abrir turno');
    } finally {
      enviandoAbrirRef.current = false;
      setEnviando(false);
    }
  };

  // ─── Registrar movimiento manual (DEC-CAJ-02) ───────────────────────────────
  const abrirModalMovimiento = (tipoInicial = 'Ingreso') => {
    setError('');
    setExito('');
    setTipoMovimiento(tipoInicial === 'Egreso' && puedeRegistrarEgreso ? 'Egreso' : 'Ingreso');
    setMontoMovimiento('');
    setDescripcionMovimiento('');
    setModalMovimiento(true);
  };

  const handleRegistrarMovimiento = async (e) => {
    e.preventDefault();
    if (enviandoMovRef.current) return;
    setError('');
    setExito('');

    const tipoFinal = tipoMovimiento === 'Egreso' && puedeRegistrarEgreso ? 'Egreso' : 'Ingreso';
    const montoCentavos = aCentavos(montoMovimiento);
    if (!montoMovimiento.trim() || !/^\d+(?:\.\d0?)?$/.test(montoMovimiento.trim()) || !esMontoMultiploDiezCentimos(montoMovimiento) || !Number.isFinite(montoCentavos) || montoCentavos <= 0) {
      setError('Ingresa un monto válido mayor a S/ 0.00 en múltiplos de S/ 0.10.');
      return;
    }
    if (montoCentavos > aCentavos(MONTO_MAXIMO_MOVIMIENTO)) {
      setError(`El monto de un movimiento no puede superar S/ ${MONTO_MAXIMO_MOVIMIENTO.toFixed(2)}.`);
      return;
    }
    if (!descripcionMovimiento.trim()) {
      setError('La descripción o motivo del movimiento es obligatoria.');
      return;
    }
    if (tipoFinal === 'Egreso') {
      const totalesActuales = calcularMontosCaja(turno?.movimientos);
      if (montoCentavos > aCentavos(totalesActuales.efectivo)) {
        setError(
          `Efectivo insuficiente en caja para este egreso. Disponible: S/ ${Number(totalesActuales.efectivo).toFixed(2)}.`
        );
        return;
      }
    }

    enviandoMovRef.current = true;
    setEnviando(true);
    try {
      await api.post('/caja/movimientos', {
        tipo: tipoFinal,
        monto: desdeCentavos(montoCentavos),
        descripcion: descripcionMovimiento.trim(),
      });
      setModalMovimiento(false);
      setMontoMovimiento('');
      setDescripcionMovimiento('');
      setExito(`${tipoFinal} de S/ ${desdeCentavos(montoCentavos).toFixed(2)} registrado correctamente.`);
      await cargarTurno();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al registrar el movimiento');
    } finally {
      enviandoMovRef.current = false;
      setEnviando(false);
    }
  };

  // ─── Cerrar turno ───────────────────────────────────────────────────────────
  const handleCerrar = async (e) => {
    e.preventDefault();
    if (enviandoCerrarRef.current) return;
    setError('');
    setExito('');
    const efectivoStr = (contadoEfectivo || '').trim();
    const yapeStr = (contadoYape || '0').trim() || '0';
    if (!/^\d+(?:\.\d0?)?$/.test(efectivoStr) || !esMontoMultiploDiezCentimos(efectivoStr) || !/^\d+(?:\.\d0?)?$/.test(yapeStr) || !esMontoMultiploDiezCentimos(yapeStr)) {
      setError('Los montos contados deben ser números válidos en múltiplos de S/ 0.10 mayores o iguales a 0.');
      return;
    }
    const efectivoNum = desdeCentavos(aCentavos(efectivoStr));
    const yapeNum = desdeCentavos(aCentavos(yapeStr));
    if (!Number.isFinite(efectivoNum) || efectivoNum < 0 || !Number.isFinite(yapeNum) || yapeNum < 0) {
      setError('Los montos contados deben ser números válidos mayores o iguales a 0.');
      return;
    }
    enviandoCerrarRef.current = true;
    setEnviando(true);
    try {
      const { data } = await api.post('/caja/cerrar', {
        monto_contado_efectivo: efectivoNum,
        monto_contado_yape:     yapeNum,
        observaciones,
      });
      setTurno(null);
      setTurnoCerrado(data);
      setEstadoTurno('sin_turno');
      setModalCerrar(false);
      setContadoEfectivo('');
      setContadoYape('');
      setObservaciones('');
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cerrar turno');
    } finally {
      enviandoCerrarRef.current = false;
      setEnviando(false);
    }
  };

  // ─── Cálculos en tiempo real (turno abierto) ────────────────────────────────
  const totales = estadoTurno === 'abierto' && turno ? calcularMontosCaja(turno.movimientos) : null;

  if (estadoTurno === 'cargando') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 h-64 text-sm text-gray-500">
        <Loader className="h-8 w-8 animate-spin text-indigo-500" />
        <span>Verificando estado de tu turno de caja...</span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
          <button onClick={() => setError('')} className="ml-auto" aria-label="Cerrar error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {exito && (
        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
          <CheckCircle className="h-4 w-4 shrink-0" />
          <span>{exito}</span>
          <button onClick={() => setExito('')} className="ml-auto" aria-label="Cerrar mensaje">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Estado 2: Error al consultar turno activo (NUNCA confundir con sin turno) ── */}
      {estadoTurno === 'error_consulta' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-amber-600" />
          <h3 className="mt-3 text-lg font-semibold text-amber-900">
            No se pudo verificar el estado de tu caja
          </h3>
          <p className="mt-1 text-sm text-amber-800">{errorConsulta}</p>
          <button
            type="button"
            onClick={cargarTurno}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-amber-700"
          >
            <RefreshCw className="h-4 w-4" />
            Reintentar
          </button>
        </div>
      )}

      {/* ── Estado 3a: Turno recién cerrado (resumen post-cierre) ── */}
      {estadoTurno === 'sin_turno' && turnoCerrado && (
        <div className="rounded-xl bg-white p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle className="h-5 w-5 text-green-600" />
            <h3 className="font-semibold text-gray-800">Turno cerrado</h3>
            {turnoCerrado.aprobador && (
              <span className="ml-auto rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
                Aprobado por {turnoCerrado.aprobador.nombre}
              </span>
            )}
          </div>
          <ResumenCierre turno={turnoCerrado} />
          <button
            onClick={() => { setTurnoCerrado(null); }}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Abrir nuevo turno
          </button>
        </div>
      )}

      {/* ── Estado 3b: Sin turno abierto confirmado ── */}
      {estadoTurno === 'sin_turno' && !turnoCerrado && (
        <div className="rounded-xl border-2 border-dashed border-gray-300 bg-white p-12 text-center">
          <DollarSign className="mx-auto h-12 w-12 text-gray-400" />
          <h3 className="mt-3 text-lg font-semibold text-gray-700">No tienes un turno abierto</h3>
          <p className="mt-1 text-sm text-gray-500">
            Abre tu turno para comenzar a registrar ventas en caja (mínimo S/ {montoMinimoApertura.toFixed(2)}).
          </p>
          <button
            onClick={() => { setError(''); setModalAbrir(true); }}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Abrir turno
          </button>
        </div>
      )}

      {/* ── Estado 4: Turno abierto ── */}
      {estadoTurno === 'abierto' && turno && totales && (
        <>
          {/* Cabecera */}
          <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-green-500 animate-pulse" />
                  <span className="font-semibold text-gray-800">Turno en curso</span>
                </div>
                <p className="mt-1 text-sm text-gray-500">
                  <Clock className="inline h-3.5 w-3.5 mr-1" />
                  Apertura: {new Date(turno.fecha_apertura).toLocaleString('es-PE')}
                </p>
                <p className="text-sm text-gray-500">
                  Cajero: <span className="font-medium">{turno.cajero?.nombre}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => abrirModalMovimiento('Ingreso')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  <ArrowDownCircle className="h-4 w-4" />
                  Ingreso
                </button>
                {puedeRegistrarEgreso && (
                  <button
                    type="button"
                    onClick={() => abrirModalMovimiento('Egreso')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700"
                  >
                    <ArrowUpCircle className="h-4 w-4" />
                    Egreso
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setError(''); setModalCerrar(true); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700"
                >
                  <X className="h-4 w-4" /> Cerrar turno
                </button>
              </div>
            </div>
          </div>

          {/* Totales en tiempo real */}
          <div className={`grid grid-cols-1 gap-4 ${totales.flow !== undefined ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Apertura</p>
              <p className="mt-1 text-2xl font-bold text-gray-800">{fmt(turno.monto_apertura)}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Efectivo acumulado</p>
              <p className="mt-1 text-2xl font-bold text-green-600">{fmt(totales.efectivo)}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Total Yape/Plin (turno)</p>
              <p className="mt-1 text-2xl font-bold text-purple-600">{fmt(totales.yape)}</p>
            </div>
            {totales.flow !== undefined && (
              <div className="rounded-xl bg-white p-4 shadow-sm border border-sky-100">
                <p className="text-xs text-sky-700 font-medium uppercase">Total pasarelas digitales</p>
                <p className="mt-1 text-2xl font-bold text-sky-600">{fmt(totales.flow)}</p>
              </div>
            )}
          </div>

          {/* Movimientos */}
          <div className="rounded-xl bg-white shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-gray-700">Movimientos del turno</h3>
            </div>
            {!turno.movimientos?.length ? (
              <p className="p-6 text-center text-sm text-gray-400">Sin movimientos aún.</p>
            ) : (
              <ul className="divide-y divide-gray-50">
                {turno.movimientos.map((m) => (
                  <li key={m.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div className="flex items-center gap-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TIPO_COLOR[m.tipo]}`}>
                        {m.tipo}
                      </span>
                      <span className="text-gray-700">{m.descripcion}</span>
                      <span className="text-gray-400 text-xs">{m.metodo}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`font-semibold ${ES_NEGATIVO(m.tipo) ? 'text-red-600' : 'text-gray-800'}`}>
                        {ES_NEGATIVO(m.tipo) ? '-' : '+'}{fmt(m.monto)}
                      </span>
                      <span className="text-gray-400 text-xs">
                        {new Date(m.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {/* ── Modal: Abrir turno ── */}
      {modalAbrir && (
        <Modal titulo="Abrir turno" onClose={() => setModalAbrir(false)}>
          <form onSubmit={handleAbrir} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Monto inicial en caja (S/)
              </label>
              <input
                {...propsMonto(montoApertura, setMontoApertura)}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder={`Ej: ${montoMinimoApertura.toFixed(2)}`}
                autoFocus
              />
              <p className="mt-1 text-xs text-gray-400">
                Mínimo S/ {montoMinimoApertura.toFixed(2)}, para poder dar vueltos.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalAbrir(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
                Cancelar
              </button>
              <button type="submit" disabled={enviando}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                {enviando ? 'Abriendo...' : 'Abrir turno'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Modal: Movimiento manual (Ingreso / Egreso — DEC-CAJ-02) ── */}
      {modalMovimiento && (
        <Modal
          titulo={tipoMovimiento === 'Egreso' ? 'Registrar egreso de caja' : 'Registrar ingreso a caja'}
          onClose={() => setModalMovimiento(false)}
        >
          <form onSubmit={handleRegistrarMovimiento} className="space-y-4">
            {puedeRegistrarEgreso ? (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de movimiento</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoMovimiento('Ingreso')}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                      tipoMovimiento === 'Ingreso'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Ingreso (refuerzo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTipoMovimiento('Egreso')}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                      tipoMovimiento === 'Egreso'
                        ? 'border-amber-500 bg-amber-50 text-amber-700'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Egreso (retiro)
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
                Registra un ingreso en efectivo (refuerzo para vueltos). Los egresos de caja requieren autorización de un Administrador o SuperAdmin.
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Monto (S/) <span className="text-red-500">*</span>
              </label>
              <input
                {...propsMonto(montoMovimiento, setMontoMovimiento)}
                required
                autoFocus
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder="Ej: 50.00"
              />
              {tipoMovimiento === 'Egreso' && totales && (
                <p className="mt-1 text-xs text-gray-500">
                  Efectivo disponible en gaveta: S/ {Number(totales.efectivo).toFixed(2)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Motivo / descripción <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={descripcionMovimiento}
                onChange={(e) => setDescripcionMovimiento(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder={
                  tipoMovimiento === 'Egreso'
                    ? 'Ej: retiro a caja fuerte, pago de servicio menor'
                    : 'Ej: refuerzo de sencillo para vueltos'
                }
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalMovimiento(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviando}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                  tipoMovimiento === 'Egreso'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {enviando ? 'Guardando...' : `Registrar ${tipoMovimiento}`}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Modal: Cerrar turno ── */}
      {modalCerrar && (
        <Modal titulo="Cerrar turno" onClose={() => setModalCerrar(false)}>
          <div className="mb-4 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">
            Cuenta el efectivo físico de la gaveta y verifica el total Yape/Plin según comprobantes del turno antes de continuar.
          </div>
          <form onSubmit={handleCerrar} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Efectivo contado (S/)</label>
                <input
                  {...propsMonto(contadoEfectivo, setContadoEfectivo)}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="0.00" autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Total Yape/Plin según comprobantes del turno (S/)
                </label>
                <input
                  {...propsMonto(contadoYape, setContadoYape)}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="0.00"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones (opcional)</label>
              <textarea rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder="Ej: faltaron S/ 5.00, billetes deteriorados, etc."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalCerrar(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
                Cancelar
              </button>
              <button type="submit" disabled={enviando}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">
                {enviando ? 'Cerrando...' : 'Cerrar turno'}
              </button>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}

// ── Componente auxiliar: resumen de cierre ─────────────────────────────────────
function ResumenCierre({ turno }) {
  const fila = (label, esperado, contado, diferencia) => (
    <tr key={label}>
      <td className="py-2 text-sm text-gray-600">{label}</td>
      <td className="py-2 text-sm text-right font-medium">{fmt(esperado)}</td>
      <td className="py-2 text-sm text-right font-medium">{fmt(contado)}</td>
      <td className={`py-2 text-sm text-right font-semibold ${
        diferencia > 0 ? 'text-green-600' : diferencia < 0 ? 'text-red-600' : 'text-gray-600'
      }`}>
        {diferencia > 0 ? '+' : ''}{fmt(diferencia)}
      </td>
    </tr>
  );

  return (
    <table className="w-full">
      <thead>
        <tr className="text-xs font-medium text-gray-500 uppercase border-b border-gray-100">
          <th className="py-2 text-left">Concepto</th>
          <th className="py-2 text-right">Esperado</th>
          <th className="py-2 text-right">Contado</th>
          <th className="py-2 text-right">Diferencia</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-50">
        {fila('Efectivo', turno.monto_esperado_efectivo, turno.monto_contado_efectivo, turno.diferencia_efectivo)}
        {fila('Yape/Plin', turno.monto_esperado_yape, turno.monto_contado_yape, turno.diferencia_yape)}
      </tbody>
    </table>
  );
}

// ── Modal genérico ─────────────────────────────────────────────────────────────
function Modal({ titulo, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h3 className="font-semibold text-gray-800">{titulo}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
