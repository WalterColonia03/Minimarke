import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { createTestApp, createProductWithStock, loginAs, prepareCleanDatabase, request, getModels, getActorByAlias } from '../integration/helpers.mjs';
import actores from '../../scripts/db/bootstrap-test-actors.js';

const origen = 'https://api.verifik.co';
const token = 'token-verifik-sintetico';
const imagen = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';
const originalFetch = globalThis.fetch;
const pagosSimulados = { MP_CHECKOUT_ENABLED: 'true', MP_ENVIRONMENT: 'test', MP_ACCESS_TOKEN: 'sintetico', APIS_PERU_TOKEN: '' };
const anterior = new Map(Object.keys(pagosSimulados).map(nombre => [nombre, process.env[nombre]]));
let ordenDigital, direccionVerifik;
let respuestaCe, solicitudes, server, app, base, producto, entrada, credencialAnterior, vendedor;

test.beforeEach(async () => {
  await prepareCleanDatabase();
  credencialAnterior = process.env.VERIFIK_API_TOKEN;
  Object.assign(process.env, pagosSimulados);
  ordenDigital = null;
  direccionVerifik = 'Av. Pruebas 123';
  process.env.VERIFIK_API_TOKEN = token;
  respuestaCe = 200;
  solicitudes = [];
  globalThis.fetch = async (url, opciones) => {
    const destino = new URL(url);
    if (destino.origin === 'https://api.mercadopago.com') {
      if (destino.pathname === '/v1/orders' && opciones.method === 'POST') {
        const solicitud = JSON.parse(opciones.body);
        ordenDigital = {
          id: 'ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9',
          currency: 'PEN', total_amount: solicitud.total_amount,
          external_reference: solicitud.external_reference, status: 'created',
          checkout_url: 'https://www.mercadopago.com.pe/checkout/v1/redirect',
          transactions: { payments: [] },
        };
        return Response.json(ordenDigital, { status: 201 });
      }
      if (destino.pathname === '/v1/orders/' + ordenDigital?.id) return Response.json(ordenDigital);
      throw new Error('Operación de pasarela inesperada');
    }
    expect(destino.origin).toBe(origen);
    expect(opciones.headers.Authorization).toBe('Bearer ' + token);
    solicitudes.push(destino.pathname);
    if (destino.pathname === '/v3/pe/cedula') {
      expect(destino.searchParams.get('documentType')).toBe('DNI');
      expect(destino.searchParams.get('documentNumber')).toBe('45678912');
      return Response.json({ data: {
        documentType: 'DNI', documentNumber: '45678912', firstName: 'Eva Prueba', lastName: 'Ejemplo DNI',
        dateOfBirth: '01/01/1990',
      } });
    }
    if (destino.pathname === '/v3/pe/company') {
      expect(destino.searchParams.get('documentType')).toBe('RUC');
      const numero = destino.searchParams.get('documentNumber');
      return Response.json({ data: {
        documentType: 'RUC', documentNumber: numero, businessName: 'Empresa Verifik de Prueba',
        stateTaxpayer: 'ACTIVO', conditionTaxpayer: 'HABIDO', address: direccionVerifik,
      } });
    }
    if (destino.pathname === '/v2/pe/foreigner-id/ce') {
      expect(opciones.method).toBe('GET');
      expect(destino.searchParams.get('documentNumber')).toBe('000123456');
      expect(destino.searchParams.get('dateOfBirth')).toBe('01/01/1990');
      if (respuestaCe !== 200) return Response.json({ message: 'respuesta sensible del proveedor' }, { status: respuestaCe });
      return Response.json({ data: {
        documentNumber: '000123456', dateOfBirth: '01/01/1990', firstName: 'Eva Prueba',
        lastName: 'Ejemplo CE', foreignerIdExpiration: '01/01/2090', nationality: 'dato innecesario',
      } });
    }
    expect(destino.pathname).toBe('/v3/ocr/scan-studio');
    expect(opciones.method).toBe('POST');
    expect(JSON.parse(opciones.body)).toEqual({ documentType: 'PA', image: imagen });
    return Response.json({ data: {
      documentType: 'PA', status: 'ACTIVE_BUT_UNVERIFIED', url: 'https://example.test/imagen-privada',
      OCRExtraction: { firstName: 'Alex Prueba', lastName: 'Ejemplo PA', documentNumber: 'ZZ900001', dateOfBirth: '01/01/1990' },
    } });
  };
  app = createTestApp({ serveClientDist: true, cobrosHistoricos: false });
  const admin = await loginAs(app, 'CTA-ADM');
  vendedor = await loginAs(app, 'CTA-VEN1');
  ({ producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad: 3 }));
  await request(app).post('/api/caja/abrir').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ monto_apertura: 100 }).expect(201);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});

test.afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const [nombre, valor] of anterior) {
    if (valor === undefined) delete process.env[nombre];
    else process.env[nombre] = valor;
  }
  if (credencialAnterior === undefined) delete process.env.VERIFIK_API_TOKEN;
  else process.env.VERIFIK_API_TOKEN = credencialAnterior;
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await prepareCleanDatabase();
});

async function prepararBoleta(page, tipo) {
  await page.goto(base + '/login');
  await page.locator('input[type=email]').fill(getActorByAlias('CTA-VEN1').email);
  await page.locator('input[type=password]').fill(process.env.TEST_ACTORS_PASSWORD || actores.DEFAULT_TEST_PASSWORD);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/ventas$/);
  await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
  await page.getByText(producto.nombre, { exact: true }).first().click();
  await page.getByRole('checkbox', { name: /comprador solicita identificación/i }).check();
  await page.locator('select').filter({ has: page.locator('option[value="Pasaporte"]') }).selectOption(tipo);
}

async function verificarVenta(page, tipo, numero) {
  await page.getByPlaceholder('Monto recibido').fill('10');
  const cobrar = page.getByRole('button', { name: /realizar venta/i });
  await expect(cobrar).toBeDisabled();
  await page.getByRole('button', { name: 'El cliente confirma sus datos' }).click();
  await cobrar.click();
  await expect(page.getByText('¡Venta realizada!')).toBeVisible();
  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  const venta = await Venta.findOne();
  expect(venta.cliente_tipo_doc).toBe(tipo);
  expect(venta.cliente_doc).toBe(numero);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(10);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);
}

test('consulta CE bloquea el cobro identificado sin respuesta del proveedor y conserva el carrito', async ({ page }) => {
  const datos = { numero: '000123456', fecha_nacimiento: '1990-01-01' };
  const gerente = await loginAs(app, 'CTA-GER');
  await request(app).post('/api/consulta/ce').set('Authorization', 'Bearer ' + gerente.token).send(datos).expect(403);
  await request(app).post('/api/consulta/ce').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ ...datos, fecha_nacimiento: '1990-02-30' }).expect(400);
  expect(solicitudes).toEqual([]);

  const consulta = await request(app).post('/api/consulta/ce')
    .set('Authorization', 'Bearer ' + vendedor.token).send(datos).expect('Cache-Control', 'no-store').expect(200);
  expect(consulta.body).toEqual({ nombres: 'Eva Prueba', apellidos: 'Ejemplo CE', resultado: 'encontrado', vigencia: 'vigente', prueba_identidad: expect.any(String) });
  const { LogAcceso } = getModels();
  const registro = await LogAcceso.findOne({ where: { accion: 'datos_personales_consulta', resultado: 'exito' } });
  expect(registro.usuario_id).toBe(vendedor.usuario.id);
  expect(registro.categoria_retencion).toBe('datos_personales_art46_3');
  expect(registro.detalle_tecnico).toContain('origen=verifik');
  expect(registro.detalle_tecnico).toContain('tipo=CE');
  expect(registro.detalle_tecnico).not.toMatch(/000123456|1990|Eva/);

  const intento = {
    metodo_pago: 'Efectivo', monto_recibido: 10, tipo_comprobante: 'Boleta', identificacion_solicitada: true,
    cliente_tipo_doc: 'CE', cliente_doc: datos.numero, cliente_nombres: 'Eva Prueba', cliente_apellidos: 'Ejemplo CE',
    items: [{ producto_id: producto.id, cantidad: 1 }],
  };
  await request(app).post('/api/ventas').set('Authorization', 'Bearer ' + vendedor.token)
    .send(intento).expect(400);
  await request(app).post('/api/ventas').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ ...intento, prueba_identidad: consulta.body.prueba_identidad }).expect(400);
  const alterada = await request(app).post('/api/ventas').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ ...intento, cliente_nombres: 'Nombre escrito', prueba_identidad: consulta.body.prueba_identidad }).expect(400);
  expect(alterada.body.codigo).toBe('IDENTIDAD_NO_VERIFICADA');
  const nuevoVendedor = await loginAs(app, 'CTA-VEN2');
  await request(app).post('/api/caja/abrir').set('Authorization', 'Bearer ' + nuevoVendedor.token)
    .send({ monto_apertura: 100 }).expect(201);
  await request(app).post('/api/ventas').set('Authorization', 'Bearer ' + nuevoVendedor.token)
    .send({ ...intento, prueba_identidad: consulta.body.prueba_identidad }).expect(400);
  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  expect(await Venta.count()).toBe(0);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(3);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(3);

  await prepararBoleta(page, 'CE');
  await page.getByPlaceholder('Ej. 001234567').fill(datos.numero);
  await page.getByText(/consultar carné en Verifik/i).click();
  await page.getByLabel('Fecha de nacimiento para la consulta').fill(datos.fecha_nacimiento);
  respuestaCe = 404;
  await page.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(page.getByText(/no encontró el carné/i)).toBeVisible();
  respuestaCe = 503;
  await page.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(page.getByText(/Verifik no está disponible/i)).toBeVisible();
  await page.getByPlaceholder('Ej. 001234567').fill('000123457');
  await expect(page.getByLabel('Fecha de nacimiento para la consulta')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Enviar consulta' })).toBeDisabled();
  await page.getByPlaceholder('Ej. 001234567').fill(datos.numero);
  await page.getByPlaceholder('Monto recibido').fill('10');
  await expect(page.getByPlaceholder('Nombres del adquirente')).not.toBeEditable();
  await expect(page.getByPlaceholder('Apellidos del adquirente')).not.toBeEditable();
  await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
  await expect(page.getByText(producto.nombre, { exact: true }).first()).toBeVisible();

  respuestaCe = 200;
  await page.getByLabel('Fecha de nacimiento para la consulta').fill(datos.fecha_nacimiento);
  await page.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(page.getByPlaceholder('Nombres del adquirente')).toHaveValue('Eva Prueba');
  await verificarVenta(page, 'CE', datos.numero);
});

test('pasaporte completa la boleta a partir de una lectura OCR de imagen sintética', async ({ page }) => {
  await request(app).post('/api/consulta/pasaporte').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ imagen: 'https://example.test', tipo_imagen: 'image/png' }).expect(400);
  expect(solicitudes).toEqual([]);

  await prepararBoleta(page, 'Pasaporte');
  await page.getByText(/leer pasaporte con Verifik/i).click();
  await page.getByLabel('Imagen de la página de datos del pasaporte').setInputFiles({
    name: 'imagen-sintetica.png', mimeType: 'image/png', buffer: Buffer.from(imagen, 'base64'),
  });
  const respuesta = page.waitForResponse(r => r.url().endsWith('/api/consulta/pasaporte'));
  await page.getByRole('button', { name: 'Enviar imagen y leer' }).click();
  expect(await (await respuesta).json()).toEqual({
    nombres: 'Alex Prueba', apellidos: 'Ejemplo PA', numero: 'ZZ900001', resultado: 'lectura_ocr', prueba_identidad: expect.any(String),
  });
  await expect(page.getByText(/datos leídos por OCR/i)).toBeVisible();
  await expect(page.getByPlaceholder('Nombres del adquirente')).toHaveValue('Alex Prueba');
  await expect(page.getByPlaceholder('Nombres del adquirente')).not.toBeEditable();
  await expect(page.getByPlaceholder('Ej. 001234567')).not.toBeEditable();
  await expect(page.getByPlaceholder('Ej. 001234567')).toHaveValue('ZZ900001');
  expect(solicitudes).toEqual(['/v3/ocr/scan-studio']);
  await verificarVenta(page, 'Pasaporte', 'ZZ900001');
});


test('Mercado Pago exige identidad del proveedor antes de crear la orden y confirma la boleta con esos datos', async ({ page }) => {
  const intento = {
    tipo_comprobante: 'Boleta', identificacion_solicitada: true,
    cliente_tipo_doc: 'CE', cliente_doc: '000123456', cliente_nombres: 'Eva Prueba', cliente_apellidos: 'Ejemplo CE',
    items: [{ producto_id: producto.id, cantidad: 1 }],
  };
  const rechazo = await request(app).post('/api/pagos/flow/crear')
    .set('Authorization', 'Bearer ' + vendedor.token).send(intento).expect(400);
  expect(rechazo.body.codigo).toBe('IDENTIDAD_NO_VERIFICADA');
  expect(ordenDigital).toBeNull();

  await prepararBoleta(page, 'CE');
  await page.getByRole('combobox', { name: 'Medio de pago' }).selectOption('Flow');
  const generar = page.getByRole('button', { name: /generar cobro en mercado pago/i });
  await expect(generar).toBeDisabled();
  await page.getByPlaceholder('Ej. 001234567').fill('000123456');
  await page.getByText(/consultar carné en Verifik/i).click();
  await page.getByLabel('Fecha de nacimiento para la consulta').fill('1990-01-01');
  await page.getByRole('button', { name: 'Enviar consulta' }).click();
  await expect(generar).toBeDisabled();
  await page.getByRole('button', { name: 'El cliente confirma sus datos' }).click();
  const respuestaCheckout = page.waitForResponse(r => r.url().endsWith('/api/pagos/flow/crear'));
  await generar.click();
  const checkout = await respuestaCheckout;
  expect(checkout.status()).toBe(201);
  await expect(page.getByText('Orden Mercado Pago #1')).toBeVisible();

  const headers = await checkout.request().allHeaders();
  await request(app).post('/api/pagos/flow/crear')
    .set('Authorization', headers.authorization)
    .set('Idempotency-Key', headers['idempotency-key'])
    .send({ ...checkout.request().postDataJSON(), cliente_nombres: 'Nombre escrito' }).expect(409);

  Object.assign(ordenDigital, { status: 'processed', status_detail: 'accredited', total_paid_amount: '10.00' });
  ordenDigital.transactions.payments = [{ status: 'processed', status_detail: 'accredited', payment_method: { id: 'yape' } }];
  await page.getByRole('button', { name: /verificar pago en mercado pago/i }).click();
  await expect(page.getByText(/pago verificado por mercado pago/i)).toBeVisible();
  const { PagoFlow, Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  const venta = await Venta.findOne();
  expect(venta.cliente_nombres).toBe('Eva Prueba');
  expect(venta.cliente_apellidos).toBe('Ejemplo CE');
  expect((await PagoFlow.findOne()).payload_venta).not.toHaveProperty('prueba_identidad');
  expect(await Venta.count()).toBe(1);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Flow' } })).toBe(10);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);
});


test('la clave de Verifik cubre DNI y RUC de caja sin Decolecta', async () => {
  const auth = 'Bearer ' + vendedor.token;
  const dni = await request(app).get('/api/consulta/dni/45678912')
    .set('Authorization', auth).expect(200);
  expect(dni.body).toMatchObject({ nombres: 'Eva Prueba', apellidos: 'Ejemplo DNI', prueba_identidad: expect.any(String) });
  expect(dni.body).not.toHaveProperty('dateOfBirth');

  const baseRuc = '2051122334';
  const { calcularDigitoVerificadorRuc } = await import('../../server/utils/ruc.js');
  const ruc = baseRuc + calcularDigitoVerificadorRuc(baseRuc);
  direccionVerifik = 'X'.repeat(256);
  await request(app).get('/api/consulta/ruc/' + ruc).query({ uso: 'venta' })
    .set('Authorization', auth).expect(422);
  direccionVerifik = 'Av. Pruebas 123';
  const ficha = await request(app).get('/api/consulta/ruc/' + ruc).query({ uso: 'venta' })
    .set('Authorization', auth).expect(200);
  expect(ficha.body).toMatchObject({ ruc, razon_social: 'Empresa Verifik de Prueba', direccion: 'Av. Pruebas 123' });
  const venta = {
    metodo_pago: 'Efectivo', monto_recibido: 10, tipo_comprobante: 'Factura',
    cliente_ruc: ruc, cliente_razon_social: ficha.body.razon_social, cliente_direccion: ficha.body.direccion,
    items: [{ producto_id: producto.id, cantidad: 1 }],
  };
  await request(app).post('/api/ventas').set('Authorization', auth)
    .send({ ...venta, prueba_identidad: ficha.body.prueba_identidad }).expect(400);
  const confirmada = await request(app).post('/api/consulta/confirmar-identidad').set('Authorization', auth)
    .send({ tipo: 'RUC', numero: ruc, nombres: ficha.body.razon_social,
      apellidos: ficha.body.direccion, prueba_identidad: ficha.body.prueba_identidad }).expect(200);
  await request(app).post('/api/ventas').set('Authorization', auth)
    .send({ ...venta, cliente_direccion: 'Otra dirección', prueba_identidad: confirmada.body.prueba_identidad }).expect(400);
  const cobrada = await request(app).post('/api/ventas').set('Authorization', auth)
    .send({ ...venta, prueba_identidad: confirmada.body.prueba_identidad }).expect(201);
  expect(cobrada.body).toMatchObject({ cliente_ruc: ruc, cliente_razon_social: 'Empresa Verifik de Prueba', cliente_direccion: 'Av. Pruebas 123' });
  expect(solicitudes).toEqual(['/v3/pe/cedula', '/v3/pe/company', '/v3/pe/company']);
  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  expect(await Venta.count()).toBe(1);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(10);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);
});
