// Las tres listas se publican juntas. Una respuesta anterior a otra recarga
// nunca debe volver a habilitar una solicitud que ya se recibió o canceló.
export async function consultarSolicitudes(api, signal) {
  const respuestas = await Promise.all([
    api.get('/inventario/solicitudes', { signal }),
    api.get('/productos/activos', { signal }),
    api.get('/proveedores?soloActivos=true', { signal }),
  ]);
  if (signal.aborted) return null;
  if (respuestas.some(r => !Array.isArray(r.data))) throw new Error('Respuesta incompleta');
  const [solicitudes, productos, proveedores] = respuestas.map(r => r.data);
  return { solicitudes, productos, proveedores };
}

// Se compara con la ficha que vio el operador al abrir el formulario.
// Un sondeo sin cambios no debe reiniciar las cantidades ya escritas.
export function cambioSolicitud(seleccionada, solicitudes) {
  if (!seleccionada) return false;
  const actual = solicitudes.find(s => s.id === seleccionada.id);
  if (!actual) return true;
  return ['estado', 'cantidad'].some(campo => actual[campo] !== seleccionada[campo]) ||
    ['id', 'nombre', 'marca', 'codigo_barras', 'activo', 'maneja_vencimiento']
      .some(campo => actual.producto?.[campo] !== seleccionada.producto?.[campo]) ||
    ['id', 'nombre', 'activo'].some(campo => actual.proveedor?.[campo] !== seleccionada.proveedor?.[campo]);
}

export function datosRecepcion({ cantidad, costo, lote, vencimiento, manejaVencimiento }) {
  return {
    cantidad_recibida: cantidad,
    costo_unitario: costo || null,
    codigo_lote: lote.trim() || null,
    fecha_vencimiento: manejaVencimiento ? vencimiento : null,
  };
}

export function incorporarOperacion(previas, datos) {
  const { solicitud_seguimiento, ...principal } = datos;
  const lista = [...previas];
  for (const solicitud of [principal, solicitud_seguimiento]) {
    if (!solicitud) continue;
    const indice = lista.findIndex(s => s.id === solicitud.id);
    if (indice === -1) lista.unshift(solicitud);
    else lista[indice] = solicitud;
  }
  return lista;
}
