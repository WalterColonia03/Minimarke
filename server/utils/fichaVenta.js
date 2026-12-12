const { createHash } = require('node:crypto');

// La cantidad disponible se valida aparte bajo bloqueo. Una venta anterior
// puede reducir el saldo sin cambiar los datos que vio el siguiente cajero.
function fichaVenta(producto) {
  const campos = [producto.id, producto.nombre, producto.marca ?? null, producto.codigo_barras || null,
    Math.round(Number(producto.precio) * 100), producto.afectacion_igv];
  return createHash('sha256').update(JSON.stringify(campos)).digest('hex');
}

module.exports = { fichaVenta };
