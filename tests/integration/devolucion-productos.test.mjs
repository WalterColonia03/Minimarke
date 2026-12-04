import { expect, it } from 'vitest';
import { createProductWithStock, createTestApp, getModels, loginAs, prepareCleanDatabase, request } from './helpers.mjs';

it('devuelve S/ 8 una vez y separa leche dañada de agua apta para volver a su lote', async () => {
  await prepareCleanDatabase();
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const autorizar = token => 'Bearer ' + token;
  const leche = await createProductWithStock(app, admin.token, { categoriaNombre: 'Lácteos', nombre: 'Leche UHT entera · caja 946 mL', marca: 'Gloria', precio: 6, cantidad: 3 });
  const agua = await createProductWithStock(app, admin.token, { categoriaNombre: 'Bebidas', nombre: 'Agua con gas · botella 625 mL', marca: 'San Luis', precio: 2, cantidad: 3 });
  await request(app).post('/api/caja/abrir').set('Authorization', autorizar(vendedor.token)).send({ monto_apertura: 100 }).expect(201);
  const { body: venta } = await request(app).post('/api/ventas').set('Authorization', autorizar(vendedor.token))
    .send({ tipo_comprobante: 'Boleta', metodo_pago: 'Efectivo', monto_recibido: 10,
      items: [leche, agua].map(({ producto }) => ({ producto_id: producto.id, cantidad: 1 })) }).expect(201);
  const datos = { motivo: 'Leche con envase roto y agua devuelta sellada', metodo_devolucion: 'Efectivo',
    detalles: venta.detalles.map(d => d.producto.id === leche.producto.id
      ? { id: d.id, reponer_stock: false, motivo_perdida: 'Dañado' }
      : { id: d.id, reponer_stock: true }) };
  const devolver = () => request(app).patch('/api/ventas/' + venta.id + '/anular')
    .set('Authorization', autorizar(admin.token)).send(datos);
  await devolver().expect(200);
  expect((await devolver()).status).toBe(400);
  const { Producto, EntradaMercaderia, BajaInventario, MovimientoCaja } = getModels();
  for (const [item, restante] of [[leche, 2], [agua, 3]]) {
    expect((await Producto.findByPk(item.producto.id)).stock).toBe(restante);
    expect((await EntradaMercaderia.findByPk(item.entrada.id)).cantidad_restante).toBe(restante);
  }
  const bajas = await BajaInventario.findAll({ where: { venta_id: venta.id }, raw: true });
  expect(bajas).toHaveLength(1);
  expect(bajas[0]).toMatchObject({ producto_id: leche.producto.id, cantidad: 1, motivo: 'Dañado' });
  const movimientos = await MovimientoCaja.findAll({ where: { venta_id: venta.id, tipo: 'Anulacion' }, raw: true });
  expect(movimientos).toHaveLength(1);
  expect(movimientos[0]).toMatchObject({ metodo: 'Efectivo', monto: '8.00' });
  const cierre = await request(app).post('/api/caja/cerrar').set('Authorization', autorizar(vendedor.token))
    .send({ monto_contado_efectivo: 100, monto_contado_yape: 0 }).expect(200);
  expect(Number(cierre.body.monto_esperado_efectivo)).toBe(100);
});

it('una fracción de dinero o una botella de tres nunca autoriza anular toda la venta', async () => {
  await prepareCleanDatabase();
  const app = createTestApp();
  const admin = await loginAs(app, 'CTA-ADM');
  const vendedor = await loginAs(app, 'CTA-VEN1');
  const { producto, entrada } = await createProductWithStock(app, admin.token, { precio: 10, cantidad: 3 });
  const cobrar = datos => request(app).post('/api/ventas').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ metodo_pago: 'Efectivo', items: [{ producto_id: producto.id, cantidad: 2 }], ...datos });
  await request(app).post('/api/caja/abrir').set('Authorization', 'Bearer ' + vendedor.token)
    .send({ monto_apertura: 100 }).expect(201);
  await cobrar({ monto_recibido: 12, monto_yape: 8 }).expect(400);
  const { Producto, EntradaMercaderia, MovimientoCaja, Venta, BajaInventario } = getModels();
  expect(await Venta.count()).toBe(0);
  expect(await MovimientoCaja.count({ where: { tipo: 'Venta' } })).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(3);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(3);
  const { body: venta } = await cobrar({ monto_recibido: 30, items: [{ producto_id: producto.id, cantidad: 3 }] }).expect(201);
  const decision = { id: venta.detalles[0].id, reponer_stock: false, motivo_perdida: 'Dañado' };
  for (const datos of [{ monto_devolucion: 10 }, { detalles: [{ ...decision, cantidad: 1 }] }]) {
    await request(app).patch('/api/ventas/' + venta.id + '/anular').set('Authorization', 'Bearer ' + admin.token)
      .send({ motivo: 'Solo una botella dañada', detalles: [decision], ...datos }).expect(400);
  }
  expect((await Venta.findByPk(venta.id)).estado).toBe('Completada');
  expect(await MovimientoCaja.sum('monto', { where: { tipo: 'Venta' } })).toBe(30);
  expect(await MovimientoCaja.count({ where: { tipo: 'Anulacion' } })).toBe(0);
  expect(await BajaInventario.count()).toBe(0);
  expect((await Producto.findByPk(producto.id)).stock).toBe(0);
  expect((await EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(0);
});
