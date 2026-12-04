const { Op } = require('sequelize');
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

async function devolverConflicto(pago) {
  if (pago.estado === 'Reembolsado') return true;
  if (pago.estado !== 'Conflicto' || pago.venta_id) {
    throw { status: 409, mensaje: 'Este cobro requiere revisión antes de reembolsar.' };
  }
  let orden = await consultar(pago);
  if (orden.status !== 'refunded') {
    if (mercadoPago.interpretarOrden(orden, pago).status !== 2) {
      throw { status: 409, mensaje: 'El pago requiere conciliación antes del reembolso.' };
    }
    // Reserva corta. Si el proceso se apaga, se puede consultar de inmediato
    // y reenviar con la misma referencia al vencer el plazo de la llamada.
    const [reservada] = await PagoFlow.update({ flow_reembolso_estado: 'por_conciliar' }, {
      where: { id: pago.id, estado: 'Conflicto', [Op.or]: [
        { flow_reembolso_estado: null }, { updatedAt: { [Op.lt]: new Date(Date.now() - 30000) } },
      ] },
    });
    if (!reservada) return (await pago.reload()).estado === 'Reembolsado';
    await mercadoPago.reembolsarOrden(pago.mp_order_id, `refund-${pago.commerce_order}`);
    orden = await consultar(pago);
  }
  if (orden.status !== 'refunded' || orden.status_detail !== 'refunded') return false;
  await PagoFlow.update({ estado: 'Reembolsado', flow_reembolso_estado: 'refunded' }, {
    where: { id: pago.id, estado: 'Conflicto' },
  });
  await pago.reload();
  return pago.estado === 'Reembolsado';
}

module.exports = { conciliar, verificarInicio, devolverConflicto };
