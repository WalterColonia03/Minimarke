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
