import { test, expect } from '@playwright/test';
import { createTestApp, loginAs, prepareCleanDatabase, createProductWithStock, getModels } from '../integration/helpers.mjs';

test.afterAll(async () => {
  await prepareCleanDatabase();
});

test('Historial separa envase dañado y botella apta al devolver una venta completa', async ({ page, request }) => {
  await prepareCleanDatabase();
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const leche = await createProductWithStock(app, admin.token, { nombre: 'Leche UHT · caja 946 mL', categoriaNombre: 'Lácteos', marca: 'Gloria', precio: 6, cantidad: 3 });
  const agua = await createProductWithStock(app, admin.token, { nombre: 'Agua con gas · botella 625 mL', categoriaNombre: 'Bebidas', marca: 'San Luis', precio: 2, cantidad: 3 });
  const headers = { Authorization: 'Bearer ' + vendedor.token };
  expect((await request.post('/api/caja/abrir', { headers, data: { monto_apertura: 100 } })).status()).toBe(201);
  const venta = await request.post('/api/ventas', { headers, data: {
    tipo_comprobante: 'Boleta', metodo_pago: 'Efectivo', monto_recibido: 10,
    items: [leche, agua].map(({ producto }) => ({ producto_id: producto.id, cantidad: 1 })),
  } });
  expect(venta.status()).toBe(201);
  await page.goto('/login');
  await page.evaluate(({ token, usuario }) => {
    localStorage.setItem('token', token);
    localStorage.setItem('usuario', JSON.stringify(usuario));
  }, { token: admin.token, usuario: admin.usuario });
  await page.goto('/ventas/historial');
  const fila = page.locator('tbody tr').first();
  await fila.getByRole('button', { name: /anular/i }).click();
  const modal = page.locator('div.fixed').filter({ has: page.getByRole('button', { name: 'Confirmar anulación' }) }).last();
  await modal.locator('textarea').fill('Leche dañada; agua sellada devuelta en buen estado');
  const cajaLeche = modal.locator('div.rounded-lg.border.p-3').filter({ hasText: 'Leche UHT' });
  await cajaLeche.getByRole('checkbox').uncheck();
  await cajaLeche.locator('select').selectOption('Dañado');
  await expect(modal.locator('div.rounded-lg.border.p-3').filter({ hasText: 'Agua con gas' }).getByRole('checkbox')).toBeChecked();
  await modal.getByRole('button', { name: 'Confirmar anulación' }).click();
  await expect(fila).toContainText('Anulada');
  const { Producto, BajaInventario } = getModels();
  expect((await Producto.findByPk(leche.producto.id)).stock).toBe(2);
  expect((await Producto.findByPk(agua.producto.id)).stock).toBe(3);
  expect(await BajaInventario.count({ where: { producto_id: leche.producto.id, motivo: 'Dañado' } })).toBe(1);
});
