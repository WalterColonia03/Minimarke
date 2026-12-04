/**
 * tests/integration/bloque1-criticos.test.mjs
 *
 * Verificación empírica en PostgreSQL real + Express (server/app.js) de todos
 * los objetivos técnicos del Bloque 1:
 *  1. Cobro exacto 3 × S/ 1.10 en centavos enteros (H-VEN-20, CHG-06) + validaciones
 *     de comprobante, paginación distinct y anulación con motivo 250 chars.
 *  2. Venta multi-lote (2 lotes) + Reporte de margen sin fan-out y conciliación
 *     cruzada Ventas/Caja/Reportes (H-REP-01), mermas sin fan-out + LEFT JOIN
 *     huérfanos, productos-top limite y stock-critico umbral=0.
 *  3. Cierre forzado post-fix (H-CAJ-20, sin PG 0A000), cierre normal bajo lock,
 *     egreso > efectivo disponible (400), validación numérica estricta y orden de movimientos.
 *  4. Idempotencia en POST /api/ventas (CHG-07, H-VEN-01): reintento 200 sin duplicar,
 *     colisión entre usuarios 409, header vacío 400.
 *  5. Acceso y sesiones (CHG-04 + base H-AUT-01): wildcard %, tipo password, revocación
 *     inmediata en logout/desactivar (persiste tras reactivar), último SuperAdmin,
 *     nombre en blanco, contraseña débil en /me/password, reset sin código sin DoS.
 *  6. Corte de medianoche Perú [Op.gte, Op.lt) y fechas inválidas 400 en los 5 controllers
 *     (reportes, ventas, caja, inventario entradas/bajas/ajustes y logs-acceso).
 */

import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  createTestApp,
  getModels,
  prepareCleanDatabase,
  loginAs,
  futureIsoDate,
  request,
} from './helpers.mjs';

const app = createTestApp();
const {
  sequelize,
  Usuario,
  Producto,
  Venta,
  Turno,
  MovimientoCaja,
  EntradaMercaderia,
  BajaInventario,
  AjusteInventario,
  LogAcceso,
  ConsumoLote,
} = getModels();

const createCategoryAndProduct = async (token, opts = {}) => {
  const {
    categoriaNombre = `Cat ${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    nombre = 'Producto Bloque 1',
    marca = 'Marca Test',
    precio = 5.0,
    manejaVencimiento = false,
    stockMinimo = null,
  } = opts;

  const catRes = await request(app)
    .post('/api/categorias')
    .set('Authorization', `Bearer ${token}`)
    .send({ nombre: categoriaNombre });
  expect(catRes.status).toBe(201);

  const prodRes = await request(app)
    .post('/api/productos')
    .set('Authorization', `Bearer ${token}`)
    .send({
      nombre,
      marca,
      precio,
      categoria_id: catRes.body.id,
      maneja_vencimiento: manejaVencimiento,
      stock_minimo: stockMinimo,
    });
  expect(prodRes.status).toBe(201);
  return { categoria: catRes.body, producto: prodRes.body };
};

const addLot = async (token, { producto_id, cantidad, costo_unitario = null, fecha_vencimiento = null, codigo_lote = null }) => {
  const res = await request(app)
    .post('/api/inventario/entradas')
    .set('Authorization', `Bearer ${token}`)
    .send({ producto_id, cantidad, costo_unitario, fecha_vencimiento, codigo_lote });
  expect(res.status).toBe(201);
  return res.body;
};

describe('[BLOQUE-1] Verificación de integración en PostgreSQL real', () => {
  beforeEach(async () => {
    await prepareCleanDatabase();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── 1. Cobro exacto 3 × 1.10 + Ventas validaciones ────────────────────────
  it('[H-VEN-20][CHG-06][H-VEN-21][H-VEN-23] 3×1.10 exacto (3.29→400, 3.30→201), distinct multi-item, validaciones comprobante y anulación 250 chars', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    const { producto: prod1 } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'Bebidas B1',
      nombre: 'Agua 1.10 B1',
      precio: 1.1,
      manejaVencimiento: false,
      stockMinimo: 2,
    });
    await addLot(adm.token, { producto_id: prod1.id, cantidad: 10, costo_unitario: 0.7 });

    const { producto: prod2 } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'Snacks B1',
      nombre: 'Galleta 2.00 B1',
      precio: 2.0,
      manejaVencimiento: false,
      stockMinimo: 2,
    });
    await addLot(adm.token, { producto_id: prod2.id, cantidad: 10, costo_unitario: 1.0 });

    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    expect(openRes.status).toBe(201);

    // Montos con céntimos no múltiplos de S/ 0.10 (3.99, 99.77) deben rechazarse con 400
    for (const montoCentavos of [3.99, 99.77]) {
      const centRes = await request(app)
        .post('/api/ventas')
        .set('Authorization', `Bearer ${ven1.token}`)
        .send({
          metodo_pago: 'Efectivo',
          monto_recibido: montoCentavos,
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: prod1.id, cantidad: 3 }],
        });
      expect(centRes.status).toBe(400);
      expect(centRes.body.mensaje).toMatch(/múltiplo de S\/ 0\.10/i);
    }

    // 3 × 1.10 con 3.20 debe rechazarse con 400 por monto insuficiente sin tocar stock ni ventas
    const failRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 3.2,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod1.id, cantidad: 3 }],
      });
    expect(failRes.status).toBe(400);
    expect(failRes.body.mensaje).toMatch(/insuficiente/i);
    expect(await Venta.count()).toBe(0);
    expect((await Producto.findByPk(prod1.id)).stock).toBe(10);

    // 3 × 1.10 con 3.30 exacto debe aprobarse 201 con vuelto 0.00 y stock 7
    const okRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 3.3,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod1.id, cantidad: 3 }],
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.monto_total).toBe('3.30');
    expect(okRes.body.monto_recibido).toBe('3.30');
    expect(okRes.body.vuelto).toBe('0.00');
    expect(await Venta.count()).toBe(1);
    expect((await Producto.findByPk(prod1.id)).stock).toBe(7);

    // Validaciones de comprobante: enum inválido y mezclas DNI/RUC -> 400
    const badCompRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5,
        tipo_comprobante: 'NotaDeVenta',
        items: [{ producto_id: prod1.id, cantidad: 1 }],
      });
    expect(badCompRes.status).toBe(400);

    const mixDniRucRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5,
        tipo_comprobante: 'Boleta',
        cliente_dni: '12345678',
        cliente_nombre: 'Cliente Prueba',
        cliente_ruc: '20123456789',
        items: [{ producto_id: prod1.id, cantidad: 1 }],
      });
    expect(mixDniRucRes.status).toBe(400);

    const boletaRucRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5,
        tipo_comprobante: 'Boleta',
        cliente_ruc: '20123456789',
        items: [{ producto_id: prod1.id, cantidad: 1 }],
      });
    expect(boletaRucRes.status).toBe(400);

    // Venta multi-item (2 líneas) -> GET /api/ventas debe contar pagination.total = 2 (distinct: true)
    const multiRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5,
        tipo_comprobante: 'Boleta',
        items: [
          { producto_id: prod1.id, cantidad: 1 },
          { producto_id: prod2.id, cantidad: 1 },
        ],
      });
    expect(multiRes.status).toBe(201);
    expect(multiRes.body.detalles).toHaveLength(2);

    const listRes = await request(app)
      .get('/api/ventas')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.pagination.total).toBe(2);

    // Anulación con motivo de 250 caracteres -> 200 y MovimientoCaja.descripcion <= 255
    const motivo250 = 'M'.repeat(250);
    const anularRes = await request(app)
      .patch(`/api/ventas/${okRes.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: motivo250,
        detalles: okRes.body.detalles.map((d) => ({ id: d.id, reponer_stock: true })),
      });
    expect(anularRes.status).toBe(200);
    expect(anularRes.body.estado).toBe('Anulada');
    const movAnul = await MovimientoCaja.findOne({
      where: { venta_id: okRes.body.id, tipo: 'Anulacion' },
    });
    expect(movAnul).toBeTruthy();
    expect(movAnul.descripcion.length).toBeLessThanOrEqual(255);
  });

  // ─── 2. Venta 2 lotes + Reportes sin fan-out + Conciliación ────────────────
  it('[H-REP-01][H-REP-20] 2 lotes sin fan-out en margen/mermas + conciliación Ventas/Caja/Reportes + limite/umbral=0', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ger = await loginAs(app, 'CTA-GER');

    const { producto: yogurt } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'Lácteos B1',
      nombre: 'Yogurt 2Lotes B1',
      precio: 5.0,
      manejaVencimiento: true,
      stockMinimo: null,
    });
    await addLot(adm.token, {
      producto_id: yogurt.id,
      cantidad: 1,
      costo_unitario: 3.0,
      fecha_vencimiento: futureIsoDate(30),
      codigo_lote: 'LOT-A',
    });
    await addLot(adm.token, {
      producto_id: yogurt.id,
      cantidad: 1,
      costo_unitario: 3.5,
      fecha_vencimiento: futureIsoDate(60),
      codigo_lote: 'LOT-B',
    });

    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    expect(openRes.status).toBe(201);
    const turnoId = openRes.body.id;

    // Venta de 2 uds @ S/ 5.00 = S/ 10.00 consumiendo ambos lotes
    const ventaRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: yogurt.id, cantidad: 2 }],
      });
    expect(ventaRes.status).toBe(201);
    expect(ventaRes.body.monto_total).toBe('10.00');
    expect(await ConsumoLote.count({ where: { tipo: 'Venta' } })).toBe(2);

    // 1) Reporte margen por producto (sin fan-out: 2 uds, 10.00, 6.50, 3.50)
    const margenRes = await request(app)
      .get('/api/reportes/margen/productos')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(margenRes.status).toBe(200);
    expect(margenRes.body).toHaveLength(1);
    expect(margenRes.body[0]).toMatchObject({
      producto_id: yogurt.id,
      total_vendido: 2,
      ingreso_total: 10,
      costo_total: 6.5,
      margen: 3.5,
      margen_pct: 35,
    });

    // 2) Conciliación con GET /api/ventas y GET /api/caja/:turnoId
    const ventasList = await request(app)
      .get('/api/ventas')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(ventasList.status).toBe(200);
    expect(ventasList.body.data).toHaveLength(1);
    expect(ventasList.body.data[0].monto_total).toBe('10.00');
    expect(ventasList.body.data[0].detalles[0].cantidad).toBe(2);

    const turnoDetail = await request(app)
      .get(`/api/caja/${turnoId}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(turnoDetail.status).toBe(200);
    const movVenta = turnoDetail.body.movimientos.find((m) => m.tipo === 'Venta');
    expect(movVenta).toBeTruthy();
    expect(movVenta.monto).toBe(10);
    const efectivoEsperado = turnoDetail.body.movimientos
      .filter((m) => m.metodo === 'Efectivo')
      .reduce((acc, m) => acc + (m.tipo === 'Egreso' || m.tipo === 'Anulacion' ? -m.monto : m.monto), 0);
    expect(efectivoEsperado).toBe(510);

    // 3) Mermas: baja de 2 uds consumiendo 2 lotes (sin fan-out) + baja huérfana (LEFT JOIN)
    const { producto: mermaProd } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'MermaCat B1',
      nombre: 'Galleta Merma B1',
      precio: 6.0,
      manejaVencimiento: true,
      stockMinimo: null,
    });
    await addLot(adm.token, {
      producto_id: mermaProd.id,
      cantidad: 1,
      costo_unitario: 2.0,
      fecha_vencimiento: futureIsoDate(20),
      codigo_lote: 'MLOT-1',
    });
    await addLot(adm.token, {
      producto_id: mermaProd.id,
      cantidad: 1,
      costo_unitario: 4.0,
      fecha_vencimiento: futureIsoDate(40),
      codigo_lote: 'MLOT-2',
    });

    const bajaRes = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: mermaProd.id, cantidad: 2, motivo: 'Consumo interno' });
    expect(bajaRes.status).toBe(201);
    expect(await ConsumoLote.count({ where: { tipo: 'Baja', baja_id: bajaRes.body.id } })).toBe(2);

    // Baja huérfana directa en BD (sin filas en consumos_lote)
    await Producto.update({ costo_promedio: 2.5 }, { where: { id: mermaProd.id } });
    await BajaInventario.create({
      producto_id: mermaProd.id,
      cantidad: 3,
      motivo: 'Otro',
      motivo_detalle: 'Baja huérfana histórica',
      usuario_id: adm.usuario.id,
    });

    const mermasRes = await request(app)
      .get('/api/reportes/inventario/mermas-por-motivo')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(mermasRes.status).toBe(200);
    const consumoRow = mermasRes.body.find((r) => r.motivo === 'Consumo interno');
    const otroRow = mermasRes.body.find((r) => r.motivo === 'Otro');
    expect(consumoRow).toEqual({
      motivo: 'Consumo interno',
      num_bajas: 1,
      cantidad_total: 2,
      costo_valorizado: 6,
    });
    expect(otroRow).toEqual({
      motivo: 'Otro',
      num_bajas: 1,
      cantidad_total: 3,
      costo_valorizado: 7.5,
    });

    // 4) productos-top limite<=0 -> 400
    for (const badLimite of ['0', '-5', 'abc', '101']) {
      const r = await request(app)
        .get(`/api/reportes/ventas/productos-top?limite=${badLimite}`)
        .set('Authorization', `Bearer ${ger.token}`);
      expect(r.status).toBe(400);
    }

    // 5) stock-critico umbral=0 respetado (no cae a 5) y orden determinista
    const { producto: prodStock2 } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'UmbralCat B1',
      nombre: 'Arroz Stock2 B1',
      precio: 4.0,
      manejaVencimiento: false,
      stockMinimo: null,
    });
    await addLot(adm.token, { producto_id: prodStock2.id, cantidad: 2, costo_unitario: 2.0 });

    const { producto: prodStock0A } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'UmbralCat2 B1',
      nombre: 'Avena Stock0 B1',
      precio: 3.0,
      manejaVencimiento: false,
      stockMinimo: null,
    });
    // yogurt y mermaProd también quedaron con stock 0

    const umbral0Res = await request(app)
      .get('/api/reportes/inventario/stock-critico?umbral=0')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(umbral0Res.status).toBe(200);
    const idsUmbral0 = umbral0Res.body.map((p) => p.id);
    expect(idsUmbral0).toContain(prodStock0A.id);
    expect(idsUmbral0).toContain(yogurt.id);
    expect(idsUmbral0).not.toContain(prodStock2.id);
    expect(umbral0Res.body.every((p) => p.umbral_aplicado === 0)).toBe(true);
    // Orden determinista: stock ASC, nombre ASC, id ASC
    const nombres = umbral0Res.body.map((p) => p.nombre);
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b)));

    const badUmbral = await request(app)
      .get('/api/reportes/inventario/stock-critico?umbral=-1')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(badUmbral.status).toBe(400);
  });

  // ─── 3. Cierre forzado post-fix (H-CAJ-20) y validaciones Caja ─────────────
  it('[H-CAJ-20][H-CAJ-04][H-CAJ-22][CHG-05] Cierre forzado 200 sin PG 0A000, cierre normal, egreso > efectivo (400), validación numérica y orden ASC', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    // Validación numérica estricta al abrir
    const openBad1 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: '500abc' });
    expect(openBad1.status).toBe(400);

    const openBad2 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: '100000000.00' });
    expect(openBad2.status).toBe(400);

    // Mismo escenario exacto de Phase A (#12): CTA-VEN1 abre S/ 500 + Ingreso S/ 50
    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    expect(openRes.status).toBe(201);
    const turnoId = openRes.body.id;

    const ingRes = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Ingreso', descripcion: 'Refuerzo cambio post-fix', monto: 50 });
    expect(ingRes.status).toBe(201);

    // Egreso > efectivo disponible (550.10 > 550.00) -> 400 sin crear movimiento
    // (DEC-CAJ-02/03: Egreso manual solo Administrador/SuperAdmin; se envía con adm.token + turno_id)
    const egrExcess = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: turnoId, tipo: 'Egreso', descripcion: 'Retiro excesivo', monto: 550.1 });
    expect(egrExcess.status).toBe(400);
    expect(egrExcess.body.mensaje).toMatch(/insuficiente/i);

    // Movimientos con formato numérico inválido o > DECIMAL(10,2) -> 400
    const movBadStr = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Ingreso', descripcion: 'Mal monto', monto: '500abc' });
    expect(movBadStr.status).toBe(400);

    const movOverflow = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Ingreso', descripcion: 'Overflow', monto: '100000000.00' });
    expect(movOverflow.status).toBe(400);

    expect(await MovimientoCaja.count({ where: { turno_id: turnoId } })).toBe(2);

    // Cierre forzado por CTA-ADM -> 200 (antes 500 PG 0A000!)
    const forceRes = await request(app)
      .patch(`/api/caja/${turnoId}/cerrar-forzado`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        monto_contado_efectivo: 550,
        monto_contado_yape: 0,
        motivo: 'Cajero se retiró sin cerrar turno (post-fix H-CAJ-20)',
        observaciones: 'Arqueo de supervisión post-fix',
      });
    expect(forceRes.status).toBe(200);
    expect(forceRes.body.estado).toBe('Cerrado');
    expect(forceRes.body.monto_esperado_efectivo).toBe(550);
    expect(forceRes.body.monto_contado_efectivo).toBe(550);
    expect(forceRes.body.diferencia_efectivo).toBe(0);
    expect(forceRes.body.cerrado_por).toEqual({ id: adm.usuario.id, nombre: adm.usuario.nombre });
    expect(forceRes.body.motivo_cierre_forzado).toBe('Cajero se retiró sin cerrar turno (post-fix H-CAJ-20)');

    // Verificar fila exacta en BD PostgreSQL
    const turnoDb = await Turno.findByPk(turnoId, { raw: true });
    expect(turnoDb.estado).toBe('Cerrado');
    expect(turnoDb.monto_apertura).toBe('500.00');
    expect(turnoDb.monto_esperado_efectivo).toBe('550.00');
    expect(turnoDb.monto_esperado_yape).toBe('0.00');
    expect(turnoDb.monto_contado_efectivo).toBe('550.00');
    expect(turnoDb.monto_contado_yape).toBe('0.00');
    expect(turnoDb.diferencia_efectivo).toBe('0.00');
    expect(turnoDb.diferencia_yape).toBe('0.00');
    expect(turnoDb.fecha_cierre).toBeTruthy();
    expect(turnoDb.observaciones).toBe('Arqueo de supervisión post-fix');
    expect(turnoDb.cerrado_por).toBe(adm.usuario.id);
    expect(turnoDb.motivo_cierre_forzado).toBe('Cajero se retiró sin cerrar turno (post-fix H-CAJ-20)');

    // Reintento de cierre forzado sobre turno ya cerrado -> 400
    const forceAgain = await request(app)
      .patch(`/api/caja/${turnoId}/cerrar-forzado`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_contado_efectivo: 550, monto_contado_yape: 0, motivo: 'Doble intento' });
    expect(forceAgain.status).toBe(400);

    // GET /api/caja/:id debe devolver movimientos ordenados createdAt ASC, id ASC
    const detailRes = await request(app)
      .get(`/api/caja/${turnoId}`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.movimientos.map((m) => m.tipo)).toEqual(['Apertura', 'Ingreso']);

    // Cierre normal (H-CAJ-04) con lock de fila sobre CTA-VEN2
    const open2 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({ monto_apertura: 500 });
    expect(open2.status).toBe(201);
    const egrOk = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: open2.body.id, tipo: 'Egreso', descripcion: 'Pago proveedor menor', monto: 20 });
    expect(egrOk.status).toBe(201);

    const close2 = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({ monto_contado_efectivo: 480, monto_contado_yape: 0, observaciones: 'Cuadre exacto' });
    expect(close2.status).toBe(200);
    expect(close2.body.estado).toBe('Cerrado');
    expect(close2.body.monto_esperado_efectivo).toBe(480);
    expect(close2.body.diferencia_efectivo).toBe(0);
  });

  // ─── 4. Idempotencia en POST /api/ventas (CHG-07, H-VEN-01) ────────────────
  it('[CHG-07][H-VEN-01] Idempotency-Key: 201 inicial, 200 idempotente sin mutación, 409 otro usuario, 400 header vacío', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    const { producto } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'IdemCat B1',
      nombre: 'Jugo Idem B1',
      precio: 4.5,
      manejaVencimiento: false,
    });
    await addLot(adm.token, { producto_id: producto.id, cantidad: 10, costo_unitario: 2.5 });

    await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({ monto_apertura: 500 });

    const payload = {
      metodo_pago: 'Efectivo',
      monto_recibido: 10.0,
      tipo_comprobante: 'Boleta',
      items: [{ producto_id: producto.id, cantidad: 2 }],
    };

    // Header vacío -> 400
    const emptyHeader = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('Idempotency-Key', '   ')
      .send(payload);
    expect(emptyHeader.status).toBe(400);

    const idemKey = 'idem-bloque1-test-key-001';
    const first = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.idempotente).toBeUndefined();

    // Reintento mismo usuario -> 200 idempotente sin mutar stock/ventas/caja
    const retry = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(retry.status).toBe(200);
    expect(retry.body.idempotente).toBe(true);
    expect(retry.body.id).toBe(first.body.id);
    expect(retry.body.numero_comprobante).toBe(first.body.numero_comprobante);

    expect(await Venta.count()).toBe(1);
    expect((await Producto.findByPk(producto.id)).stock).toBe(8);
    expect(await MovimientoCaja.count({ where: { tipo: 'Venta' } })).toBe(1);

    // Otro usuario reutilizando la misma clave -> 409
    const otherUser = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven2.token}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(otherUser.status).toBe(409);
    expect(await Venta.count()).toBe(1);
  });

  // ─── 5. Acceso y sesiones (CHG-04 + base H-AUT-01) ─────────────────────────
  it('[CHG-04][H-AUT-01][H-AUT-22][H-USU-21] Wildcard %, non-string pwd, revocación logout/desactivar, último SuperAdmin, nombre blanco, pwd débil y reset sin DoS', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    // Wildcard % login -> 401
    const wildRes = await request(app)
      .post('/api/auth/login')
      .send({ email: '%', password: 'TestMinimarket2026*' });
    expect(wildRes.status).toBe(401);

    // Non-string password -> 400 (no 500)
    const nonStrPwd = await request(app)
      .post('/api/auth/login')
      .send({ email: ven1.actor.email, password: { $ne: '' } });
    expect(nonStrPwd.status).toBe(400);

    // Logout incrementa session_version y revoca JWT copiado de inmediato
    const svBeforeLogout = (await Usuario.findByPk(ven1.usuario.id)).session_version;
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${ven1.token}`);
    expect(logoutRes.status).toBe(200);
    const svAfterLogout = (await Usuario.findByPk(ven1.usuario.id)).session_version;
    expect(svAfterLogout).toBe(svBeforeLogout + 1);

    const reusedAfterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ven1.token}`);
    expect(reusedAfterLogout.status).toBe(401);

    // Desactivar incrementa session_version -> JWT viejo sigue 401 incluso tras reactivar
    const svBeforeDeact = (await Usuario.findByPk(ven2.usuario.id)).session_version;
    const deactRes = await request(app)
      .patch(`/api/usuarios/${ven2.usuario.id}/desactivar`)
      .set('Authorization', `Bearer ${sa.token}`);
    expect(deactRes.status).toBe(200);
    expect((await Usuario.findByPk(ven2.usuario.id)).session_version).toBe(svBeforeDeact + 1);

    const reusedWhileDeact = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ven2.token}`);
    expect(reusedWhileDeact.status).toBe(401);

    const reactRes = await request(app)
      .patch(`/api/usuarios/${ven2.usuario.id}/reactivar`)
      .set('Authorization', `Bearer ${sa.token}`);
    expect(reactRes.status).toBe(200);

    const reusedAfterReact = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ven2.token}`);
    expect(reusedAfterReact.status).toBe(401);

    // Impedir degradar o desactivar al último SuperAdmin activo -> 400
    const degradeSa = await request(app)
      .put(`/api/usuarios/${sa.usuario.id}`)
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ rol: 'Administrador' });
    expect(degradeSa.status).toBe(400);
    expect(degradeSa.body.mensaje).toMatch(/último SuperAdmin/i);

    const deactSelfSa = await request(app)
      .patch(`/api/usuarios/${sa.usuario.id}/desactivar`)
      .set('Authorization', `Bearer ${sa.token}`);
    expect(deactSelfSa.status).toBe(400);

    // Nombre en blanco en PUT /api/usuarios/:id -> 400
    const blankName = await request(app)
      .put(`/api/usuarios/${ven2.usuario.id}`)
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ nombre: '    ' });
    expect(blankName.status).toBe(400);

    // Contraseña débil en PATCH /api/usuarios/me/password -> 400
    const weakPwd = await request(app)
      .patch('/api/usuarios/me/password')
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ password_actual: 'TestMinimarket2026*', password_nueva: 'abc' });
    expect(weakPwd.status).toBe(400);

    // Reset-password con reset_code IS NULL no incrementa intentos_fallidos ni bloquea (H-AUT-22)
    for (let i = 0; i < 6; i += 1) {
      const r = await request(app)
        .post('/api/auth/reset-password')
        .send({ email: ven2.actor.email, codigo: '1234', password_nueva: 'NuevaClave2026' });
      expect(r.status).toBe(400);
    }
    const ven2Fresh = await Usuario.findByPk(ven2.usuario.id);
    expect(ven2Fresh.intentos_fallidos).toBe(0);
    expect(ven2Fresh.bloqueo_hasta).toBeNull();
  });

  // ─── 6. Corte medianoche Perú [Op.gte, Op.lt) y fechas inválidas 400 ───────
  it('[CHG-08][H-REP-04] Corte medianoche America/Lima (23:59:59 vs 00:00:00 siguiente) y fechas inválidas 400 en los 5 controllers', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    // 2026-06-15T23:59:59.000-05:00 = 2026-06-16T04:59:59.000Z (Día 15 Perú)
    // 2026-06-16T00:00:00.000-05:00 = 2026-06-16T05:00:00.000Z (Día 16 Perú exacto)
    const TS_D15 = '2026-06-15T23:59:59.000-05:00';
    const TS_D16 = '2026-06-16T00:00:00.000-05:00';

    const { producto } = await createCategoryAndProduct(adm.token, {
      categoriaNombre: 'MedianocheCat',
      nombre: 'Prod Medianoche',
      precio: 10.0,
      manejaVencimiento: false,
    });

    // 2 Entradas
    const ent1 = await addLot(adm.token, { producto_id: producto.id, cantidad: 5, costo_unitario: 4.0, codigo_lote: 'E15' });
    const ent2 = await addLot(adm.token, { producto_id: producto.id, cantidad: 5, costo_unitario: 4.0, codigo_lote: 'E16' });

    // 2 Turnos (ven1 y ven2)
    const t1 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    const t2 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({ monto_apertura: 500 });
    expect(t1.status).toBe(201);
    expect(t2.status).toBe(201);

    // 2 Ventas
    const v1 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ metodo_pago: 'Efectivo', monto_recibido: 10, tipo_comprobante: 'Boleta', items: [{ producto_id: producto.id, cantidad: 1 }] });
    const v2 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({ metodo_pago: 'Efectivo', monto_recibido: 20, tipo_comprobante: 'Boleta', items: [{ producto_id: producto.id, cantidad: 2 }] });
    expect(v1.status).toBe(201);
    expect(v2.status).toBe(201);

    // 2 Bajas
    const b1 = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: producto.id, cantidad: 1, motivo: 'Consumo interno' });
    const b2 = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: producto.id, cantidad: 1, motivo: 'Otro' });
    expect(b1.status).toBe(201);
    expect(b2.status).toBe(201);

    // 2 Ajustes (stock actual = 10 - 3 - 2 = 5 -> ajustar a 4, luego a 3)
    const a1 = await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: producto.id, cantidad_contada: 4, observaciones: 'Ajuste D15' });
    const a2 = await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: producto.id, cantidad_contada: 3, observaciones: 'Ajuste D16' });
    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);

    // 2 LogsAcceso explícitos
    const l1 = await LogAcceso.create({
      usuario_id: adm.usuario.id,
      nombre_usuario: 'LogD15Marker',
      rol: 'Administrador',
      tipo: 'Otro',
      fecha_hora: new Date(TS_D15),
      detalle: 'D15',
    });
    const l2 = await LogAcceso.create({
      usuario_id: adm.usuario.id,
      nombre_usuario: 'LogD16Marker',
      rol: 'Administrador',
      tipo: 'Otro',
      fecha_hora: new Date(TS_D16),
      detalle: 'D16',
    });

    // Ajustar timestamps exactos en BD para probar el corte de medianoche
    await sequelize.query(`UPDATE entradas_mercaderia SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D15, ent1.id] });
    await sequelize.query(`UPDATE entradas_mercaderia SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D16, ent2.id] });
    await sequelize.query(`UPDATE turnos SET fecha_apertura = $1 WHERE id = $2`, { bind: [TS_D15, t1.body.id] });
    await sequelize.query(`UPDATE turnos SET fecha_apertura = $1 WHERE id = $2`, { bind: [TS_D16, t2.body.id] });
    await sequelize.query(`UPDATE ventas SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D15, v1.body.id] });
    await sequelize.query(`UPDATE ventas SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D16, v2.body.id] });
    await sequelize.query(`UPDATE bajas_inventario SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D15, b1.body.id] });
    await sequelize.query(`UPDATE bajas_inventario SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D16, b2.body.id] });
    await sequelize.query(`UPDATE ajustes_inventario SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D15, a1.body.id] });
    await sequelize.query(`UPDATE ajustes_inventario SET "createdAt" = $1 WHERE id = $2`, { bind: [TS_D16, a2.body.id] });

    const q15 = 'fecha_inicio=2026-06-15&fecha_hasta=2026-06-15';
    const q16 = 'fecha_inicio=2026-06-16&fecha_hasta=2026-06-16';

    // 1. Reportes
    const rep15 = await request(app).get(`/api/reportes/ventas/resumen?${q15}`).set('Authorization', `Bearer ${ger.token}`);
    const rep16 = await request(app).get(`/api/reportes/ventas/resumen?${q16}`).set('Authorization', `Bearer ${ger.token}`);
    expect(rep15.status).toBe(200);
    expect(rep15.body).toMatchObject({ total_ventas: 1, monto_total: 10 });
    expect(rep16.status).toBe(200);
    expect(rep16.body).toMatchObject({ total_ventas: 1, monto_total: 20 });

    const marg15 = await request(app).get(`/api/reportes/margen/productos?${q15}`).set('Authorization', `Bearer ${ger.token}`);
    const marg16 = await request(app).get(`/api/reportes/margen/productos?${q16}`).set('Authorization', `Bearer ${ger.token}`);
    expect(marg15.body[0]).toMatchObject({ total_vendido: 1, ingreso_total: 10 });
    expect(marg16.body[0]).toMatchObject({ total_vendido: 2, ingreso_total: 20 });

    const merm15 = await request(app).get(`/api/reportes/inventario/mermas-por-motivo?${q15}`).set('Authorization', `Bearer ${ger.token}`);
    const merm16 = await request(app).get(`/api/reportes/inventario/mermas-por-motivo?${q16}`).set('Authorization', `Bearer ${ger.token}`);
    expect(merm15.body.map((r) => r.motivo)).toEqual(['Consumo interno']);
    expect(merm16.body.map((r) => r.motivo)).toEqual(['Otro']);

    // 2. Ventas
    const ven15 = await request(app).get(`/api/ventas?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    const ven16 = await request(app).get(`/api/ventas?${q16}`).set('Authorization', `Bearer ${adm.token}`);
    expect(ven15.body.data.map((x) => x.id)).toEqual([v1.body.id]);
    expect(ven16.body.data.map((x) => x.id)).toEqual([v2.body.id]);

    // 3. Caja historial
    const caj15 = await request(app).get(`/api/caja/historial?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    const caj16 = await request(app).get(`/api/caja/historial?${q16}`).set('Authorization', `Bearer ${adm.token}`);
    expect(caj15.body.map((x) => x.id)).toEqual([t1.body.id]);
    expect(caj16.body.map((x) => x.id)).toEqual([t2.body.id]);

    // 4. Inventario (entradas, bajas, ajustes)
    const ent15 = await request(app).get(`/api/inventario/entradas?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    const ent16 = await request(app).get(`/api/inventario/entradas?${q16}`).set('Authorization', `Bearer ${adm.token}`);
    expect(ent15.body.map((x) => x.id)).toEqual([ent1.id]);
    expect(ent16.body.map((x) => x.id)).toEqual([ent2.id]);

    const baj15 = await request(app).get(`/api/inventario/bajas?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    const baj16 = await request(app).get(`/api/inventario/bajas?${q16}`).set('Authorization', `Bearer ${adm.token}`);
    expect(baj15.body.map((x) => x.id)).toEqual([b1.body.id]);
    expect(baj16.body.map((x) => x.id)).toEqual([b2.body.id]);

    const aju15 = await request(app).get(`/api/inventario/ajustes?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    const aju16 = await request(app).get(`/api/inventario/ajustes?${q16}`).set('Authorization', `Bearer ${adm.token}`);
    expect(aju15.body.map((x) => x.id)).toEqual([a1.body.id]);
    expect(aju16.body.map((x) => x.id)).toEqual([a2.body.id]);

    // 5. Logs de acceso (DEC-LOG-01: consulta exclusiva de SuperAdmin; Administrador recibe 403)
    const logAdmDeny = await request(app).get(`/api/logs-acceso?${q15}`).set('Authorization', `Bearer ${adm.token}`);
    expect(logAdmDeny.status).toBe(403);

    const log15 = await request(app).get(`/api/logs-acceso?${q15}`).set('Authorization', `Bearer ${sa.token}`);
    const log16 = await request(app).get(`/api/logs-acceso?${q16}`).set('Authorization', `Bearer ${sa.token}`);
    expect(log15.status).toBe(200);
    expect(log16.status).toBe(200);
    expect(log15.body.data.map((x) => x.id)).toEqual([l1.id]);
    expect(log16.body.data.map((x) => x.id)).toEqual([l2.id]);

    // Fechas inválidas ("2026-02-30") y rango invertido -> 400 en TODOS los 5 controllers
    const endpoints = [
      { path: '/api/reportes/ventas/resumen', token: ger.token },
      { path: '/api/reportes/margen/productos', token: ger.token },
      { path: '/api/reportes/inventario/mermas-por-motivo', token: ger.token },
      { path: '/api/ventas', token: adm.token },
      { path: '/api/caja/historial', token: adm.token },
      { path: '/api/inventario/entradas', token: adm.token },
      { path: '/api/inventario/bajas', token: adm.token },
      { path: '/api/inventario/ajustes', token: adm.token },
      { path: '/api/logs-acceso', token: sa.token },
    ];

    for (const ep of endpoints) {
      const invalidRes = await request(app)
        .get(`${ep.path}?fecha_inicio=2026-02-30`)
        .set('Authorization', `Bearer ${ep.token}`);
      expect(invalidRes.status, `invalid date on ${ep.path}`).toBe(400);

      const invertedRes = await request(app)
        .get(`${ep.path}?fecha_inicio=2026-06-16&fecha_hasta=2026-06-15`)
        .set('Authorization', `Bearer ${ep.token}`);
      expect(invertedRes.status, `inverted range on ${ep.path}`).toBe(400);
    }

    // usuario_id inválido en logs-acceso -> 400 (no 500)
    const badLogUid = await request(app)
      .get('/api/logs-acceso?usuario_id=abc')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(badLogUid.status).toBe(400);
  });
});
