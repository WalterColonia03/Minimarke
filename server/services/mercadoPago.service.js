const { createHmac, timingSafeEqual } = require('node:crypto');
const { parsearMontoEstricto } = require('../utils/dinero');

const ORDEN = /^ORD(?:TST)?[A-Z0-9]{16,45}$/i;
const estadosPendientes = new Set(['created', 'processing', 'action_required']);
const ausente = (mensaje, status = 503) => ({ status, mensaje });

function configurado() {
  const entorno = process.env.MP_ENVIRONMENT;
  return Boolean(process.env.MP_ACCESS_TOKEN?.trim()) &&
    (entorno === 'test' || (entorno === 'production' && Boolean(process.env.MP_WEBHOOK_SECRET?.trim())));
}

async function consultarApi(path, { method = 'GET', idempotencia, body } = {}) {
  const token = process.env.MP_ACCESS_TOKEN?.trim();
  if (!token) throw ausente('Mercado Pago requiere un Access Token en el servidor.');
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencia) headers['X-Idempotency-Key'] = idempotencia;
  let response;
  try {
    response = await fetch(`https://api.mercadopago.com/v1/orders${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw ausente('Mercado Pago no respondió. Reintenta la misma orden.');
  }
  if (!response.ok) {
    const rechazo = [400, 401, 403, 422].includes(response.status);
    throw {
      ...ausente(rechazo ? 'Mercado Pago rechazó la solicitud. Revisa la configuración de Checkout Pro.' : 'Mercado Pago no pudo completar la solicitud.'),
      definitivo: rechazo,
    };
  }
  try {
    const orden = await response.json();
    return { ...orden, currency: orden.currency ?? orden.currency_id };
  } catch {
    throw ausente('Mercado Pago devolvió una respuesta incompleta.');
  }
}

async function crearOrden({ referencia, monto, correo }) {
  const orden = await consultarApi('', {
    method: 'POST',
    idempotencia: referencia,
    body: {
      type: 'online',
      processing_mode: 'manual',
      capture_mode: 'automatic_async',
      total_amount: monto,
      external_reference: referencia,
      expiration_time: 'PT30M',
      config: { payment_method: { not_allowed_types: ['ticket'], not_allowed_ids: ['pagoefectivo_atm', 'paycash'] } },
      ...(correo ? { payer: { email: correo } } : {}),
      items: [{ title: 'Compra Minimarket', unit_price: monto, quantity: 1 }],
    },
  });
  let url;
  try { url = new URL(orden.checkout_url); } catch { throw ausente('Mercado Pago no devolvió una URL de checkout.'); }
  if (url.protocol !== 'https:' || !['www.mercadopago.com.pe', 'sandbox.mercadopago.com.pe', 'www.mercadopago.com', 'sandbox.mercadopago.com'].includes(url.hostname) ||
      !ORDEN.test(orden.id || '') || orden.currency !== 'PEN' || orden.external_reference !== referencia ||
      orden.id.toUpperCase().startsWith('ORDTST') !== (process.env.MP_ENVIRONMENT === 'test')) {
    throw ausente('La orden o el enlace de Mercado Pago no corresponden a la compra en soles.');
  }
  return { id: orden.id, url: url.href };
}

function obtenerOrden(id) {
  if (!ORDEN.test(id || '')) throw ausente('Identificador de orden de Mercado Pago inválido.', 400);
  return consultarApi(`/${id}`);
}

function cancelarOrden(id, idempotencia) {
  if (!ORDEN.test(id || '')) throw ausente('Identificador de orden de Mercado Pago inválido.', 400);
  return consultarApi(`/${id}/cancel`, { method: 'POST', idempotencia });
}

function reembolsarOrden(id, idempotencia) {
  if (!ORDEN.test(id || '')) throw ausente('Identificador de orden de Mercado Pago inválido.', 400);
  return consultarApi(`/${id}/refund`, { method: 'POST', idempotencia });
}

function interpretarOrden(orden, pago) {
  const ok = (valor) => parsearMontoEstricto(valor).centavos;
  if (orden.id !== pago.mp_order_id || orden.external_reference !== pago.commerce_order ||
      orden.currency !== 'PEN' || ok(orden.total_amount) !== ok(pago.monto)) {
    throw ausente('La orden de Mercado Pago no coincide con la orden del Minimarket.', 409);
  }
  let estado = 1;
  const intentos = orden.transactions?.payments ?? [];
  const canceladaSinAbono = ['canceled', 'expired'].includes(orden.status) &&
    (orden.total_paid_amount === undefined || ok(orden.total_paid_amount) === 0) &&
    Array.isArray(intentos) && intentos.every(intento => ['failed', 'canceled'].includes(intento?.status));
  if (orden.status === 'processed' && orden.status_detail === 'accredited' && ok(orden.total_paid_amount) === ok(pago.monto)) estado = 2;
  else if (canceladaSinAbono) estado = 4;
  else if (!estadosPendientes.has(orden.status) && orden.status !== 'failed') {
    throw ausente('La orden de Mercado Pago requiere conciliación antes de cerrar el cobro.', 409);
  }
  return {
    status: estado,
    commerceOrder: orden.external_reference,
    currency: orden.currency,
    amount: orden.total_paid_amount,
    esperaPago: orden.status === 'action_required' && orden.status_detail === 'waiting_payment',
    permiteReintento: orden.status === 'action_required' && orden.status_detail === 'waiting_retry',
    paymentData: { media: Array.isArray(intentos)
      ? intentos.find(intento => intento?.status === 'processed' && intento.status_detail === 'accredited')?.payment_method?.id
      : undefined },
  };
}

function verificarNotificacion(req, id) {
  const secreto = process.env.MP_WEBHOOK_SECRET?.trim();
  const cabecera = req.get('x-signature') || '';
  const requestId = req.get('x-request-id');
  const fecha = /(?:^|,)\s*ts=(\d{1,16})(?:,|$)/.exec(cabecera)?.[1];
  const firma = /(?:^|,)\s*v1=([a-f0-9]{64})(?:,|$)/i.exec(cabecera)?.[1];
  if (!secreto || !fecha || !firma || !requestId || (id !== '123456' && !ORDEN.test(id || ''))) return false;
  const recibida = Buffer.from(firma, 'hex');
  return [id.toLowerCase(), id].some(idFirmado => {
    const esperada = createHmac('sha256', secreto)
      .update(`id:${idFirmado};request-id:${requestId};ts:${fecha};`).digest();
    return timingSafeEqual(esperada, recibida);
  });
}

module.exports = { configurado, crearOrden, obtenerOrden, cancelarOrden, reembolsarOrden, interpretarOrden, verificarNotificacion };
