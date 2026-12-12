// El servidor interpreta las fechas del inventario en Lima. Mantener el
// mismo corte al filtrar la copia completa que se actualiza por sondeo.
export function filtrarMovimientos(filas, desde, hasta, productoId, solicitudId = null) {
  const inicio = desde ? Date.parse(desde + 'T00:00:00-05:00') : -Infinity;
  const fin = hasta ? Date.parse(hasta + 'T00:00:00-05:00') + 86400000 : Infinity;
  return filas.filter(fila => {
    if (productoId && fila.producto?.id !== Number(productoId)) return false;
    if (solicitudId && fila.solicitud_id !== solicitudId) return false;
    if (!desde && !hasta) return true;
    const fecha = Date.parse(fila.createdAt);
    return fecha >= inicio && fecha < fin;
  });
}
