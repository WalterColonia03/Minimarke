import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
import { createTestApp, createProductWithStock, loginAs, prepareCleanDatabase, request, getModels, getActorByAlias } from '../integration/helpers.mjs';
import actores from '../../scripts/db/bootstrap-test-actors.js';

const require = createRequire(import.meta.url);
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');

let server, base, producto, entrada, admin, appPruebas;
const originalFetch = globalThis.fetch;
const entornoSimulado = { MP_CHECKOUT_ENABLED: 'true', MP_ENVIRONMENT: 'test', MP_ACCESS_TOKEN: 'sintetico', MP_WEBHOOK_SECRET: 'firma-sintetica', APIS_PERU_TOKEN: 'reniec-sintetico' };
const entornoAnterior = new Map(Object.keys(entornoSimulado).map(nombre => [nombre, process.env[nombre]]));
let orden, ordenesProveedor, modoDni;
const inicial = {
  id: 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9', currency: 'PEN', total_amount: '10.00',
  status: 'action_required', status_detail: 'waiting_payment',
  checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect',
  transactions: { payments: [{ status: 'action_required', payment_method: { id: 'pagoefectivo_atm' } }] },
};

test.beforeEach(async ({}, testInfo) => {
  await prepareCleanDatabase();
  orden = structuredClone(inicial);
  ordenesProveedor = new Map();
  modoDni = null;
  Object.assign(process.env, entornoSimulado);
  globalThis.fetch = async (url, options) => {
    if (url === 'https://api.decolecta.com/v1/reniec/dni?numero=45678912') {
      if (modoDni === 'noEncontrado') return Response.json({}, { status: 404 });
      return Response.json({
        document_number: modoDni === 'otroDni' ? '45678913' : '45678912',
        first_name: 'Persona Sintética', first_last_name: 'Prueba', second_last_name: 'UAT',
      });
    }
    const api = 'https://api.mercadopago.com/v1/orders';
    if (url === api && options.method === 'POST') {
      const pedido = JSON.parse(options.body);
      const numero = ordenesProveedor.size;
      if (numero > 0) {
        orden = structuredClone(inicial);
        orden.id = inicial.id.slice(0, -1) + numero;
      }
      orden.external_reference = pedido.external_reference;
      orden.total_amount = pedido.total_amount;
      ordenesProveedor.set(orden.id, orden);
      return Response.json(orden, { status: 201 });
    }
    const [id, accion] = String(url).slice(api.length + 1).split('/');
    const pedida = ordenesProveedor.get(id);
    if (pedida && accion === 'cancel') {
      pedida.status = 'canceled';
      pedida.transactions.payments[0].status = 'canceled';
      return Response.json(pedida);
    }
    if (pedida && accion === 'refund') {
      Object.assign(pedida, { status: 'refunded', status_detail: 'refunded' });
      throw Error('Corte después del reembolso');
    }
    if (pedida && !accion) return Response.json(pedida);
    throw Error('Servicio inesperado en la prueba de cola');
  };
  const app = createTestApp({ serveClientDist: true, cobrosHistoricos: !testInfo.tags.includes('@mostrador') });
  admin = await loginAs(app, 'CTA-ADM');
  appPruebas = app;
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

test('mostrador: cancelar y volver a intentar Mercado Pago sin duplicar el cobro', { tag: '@mostrador' }, async ({ page }) => {
  await ingresar(page);
  await agregar(page);
  const medio = page.getByRole('combobox', { name: 'Medio de pago' });
  const generarCobro = page.getByRole('button', { name: /generar cobro en mercado pago/i });
  await medio.selectOption('Flow');
  await generarCobro.click();
  await expect(page.getByText('Orden Mercado Pago #1')).toBeVisible();
  await page.route('**/api/pagos/flow/mercadopago/*/cancelar', async route => {
    const cancelada = await route.fetch();
    expect(cancelada.status()).toBe(200);
    await route.abort('failed');
  }, { times: 1 });
  await page.getByRole('button', { name: /cancelar.*medio/i }).click();
  await expect(page.getByText(/no se pudo cancelar la orden/i)).toBeVisible();
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Orden #1 cancelada' })).toBeVisible();
  await expect(medio).toBeEnabled();
  await expect(medio.locator('option[value="Flow"]')).toBeEnabled({ timeout: 3000 });
  await expect(medio).toHaveValue('Flow');
  await expect(page.getByText('Total: S/ 10.00')).toBeVisible();
  await expect(generarCobro).toBeEnabled();

  await page.route('**/api/pagos/flow/crear', async route => {
    const creada = await route.fetch();
    expect(creada.status()).toBe(201);
    await route.abort('failed');
  }, { times: 1 });
  await generarCobro.click();
  await expect(page.getByText(/no se pudo iniciar el cobro/i)).toBeVisible();
  await generarCobro.click();
  await expect(page.getByText('Orden Mercado Pago #2')).toBeVisible();
  expect(ordenesProveedor.size).toBe(2);

  const { PagoFlow, Venta, Producto, EntradaMercaderia, MovimientoCaja } = getModels();
  const primera = await PagoFlow.findOne({ where: { estado: 'Anulado' } });
  expect(primera.venta_id).toBeNull();
  expect(await Venta.count()).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);

  Object.assign(orden, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
  orden.transactions.payments = [{ status: 'processed', status_detail: 'accredited', payment_method: { id: 'yape' } }];
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/pago verificado por mercado pago/i)).toBeVisible();
  expect(await Venta.count({ where: { proveedor_pago: 'MercadoPago', monto_total: 10 } })).toBe(1);

  const proveedorAnterior = ordenesProveedor.get(primera.mp_order_id);
  Object.assign(proveedorAnterior, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
  proveedorAnterior.transactions.payments = orden.transactions.payments;
  const ts = Math.floor(Date.now() / 1000);
  const firma = createHmac('sha256', entornoSimulado.MP_WEBHOOK_SECRET)
    .update('id:' + primera.mp_order_id.toLowerCase() + ';request-id:aviso;ts:' + ts + ';').digest('hex');
  await request(appPruebas).post('/api/pagos/flow/mercadopago/notificacion')
    .query({ 'data.id': primera.mp_order_id })
    .set('x-request-id', 'aviso').set('x-signature', 'ts=' + ts + ',v1=' + firma).expect(200);
  await primera.reload();
  expect(primera.estado).toBe('Conflicto');
  expect(primera.venta_id).toBeNull();
  expect(await Venta.count()).toBe(1);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(10);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(1);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(1);
});

test('mostrador: boleta dinámica y factura con RUC a S/ 500', { tag: '@mostrador' }, async ({ page }) => {
  const canasta = await createProductWithStock(appPruebas, admin.token, {
    categoriaNombre: 'Canastas UAT', nombre: 'Canasta S/ 700', precio: 700, cantidad: 2,
  });
  const pack = await createProductWithStock(appPruebas, admin.token, {
    categoriaNombre: 'Packs UAT', nombre: 'Pack S/ 500', precio: 500, cantidad: 2,
  });
  await page.setExtraHTTPHeaders({ 'x-test-sunat-mode': 'activo_habido' });
  await ingresar(page);
  await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
  await page.getByText(canasta.producto.nombre, { exact: true }).click();

  const monto = page.getByPlaceholder('Monto recibido');
  const realizar = page.getByRole('button', { name: /realizar venta/i });
  const solicitud = page.getByRole('checkbox', { name: /comprador solicita identificación/i });
  const nombres = page.getByPlaceholder('Nombres del adquirente');
  const aviso = page.getByText(/importe mayor a/i);
  await monto.fill('700');
  await expect(nombres).toHaveCount(0);
  await expect(realizar).toBeEnabled();

  await page.getByText(producto.nombre, { exact: true }).last().click();
  await monto.fill('710');
  await expect(aviso).toBeVisible();
  await expect(solicitud).not.toBeChecked();
  await expect(realizar).toBeDisabled();
  await expect(nombres).not.toBeEditable();
  await page.getByRole('row').filter({ hasText: producto.nombre }).getByRole('button').last().click();
  await monto.fill('700');
  await expect(aviso).toHaveCount(0);
  await expect(nombres).toHaveCount(0);
  await expect(realizar).toBeEnabled();
  await solicitud.check();
  await expect(nombres).toHaveValue('');
  await expect(realizar).toBeDisabled();
  await solicitud.uncheck();
  const respuestaBoleta = page.waitForResponse(r => r.url().endsWith('/api/ventas') && r.request().method() === 'POST');
  await realizar.click();
  expect((await respuestaBoleta).status()).toBe(201);

  await page.goto(base + '/ventas');
  await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
  await page.getByText(pack.producto.nombre, { exact: true }).click();
  await monto.fill('500');
  await solicitud.check();
  await expect(realizar).toBeDisabled();
  await page.getByPlaceholder('12345678').fill('45678912');
  const consultarDni = page.getByTitle('Consultar RENIEC');
  modoDni = 'noEncontrado';
  await consultarDni.click();
  await expect(page.getByText(/DNI no encontrado/i)).toBeVisible();
  await expect(realizar).toBeDisabled();
  modoDni = 'otroDni';
  await consultarDni.click();
  await expect(page.getByText(/DNI devuelto no coincide/i)).toBeVisible();
  await expect(realizar).toBeDisabled();
  modoDni = null;
  await consultarDni.click();
  await expect(nombres).toHaveValue('Persona Sintética');
  await expect(realizar).toBeDisabled();
  await page.getByRole('button', { name: 'El cliente confirma sus datos' }).click();
  await expect(realizar).toBeEnabled();
  await page.getByRole('button', { name: 'Los datos no coinciden' }).click();
  await expect(nombres).toHaveValue('');
  await expect(page.getByPlaceholder('12345678')).toHaveValue('');
  await expect(realizar).toBeDisabled();
  await expect(page.getByText('Total: S/ 500.00')).toBeVisible();

  await page.getByRole('combobox', { name: 'Tipo de comprobante' }).selectOption('Factura');
  await expect(nombres).toHaveCount(0);
  await expect(realizar).toBeDisabled();
  const baseRuc = '2051122334';
  const ruc = baseRuc + calcularDigitoVerificadorRuc(baseRuc);
  await page.getByPlaceholder('20123456789').fill(ruc);
  await page.getByTitle('Consultar SUNAT').click();
  await expect(realizar).toBeDisabled();
  await page.getByRole('button', { name: 'El cliente confirma sus datos' }).click();
  await expect(realizar).toBeEnabled();

  await page.getByRole('combobox', { name: 'Medio de pago' }).selectOption('Flow');
  await page.getByRole('button', { name: /generar cobro en mercado pago/i }).click();
  await expect(page.getByText('Orden Mercado Pago #1')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Orden Mercado Pago #1')).toBeVisible();
  const documento = page.getByRole('combobox', { name: 'Tipo de comprobante' });
  await expect(documento).toHaveValue('Factura');
  await expect(documento).toBeDisabled();
  Object.assign(orden, { status: 'processed', status_detail: 'accredited', total_paid_amount: '500.00' });
  orden.transactions.payments = [{ status: 'processed', status_detail: 'accredited', payment_method: { id: 'yape' } }];
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/pago verificado por mercado pago/i)).toBeVisible();

  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  const boleta = await Venta.findOne({ where: { tipo_comprobante: 'Boleta' } });
  const factura = await Venta.findOne({ where: { tipo_comprobante: 'Factura' } });
  expect(boleta.cliente_doc).toBeNull();
  expect(Number(boleta.monto_total)).toBe(700);
  expect(factura.cliente_ruc).toBe(ruc);
  expect(Number(factura.monto_total)).toBe(500);
  expect(await Venta.count()).toBe(2);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(700);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(500);
  for (const comprada of [canasta, pack]) {
    expect((await Producto.findByPk(comprada.producto.id)).stock).toBe(1);
    expect((await EntradaMercaderia.findByPk(comprada.entrada.id)).cantidad_restante).toBe(1);
  }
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
