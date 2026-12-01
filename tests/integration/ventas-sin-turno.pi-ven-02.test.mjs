/**
 * tests/integration/ventas-sin-turno.pi-ven-02.test.mjs
 *
 * PI-VEN-02 (proteger correcto · Inmediata e independiente de DEC-CAJ-02 ·
 * CA-VEN-02, CP-VEN-21, CP-VEN-28)
 * Verifica en PostgreSQL real que `POST /api/ventas` rechaza con 400 cuando:
 *  (a) el vendedor no tiene ningún turno abierto, y
 *  (b) el vendedor cerró su turno justo antes de intentar registrar la venta.
 * En ambos escenarios comprueba conciliación negativa estricta en BD:
 *  cero ventas, detalles, consumos, movimientos o clientes creados; stock,
 *  cantidad_restante del lote y correlativo_boleta intactos.
 */

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  prepareCleanDatabase,
  createTestApp,
  getModels,
  loginAs,
  createProductWithStock,
  request,
} from './helpers.mjs';

describe('[PI-VEN-02] Regla inviolable de turno abierto en POST /api/ventas (independiente de DEC-CAJ-02)', () => {
  let app;

  beforeEach(async () => {
    await prepareCleanDatabase();
    app = createTestApp();
  });

  afterAll(async () => {
    await getModels().sequelize.close();
  });

  it('[PI-VEN-02][CA-VEN-02][CP-VEN-21] Rechaza venta sin turno abierto con 400 y conserva intactos stock, lotes, caja y correlativo', async () => {
    const models = getModels();
    const alm = await loginAs(app, 'CTA-ALM');
    const ven = await loginAs(app, 'CTA-VEN1');

    // Fijar correlativo_boleta = 5 para verificar ausencia de saltos
    await models.Configuracion.update({ correlativo_boleta: 5 }, { where: { id: 1 } });
    const { producto } = await createProductWithStock(app, alm.token, {
      nombre: 'Galleta Ensayo Sin Turno',
      precio: 3.5,
      cantidad: 10,
    });

    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 2 }],
      });

    expect(res.status).toBe(400);
    expect(res.body?.mensaje).toMatch(/turno de caja abierto/i);

    // Aserciones negativas de integridad en PostgreSQL real
    const [ventasCount, detallesCount, consumosCount, movsCount, clientesCount, prodDb, loteDb, cfgDb] =
      await Promise.all([
        models.Venta.count(),
        models.DetalleVenta.count(),
        models.ConsumoLote.count(),
        models.MovimientoCaja.count(),
        models.Cliente.count(),
        models.Producto.findByPk(producto.id),
        models.EntradaMercaderia.findOne({ where: { producto_id: producto.id } }),
        models.Configuracion.findByPk(1),
      ]);

    expect(ventasCount).toBe(0);
    expect(detallesCount).toBe(0);
    expect(consumosCount).toBe(0);
    expect(movsCount).toBe(0);
    expect(clientesCount).toBe(0);
    expect(prodDb.stock).toBe(10);
    expect(loteDb.cantidad_restante).toBe(10);
    expect(cfgDb.correlativo_boleta).toBe(5);
  });

  it('[PI-VEN-02][CA-VEN-02][CP-VEN-28] Rechaza venta después de cerrar el turno (400) sin crear efectos contables ni alterar stock', async () => {
    const models = getModels();
    const alm = await loginAs(app, 'CTA-ALM');
    const ven = await loginAs(app, 'CTA-VEN1');

    await models.Configuracion.update({ correlativo_boleta: 5 }, { where: { id: 1 } });
    const { producto } = await createProductWithStock(app, alm.token, {
      nombre: 'Galleta Turno Cerrado',
      precio: 3.5,
      cantidad: 10,
    });

    // Abrir turno (mínimo actual S/ 500) y cerrarlo inmediatamente
    const abrirRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({ monto_apertura: 500 });
    expect(abrirRes.status).toBe(201);

    const cerrarRes = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({ monto_contado_efectivo: 500, monto_contado_yape: 0 });
    expect(cerrarRes.status).toBe(200);

    const movsAntes = await models.MovimientoCaja.count();

    // Intentar vender tras cierre del turno
    const ventaRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 2 }],
      });

    expect(ventaRes.status).toBe(400);
    expect(ventaRes.body?.mensaje).toMatch(/turno de caja abierto/i);

    const [ventasCount, movsDespues, prodDb, loteDb, cfgDb] = await Promise.all([
      models.Venta.count(),
      models.MovimientoCaja.count(),
      models.Producto.findByPk(producto.id),
      models.EntradaMercaderia.findOne({ where: { producto_id: producto.id } }),
      models.Configuracion.findByPk(1),
    ]);

    expect(ventasCount).toBe(0);
    expect(movsDespues).toBe(movsAntes);
    expect(prodDb.stock).toBe(10);
    expect(loteDb.cantidad_restante).toBe(10);
    expect(cfgDb.correlativo_boleta).toBe(5);
  });
});
