const { sequelize, PagoFlow, Turno, Venta } = require('../models');
const { parsearMontoEstricto } = require('../utils/dinero');
const mercadoPago = require('./mercadoPago.service');
const { registrarMovimientoConfirmado } = require('./reembolsoFlow.service');

async function consultar(pago) {
  const orden = await mercadoPago.obtenerOrden(pago.mp_order_id);
  const monto = parsearMontoEstricto(orden.total_amount);
  if (orden.id !== pago.mp_order_id || orden.external_reference !== pago.commerce_order ||
      orden.currency !== 'PEN' || !monto.ok || monto.centavos !== parsearMontoEstricto(pago.monto).centavos) {
    throw { status: 409, mensaje: 'La orden de Mercado Pago no coincide con la devolución local.' };
  }
  return orden;
}

async function verificarInicio(pago) {
  if (pago?.estado !== 'Pagado' || !pago.mp_order_id) {
    throw { status: 409, mensaje: 'La venta requiere una orden acreditada en Mercado Pago.' };
  }
  const orden = await consultar(pago);
  if (orden.status === 'refunded' && orden.status_detail === 'refunded') return;
  if (mercadoPago.interpretarOrden(orden, pago).status !== 2) {
    throw { status: 409, mensaje: 'Mercado Pago no confirma el cobro completo para la devolución.' };
  }
}

async function conciliar(pago, { solicitar = false } = {}) {
  if (pago?.estado !== 'ReembolsoPendiente' || !pago.venta_id) return;
  let orden = await consultar(pago);
  if (solicitar && orden.status === 'processed' && orden.status_detail === 'accredited') {
    if (mercadoPago.interpretarOrden(orden, pago).status !== 2) return;
    await mercadoPago.reembolsarOrden(pago.mp_order_id, `refund-${pago.commerce_order}`);
    orden = await consultar(pago);
  }
  if (orden.status !== 'refunded' || orden.status_detail !== 'refunded') return;

  await sequelize.transaction(async transaction => {
    await Turno.findByPk(pago.turno_id, { transaction, lock: transaction.LOCK.UPDATE });
    const venta = await Venta.findByPk(pago.venta_id, { transaction, lock: transaction.LOCK.UPDATE });
    const actual = await PagoFlow.findByPk(pago.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (actual?.estado !== 'ReembolsoPendiente' || venta?.estado !== 'Anulada' ||
        venta.metodo_devolucion !== 'Reembolso_Flow') return;
    await actual.update({ estado: 'Reembolsado', flow_reembolso_estado: 'refunded' }, { transaction });
    await venta.update({ flow_reembolso_estado: 'refunded' }, { transaction });
    await registrarMovimientoConfirmado(venta, actual, transaction);
  });
}

module.exports = { conciliar, verificarInicio };
