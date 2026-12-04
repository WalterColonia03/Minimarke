import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createTestApp, createProductWithStock, getModels, loginAs, prepareCleanDatabase, request } from './helpers.mjs';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function preparar(medio) {
  await prepareCleanDatabase();
  vi.stubEnv('MP_CHECKOUT_ENABLED', 'true');
  vi.stubEnv('MP_ENVIRONMENT', 'test');
  vi.stubEnv('MP_ACCESS_TOKEN', 'sintetico');
  vi.stubEnv('MP_WEBHOOK_SECRET', 'ensayo');
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const { producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad: 2 });
  const post = (url, datos, actor = vendedor) => request(app).post(url)
    .set('Authorization', 'Bearer ' + actor.token).send(datos);
  await post('/api/caja/abrir', { monto_apertura: 100 }).expect(201);
  const id = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9';
  const orden = { id, currency: 'PEN', total_amount: '10.00', status: 'action_required',
    status_detail: 'waiting_payment', checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect',
    transactions: { payments: [{ status: 'action_required', payment_method: { id: medio } }] } };
  const api = 'https://api.mercadopago.com/v1/orders';
  const simular = vi.fn(async (url, options) => {
    if (url === api && options.method === 'POST') {
      orden.external_reference = JSON.parse(options.body).external_reference;
      return Response.json(orden, { status: 201 });
    }
    if (url === api + '/' + id + '/refund') {
      Object.assign(orden, { status: 'refunded', status_detail: 'refunded' });
      return Response.json(orden);
    }
    if (url !== api + '/' + id || options.method !== 'GET') throw Error('Operación inesperada');
    return Response.json(orden);
  });
  vi.stubGlobal('fetch', simular);
  const items = [{ producto_id: producto.id, cantidad: 1 }];
  const { body: pago } = await post('/api/pagos/flow/crear', { items, email_pagador: 'ensayo@ejemplo.test' }).expect(201);
  const ruta = '/api/pagos/flow/' + pago.flow_token;
  const confirmar = () => post(ruta + '/confirmar', {});
  const cobrarEfectivo = () => post('/api/ventas', { items, metodo_pago: 'Efectivo', monto_recibido: 10 });
  const cerrar = () => post('/api/caja/cerrar', { monto_contado_efectivo: 100, monto_contado_yape: 0 });
  const avisar = () => {
    const ts = String(Date.now());
    const firma = createHmac('sha256', 'ensayo').update('id:' + id.toLowerCase() + ';request-id:aviso;ts:' + ts + ';').digest('hex');
    return request(app).post('/api/pagos/flow/mercadopago/notificacion?data.id=' + id)
      .set('x-request-id', 'aviso').set('x-signature', 'ts=' + ts + ',v1=' + firma);
  };
  function acreditar() {
    Object.assign(orden, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
    Object.assign(orden.transactions.payments[0], { status: 'processed', status_detail: 'accredited', paid_amount: '10.00' });
  }
  const { Producto, EntradaMercaderia, MovimientoCaja, Venta, PagoFlow } = getModels();
  async function verificar(estado, ventas, digitales) {
    expect((await PagoFlow.findByPk(pago.id)).estado).toBe(estado);
    expect(await Venta.count()).toBe(ventas);
    expect((await Producto.findByPk(producto.id)).stock).toBe(2 - ventas);
    expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2 - ventas);
    expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(digitales);
    expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(ventas - digitales);
  }
  return { orden, confirmar, cobrarEfectivo, cerrar, avisar, acreditar, verificar, simular,
    revisar: (supervisor) => request(app).get('/api/pagos/flow/config?revision=1').set('Authorization', 'Bearer ' + (supervisor ? admin : vendedor).token),
    reembolsar: () => post(ruta + '/reembolsar', {}, admin) };
}

it.each(['pagoefectivo_atm', 'paycash'])('%s: código emitido, corte, pago exacto y confirmaciones simultáneas', async medio => {
  const c = await preparar(medio);
  const espera = await c.confirmar().expect(200);
  expect(espera.body.mensaje).toMatch(/pendiente.*entregar/i);
  await c.cobrarEfectivo().expect(409);
  await c.cerrar().expect(409);
  c.simular.mockRejectedValueOnce(Error('Microcorte'));
  await c.confirmar().expect(503);
  await c.verificar('Pendiente', 0, 0);
  c.acreditar();
  const resultados = await Promise.all([c.avisar(), c.avisar(), c.confirmar(), c.confirmar()]);
  expect(resultados.map(r => r.status)).toEqual([200, 200, 200, 200]);
  expect(resultados[2].body.venta.flow_medio_pago).toBe(medio);
  await c.verificar('Pagado', 1, 1);
  const cierre = await c.cerrar().expect(200);
  expect(Number(cierre.body.monto_esperado_efectivo)).toBe(100);
});

it('un cobro tardío tras expirar y cambiar a efectivo queda en conflicto y se devuelve una sola vez', async () => {
  const c = await preparar('pagoefectivo_atm');
  c.orden.status = 'expired';
  c.orden.transactions.payments[0].status = 'canceled';
  await c.confirmar().expect(200);
  await c.verificar('Anulado', 0, 0);
  await c.cobrarEfectivo().expect(201);
  c.acreditar();
  await Promise.all([c.avisar().expect(200), c.avisar().expect(200)]);
  await c.verificar('Conflicto', 1, 0);
  expect((await c.revisar(true).expect(200)).body.conflictos).toHaveLength(1);
  expect((await c.revisar(false).expect(200)).body.conflictos).toBeUndefined();
  await c.cerrar().expect(409);
  await c.reembolsar().expect(200);
  await c.reembolsar().expect(200);
  await c.avisar().expect(200);
  await c.verificar('Reembolsado', 1, 0);
  expect((await c.revisar(true).expect(200)).body.conflictos).toEqual([]);
  expect(c.simular.mock.calls.filter(([url]) => url.endsWith('/refund'))).toHaveLength(1);
});

it('montos contradictorios y respuestas de otra orden quedan pendientes de conciliación', async () => {
  const c = await preparar('paycash');
  c.acreditar();
  for (const cambio of [{ total_paid_amount: '10.01' }, { total_paid_amount: '9.99' }, { total_paid_amount: '10.001' },
    { currency: 'USD' }, { external_reference: 'otra-compra' }, { id: 'otra-orden' }, { status: 'canceled' }]) {
    const anterior = { ...c.orden };
    Object.assign(c.orden, cambio);
    await c.confirmar().expect(409);
    await c.verificar('Pendiente', 0, 0);
    Object.assign(c.orden, anterior);
  }
  await c.confirmar().expect(200);
  await c.verificar('Pagado', 1, 1);
});
