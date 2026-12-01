/**
 * tests/integration/venta-conciliada.pi-ven-01.test.mjs
 *
 * PI-VEN-01 (variante actual S/ 500 · proteger correcto · Inmediata ·
 * CA-VEN-02, CA-CAJ-04, CP-VEN-02, CP-VEN-23)
 * Recorrido comercial conciliado completo sobre PostgreSQL real usando un
 * producto unitario a S/ 3.50:
 *  1. Almacenero ingresa 10 unidades vigentes.
 *  2. Vendedor abre turno con S/ 500.00 (mínimo actual en d9a01537 antes de DEC-CAJ-01).
 *  3. Vendedor vende 2 unidades (S/ 7.00) recibiendo S/ 10.00 -> vuelto S/ 3.00, stock 8.
 *  4. Vendedor intenta vender 9 unidades -> rechazo 400 sin alterar stock, correlativo ni caja (CP-VEN-23).
 *  5. Vendedor cierra turno declarando S/ 507.00 -> diferencia S/ 0.00 (apertura contada 1 vez).
 *  6. Administrador consulta detalle del turno y de la venta conciliando todos los IDs.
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

describe('[PI-VEN-01] Recorrido comercial conciliado S/ 3.50 (variante actual S/ 500) en PostgreSQL real', () => {
  let app;

  beforeEach(async () => {
    await prepareCleanDatabase();
    app = createTestApp();
  });

  afterAll(async () => {
    await getModels().sequelize.close();
  });

  it('[PI-VEN-01][CA-VEN-02][CA-CAJ-04][CP-VEN-02][CP-VEN-23] 10 uds -> venta 2 (S/ 7, vuelto S/ 3, stock 8) -> rechazo 9 uds sin mutación -> cierre S/ 507 diferencia 0.00', async () => {
    const models = getModels();
    const alm = await loginAs(app, 'CTA-ALM');
    const ven = await loginAs(app, 'CTA-VEN1');
    const adm = await loginAs(app, 'CTA-ADM');

    // Paso 1: Almacenero ingresa 10 unidades vigentes de S/ 3.50
    const { producto, entrada } = await createProductWithStock(app, alm.token, {
      nombre: 'Galleta Ensayo UAT',
      precio: 3.5,
      cantidad: 10,
    });
    expect(entrada).toBeTruthy();

    // Paso 2: Vendedor abre turno con S/ 500.00 (mínimo vigente actual)
    const aperturaRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({ monto_apertura: 500 });
    expect(aperturaRes.status).toBe(201);
    const turnoId = aperturaRes.body.id;

    // Paso 3: Vendedor vende 2 unidades con S/ 10.00 en efectivo
    const ventaRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 2 }],
      });
    expect(ventaRes.status).toBe(201);
    expect(Number(ventaRes.body.monto_total)).toBe(7);
    expect(Number(ventaRes.body.vuelto)).toBe(3);
    expect(ventaRes.body.serie_comprobante).toBe('B001');
    expect(ventaRes.body.numero_comprobante).toBe(1);
    const ventaId = ventaRes.body.id;

    // Conciliación intermedia en PostgreSQL real
    const prodTrasVenta = await models.Producto.findByPk(producto.id);
    const loteTrasVenta = await models.EntradaMercaderia.findOne({ where: { producto_id: producto.id } });
    expect(prodTrasVenta.stock).toBe(8);
    expect(loteTrasVenta.cantidad_restante).toBe(8);

    // Paso 4 (CP-VEN-23 negativo): intentar vender 9 unidades cuando solo quedan 8
    const rechazoRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 50,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 9 }],
      });
    expect(rechazoRes.status).toBe(400);
    expect(rechazoRes.body?.mensaje).toMatch(/stock insuficiente/i);

    // Verificar cero efectos secundarios tras el rechazo de 9 unidades
    const [ventasCount, detallesCount, consumosCount, movsVentaCount, prodTrasRechazo, cfgTrasRechazo] =
      await Promise.all([
        models.Venta.count(),
        models.DetalleVenta.count(),
        models.ConsumoLote.count(),
        models.MovimientoCaja.count({ where: { tipo: 'Venta' } }),
        models.Producto.findByPk(producto.id),
        models.Configuracion.findByPk(1),
      ]);
    expect(ventasCount).toBe(1);
    expect(detallesCount).toBe(1);
    expect(consumosCount).toBe(1);
    expect(movsVentaCount).toBe(1);
    expect(prodTrasRechazo.stock).toBe(8);
    expect(cfgTrasRechazo.correlativo_boleta).toBe(1);

    // Paso 5: Vendedor cierra el turno contando S/ 507.00 en efectivo y S/ 0.00 Yape
    const cierreRes = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        monto_contado_efectivo: 507,
        monto_contado_yape: 0,
        observaciones: 'Cierre conciliado ensayo Fase 03',
      });
    expect(cierreRes.status).toBe(200);
    expect(Number(cierreRes.body.monto_esperado_efectivo)).toBe(507);
    expect(Number(cierreRes.body.diferencia_efectivo)).toBe(0);
    expect(Number(cierreRes.body.monto_esperado_yape)).toBe(0);
    expect(cierreRes.body.estado).toBe('Cerrado');

    // Paso 6: Administrador verifica venta y turno por consultas independientes
    const [verTurno, verVenta] = await Promise.all([
      request(app).get(`/api/caja/${turnoId}`).set('Authorization', `Bearer ${adm.token}`),
      request(app).get(`/api/ventas/${ventaId}`).set('Authorization', `Bearer ${adm.token}`),
    ]);
    expect(verTurno.status).toBe(200);
    expect(Number(verTurno.body.monto_esperado_efectivo)).toBe(507);
    expect(verVenta.status).toBe(200);
    expect(verVenta.body.serie_comprobante).toBe('B001');
    expect(verVenta.body.numero_comprobante).toBe(1);
    expect(Number(verVenta.body.monto_total)).toBe(7);
  });
});
