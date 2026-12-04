import { createHmac } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createTestApp, createProductWithStock, getModels, loginAs, prepareCleanDatabase, request } from './helpers.mjs';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function preparar(medio, cantidad = 2) {
  await prepareCleanDatabase();
  vi.stubEnv('MP_CHECKOUT_ENABLED', 'true');
  vi.stubEnv('MP_ENVIRONMENT', 'test');
  vi.stubEnv('MP_ACCESS_TOKEN', 'sintetico');
  vi.stubEnv('MP_WEBHOOK_SECRET', 'ensayo');
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const { producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad });
  const gerente = await loginAs(app, 'CTA-GER');
  const relevo = await loginAs(app, 'CTA-VEN2');
  const post = (url, datos, actor = vendedor) => request(app).post(url)
    .set('Authorization', 'Bearer ' + actor.token).send(datos);
  await post('/api/caja/abrir', { monto_apertura: 100 }).expect(201);
  const id = 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9';
  const orden = { id, currency: 'PEN', total_amount: '10.00', status: 'action_required',
    status_detail: 'waiting_payment', checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect',
    transactions: { payments: [{ status: 'action_required', payment_method: { id: medio } }] } };
  const api = 'https://api.mercadopago.com/v1/orders';
  let perderRespuesta = false;
  const simular = vi.fn(async (url, options) => {
    if (url === api && options.method === 'POST') {
      orden.external_reference = JSON.parse(options.body).external_reference;
      return Response.json(orden, { status: 201 });
    }
    if (url === api + '/' + id + '/cancel') {
      orden.status = 'canceled';
      orden.transactions.payments[0].status = 'canceled';
      return Response.json(orden);
    }
    if (url === api + '/' + id + '/refund') {
      Object.assign(orden, { status: 'refunded', status_detail: 'refunded' });
      if (perderRespuesta) throw Error('Respuesta de devolución interrumpida');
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
  const cerrar = (efectivo = 100) => post('/api/caja/cerrar', { monto_contado_efectivo: efectivo, monto_contado_yape: 0 });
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
    const movimientos = await MovimientoCaja.findAll({ where: { tipo: 'Venta' } });
    expect(movimientos.map(m => Number(m.monto))).toEqual(Array(ventas).fill(10));
    expect(new Set(movimientos.map(m => m.venta_id)).size).toBe(ventas);
    expect(await MovimientoCaja.count({ where: { tipo: 'Apertura', monto: 100 } })).toBe(1);
    const revision = await request(app).get('/api/pagos/flow/config?revision=1')
      .set('Authorization', 'Bearer ' + gerente.token).expect(200);
    expect(revision.body.conflictos.reduce((s, p) => s + Number(p.monto), 0)).toBe(estado === 'Conflicto' ? 10 : 0);
    const registro = await PagoFlow.findByPk(pago.id);
    if (registro.en_espera_desde || registro.venta_alternativa_id) {
      expect(revision.body.ordenes_en_espera).toContainEqual(expect.objectContaining({ id: pago.id, estado }));
    }
    expect((await Producto.findByPk(producto.id)).stock).toBe(cantidad - ventas);
    expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(cantidad - ventas);
    expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(digitales);
    expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(ventas - digitales);
  }
  return { orden, confirmar, cobrarEfectivo, cerrar, avisar, acreditar, verificar, simular,
    pago, relevo, gerente, app,
    perderRespuesta: () => { perderRespuesta = true; },
    apartar: actor => post('/api/pagos/flow/mercadopago/' + pago.flow_token + '/espera', {}, actor),
    cancelar: () => post('/api/pagos/flow/mercadopago/' + pago.flow_token + '/cancelar', {}),
    alternativo: () => post('/api/ventas', { items, metodo_pago: 'Efectivo', monto_recibido: 10, orden_mp_cancelada_id: pago.id }),
    consultar: actor => request(app).get('/api/pagos/flow/config?revision=1').set('Authorization', 'Bearer ' + actor.token),
    revisar: (supervisor) => request(app).get('/api/pagos/flow/config?revision=1').set('Authorization', 'Bearer ' + (supervisor ? admin : vendedor).token),
    reembolsar: (actor = gerente) => post(ruta + '/reembolsar', {}, actor) };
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

it('AG-01/06: recuperar espera tras corte, cerrar con B y conciliar en el relevo', async () => {
  const c = await preparar('paycash');
  await c.apartar(c.relevo).expect(404);
  await c.apartar(c.gerente).expect(403);
  c.simular.mockRejectedValueOnce(Error('Corte'));
  await c.apartar().expect(503);
  await c.cobrarEfectivo().expect(409);
  await c.apartar().expect(200);
  await c.apartar().expect(200);
  await c.verificar('Pendiente', 0, 0);
  await c.cobrarEfectivo().expect(201);
  await c.verificar('Pendiente', 1, 0);
  const cierre = await c.cerrar(110).expect(200);
  expect(Number(cierre.body.monto_esperado_efectivo)).toBe(110);
  expect(Number(cierre.body.diferencia_efectivo)).toBe(0);
  const relevo = (await c.consultar(c.relevo).expect(200)).body.ordenes_en_espera[0];
  expect(relevo).toMatchObject({ id: c.pago.id, turno_id: c.pago.turno_id, estado: 'Pendiente' });
  expect(relevo).not.toHaveProperty('flow_token');
  expect(relevo).not.toHaveProperty('email_pagador');
  c.acreditar();
  await c.avisar().expect(200);
  await c.verificar('Conflicto', 1, 0);
  expect((await c.consultar(c.gerente)).body.conflictos[0].motivo_conflicto).toMatch(/turno/i);
  await c.reembolsar(c.relevo).expect(403);
  await c.reembolsar().expect(200);
  await c.verificar('Reembolsado', 1, 0);
  const turno = await getModels().Turno.findByPk(c.pago.turno_id);
  expect(Number(turno.monto_esperado_efectivo)).toBe(110);
  expect(turno.estado).toBe('Cerrado');
});

it('AG-02/04/05: última unidad, avisos y devolución con respuesta perdida', async () => {
  const c = await preparar('pagoefectivo_atm', 1);
  await c.apartar().expect(200);
  await c.cobrarEfectivo().expect(201);
  await c.verificar('Pendiente', 1, 0);
  c.acreditar();
  const [aviso, solicitud] = await Promise.all([c.avisar(), c.reembolsar()]);
  expect(aviso.status).toBe(200);
  expect([409, 200]).toContain(solicitud.status);
  if (solicitud.status === 409) {
    await c.verificar('Conflicto', 1, 0);
    await c.cerrar(110).expect(409);
    c.perderRespuesta();
    await c.reembolsar().expect(503);
    expect(c.orden.status).toBe('refunded');
    await c.verificar('Conflicto', 1, 0);
  }
  await Promise.all([c.avisar().expect(200), c.reembolsar().expect(200), c.reembolsar().expect(200)]);
  await c.verificar('Reembolsado', 1, 0);
  expect(c.simular.mock.calls.filter(([url]) => url.endsWith('/refund'))).toHaveLength(1);
  expect(Number((await c.cerrar(110).expect(200)).body.monto_esperado_efectivo)).toBe(110);
});

it('AG-03: cambio de medio enlazado a una sola venta y dinero tardío por devolver', async () => {
  const c = await preparar('paycash');
  await c.alternativo().expect(409);
  await c.apartar().expect(200);
  expect((await c.cancelar().expect(200)).body.estado).toBe('Anulado');
  expect((await c.cancelar().expect(200)).body.estado).toBe('Anulado');
  const venta = (await c.alternativo().expect(201)).body;
  await c.alternativo().expect(409);
  c.acreditar();
  await c.avisar().expect(200);
  await c.verificar('Conflicto', 1, 0);
  expect((await c.consultar(c.gerente)).body.ordenes_en_espera[0].venta_alternativa_id).toBe(venta.id);
  c.perderRespuesta();
  await c.reembolsar().expect(503);
  expect(c.orden.status).toBe('refunded');
  expect((await c.consultar(c.gerente)).body.conflictos[0].flow_reembolso_estado).toBe('por_conciliar');
  await c.verificar('Conflicto', 1, 0);
  await c.reembolsar().expect(200);
  await c.verificar('Reembolsado', 1, 0);
  expect(c.simular.mock.calls.filter(([url]) => url.endsWith('/refund'))).toHaveLength(1);
});

it('AG-07: dos compras idénticas, A se acredita durante el turno y B ya pagó', async () => {
  const c = await preparar('paycash');
  await c.apartar().expect(200);
  const b = await c.cobrarEfectivo().expect(201);
  c.acreditar();
  await Promise.all([c.avisar(), c.avisar(), c.confirmar()]);
  await c.verificar('Pagado', 2, 1);
  const pago = await getModels().PagoFlow.findByPk(c.pago.id);
  expect(pago.venta_id).not.toBe(b.body.id);
  expect(pago.venta_alternativa_id).toBeNull();
  expect(Number((await c.cerrar(110).expect(200)).body.monto_esperado_efectivo)).toBe(110);
});


it('AG-08: instantánea para reinicio con un código en espera y una venta de caja', async () => {
  const c = await preparar('pagoefectivo_atm');
  await c.apartar().expect(200);
  await c.cobrarEfectivo().expect(201);
  await c.verificar('Pendiente', 1, 0);
  const nuevaApp = createTestApp();
  const gerente = await loginAs(nuevaApp, 'CTA-GER');
  const revision = await request(nuevaApp).get('/api/pagos/flow/config?revision=1')
    .set('Authorization', 'Bearer ' + gerente.token).expect(200);
  expect(revision.body.ordenes_en_espera[0]).toMatchObject({ id: c.pago.id, estado: 'Pendiente' });
  await request(nuevaApp).get('/api/health').expect(200);
});
