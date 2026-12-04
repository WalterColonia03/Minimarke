import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { createTestApp, createProductWithStock, loginAs, prepareCleanDatabase, request, getModels, getActorByAlias } from '../integration/helpers.mjs';
import actores from '../../scripts/db/bootstrap-test-actors.js';

const origen = 'https://api.verifik.co';
const token = 'token-verifik-sintetico';
const imagen = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==';
const originalFetch = globalThis.fetch;
let respuestaCe, solicitudes, server, app, base, producto, entrada, credencialAnterior, vendedor;

test.beforeEach(async () => {
  await prepareCleanDatabase();
  credencialAnterior = process.env.VERIFIK_API_TOKEN;
  process.env.VERIFIK_API_TOKEN = token;
  respuestaCe = 200;
  solicitudes = [];
  globalThis.fetch = async (url, opciones) => {
    const destino = new URL(url);
    expect(destino.origin).toBe(origen);
    expect(opciones.headers.Authorization).toBe('Bearer ' + token);
    solicitudes.push(destino.pathname);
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
  await page.getByRole('button', { name: /realizar venta/i }).click();
  await expect(page.getByText('¡Venta realizada!')).toBeVisible();
  const { Venta, MovimientoCaja, Producto, EntradaMercaderia } = getModels();
  const venta = await Venta.findOne();
  expect(venta.cliente_tipo_doc).toBe(tipo);
  expect(venta.cliente_doc).toBe(numero);
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta', metodo: 'Efectivo' } })).toBe(10);
  expect((await Producto.findByPk(producto.id)).stock).toBe(2);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(2);
}

test('consulta CE devuelve solo datos necesarios y la caída conserva la boleta manual', async ({ page }) => {
  const datos = { numero: '000123456', fecha_nacimiento: '1990-01-01' };
  const gerente = await loginAs(app, 'CTA-GER');
  await request(app).post('/api/consulta/ce').set('Authorization', 'Bearer ' + gerente.token).send(datos).expect(403);
  await request(app).post('/api/consulta/ce').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ ...datos, fecha_nacimiento: '1990-02-30' }).expect(400);
  expect(solicitudes).toEqual([]);

  const consulta = await request(app).post('/api/consulta/ce')
    .set('Authorization', 'Bearer ' + vendedor.token).send(datos).expect('Cache-Control', 'no-store').expect(200);
  expect(consulta.body).toEqual({ nombres: 'Eva Prueba', apellidos: 'Ejemplo CE', resultado: 'encontrado', vigencia: 'vigente' });
  const { LogAcceso } = getModels();
  const registro = await LogAcceso.findOne({ where: { accion: 'datos_personales_consulta', resultado: 'exito' } });
  expect(registro.usuario_id).toBe(vendedor.usuario.id);
  expect(registro.categoria_retencion).toBe('datos_personales_art46_3');
  expect(registro.detalle_tecnico).toContain('origen=verifik');
  expect(registro.detalle_tecnico).toContain('tipo=CE');
  expect(registro.detalle_tecnico).not.toMatch(/000123456|1990|Eva/);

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
  await page.getByPlaceholder('Nombres del adquirente').fill('Eva Manual');
  await page.getByPlaceholder('Apellidos del adquirente').fill('Ejemplo Manual');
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
    nombres: 'Alex Prueba', apellidos: 'Ejemplo PA', numero: 'ZZ900001', resultado: 'lectura_ocr',
  });
  await expect(page.getByText(/datos leídos por OCR/i)).toBeVisible();
  await expect(page.getByPlaceholder('Nombres del adquirente')).toHaveValue('Alex Prueba');
  expect(solicitudes).toEqual(['/v3/ocr/scan-studio']);
  await verificarVenta(page, 'Pasaporte', 'ZZ900001');
});
