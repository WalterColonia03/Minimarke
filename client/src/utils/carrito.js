export const stockVendible = p => p?.stock_vigente ?? p?.stock ?? 0;

// La revisión no modifica cantidades ni sustituye artículos sin intervención del cajero.
export function revisarCarrito(carrito, productos, turnoAnterior, turnoActual) {
  const catalogo = new Map(productos.map(p => [p.id, p]));
  const cambios = [];
  const actualizado = [];
  if (turnoAnterior && turnoActual && turnoAnterior !== turnoActual) {
    cambios.push('Cambió el turno de caja. Comprueba a qué turno corresponde el cobro.');
  }
  for (const item of carrito) {
    const p = catalogo.get(item.id);
    const saldo = stockVendible(p);
    if (!p || !p.activo || saldo <= 0) {
      cambios.push(item.nombre + ' ya no está disponible y se retirará del carrito.');
      continue;
    }
    if (!p.ficha_venta || item.ficha_venta !== p.ficha_venta) {
      const precio = Number(item.precio) !== Number(p.precio)
        ? ' de S/ ' + Number(item.precio).toFixed(2) + ' a S/ ' + Number(p.precio).toFixed(2) : '';
      cambios.push('Cambió la ficha de ' + item.nombre + precio + '. Revisa ' + p.nombre + ' antes de cobrar.');
    }
    if (item.cantidad > saldo) {
      cambios.push(p.nombre + ' se reducirá de ' + item.cantidad + ' a ' + saldo + ' unidades.');
    }
    actualizado.push({ ...p, cantidad: Math.min(item.cantidad, saldo) });
  }
  return { actualizado, cambios };
}

export function leerCarrito(texto) {
  try {
    const datos = JSON.parse(texto);
    const items = Array.isArray(datos) ? datos : datos?.items;
    const validos = Array.isArray(items) && items.every(i => Number.isSafeInteger(i?.id) && i.id > 0 &&
      Number.isSafeInteger(i.cantidad) && i.cantidad > 0 && typeof i.nombre === 'string' && Number(i.precio) > 0);
    if (validos && new Set(items.map(i => i.id)).size === items.length) {
      return { items, turno: Number.isSafeInteger(datos.turno) ? datos.turno : null };
    }
  } catch { /* Borrador incompleto. */ }
  return { items: [], turno: null };
}
