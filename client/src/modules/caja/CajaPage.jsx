import { useState, useEffect, useCallback, useRef } from 'react';
import {
  DollarSign, Clock, TrendingUp, TrendingDown, Plus, X, CheckCircle, AlertCircle, Loader
} from 'lucide-react';
import api from '../../utils/axios';
import { propsMonto, leerMonto, REGLA_MONTO } from '../../utils/format';
import { calcularMontosCaja, esSalidaCaja, nombreMovimientoCaja, crearIdOperacionCaja } from '../../utils/caja';

const fmt = (n) =>
  n == null ? '—' : `S/ ${parseFloat(n).toFixed(2)}`;

const TIPO_COLOR = {
  Apertura:  'bg-blue-100 text-blue-700',
  Venta:     'bg-green-100 text-green-700',
  Ingreso:   'bg-emerald-100 text-emerald-700',
  Egreso:    'bg-red-100 text-red-700',
  Anulacion: 'bg-red-100 text-red-700',
};

export default function CajaPage() {
  // Solo evita un viaje de red en el caso obvio; el servidor exige el mínimo.
  const [minimoApertura, setMinimoApertura] = useState(500);
  const [turno, setTurno]         = useState(undefined); // undefined = cargando, null = sin turno
  const [cargando, setCargando]   = useState(true);
  const [error, setError]         = useState('');

  // Modales
  const [modalAbrir, setModalAbrir]   = useState(false);
  const [modalDevolucion, setModalDevolucion] = useState(false);
  const [modalCerrar, setModalCerrar] = useState(false);

  // Formulario apertura
  const [montoApertura, setMontoApertura] = useState('');

  // Formulario cierre
  const [contadoEfectivo, setContadoEfectivo] = useState('');
  const [contadoPlin, setContadoPlin] = useState('');
  const [contadoYape, setContadoYape]         = useState('');
  const [observaciones, setObservaciones]     = useState('');

  const [enviando, setEnviando] = useState(false);

  const limpiarConteo = () => {
    setContadoEfectivo('');
    setContadoYape('');
    setContadoPlin('');
    setObservaciones('');
  };

  const cargarTurno = useCallback(async () => {
    try {
      const { data } = await api.get('/caja/activo');
      setTurno(data);
    } catch {
      setError('No se pudo cargar el turno activo.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { cargarTurno(); }, [cargarTurno]);
  useEffect(() => {
    api.get('/configuracion')
      .then(({ data }) => {
        const minimo = Number(data.monto_minimo_apertura);
        if (Number.isFinite(minimo)) setMinimoApertura(minimo);
      })
      .catch(() => {});
  }, []);

  // ─── Abrir turno ────────────────────────────────────────────────────────────
  const handleAbrir = async (e) => {
    e.preventDefault();
    setError('');
    const monto = leerMonto(montoApertura);
    if (Number.isNaN(monto)) {
      setError(REGLA_MONTO);
      return;
    }
    if (monto < minimoApertura) {
      setError(`El monto mínimo de apertura es S/ ${minimoApertura.toFixed(2)}.`);
      return;
    }
    setEnviando(true);
    try {
      const { data } = await api.post('/caja/abrir', { monto_apertura: monto });
      setTurno(data);
      setModalAbrir(false);
      setMontoApertura('');
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al abrir turno');
      if (err.response?.data?.codigo === 'TURNO_ABIERTO') {
        setModalAbrir(false);
        await cargarTurno();
      }
    } finally {
      setEnviando(false);
    }
  };

  // ─── Cerrar turno ───────────────────────────────────────────────────────────
  const handleCerrar = async (e) => {
    e.preventDefault();
    const efectivo = leerMonto(contadoEfectivo);
    const yape = leerMonto(contadoYape || '0');
    const plin = leerMonto(contadoPlin || '0');
    if ([efectivo, yape, plin].some(Number.isNaN)) {
      setError(REGLA_MONTO);
      return;
    }
    setEnviando(true);
    setError('');
    try {
      const { data } = await api.post('/caja/cerrar', {
        turno_id: turno.id,
        ultimo_movimiento_id: turno.ultimo_movimiento_id,
        monto_contado_efectivo: efectivo,
        monto_contado_yape:     yape,
        monto_contado_plin:     plin,
        observaciones,
      });
      setTurno(data);
      setModalCerrar(false);
      limpiarConteo();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cerrar turno');
      if ([404, 409].includes(err.response?.status)) {
        setModalCerrar(false);
        limpiarConteo();
        await cargarTurno();
      }
    } finally {
      setEnviando(false);
    }
  };

  // ─── Cálculos en tiempo real (turno abierto) ────────────────────────────────
  const calcularTotales = () => calcularMontosCaja(turno?.movimientos);

  if (cargando) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader className="h-8 w-8 animate-spin text-indigo-500" />
      </div>
    );
  }

  const totales = turno?.estado === 'Abierto' ? calcularTotales() : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {error && !modalAbrir && !modalCerrar && (
        <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
          <button onClick={() => setError('')} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* ── Sin turno abierto ── */}
      {turno === undefined && (
        <button type="button" className="text-sm font-medium text-indigo-700" onClick={() => {
          setCargando(true);
          setError('');
          cargarTurno();
        }}>Volver a consultar la caja</button>
      )}
      {turno === null && (
        <div className="rounded-xl border-2 border-dashed border-gray-300 bg-white p-12 text-center">
          <DollarSign className="mx-auto h-12 w-12 text-gray-400" />
          <h3 className="mt-3 text-lg font-semibold text-gray-700">No tienes un turno abierto</h3>
          <p className="mt-1 text-sm text-gray-500">Abre tu turno para comenzar a registrar ventas en caja.</p>
          <button
            onClick={() => { setError(''); setModalAbrir(true); }}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Abrir turno
          </button>
        </div>
      )}

      {/* ── Turno abierto ── */}
      {turno?.estado === 'Abierto' && (
        <>
          {/* Cabecera */}
          <div className="rounded-xl bg-white p-5 shadow-sm border border-gray-100">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-green-500 animate-pulse" />
                  <span className="font-semibold text-gray-800">Turno en curso</span>
                </div>
                <p className="mt-1 text-sm text-gray-500">
                  <Clock className="inline h-3.5 w-3.5 mr-1" />
                  Apertura: {new Date(turno.fecha_apertura).toLocaleString('es-PE', { timeZone: 'America/Lima' })}
                </p>
                <p className="text-sm text-gray-500">
                  Cajero: <span className="font-medium">{turno.cajero?.nombre}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setError(''); limpiarConteo(); setModalCerrar(true); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700"
                >
                  <X className="h-4 w-4" /> Cerrar turno
                </button>
              </div>
            </div>
          </div>

          {/* Totales en tiempo real */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Apertura</p>
              <p className="mt-1 text-2xl font-bold text-gray-800">{fmt(turno.monto_apertura)}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Efectivo acumulado</p>
              <p className="mt-1 text-2xl font-bold text-green-600">{fmt(totales.efectivo)}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs text-gray-500 font-medium uppercase">Yape acumulado</p>
              <p className="mt-1 text-2xl font-bold text-purple-600">{fmt(totales.yape)}</p>
            </div>
            <div className="rounded-xl bg-white p-4 shadow-sm border border-gray-100">
              <p className="text-xs font-medium uppercase text-gray-500">Plin acumulado</p>
              <p className="mt-1 text-2xl font-bold text-indigo-600">{fmt(totales.plin)}</p>
            </div>
          </div>

          {/* Movimientos */}
          <div className="rounded-xl bg-white shadow-sm border border-gray-100 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4">
              <h3 className="font-semibold text-gray-700">Movimientos del turno</h3>
              <button type="button" onClick={() => setModalDevolucion(true)}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
                Devolver transferencia por error
              </button>
            </div>
            {!turno.movimientos?.length ? (
              <p className="p-6 text-center text-sm text-gray-400">Sin movimientos aún.</p>
            ) : (
              <ul className="divide-y divide-gray-50">
                {turno.movimientos.map((m) => (
                  <li key={m.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <div className="flex items-center gap-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${esSalidaCaja(m.tipo) ? TIPO_COLOR.Egreso : TIPO_COLOR[m.tipo]}`}>
                        {nombreMovimientoCaja(m.tipo)}
                      </span>
                      <span className="text-gray-700">{m.descripcion}</span>
                      <span className="text-gray-400 text-xs">{m.metodo}</span>
                      {m.referencia_pago && <span className="text-gray-400 text-xs">Ref. {m.referencia_pago}</span>}
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`font-semibold ${esSalidaCaja(m.tipo) ? 'text-red-600' : 'text-gray-800'}`}>
                        {esSalidaCaja(m.tipo) ? '-' : '+'}{fmt(m.monto)}
                      </span>
                      <span className="text-gray-400 text-xs">
                        {new Date(m.createdAt).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {/* ── Turno cerrado (vista de resumen post-cierre) ── */}
      {turno?.estado === 'Cerrado' && (
        <div className="rounded-xl bg-white p-6 shadow-sm border border-gray-100">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle className="h-5 w-5 text-green-600" />
            <h3 className="font-semibold text-gray-800">Turno cerrado</h3>
            {turno.aprobador && (
              <span className="ml-auto rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
                Aprobado por {turno.aprobador.nombre}
              </span>
            )}
          </div>
          <ResumenCierre turno={turno} />
          <button
            onClick={() => { setTurno(null); setModalAbrir(true); }}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Abrir nuevo turno
          </button>
        </div>
      )}

      {/* ── Modal: Abrir turno ── */}
      {modalAbrir && (
        <Modal titulo="Abrir turno" onClose={enviando ? undefined : () => { setModalAbrir(false); setError(''); }}>
          <form onSubmit={handleAbrir} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Monto inicial en caja (S/)
              </label>
              <input
                {...propsMonto(montoApertura, setMontoApertura)}
                required
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder="Ej. 500.1"
                autoFocus
              />
              <p className="mt-1 text-xs text-gray-400">
                Mínimo S/ {minimoApertura.toFixed(2)}, para poder dar vueltos.
              </p>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={enviando} onClick={() => { setModalAbrir(false); setError(''); }}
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

      {modalDevolucion && (
        <DevolucionTransferencia turnoId={turno?.id} onClose={() => setModalDevolucion(false)}
          onGuardado={cargarTurno} onTurnoCambiado={(mensaje) => {
            setModalDevolucion(false);
            setError(mensaje);
            cargarTurno();
          }} />
      )}

      {/* ── Modal: Cerrar turno ── */}
      {modalCerrar && (
        <Modal titulo="Cerrar turno" onClose={enviando ? undefined : () => { setModalCerrar(false); setError(''); }}>
          <div className="mb-4 rounded-lg bg-yellow-50 p-3 text-sm text-yellow-800">
            Cuenta el efectivo y verifica en el celular los depósitos de Yape y Plin de este turno.
          </div>
          <form onSubmit={handleCerrar} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Efectivo contado (S/)</label>
                <input
                  {...propsMonto(contadoEfectivo, setContadoEfectivo)}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="0.0" autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Yape verificado (S/)</label>
                <input
                  {...propsMonto(contadoYape, setContadoYape)} required={totales.yape !== 0}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="0.0"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Plin verificado (S/)</label>
                <input
                  {...propsMonto(contadoPlin, setContadoPlin)} required={totales.plin !== 0}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  placeholder="0.0"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones (obligatorias si el conteo no coincide)</label>
              <textarea rows={2} value={observaciones} onChange={(e) => setObservaciones(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                placeholder="Ej: faltaron 5 soles, billetes mojados, etc."
              />
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={enviando} onClick={() => { setModalCerrar(false); setError(''); }}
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

function DevolucionTransferencia({ turnoId, onClose, onGuardado, onTurnoCambiado }) {
  const [metodo, setMetodo] = useState('');
  const [monto, setMonto] = useState('');
  const [referencia, setReferencia] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [verificado, setVerificado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const operacion = useRef(null);
  const operacionStorageKey = turnoId ? `pos_devolucion_transferencia_${turnoId}` : null;

  const registrar = async (e) => {
    e.preventDefault();
    if (enviando) return;
    const importe = leerMonto(monto);
    if (!(importe > 0)) {
      setError(REGLA_MONTO);
      return;
    }
    setEnviando(true);
    setError('');
    try {
      if (!operacion.current && operacionStorageKey) {
        try { operacion.current = sessionStorage.getItem(operacionStorageKey); } catch { /* storage no disponible */ }
      }
      operacion.current ??= crearIdOperacionCaja();
      if (operacionStorageKey) {
        try { sessionStorage.setItem(operacionStorageKey, operacion.current); } catch { /* storage no disponible */ }
      }
      await api.post('/caja/movimientos', {
        turno_id: turnoId,
        tipo: 'DevolucionTransferencia', metodo, monto: importe, descripcion: descripcion.trim() || 'Transferencia recibida por error',
        referencia_pago: referencia.trim().toUpperCase().replace(/[\s-]/g, ''), verificado,
        operacion_id: operacion.current,
      });
      if (operacionStorageKey) {
        try { sessionStorage.removeItem(operacionStorageKey); } catch { /* storage no disponible */ }
      }
      onClose();
      onGuardado();
    } catch (err) {
      const mensaje = err.response?.data?.mensaje || 'Sin confirmación del servidor. Revisa los movimientos antes de entregar el efectivo.';
      if (err.response?.status === 404 || err.response?.data?.codigo === 'TURNO_CAMBIADO') onTurnoCambiado(mensaje);
      else setError(mensaje);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal titulo="Devolver transferencia por error" onClose={enviando ? undefined : onClose}>
      <p className="mb-3 text-sm text-gray-600">
        Registra el depósito recibido sin venta y la devolución del mismo importe en efectivo.
      </p>
      <form onSubmit={registrar} className="space-y-3 text-sm">
        <label className="block">
          App del cliente
          <select required value={metodo} disabled={enviando} onChange={(e) => {
            setMetodo(e.target.value);
            setVerificado(false);
          }} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2">
            <option value="">Selecciona la app</option>
            <option value="Yape">Yape</option>
            <option value="Plin">Plin</option>
          </select>
        </label>
        <label className="block">
          Importe a devolver en efectivo (S/)
          <input {...propsMonto(monto, (valor) => { setMonto(valor); setVerificado(false); })}
            required disabled={enviando} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" />
        </label>
        <label className="block">
          Número de operación del depósito
          <input required minLength={6} maxLength={30} pattern="[A-Za-z0-9]{6,30}" value={referencia}
            onChange={(e) => { setReferencia(e.target.value.toUpperCase().replace(/[\s-]/g, '')); setVerificado(false); }} disabled={enviando}
            className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" />
        </label>
        <label className="block">
          Motivo (opcional)
          <input maxLength={255} value={descripcion} onChange={(e) => setDescripcion(e.target.value)}
            disabled={enviando} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2" />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={verificado} onChange={(e) => setVerificado(e.target.checked)} disabled={enviando} />
          Confirmo que vi el depósito en la cuenta del negocio
        </label>
        {error && <div role="alert" className="text-red-700">
          <p>{error}</p>
          {error.includes('Este identificador ya corresponde a otra devolución') && (
            <button type="button" onClick={() => {
              operacion.current = null;
              if (operacionStorageKey) {
                try { sessionStorage.removeItem(operacionStorageKey); } catch { /* storage no disponible */ }
              }
              setError('Se generará otro identificador. Confirma en los movimientos que el depósito y la devolución anteriores no se registraron antes de continuar.');
            }} className="mt-2 font-semibold underline">
              Revisé los movimientos y quiero iniciar otra devolución
            </button>
          )}
        </div>}
        <button type="submit" disabled={!verificado || enviando}
          className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
          {enviando ? 'Registrando…' : 'Registrar devolución'}
        </button>
      </form>
    </Modal>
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
        {fila('Yape', turno.monto_esperado_yape, turno.monto_contado_yape, turno.diferencia_yape)}
        {fila('Plin', turno.monto_esperado_plin, turno.monto_contado_plin, turno.diferencia_plin)}
      </tbody>
    </table>
  );
}

// ── Modal genérico ─────────────────────────────────────────────────────────────
function Modal({ titulo, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
          <h3 className="font-semibold text-gray-800">{titulo}</h3>
          <button onClick={onClose} disabled={!onClose} aria-label="Cerrar" className="text-gray-400 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
