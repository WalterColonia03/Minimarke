import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { createTestApp, createProductWithStock, loginAs, prepareCleanDatabase, request, getModels, getActorByAlias } from '../integration/helpers.mjs';
import actores from '../../scripts/db/bootstrap-test-actors.js';

let server, base, producto, entrada;
const originalFetch = globalThis.fetch;
const entornoSimulado = { MP_CHECKOUT_ENABLED: 'true', MP_ENVIRONMENT: 'test', MP_ACCESS_TOKEN: 'sintetico' };
const entornoAnterior = new Map(Object.keys(entornoSimulado).map(nombre => [nombre, process.env[nombre]]));
let orden;
const inicial = {
  id: 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9', currency: 'PEN', total_amount: '10.00',
  status: 'action_required', status_detail: 'waiting_payment',
  checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect',
  transactions: { payments: [{ status: 'action_required', payment_method: { id: 'pagoefectivo_atm' } }] },
};

test.beforeEach(async ({}, testInfo) => {
  await prepareCleanDatabase();
  orden = structuredClone(inicial);
  Object.assign(process.env, entornoSimulado);
  globalThis.fetch = async (url, options) => {
    const api = 'https://api.mercadopago.com/v1/orders';
    if (url === api && options.method === 'POST') {
      orden.external_reference = JSON.parse(options.body).external_reference;
      return Response.json(orden, { status: 201 });
    }
    if (url === api + '/' + orden.id + '/cancel') {
      orden.status = 'canceled';
      orden.transactions.payments[0].status = 'canceled';
      return Response.json(orden);
    }
    if (url === api + '/' + orden.id + '/refund') {
      Object.assign(orden, { status: 'refunded', status_detail: 'refunded' });
      throw Error('Corte después del reembolso');
    }
    if (url === api + '/' + orden.id) return Response.json(orden);
    throw Error('Servicio inesperado en la prueba de cola');
  };
  const app = createTestApp({ serveClientDist: true, cobrosHistoricos: !testInfo.tags.includes('@mostrador') });
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  ({ producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad: 2 }));
  await request(app).post('/api/caja/abrir').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ monto_apertura: 100 }).expect(201);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

test.afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const [nombre, valor] of entornoAnterior) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await prepareCleanDatabase();
});

async function ingresar(page, alias = 'CTA-VEN1') {
  await page.goto(base + '/login');
  await page.locator('input[type=email]').fill(getActorByAlias(alias).email);
  await page.locator('input[type=password]').fill(process.env.TEST_ACTORS_PASSWORD || actores.DEFAULT_TEST_PASSWORD);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/(ventas|dashboard)$/);
}
async function agregar(page) {
  await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
  await page.getByText(producto.nombre).first().click();
}
async function cerrar(page, monto) {
  await page.goto(base + '/caja');
  await page.getByRole('button', { name: /cerrar turno/i }).click();
  await page.getByPlaceholder('0.00', { exact: true }).first().fill(String(monto));
  await page.getByPlaceholder('0.00', { exact: true }).last().fill('0');
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/caja/cerrar'));
  await page.getByRole('button', { name: /cerrar turno/i }).last().click();
  return respuesta;
}
async function generar(page) {
  await ingresar(page);
  await agregar(page);
  const selector = page.locator('select').filter({ has: page.locator('option[value="Flow"]') });
  await selector.selectOption('Flow');
  await expect(page.getByLabel(/correo del comprador/i)).toHaveCount(0);
  await page.getByRole('button', { name: /generar cobro en mercado pago/i }).click();
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/el código de pago está generado/i)).toBeVisible();
  return selector;
}
test('A se va al agente, B paga S/ 10, el vendedor cierra y el relevo revisa', async ({ page, browser }) => {
  const selector = await generar(page);
  await expect(selector).toBeDisabled();
  await expect(page.getByRole('button', { name: /cancelar para cambiar/i })).toBeEnabled();
  await page.getByRole('button', { name: /dejar en espera/i }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Orden #1' })).toBeVisible();
  await page.reload();
  await expect(selector).toHaveValue('Efectivo');
  await agregar(page);
  await page.getByPlaceholder('Monto recibido').fill('10');
  await page.getByRole('button', { name: /realizar venta/i }).click();
  await expect(page.getByText('¡Venta realizada!')).toBeVisible();
  await saldo();
  const cierre = await cerrar(page, 110);
  expect(cierre.status()).toBe(200);
  expect(Number((await cierre.json()).monto_esperado_efectivo)).toBe(110);
  for (const alias of ['CTA-VEN2', 'CTA-GER']) {
    const relevo = await browser.newPage();
    await ingresar(relevo, alias);
    await relevo.goto(base + '/ventas/historial');
    const ordenes = relevo.getByRole('region', { name: 'Órdenes de agente' });
    await expect(ordenes).toContainText('Orden #1 · Turno #1 · S/ 10.00 · Pendiente');
    await expect(ordenes).toContainText('No entregar');
    await expect(ordenes.getByRole('button', { name: 'Verificar acreditación' })).toHaveCount(alias === 'CTA-GER' ? 1 : 0);
    if (alias === 'CTA-GER') {
      Object.assign(orden, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
      await ordenes.getByRole('button', { name: 'Verificar acreditación' }).click();
      await expect(ordenes).toContainText('Dinero por devolver');
      const revision = relevo.getByRole('region', { name: 'Cobros en revisión' });
      await expect(revision).toContainText('El turno de origen ya cerró');
      relevo.on('dialog', dialog => dialog.accept());
      await revision.getByRole('button', { name: 'Solicitar devolución' }).click();
      await expect(revision).toContainText('Devolución sin confirmar');
      await revision.getByRole('button', { name: 'Consultar devolución' }).click();
      await expect(ordenes).toContainText('Devolución digital confirmada');
      await saldo();
    }
    await relevo.screenshot({ path: 'reports/e2e/cola-' + alias + '.png', fullPage: true });
    await relevo.close();
  }
});
test('mismo cliente: cancelar primero, vincular la venta y conservar el lote', async ({ page }) => {
  const selector = await generar(page);
  await page.getByRole('button', { name: /dejar en espera/i }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Orden #1' })).toBeVisible();
  await page.goto(base + '/ventas/historial');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: /cancelar para cambiar/i }).click();
  await expect(page).toHaveURL(/\/ventas$/);
  await agregar(page);
  await expect(selector).toHaveValue('Efectivo');
  await expect(page.getByRole('status').filter({ hasText: /cambio de medio/i })).toBeVisible();
  await page.getByPlaceholder('Monto recibido').fill('10');
  await page.getByRole('button', { name: /realizar venta/i }).click();
  await expect(page.getByText('¡Venta realizada!')).toBeVisible();
  await saldo();
  const { PagoFlow, Venta } = getModels();
  expect((await PagoFlow.findOne()).venta_alternativa_id).toBe((await Venta.findOne()).id);
});

test('mostrador: efectivo y un único checkout digital que acredita antes de registrar la venta', { tag: '@mostrador' }, async ({ page }) => {
  await ingresar(page);
  await agregar(page);
  const selector = page.getByRole('combobox', { name: 'Medio de pago' });
  await expect(selector.locator('option')).toHaveText(['Efectivo', 'Mercado Pago']);
  await selector.selectOption('Flow');
  await expect(page.getByLabel(/correo del comprador/i)).toHaveCount(0);
  await page.getByRole('button', { name: /generar cobro en mercado pago/i }).click();
  await expect(page.getByRole('img', { name: 'QR de cobro Mercado Pago' })).toBeVisible();
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/pago pendiente/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /dejar en espera/i })).toHaveCount(0);
  await expect(selector).toBeDisabled();
  const { PagoFlow, Venta, Producto, EntradaMercaderia, MovimientoCaja } = getModels();
  expect(await Venta.count()).toBe(0);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);

  Object.assign(orden, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
  orden.transactions.payments = [{ status: 'processed', status_detail: 'accredited', payment_method: { id: 'yape' } }];
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/pago verificado por mercado pago/i)).toBeVisible();
  expect(await Venta.count({ where: { proveedor_pago: 'MercadoPago', monto_total: 10 } })).toBe(1);
  expect(await PagoFlow.count({ where: { proveedor_pago: 'MercadoPago', estado: 'Pagado', email_pagador: null } })).toBe(1);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(10);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(1);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(1);
  const cierre = await cerrar(page, 100);
  expect(cierre.status()).toBe(200);
  expect(Number((await cierre.json()).monto_esperado_efectivo)).toBe(100);
});

test('recarga tras perder respuesta de caja', async ({ page }) => {
  await ingresar(page);
  await agregar(page);
  await page.route('**/api/ventas', async route => {
    const recibida = await route.fetch();
    expect(recibida.status()).toBe(201);
    await route.abort('failed');
  }, { times: 1 });
  await page.getByPlaceholder('Monto recibido').fill('10');
  await page.getByRole('button', { name: /realizar venta/i }).dblclick();
  await expect(page.getByText(/sin respuesta del servidor/i)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
  await page.getByRole('button', { name: 'Recuperar cobro' }).click();
  await expect(page.getByText('¡Venta realizada!')).toBeVisible();
  await saldo();
});

async function saldo() {
  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  expect(await Venta.count()).toBe(1);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(10);
  expect((await Producto.findByPk(producto.id)).stock).toBe(1);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(1);
}
