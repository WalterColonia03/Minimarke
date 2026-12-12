import { useEffect, useState } from 'react';
import api from '../../utils/axios';
import { formatFechaHora } from '../../utils/format';

export default function ControlLote({ entrada, rol, cerrar, actualizar }) {
  const [ventas, setVentas] = useState(null);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const ruta = '/inventario/entradas/' + entrada.id;
  const liberar = entrada.bloqueado;
  useEffect(() => {
    let vigente = true;
    api.get(ruta + '/ventas').then(({ data }) => { if (vigente) setVentas(data); })
      .catch(() => { if (vigente) setError('No se pudieron cargar las ventas.'); });
    return () => { vigente = false; };
  }, [ruta]);

  async function guardar(event) {
    event.preventDefault();
    if (enviando) return;
    setEnviando(true);
    try {
      await api.patch(ruta + '/bloqueo', {
        motivo, bloqueado: !liberar, version: entrada.historial_bloqueo.length,
      });
      actualizar();
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Revisa el estado del lote antes de volver a intentarlo.');
      setEnviando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
      <section role="dialog" aria-modal="true" aria-label="Control de lote"
        className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 text-sm shadow-xl">
        <div className="flex justify-between gap-3">
          <h2 className="text-lg font-semibold">{entrada.producto.nombre} · {entrada.codigo_entrada}</h2>
          <button type="button" disabled={enviando} onClick={cerrar}>Cerrar</button>
        </div>
        <p className="break-words">{entrada.codigo_lote || 'Sin lote informado'} · {entrada.cantidad_restante} de {entrada.cantidad} unidades en esta entrada</p>
        <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{entrada.codigo_lote && !entrada.historico
          ? 'La consulta y el bloqueo abarcan todas las entradas de este producto con el mismo código de lote.'
          : 'La consulta y el bloqueo solo abarcan esta entrada.'}</p>
        <h3 className="font-semibold">Ventas vinculadas</h3>
        {!ventas && !error && <p>Consultando…</p>}
        {ventas?.length === 0 && <p>Sin ventas vinculadas.</p>}
        <ul className="max-h-36 space-y-2 overflow-auto text-xs">{ventas?.map(v => (
          <li key={v.id}>Venta #{v.id} · {formatFechaHora(v.createdAt)} · Sin devolver {v.pendiente} · Devueltas {v.devuelta}</li>
        ))}</ul>
        {entrada.historico && <p className="text-xs">Registro anterior. No se conoce el origen del código ni el lote de las devoluciones antiguas.</p>}
        {entrada.historial_bloqueo.map((m, i) => (
          <p key={i} className="break-words text-xs">{formatFechaHora(m.fecha)} · {m.responsable} · {m.bloqueado ? 'Inmovilización' : 'Liberación'} · {m.motivo}</p>
        ))}
        {liberar && rol === 'Almacenero' ? <p>Solo un administrador puede liberar este lote.</p> : (
          <form onSubmit={guardar} className="space-y-3">
            <label className="block">Motivo de {liberar ? 'liberación' : 'inmovilización'}
              <textarea required maxLength={255} value={motivo} onChange={e => setMotivo(e.target.value)}
                className="mt-1 w-full rounded-lg border p-2" />
            </label>
            <button disabled={enviando} className="rounded-lg bg-indigo-700 px-4 py-2 text-white">
              {liberar ? 'Liberar lote' : 'Inmovilizar lote'}
            </button>
          </form>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </section>
    </div>
  );
}
