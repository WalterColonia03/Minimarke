const { randomUUID } = require('node:crypto');
const { sequelize, PagoFlow, Venta, MovimientoCaja } = require('../models');
const flow = require('./flow.service');
const { aCentavos, parsearMontoEstricto } = require('../utils/dinero');

const estadosProveedor = ['created', 'accepted', 'refunded', 'rejected', 'canceled'];
const terminales = ['refunded', 'rejected', 'canceled'];
const estadosReembolso = ['ReembolsoPendiente', 'ReembolsoRechazado', 'Reembolsado'];
const correoValido = correo => typeof correo === 'string' && correo.length <= 255 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
const error = (status, mensaje) => ({ status, mensaje });
const opciones = req => process.env.NODE_ENV === 'test' ? { mockMode: req?.get?.('x-test-flow-mode') } : {};

function urlNotificacion(clave) {
  const base = process.env.FLOW_URL_REFUND_CALLBACK ||
    (process.env.FLOW_URL_CONFIRMATION && new URL('reembolso-callback', process.env.FLOW_URL_CONFIRMATION).href) ||
    (process.env.NODE_ENV === 'test' && 'http://localhost/api/pagos/flow/reembolso-callback');
  if (!base) throw error(503, 'Configura la URL de notificación de reembolsos Flow.');
  const url = new URL(base);
  url.searchParams.set('solicitud', clave);
  return url.href;
}

// Se confirma la reserva antes de enviar la orden: el proceso puede interrumpirse
// entre el POST y su respuesta. Un segundo operador no debe volver a enviarla.
async function reservar(where, estadoInicial, totalVenta) {
  return sequelize.transaction(async t => {
    const pago = await PagoFlow.findOne({ where, transaction: t, lock: t.LOCK.UPDATE });
    if (!pago) throw error(409, 'No existe una orden Flow vinculada al reembolso.');
    if (estadoInicial === 'Conflicto' && pago.venta_id) throw error(400, 'Usa Anular venta para una venta emitida.');
    if (totalVenta !== undefined && aCentavos(totalVenta) !== aCentavos(pago.monto)) {
      throw error(409, 'El importe del pago Flow difiere de la venta.');
    }
    if (estadosReembolso.includes(pago.estado)) return { pago, nueva: false };
    if (pago.estado !== estadoInicial) throw error(400, 'La orden Flow no admite una solicitud de reembolso.');
    if (!pago.email_pagador_explicito || !correoValido(pago.email_pagador)) {
      throw error(409, 'Falta un correo de comprador identificado en la orden original. Requiere revisión del destinatario.');
    }
    const clave = randomUUID();
    const url = urlNotificacion(clave);
    await pago.update({
      estado: 'ReembolsoPendiente', flow_reembolso_estado: 'por_conciliar', flow_reembolso_clave: clave,
    }, { transaction: t });
    return { pago, nueva: true, url, estadoInicial, enviada: false };
  });
}

async function liberarSiNoEnviada(reserva) {
  if (!reserva?.nueva || reserva.enviada) return;
  await PagoFlow.update({
    estado: reserva.estadoInicial, flow_reembolso_estado: null, flow_reembolso_clave: null,
  }, { where: { id: reserva.pago.id, flow_reembolso_clave: reserva.pago.flow_reembolso_clave,
    flow_reembolso_estado: 'por_conciliar', flow_reembolso_id: null } });
}

async function enviar(reserva, req) {
  const { pago } = reserva;
  reserva.enviada = true;
  let respuesta;
  try {
    respuesta = await flow.crearReembolso({
      refundCommerceOrder: pago.flow_reembolso_clave, receiverEmail: pago.email_pagador,
      amount: Number(pago.monto), urlCallBack: reserva.url,
      commerceTrxId: pago.commerce_order, flowTrxId: pago.flow_order,
    }, opciones(req));
  } catch (e) {
    if (e.definitivo === true || e.codigo === 'FLOW_NO_CONFIGURADO') {
      reserva.enviada = false;
      throw e;
    }
    // El proveedor pudo aceptar el POST aunque no llegara su respuesta.
    return null;
  }
  const id = String(respuesta?.flowRefundOrder ?? '');
  if (!/^\d{1,64}$/.test(id) || parsearMontoEstricto(respuesta?.amount).centavos !== aCentavos(pago.monto)) return null;
  return id;
}

async function registrarSolicitud(pagoId, id, t) {
  const pago = await PagoFlow.findByPk(pagoId, { transaction: t, lock: t.LOCK.UPDATE });
  if (id && pago.flow_reembolso_id && id !== pago.flow_reembolso_id) throw error(409, 'Identificadores de reembolso incompatibles.');
  if (id && !pago.flow_reembolso_id) {
    await pago.update({ flow_reembolso_id: id, flow_reembolso_estado: 'created' }, { transaction: t });
  }
  return pago;
}

async function registrarMovimientoConfirmado(venta, pago, t) {
  if (venta.estado !== 'Anulada' || venta.metodo_devolucion !== 'Reembolso_Flow' || pago.flow_reembolso_estado !== 'refunded') return;
  const [movimiento] = await MovimientoCaja.unscoped().findOrCreate({
    where: { venta_id: venta.id, metodo: 'Flow', tipo: 'Anulacion' },
    defaults: { turno_id: pago.turno_id, usuario_id: venta.anulado_por, monto: pago.monto,
      descripcion: `Reembolso confirmado por ${pago.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow'} de la venta #${venta.id}` },
    transaction: t,
  });
  if (movimiento.flow_sin_confirmar) {
    await movimiento.update({ flow_sin_confirmar: false }, { transaction: t });
  }
}

async function conciliar(token, clave, req) {
  const resultado = await flow.obtenerEstadoReembolso(token, opciones(req));
  const id = String(resultado?.flowRefundOrder ?? '');
  const monto = parsearMontoEstricto(resultado?.amount);
  if (resultado?.token !== token || !/^\d{1,64}$/.test(id) || !estadosProveedor.includes(resultado.status) || !monto.ok) {
    throw error(502, 'Flow devolvió datos de conciliación incompletos.');
  }
  if (clave !== undefined && (typeof clave !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(clave))) {
    throw error(400, 'Identificador de solicitud inválido.');
  }
  const where = clave ? { flow_reembolso_clave: clave } : { flow_reembolso_id: id };
  return sequelize.transaction(async t => {
    const candidatos = await PagoFlow.findAll({ where, attributes: ['id','venta_id'], limit: 2, transaction: t });
    if (candidatos.length !== 1) throw error(409, 'Reembolso sin correspondencia única en el sistema.');
    // Mismo orden de locks que la anulación: Venta antes de PagoFlow.
    const venta = candidatos[0].venta_id && await Venta.findByPk(candidatos[0].venta_id, { transaction: t, lock: t.LOCK.UPDATE });
    const pago = await PagoFlow.findByPk(candidatos[0].id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!estadosReembolso.includes(pago.estado) || (clave && clave !== pago.flow_reembolso_clave) ||
      (pago.flow_reembolso_id && pago.flow_reembolso_id !== id) || monto.centavos !== aCentavos(pago.monto)) {
      throw error(409, 'El estado oficial de Flow no corresponde a este reembolso.');
    }
    const anterior = pago.flow_reembolso_estado;
    if (!terminales.includes(anterior) && !(anterior === 'accepted' && resultado.status === 'created')) {
      const estado = resultado.status === 'refunded' ? 'Reembolsado'
        : ['rejected','canceled'].includes(resultado.status) ? 'ReembolsoRechazado' : 'ReembolsoPendiente';
      await pago.update({ estado, flow_reembolso_id: id, flow_reembolso_estado: resultado.status }, { transaction: t });
    }
    if (venta) {
      await venta.update({ flow_reembolso_estado: pago.flow_reembolso_estado, flow_reembolso_id: id }, { transaction: t });
      await registrarMovimientoConfirmado(venta, pago, t);
    }
    return { ok: true, flowRefundOrder: id, status: pago.flow_reembolso_estado };
  });
}

module.exports = { reservar, enviar, liberarSiNoEnviada, registrarSolicitud, registrarMovimientoConfirmado,
  conciliar, correoValido, estadosReembolso };
