const TIPOS_SALIDA = ['Egreso', 'Anulacion', 'DevolucionTransferencia', 'ReembolsoVenta'];
const METODOS_DIGITALES = ['Yape', 'Plin'];

// Los movimientos son aditivos. Una anulación también genera un movimiento.
const ultimoMovimientoId = movimientos =>
  movimientos.reduce((mayor, m) => Math.max(mayor, m.id), 0);

function calcularEsperados(movimientos) {
  const saldos = { Efectivo: 0, Yape: 0, Plin: 0 };
  // La apertura ya está incluida como movimiento. Sumar en centavos
  // conserva también los importes históricos con dos decimales.
  for (const movimiento of movimientos) {
    if (!Object.hasOwn(saldos, movimiento.metodo)) continue;
    const signo = TIPOS_SALIDA.includes(movimiento.tipo) ? -1 : 1;
    saldos[movimiento.metodo] += signo * Math.round(Number(movimiento.monto) * 100);
  }
  return {
    monto_esperado_efectivo: saldos.Efectivo / 100,
    monto_esperado_yape: saldos.Yape / 100,
    monto_esperado_plin: saldos.Plin / 100,
  };
}

// Reembolso de una venta anulada: el dinero vuelve por el mismo medio por el
// que entró. `movimientos` son los de la venta (tipo Venta y
// DevolucionTransferencia). Todo en céntimos para no arrastrar decimales.
//  - devoluciones: lo que sale por cada medio (efectivo, Yape, Plin).
//  - reintegroEfectivo: el excedente que el cajero había devuelto en efectivo
//    por una transferencia de más; el cliente lo regresa al recibir su dinero.
//  - efectivoNeto: efectivo que realmente sale de la caja.
function planReembolso(movimientos) {
  const devoluciones = { Efectivo: 0, Yape: 0, Plin: 0 };
  let reintegroEfectivo = 0;
  for (const movimiento of movimientos) {
    const centimos = Math.round(Number(movimiento.monto) * 100);
    if (movimiento.tipo === 'Venta' && Object.hasOwn(devoluciones, movimiento.metodo)) {
      devoluciones[movimiento.metodo] += centimos;
    } else if (movimiento.tipo === 'DevolucionTransferencia') {
      reintegroEfectivo += centimos;
    }
  }
  return {
    devoluciones: {
      Efectivo: devoluciones.Efectivo / 100,
      Yape: devoluciones.Yape / 100,
      Plin: devoluciones.Plin / 100,
    },
    reintegroEfectivo: reintegroEfectivo / 100,
    efectivoNeto: (devoluciones.Efectivo - reintegroEfectivo) / 100,
  };
}

module.exports = { calcularEsperados, planReembolso, METODOS_DIGITALES, ultimoMovimientoId };
