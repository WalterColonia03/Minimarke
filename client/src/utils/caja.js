export const esSalidaCaja = (tipo) => ['Egreso', 'Anulacion', 'DevolucionTransferencia', 'ReembolsoVenta'].includes(tipo);

export const nombreMovimientoCaja = (tipo) => ({
  Anulacion: 'Anulación',
  DevolucionTransferencia: 'Devolución de transferencia',
  ReembolsoVenta: 'Reembolso de venta',
}[tipo] || tipo);

export function calcularMontosCaja(movimientos) {
  const saldos = { Efectivo: 0, Yape: 0, Plin: 0 };
  for (const movimiento of movimientos || []) {
    if (!Object.hasOwn(saldos, movimiento.metodo)) continue;
    const signo = esSalidaCaja(movimiento.tipo) ? -1 : 1;
    saldos[movimiento.metodo] += signo * Math.round(Number(movimiento.monto) * 100);
  }
  return { efectivo: saldos.Efectivo / 100, yape: saldos.Yape / 100, plin: saldos.Plin / 100 };
}

// También funciona en cajas que abren la aplicación por HTTP en la red local.
export function crearIdOperacionCaja() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
