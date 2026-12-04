import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createTestApp, getModels, request, loginAs, createProductWithStock, prepareCleanDatabase } from './helpers.mjs';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('la caja vigente conserva efectivo y rechaza otros cobros digitales si Mercado Pago está deshabilitado', async () => {
  await prepareCleanDatabase();
  vi.stubEnv('MP_CHECKOUT_ENABLED', 'false');
  vi.stubEnv('FLOW_MOCK_MODE', 'pagado');
  const proveedor = vi.fn(async () => { throw Error('No se debe llamar a proveedores'); });
  vi.stubGlobal('fetch', proveedor);
  const app = createTestApp({ cobrosHistoricos: false });
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const { producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad: 2 });
  const auth = 'Bearer ' + vendedor.token;
  const post = (url, body) => request(app).post(url).set('Authorization', auth).send(body);
  const items = [{ producto_id: producto.id, cantidad: 1 }];
  await post('/api/caja/abrir', { monto_apertura: 100 }).expect(201);
  const { body: config } = await request(app).get('/api/pagos/flow/config').set('Authorization', auth).expect(200);
  expect(config).toMatchObject({ proveedor_pago: 'MercadoPago', habilitado: false, cobros_historicos: false });
  await post('/api/pagos/flow/crear', { items, email_pagador: 'cliente@ejemplo.test' }).expect(503);
  await post('/api/pagos/flow/mercadopago/orden-sintetica/espera', {}).expect(409);
  for (const metodo_pago of ['Yape', 'Flow', 'MercadoPago']) {
    await post('/api/ventas', { items, metodo_pago, referencia_pago: '002500' }).expect(400);
  }
  const { PagoFlow, Venta, Producto, EntradaMercaderia, MovimientoCaja } = getModels();
  expect(proveedor).not.toHaveBeenCalled();
  expect(await PagoFlow.count()).toBe(0);
  expect(await Venta.count()).toBe(0);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);
  await post('/api/ventas', { items, metodo_pago: 'Efectivo', monto_recibido: 10 }).expect(201);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(10);
  expect((await Producto.findByPk(producto.id)).stock).toBe(1);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(1);
});

it('crea Checkout Pro en soles, bloquea caja pendiente y aplica una confirmación una sola vez', async () => {
  await prepareCleanDatabase();
  vi.stubEnv('MP_CHECKOUT_ENABLED', 'true');
  vi.stubEnv('MP_ENVIRONMENT', 'test');
  vi.stubEnv('MP_ACCESS_TOKEN', 'token-sintetico');
  vi.stubEnv('MP_WEBHOOK_SECRET', '');
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const { producto } = await createProductWithStock(app, admin.token, { precio: 25, cantidad: 5 });
  const autorizacion = `Bearer ${vendedor.token}`;
  const id = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9';
  const idCancelado = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP8';
  const idConflicto = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP7';
  let orden;
  let ordenPagada;
  let solicitudesReembolso = 0;
  let perderSiguienteRespuesta = false;
  const creaciones = [];
  const simular = vi.fn(async (url, options) => {
    if (url === 'https://api.mercadopago.com/v1/orders' && options.method === 'POST') {
      const body = JSON.parse(options.body);
      expect(options.headers['X-Idempotency-Key']).toBe(body.external_reference);
      expect(body).toMatchObject({ type: 'online', processing_mode: 'manual', total_amount: '25.00' });
      expect(body.config.payment_method).toEqual({ not_allowed_types: ['ticket'], not_allowed_ids: ['pagoefectivo_atm', 'paycash'] });
      expect(body).not.toHaveProperty('payer');
      expect(body.items).toEqual([{ title: 'Compra Minimarket', unit_price: '25.00', quantity: 1 }]);
      creaciones.push(body.external_reference);
      if (perderSiguienteRespuesta) {
        perderSiguienteRespuesta = false;
        throw Error('Se perdió la respuesta de creación');
      }
      const idCreado = !orden ? id : orden.id === id ? idCancelado : idConflicto;
      orden = { ...body, id: idCreado, currency: 'PEN', total_paid_amount: '0.00', status: 'created',
        checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect' };
      return Response.json(orden, { status: 201 });
    }
    if (url === `https://api.mercadopago.com/v1/orders/${id}/refund`) {
      solicitudesReembolso += 1;
      expect(options.headers['X-Idempotency-Key']).toBe(`refund-${ordenPagada.external_reference}`);
      throw Error('La respuesta se perdió después de recibir la solicitud');
    }
    if (url === `https://api.mercadopago.com/v1/orders/${idConflicto}/refund`) {
      orden.status = 'refunded';
      orden.status_detail = 'refunded';
      return Response.json(orden);
    }
    if (url === `https://api.mercadopago.com/v1/orders/${id}` && ordenPagada) return Response.json(ordenPagada);
    if (url === `https://api.mercadopago.com/v1/orders/${orden.id}`) return Response.json(orden);
    if (url === `https://api.mercadopago.com/v1/orders/${idCancelado}/cancel`) {
      orden.status = 'canceled';
      delete orden.total_paid_amount;
      orden.transactions = { payments: [{ status: 'canceled' }] };
      return Response.json(orden);
    }
    throw Error('Solicitud fuera del simulador');
  });
  vi.stubGlobal('fetch', simular);
  const abrir = await request(app).post('/api/caja/abrir').set('Authorization', autorizacion).send({ monto_apertura: 100 });
  expect(abrir.status).toBe(201);
  const iniciar = (clave, cantidad = 1) => request(app).post('/api/pagos/flow/crear').set('Authorization', autorizacion)
    .set('Idempotency-Key', clave).send({
      items: [{ producto_id: producto.id, cantidad }],
    });
  const checkout = await iniciar('mercadopago-001');
  expect(checkout.status).toBe(201);
  expect(checkout.body).toMatchObject({ monto: 25, proveedor_pago: 'MercadoPago', estado: 'Pendiente' });
  expect((await iniciar('mercadopago-001')).body.flow_token).toBe(checkout.body.flow_token);
  expect((await iniciar('mercadopago-001', 2)).status).toBe(409);
  expect((await iniciar('mercadopago-002')).status).toBe(409);
  expect(creaciones).toHaveLength(1);
  const cerrar = () => request(app).post('/api/caja/cerrar').set('Authorization', autorizacion)
    .send({ monto_contado_efectivo: 100, monto_contado_yape: 0 });
  expect((await cerrar()).status).toBe(409);
  const url = '/api/pagos/flow/mercadopago/notificacion?data.id=' + id;
  expect((await request(app).post(url)).status).toBe(401);
  const consultar = () => request(app).post(`/api/pagos/flow/${checkout.body.flow_token}/confirmar`)
    .set('Authorization', autorizacion);
  expect((await consultar()).body.estado).toBe('Pendiente');
  const { Venta, Producto } = getModels();
  expect(await Venta.count()).toBe(0);
  orden = { ...orden, status: 'processed', status_detail: 'accredited', total_paid_amount: '24.00' };
  expect((await consultar()).status).toBe(409);
  expect(await Venta.count()).toBe(0);
  orden.total_paid_amount = '25.00';
  orden.transactions = { payments: [
    { status: 'failed', status_detail: 'insufficient_amount', payment_method: { id: 'visa' } },
    { status: 'processed', status_detail: 'accredited', paid_amount: '25.00', payment_method: { id: 'yape' } },
  ] };
  vi.stubEnv('MP_WEBHOOK_SECRET', 'firma-sintetica');
  const fecha = String(Date.now());
  const urlPanel = '/api/pagos/flow/mercadopago/notificacion?data.id=123456';
  const firmaPanel = createHmac('sha256', 'firma-sintetica')
    .update(`id:123456;request-id:panel;ts:${fecha};`).digest('hex');
  expect((await request(app).post(urlPanel)).status).toBe(401);
  expect((await request(app).post(urlPanel).set('x-request-id', 'panel')
    .set('x-signature', `ts=${fecha},v1=${firmaPanel}`)).status).toBe(200);
  expect(await Venta.count()).toBe(0);
  const firma = createHmac('sha256', 'firma-sintetica')
    .update(`id:${id.toLowerCase()};request-id:ensayo;ts:${fecha};`).digest('hex');
  const notificar = () => request(app).post(url).set('x-request-id', 'ensayo').set('x-signature', `ts=${fecha},v1=${firma}`);
  const firmaOriginal = createHmac('sha256', 'firma-sintetica')
    .update(`id:${id};request-id:ensayo;ts:${fecha};`).digest('hex');
  expect((await request(app).post(url).set('x-request-id', 'otro')
    .set('x-signature', `ts=${fecha},v1=${firmaOriginal}`)).status).toBe(401);
  const resultados = await Promise.all([
    notificar(),
    request(app).post(url).set('x-request-id', 'ensayo')
      .set('x-signature', `ts=${fecha},v1=${firmaOriginal}`),
    consultar(),
  ]);
  expect(resultados.map(resultado => resultado.status)).toEqual([200, 200, 200]);
  expect((await consultar()).body.venta).toMatchObject({ proveedor_pago: 'MercadoPago', monto_total: '25.00', flow_medio_pago: 'yape' });
  expect(await Venta.count()).toBe(1);
  expect((await Producto.findByPk(producto.id)).stock).toBe(4);
  ordenPagada = { ...orden };
  perderSiguienteRespuesta = true;
  expect((await iniciar('mercadopago-003')).status).toBe(503);
  expect((await cerrar()).status).toBe(409);
  const config = await request(app).get('/api/pagos/flow/config').set('Authorization', autorizacion);
  const reserva = config.body.orden_abierta;
  expect(reserva).toMatchObject({ checkout_url: '', estado: 'Pendiente' });
  const recuperada = await request(app).post(`/api/pagos/flow/${reserva.flow_token}/confirmar`)
    .set('Authorization', autorizacion);
  expect(recuperada.body.pago.checkout_url).toMatch(/^https:/);
  expect(creaciones[1]).toBe(creaciones[2]);
  orden.status = 'action_required';
  orden.status_detail = 'waiting_retry';
  delete orden.total_paid_amount;
  orden.transactions = { payments: [{ status: 'failed', status_detail: 'insufficient_amount' }] };
  const rechazada = await request(app).post(`/api/pagos/flow/${reserva.flow_token}/confirmar`)
    .set('Authorization', autorizacion);
  expect(rechazada.body).toMatchObject({ estado: 'Pendiente', mensaje: expect.stringContaining('mismo QR') });
  expect(await Venta.count()).toBe(1);
  const cancelada = await request(app).post(`/api/pagos/flow/mercadopago/${reserva.flow_token}/cancelar`)
    .set('Authorization', autorizacion);
  expect(cancelada.body.estado).toBe('Anulado');
  expect(await Venta.count()).toBe(1);

  const venta = await Venta.findOne({ include: [{ association: 'detalles' }] });
  const anular = (token, datos) => request(app).patch(`/api/ventas/${venta.id}/anular`)
    .set('Authorization', `Bearer ${token}`).send(datos);
  const devolucion = {
    motivo: 'Devolución de producto en buen estado',
    detalles: venta.detalles.map(detalle => ({ id: detalle.id, reponer_stock: true })),
  };
  expect((await anular(vendedor.token, devolucion)).status).toBe(403);
  expect((await anular(admin.token, { ...devolucion, metodo_devolucion: 'Efectivo' })).status).toBe(400);
  const pendiente = await anular(admin.token, devolucion);
  expect(pendiente.status).toBe(200);
  expect(pendiente.body).toMatchObject({ estado: 'Anulada', flow_reembolso_estado: 'por_conciliar' });
  expect(solicitudesReembolso).toBe(1);
  const { MovimientoCaja } = getModels();
  const devoluciones = () => MovimientoCaja.unscoped().findAll({ where: { tipo: 'Anulacion' } });
  expect(await devoluciones()).toHaveLength(0);
  expect((await cerrar()).status).toBe(409);
  ordenPagada = { ...ordenPagada, status: 'refunded', status_detail: 'refunded' };
  const reenvios = await Promise.all([notificar(), notificar(), anular(admin.token, {})]);
  expect(reenvios.map(resultado => resultado.status)).toEqual([200, 200, 200]);
  expect((await devoluciones()).map(m => [m.metodo, m.monto])).toEqual([['Flow', '25.00']]);
  expect(solicitudesReembolso).toBe(1);
  expect((await Producto.findByPk(producto.id)).stock).toBe(5);

  const ventaEnRiesgo = await iniciar('mercadopago-004');
  expect(ventaEnRiesgo.status).toBe(201);
  const ventaEfectivo = (token) => request(app).post('/api/ventas')
    .set('Authorization', `Bearer ${token}`).send({
      items: [{ producto_id: producto.id, cantidad: 5 }],
      tipo_comprobante: 'Boleta', metodo_pago: 'Efectivo', monto_recibido: 125,
    });
  expect((await ventaEfectivo(vendedor.token)).status).toBe(409);
  const otroVendedor = await loginAs(app, 'CTA-VEN2');
  expect((await request(app).post('/api/caja/abrir')
    .set('Authorization', `Bearer ${otroVendedor.token}`).send({ monto_apertura: 100 })).status).toBe(201);
  expect((await ventaEfectivo(otroVendedor.token)).status).toBe(201);
  orden.status = 'processed';
  orden.status_detail = 'accredited';
  orden.total_paid_amount = '25.00';
  const confirmarConflicto = await request(app).post(`/api/pagos/flow/${ventaEnRiesgo.body.flow_token}/confirmar`)
    .set('Authorization', autorizacion);
  expect(confirmarConflicto.status).toBe(409);
  expect(confirmarConflicto.body.estado).toBe('Conflicto');
  const urlReembolso = `/api/pagos/flow/${ventaEnRiesgo.body.flow_token}/reembolsar`;
  expect((await request(app).post(urlReembolso).set('Authorization', autorizacion)).status).toBe(403);
  const reembolsada = await request(app).post(urlReembolso).set('Authorization', `Bearer ${admin.token}`);
  expect(reembolsada.body.estado).toBe('Reembolsado');
  expect((await Producto.findByPk(producto.id)).stock).toBe(0);
  expect(await Venta.count()).toBe(2);
  expect((await cerrar()).status).toBe(200);
});
