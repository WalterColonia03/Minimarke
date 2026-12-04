/**
 * tests/integration/invariantes-negocio.test.mjs
 *
 * Pruebas hostiles de invariantes de negocio contra Express + PostgreSQL 18.4 real:
 *  - Los 7 huecos cerrados (Reutilizar_Abono mismo monto/turno, gaveta >= 0,
 *    items duplicados, Factura RUC Módulo 11 + ACTIVO/HABIDO, reponer_stock booleano +
 *    prohibido reponer lote vencido, maneja_vencimiento inmutable con stock/lotes +
 *    protección contra mass-assignment).
 *  - Invariante maestro de inventario: Producto.stock === SUM(entradas_mercaderia.cantidad_restante).
 *  - Pasarela Flow Perú end-to-end (anti-falsificación directa, 503 en creación, rechazo/anulación
 *    sin tocar stock ni caja, fraude de monto/moneda/orden -> 409 Conflicto, concurrencia
 *    de webhooks idempotentes, Conflicto por stock agotado + reembolso, anulación Reembolso_Flow
 *    fail-closed y gaveta intacta, RBAC y auditoría sin secretos/tokens/PII).
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import {
  request,
  createTestApp,
  getModels,
  prepareCleanDatabase,
  loginAs,
  createProductWithStock,
  futureIsoDate,
} from './helpers.mjs';

const require = createRequire(import.meta.url);
const { hoyPeru } = require('../../server/utils/fechas.js');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');
const { setSunatMockResolverForTest } = require('../../server/services/consulta.service.js');
const {
  setFlowMockResolverForTest,
  resetFlowMockStateForTest,
} = require('../../server/services/flow.service.js');

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;
const correoComprador = 'comprador.sintetico@ejemplo.test';

describe('[Cierre Final] Invariantes de Negocio + 7 Huecos + Pasarela Flow Perú (PostgreSQL Real)', () => {
  let app;
  let models;

  beforeAll(async () => {
    app = createTestApp();
    models = getModels();
  });

  beforeEach(async () => {
    setSunatMockResolverForTest(null);
    setFlowMockResolverForTest(null);
    resetFlowMockStateForTest();
    await prepareCleanDatabase();
  });

  afterAll(async () => {
    setSunatMockResolverForTest(null);
    setFlowMockResolverForTest(null);
    resetFlowMockStateForTest();
  });

  async function prepararCobroFlow() {
    const admin = await loginAs(app, 'CTA-ADM');
    const vendedor = await loginAs(app, 'CTA-VEN1');
    const { producto, entrada } = await createProductWithStock(app, admin.token, { precio: 25, cantidad: 1 });
    const turno = await request(app).post('/api/caja/abrir')
      .set('Authorization', `Bearer ${vendedor.token}`).send({ monto_apertura: 100 });
    expect(turno.status).toBe(201);
    const crearOrden = (correo) => request(app).post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${vendedor.token}`).set('x-test-flow-mode', 'pagado')
      .send({ items: [{ producto_id: producto.id, cantidad: 1 }], tipo_comprobante: 'Boleta', email_pagador: correo });
    return { crearOrden, admin, entrada };
  }

  it('[FLOW-DESTINO] Exige el correo del comprador antes de enviar la orden al proveedor', async () => {
    const { crearOrden } = await prepararCobroFlow();
    const solicitudes = [];
    setFlowMockResolverForTest(async (operacion) => {
      solicitudes.push(operacion);
      throw { status: 503, mensaje: 'El simulador recibió una orden sin destinatario' };
    });
    for (const correo of [undefined, '   ', 'correo-invalido']) {
      const respuesta = await crearOrden(correo);
      expect(respuesta.status).toBe(400);
    }
    expect(solicitudes).toEqual([]);
    expect(await models.PagoFlow.count()).toBe(0);
  });

  it('[FLOW-FEFO] Valida el lote antes de solicitar el reembolso y conserva una única solicitud al reintentar la merma', async () => {
    const { crearOrden, admin, entrada } = await prepararCobroFlow();
    const orden = await crearOrden(correoComprador);
    expect(orden.status).toBe(201);
    const confirmacion = await request(app).post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'pagado').send({ token: orden.body.flow_token });
    expect(confirmacion.status).toBe(200);
    const { venta } = confirmacion.body;
    await models.EntradaMercaderia.update({ fecha_vencimiento: hoyPeru() }, { where: { id: entrada.id } });

    const solicitudes = [];
    setFlowMockResolverForTest(async (operacion, payload) => {
      if (operacion !== 'refund/create') throw new Error('Operación inesperada en el simulador');
      solicitudes.push(payload);
      return { token: 'RFL800001', flowRefundOrder: '800001', status: 'created', amount: '25.00' };
    });
    const anular = (reponer) => request(app).patch(`/api/ventas/${venta.id}/anular`)
      .set('Authorization', `Bearer ${admin.token}`).send({
        motivo: 'Devolución por vencimiento', metodo_devolucion: 'Reembolso_Flow',
        detalles: [{ id: venta.detalles[0].id, reponer_stock: reponer, motivo_perdida: 'Vencido' }],
      });
    const reposicion = await anular(true);
    expect(reposicion.status).toBe(400);
    expect(solicitudes).toHaveLength(0);
    expect((await models.Venta.findByPk(venta.id)).estado).toBe('Completada');

    const [primera, segunda] = await Promise.all([anular(false), anular(false)]);
    expect([primera.status, segunda.status]).toContain(200);
    await anular(false);
    expect(solicitudes).toHaveLength(1);
    expect(solicitudes[0]).toMatchObject({ amount: 25, receiverEmail: correoComprador });
    const pago = await models.PagoFlow.findOne({ where: { venta_id: venta.id } });
    expect(pago.estado).toBe('ReembolsoPendiente');
    expect(pago.flow_reembolso_id).toBe('800001');
    expect((await models.Venta.findByPk(venta.id)).estado).toBe('Anulada');
    expect((await models.EntradaMercaderia.findByPk(entrada.id)).cantidad_restante).toBe(0);
  });

  it('[FLOW-CONCILIACION] Una respuesta perdida se recupera sin reenviar ni duplicar el asiento digital', async () => {
    const { crearOrden, admin } = await prepararCobroFlow();
    const orden = await crearOrden(correoComprador);
    const confirmar = () => request(app).post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'pagado').send({ token: orden.body.flow_token });
    const { venta } = (await confirmar()).body;
    let url;
    let envios = 0;
    let estado = 'accepted';
    let monto = '25.01';
    setFlowMockResolverForTest(async (operacion, payload) => {
      if (operacion === 'refund/create') {
        envios++;
        url = new URL(payload.urlCallBack);
        throw { status: 503, mensaje: 'Respuesta perdida después de enviar' };
      }
      if (operacion !== 'refund/getStatus') throw new Error('Consulta inesperada al proveedor');
      return { token: payload.token, flowRefundOrder: '810022', status: estado, amount: monto };
    });
    const anular = () => request(app).patch(`/api/ventas/${venta.id}/anular`)
      .set('Authorization', `Bearer ${admin.token}`).send({
        motivo: 'Cambio de compra', metodo_devolucion: 'Reembolso_Flow',
        detalles: [{ id: venta.detalles[0].id, reponer_stock: true }],
      });
    const inicial = await anular();
    expect(inicial.body.flow_reembolso_estado).toBe('por_conciliar');
    expect((await anular()).status).toBe(400);
    expect((await confirmar()).body.estado).toBe('ReembolsoPendiente');
    expect(envios).toBe(1);
    const notificar = () => request(app).post(url.pathname + url.search).send({ token: 'RFL810022' });
    const movimientos = () => models.MovimientoCaja.count({ where: { tipo: 'Anulacion', venta_id: venta.id } });
    expect((await notificar()).status).toBe(409);
    monto = '25.00';
    expect((await notificar()).body.status).toBe('accepted');
    expect(await movimientos()).toBe(0);
    estado = 'refunded';
    const entregas = await Promise.all([notificar(), notificar()]);
    expect(entregas.map(r => r.status)).toEqual([200, 200]);
    estado = 'created';
    expect((await notificar()).body.status).toBe('refunded');
    expect(await movimientos()).toBe(1);
    expect(await models.Venta.count()).toBe(1);
    expect((await models.Venta.findByPk(venta.id)).flow_reembolso_estado).toBe('refunded');
  });

  it('[FLOW-HISTORICO] Un correo heredado de origen desconocido nunca es destinatario automático', async () => {
    const { crearOrden, admin } = await prepararCobroFlow();
    const orden = await crearOrden(correoComprador);
    expect(orden.status).toBe(201);
    const confirmacion = await request(app).post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'pagado').send({ token: orden.body.flow_token });
    expect(confirmacion.status).toBe(200);
    const { venta } = confirmacion.body;
    await models.PagoFlow.update({ email_pagador_explicito: false }, { where: { venta_id: venta.id } });
    let llamadas = 0;
    setFlowMockResolverForTest(async () => {
      llamadas++;
      throw new Error('El correo heredado llegó a la pasarela');
    });
    const resultado = await request(app).patch(`/api/ventas/${venta.id}/anular`)
      .set('Authorization', `Bearer ${admin.token}`).send({
        motivo: 'Devolución histórica', metodo_devolucion: 'Reembolso_Flow',
        detalles: [{ id: venta.detalles[0].id, reponer_stock: true }],
      });
    expect([400, 409, 422]).toContain(resultado.status);
    expect(resultado.body.mensaje).toMatch(/correo|destinatario/i);
    expect(llamadas).toBe(0);
    expect((await models.Venta.findByPk(venta.id)).estado).toBe('Completada');
  });

  it('[Huecos #1..#4] Reutilizar_Abono exige monto+turno; gaveta nunca negativa; rechaza items duplicados; Factura exige RUC Módulo 11 + ACTIVO/HABIDO', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    const { producto: p25 } = await createProductWithStock(app, adm.token, {
      categoriaNombre: 'Inv Huecos 1',
      nombre: 'Combo 25 H',
      precio: 25.0,
      cantidad: 20,
    });
    const { producto: p50 } = await createProductWithStock(app, adm.token, {
      categoriaNombre: 'Inv Huecos 2',
      nombre: 'Combo 50 H',
      precio: 50.0,
      cantidad: 20,
    });

    const t1 = await request(app).post('/api/caja/abrir').set('Authorization', `Bearer ${ven1.token}`).send({ monto_apertura: 100 });
    expect(t1.status).toBe(201);
    const t2 = await request(app).post('/api/caja/abrir').set('Authorization', `Bearer ${ven2.token}`).send({ monto_apertura: 100 });
    expect(t2.status).toBe(201);

    // ─── Hueco #3: Producto duplicado en items[] -> 400 (sin tocar stock) ─
    const dupVenta = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 100,
        tipo_comprobante: 'Boleta',
        items: [
          { producto_id: p25.id, cantidad: 1 },
          { producto_id: p25.id, cantidad: 2 },
        ],
      });
    expect(dupVenta.status).toBe(400);
    expect(dupVenta.body.mensaje).toMatch(/duplicados/i);
    expect((await models.Producto.findByPk(p25.id)).stock).toBe(20);

    // ─── Hueco #1: Reutilizar_Abono exige monto exacto y mismo turno ─────────
    const vYape = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '007701',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(vYape.status).toBe(201);

    const anularReut = await request(app)
      .patch(`/api/ventas/${vYape.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Cambio de compra H1',
        metodo_devolucion: 'Reutilizar_Abono',
        detalles: [{ id: vYape.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularReut.status).toBe(200);

    // Monto distinto (S/ 50 vs S/ 25) -> 400 y abono sigue vigente
    const reusoMontoDistinto = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '007701',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p50.id, cantidad: 1 }],
      });
    expect(reusoMontoDistinto.status).toBe(400);
    expect(reusoMontoDistinto.body.mensaje).toMatch(/coincidir exactamente/i);
    expect((await models.Venta.findByPk(vYape.body.id)).estado_abono_yape).toBe('vigente');

    // Otro turno (ven2, mismo monto S/ 25) -> 400 y abono sigue vigente
    const reusoOtroTurno = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven2.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '007701',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(reusoOtroTurno.status).toBe(400);
    expect(reusoOtroTurno.body.mensaje).toMatch(/otro turno/i);
    expect((await models.Venta.findByPk(vYape.body.id)).estado_abono_yape).toBe('vigente');

    // Mismo turno + mismo importe exacto (S/ 25) -> 201 vinculado
    const reusoValido = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '007701',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(reusoValido.status).toBe(201);
    expect(reusoValido.body.venta_reemplazada_id).toBe(vYape.body.id);

    // ─── Hueco #2: Anular venta Efectivo no puede dejar gaveta negativa ───────
    const vEfec50 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 50,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p50.id, cantidad: 1 }],
      });
    expect(vEfec50.status).toBe(201);
    // Gaveta = 100 + 50 = 150. Admin retira Egreso 120 -> gaveta = 30.
    const egreso120 = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ tipo: 'Egreso', turno_id: t1.body.id, monto: 120, descripcion: 'Retiro a bóveda' });
    expect(egreso120.status).toBe(201);

    const anularSinFondo = await request(app)
      .patch(`/api/ventas/${vEfec50.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Intento anular con gaveta insuficiente',
        detalles: [{ id: vEfec50.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularSinFondo.status).toBe(400);
    expect(anularSinFondo.body.mensaje).toMatch(/Efectivo insuficiente/i);
    expect((await models.Venta.findByPk(vEfec50.body.id)).estado).toBe('Completada');

    // Ingreso de 20 -> gaveta = 50 -> ahora sí permite anular dejando gaveta = 0.00
    const ingreso20 = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Ingreso', monto: 20, descripcion: 'Reposición sencillo' });
    expect(ingreso20.status).toBe(201);

    const anularConFondo = await request(app)
      .patch(`/api/ventas/${vEfec50.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Devolución con saldo exacto',
        detalles: [{ id: vEfec50.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularConFondo.status).toBe(200);

    // ─── Hueco #4: Factura exige RUC 10/20 Módulo 11 + ACTIVO + HABIDO ───────
    const facPrefijoBad = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 25,
        tipo_comprobante: 'Factura',
        cliente_ruc: '15123456789',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(facPrefijoBad.status).toBe(400);

    const rucValido = buildValidRuc('2060123456');
    const rucDigitoBad = `${rucValido.slice(0, 10)}${(Number(rucValido[10]) + 1) % 10}`;
    const facMod11Bad = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 25,
        tipo_comprobante: 'Factura',
        cliente_ruc: rucDigitoBad,
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(facMod11Bad.status).toBe(400);

    const authFactura = 'Bearer ' + ven1.token;
    const facEstadoVacio = await request(app).get('/api/consulta/ruc/' + rucValido).query({ uso: 'venta' })
      .set('Authorization', authFactura).set('x-test-sunat-mode', 'estado_vacio').expect(400);
    expect(facEstadoVacio.body.mensaje).toMatch(/SIN ESTADO|no habilitado/i);

    const ficha = await request(app).get('/api/consulta/ruc/' + rucValido).query({ uso: 'venta' })
      .set('Authorization', authFactura).set('x-test-sunat-mode', 'activo_habido').expect(200);
    const datos = {
      tipo: 'RUC', numero: rucValido, nombres: ficha.body.razon_social, apellidos: ficha.body.direccion,
      prueba_identidad: ficha.body.prueba_identidad,
    };
    await request(app).post('/api/consulta/confirmar-identidad').set('Authorization', authFactura)
      .send({ ...datos, nombres: 'Razón social alterada' }).expect(400);
    const cotejo = await request(app).post('/api/consulta/confirmar-identidad').set('Authorization', authFactura)
      .send(datos).expect(200);
    const facOk = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 25,
        tipo_comprobante: 'Factura',
        cliente_ruc: rucValido,
        cliente_razon_social: ficha.body.razon_social,
        cliente_direccion: ficha.body.direccion,
        prueba_identidad: cotejo.body.prueba_identidad,
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(facOk.status).toBe(201);
    expect(facOk.body.cliente_ruc).toBe(rucValido);
  });

  it('[Huecos #6 y #7 + Stock↔Lotes] Exige reponer_stock booleano, impide reponer lote vencido, bloquea cambio de maneja_vencimiento con stock/lotes, protege mass-assignment y preserva stock === SUM(cantidad_restante)', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const sa = await loginAs(app, 'CTA-SA');
    const alm = await loginAs(app, 'CTA-ALM');
    const ven = await loginAs(app, 'CTA-VEN1');

    const { producto: prod, entrada: lote1 } = await createProductWithStock(app, alm.token, {
      categoriaNombre: 'Lácteos Inv',
      nombre: 'Yogurt Lotes',
      precio: 10.0,
      cantidad: 5,
      manejaVencimiento: true,
      venceDias: 1,
    });
    // Admin agrega 2do lote con fecha más lejana y costo unitario
    const ent2 = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        producto_id: prod.id,
        cantidad: 5,
        fecha_vencimiento: futureIsoDate(30),
        costo_unitario: 6.0,
        codigo_lote: 'L-FUTURO-2',
      });
    expect(ent2.status).toBe(201);

    await request(app).post('/api/caja/abrir').set('Authorization', `Bearer ${ven.token}`).send({ monto_apertura: 100 });

    // Venta de 3 unidades (consume 3 de lote1 por FEFO)
    const vRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 30,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 3 }],
      });
    expect(vRes.status).toBe(201);

    // Hueco #6a: reponer_stock no booleano ("no" o null) -> 400
    for (const malValor of ['no', null, undefined, 0]) {
      const badAnul = await request(app)
        .patch(`/api/ventas/${vRes.body.id}/anular`)
        .set('Authorization', `Bearer ${adm.token}`)
        .send({
          motivo: 'Payload inválido booleano',
          detalles: [{ id: vRes.body.detalles[0].id, reponer_stock: malValor, motivo_perdida: 'Otro' }],
        });
      expect(badAnul.status).toBe(400);
    }

    // Simular vencimiento del lote1 hoy -> reponer_stock: true debe rechazarse (400)!
    await models.EntradaMercaderia.update(
      { fecha_vencimiento: hoyPeru() },
      { where: { id: lote1.id } }
    );
    const reponerVencido = await request(app)
      .patch(`/api/ventas/${vRes.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Cliente devuelve producto vencido',
        detalles: [{ id: vRes.body.detalles[0].id, reponer_stock: true }],
      });
    expect(reponerVencido.status).toBe(400);
    expect(reponerVencido.body.mensaje).toMatch(/ya venció|Vencido/i);

    // Anular correctamente sin reponer (motivo Vencido) -> 200
    const anularMerma = await request(app)
      .patch(`/api/ventas/${vRes.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Devolución con merma sanitaria',
        detalles: [{ id: vRes.body.detalles[0].id, reponer_stock: false, motivo_perdida: 'Vencido' }],
      });
    expect(anularMerma.status).toBe(200);

    // Hueco #7: con 2 unidades vencidas en lote1 + 5 vigentes en lote2, NO se puede cambiar maneja_vencimiento
    const toggleConStock = await request(app)
      .put(`/api/productos/${prod.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ maneja_vencimiento: false });
    expect(toggleConStock.status).toBe(400);
    expect(toggleConStock.body.mensaje).toMatch(/control de vencimiento/i);

    // Mass-assignment en Producto: enviar stock=999, activo=false, costo_promedio=0.01 no cambia campos protegidos
    const maProd = await request(app)
      .put(`/api/productos/${prod.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre: 'Yogurt Lotes Editado',
        stock: 999,
        activo: false,
        costo_promedio: 0.01,
      });
    expect(maProd.status).toBe(200);
    const prodDb = await models.Producto.findByPk(prod.id);
    expect(prodDb.stock).toBe(7); // 2 de lote1 + 5 de lote2
    expect(prodDb.activo).toBe(true);

    // Mass-assignment en Usuario: SuperAdmin edita nombre y envía session_version/intentos_fallidos/activo alterados
    const venRowAntes = await models.Usuario.findByPk(ven.usuario.id);
    const maUser = await request(app)
      .put(`/api/usuarios/${ven.usuario.id}`)
      .set('Authorization', `Bearer ${sa.token}`)
      .send({
        nombre: 'Vendedor Uno Protegido',
        session_version: 999,
        intentos_fallidos: 5,
        activo: false,
      });
    expect(maUser.status).toBe(200);
    const venRowDespues = await models.Usuario.findByPk(ven.usuario.id);
    expect(venRowDespues.session_version).toBe(venRowAntes.session_version);
    expect(venRowDespues.intentos_fallidos).toBe(venRowAntes.intentos_fallidos);
    expect(venRowDespues.activo).toBe(true);

    // Secuencia inventario compleja y verificación exacta Producto.stock === SUM(entradas.cantidad_restante)
    await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: prod.id, cantidad: 2, motivo: 'Vencido', entrada_id: lote1.id });
    await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: prod.id, cantidad_contada: 8, fecha_vencimiento: futureIsoDate(45), observaciones: 'Sobrante' });
    await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: prod.id, cantidad_contada: 6, observaciones: 'Faltante' });

    const prodFinal = await models.Producto.findByPk(prod.id);
    const sumaLotes = await models.EntradaMercaderia.sum('cantidad_restante', {
      where: { producto_id: prod.id },
    });
    expect(prodFinal.stock).toBe(6);
    expect(Number(sumaLotes || 0)).toBe(prodFinal.stock);

    // Dejar stock en 0 con ajustes/baja y recién entonces permitir maneja_vencimiento: false
    await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: prod.id, cantidad_contada: 0, observaciones: 'Limpieza final' });
    const toggleSinStock = await request(app)
      .put(`/api/productos/${prod.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ maneja_vencimiento: false });
    expect(toggleSinStock.status).toBe(200);
    expect(toggleSinStock.body.maneja_vencimiento).toBe(false);
  });

  it('[Flow Perú] Ciclo completo, concurrencia de webhook, antifraude, Conflicto + reembolso, anulación fail-closed y cero secretos en logs', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    const { producto: prod } = await createProductWithStock(app, adm.token, {
      categoriaNombre: 'Flow Inv',
      nombre: 'Producto Flow 40',
      precio: 20.0,
      cantidad: 6,
    });

    const t1 = await request(app).post('/api/caja/abrir').set('Authorization', `Bearer ${ven1.token}`).send({ monto_apertura: 100 });
    expect(t1.status).toBe(201);

    // 1. Prohibir falsificación directa de metodo_pago='Flow' vía POST /api/ventas -> 400
    const fakeFlowSale = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Flow',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      });
    expect(fakeFlowSale.status).toBe(400);

    // 2. Flow no disponible (503) al crear orden -> 503 sin ventas ni descuentos
    const create503 = await request(app)
      .post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-flow-mode', 'no_disponible')
      .send({ email_pagador: correoComprador, tipo_comprobante: 'Boleta', items: [{ producto_id: prod.id, cantidad: 2 }] });
    expect(create503.status).toBe(503);
    expect(await models.Venta.count()).toBe(0);
    expect((await models.Producto.findByPk(prod.id)).stock).toBe(6);

    // 3. Crear orden rechazada y verificar que NO descuenta stock ni desperdicia correlativo
    const ordenRech = await request(app)
      .post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-flow-mode', 'pagado')
      .send({ email_pagador: correoComprador, tipo_comprobante: 'Boleta', items: [{ producto_id: prod.id, cantidad: 1 }] });
    expect(ordenRech.status).toBe(201);

    const confRech = await request(app)
      .post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'rechazado')
      .send({ token: ordenRech.body.flow_token });
    expect(confRech.status).toBe(200);
    expect(confRech.body.estado).toBe('Rechazado');
    expect(confRech.body.venta).toBeNull();
    expect(await models.Venta.count()).toBe(0);
    expect((await models.Producto.findByPk(prod.id)).stock).toBe(6);

    // 4. Antifraude: Flow devuelve monto distinto -> 409 Conflicto y 0 Ventas
    const ordenFraude = await request(app)
      .post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-flow-mode', 'pagado')
      .send({ email_pagador: correoComprador, tipo_comprobante: 'Boleta', items: [{ producto_id: prod.id, cantidad: 1 }] });
    expect(ordenFraude.status).toBe(201);

    const confFraude = await request(app)
      .post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'monto_distinto')
      .send({ token: ordenFraude.body.flow_token });
    expect(confFraude.status).toBe(409);
    expect(confFraude.body.estado).toBe('Conflicto');
    expect(await models.Venta.count()).toBe(0);

    // 5. Orden legítima S/ 40 (2 uds) + Concurrencia de 3 webhooks/confirmaciones simultáneas -> EXACTAMENTE 1 Venta
    const ordenOk = await request(app)
      .post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('Idempotency-Key', 'flow-idemp-key-001')
      .set('x-test-flow-mode', 'pagado')
      .send({
        tipo_comprobante: 'Boleta',
        email_pagador: 'comprador.sintetico@ejemplo.test',
        items: [{ producto_id: prod.id, cantidad: 2 }],
      });
    expect(ordenOk.status).toBe(201);
    expect(ordenOk.body.monto).toBe(40);
    expect(ordenOk.body.moneda).toBe('PEN');

    // RBAC: Vendedor 2 no puede consultar ni confirmar orden de Vendedor 1 -> 403
    const ven2Espia = await request(app)
      .get(`/api/pagos/flow/${ordenOk.body.flow_token}/estado`)
      .set('Authorization', `Bearer ${ven2.token}`);
    expect(ven2Espia.status).toBe(403);

    const [r1, r2, r3] = await Promise.all([
      request(app).post('/api/pagos/flow/confirmacion').set('x-test-flow-mode', 'pagado').send({ token: ordenOk.body.flow_token }),
      request(app).post('/api/pagos/flow/confirmacion').set('x-test-flow-mode', 'pagado').send({ token: ordenOk.body.flow_token }),
      request(app)
        .post(`/api/pagos/flow/${ordenOk.body.flow_token}/confirmar`)
        .set('Authorization', `Bearer ${ven1.token}`)
        .set('x-test-flow-mode', 'pagado'),
    ]);
    for (const r of [r1, r2, r3]) {
      expect(r.status).toBe(200);
      expect(r.body.estado).toBe('Pagado');
      expect(r.body.venta?.metodo_pago).toBe('Flow');
    }
    const idempotentes = [r1.body, r2.body, r3.body].filter((b) => b.idempotente === true);
    expect(idempotentes).toHaveLength(2);
    expect(await models.Venta.count()).toBe(1);
    expect((await models.Producto.findByPk(prod.id)).stock).toBe(4);

    // Reportes debe contar S/ 40 en Cobro confirmado (flow_total=40), Pendiente=0
    const repRes = await request(app).get('/api/reportes/ventas/resumen').set('Authorization', `Bearer ${ger.token}`);
    expect(repRes.status).toBe(200);
    expect(repRes.body.monto_total).toBe(40);
    expect(repRes.body.flow_total).toBe(40);
    expect(repRes.body.yape_pendiente).toBe(0);

    // Retorno del navegador: token válido redirige seguro a /ventas?flow_token=...; inválido a flow_error
    const retOk = await request(app).post('/api/pagos/flow/retorno').type('form').send({ token: ordenOk.body.flow_token });
    expect(retOk.status).toBe(302);
    expect(retOk.headers.location).toBe(`/ventas?flow_token=${encodeURIComponent(ordenOk.body.flow_token)}`);

    const retBad = await request(app).get('/api/pagos/flow/retorno?token=<script>');
    expect(retBad.status).toBe(302);
    expect(retBad.headers.location).toBe('/ventas?flow_error=token_invalido');

    // 6. Carrera de stock agotado durante checkout Flow -> 409 Conflicto y reembolso por Gerente
    const ordenCarrera = await request(app)
      .post('/api/pagos/flow/crear')
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-flow-mode', 'pagado')
      .send({ email_pagador: correoComprador, tipo_comprobante: 'Boleta', items: [{ producto_id: prod.id, cantidad: 3 }] });
    expect(ordenCarrera.status).toBe(201);

    // Venta Efectivo simultánea se lleva las 4 unidades restantes (stock = 0)
    const ventaVaciar = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 80,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 4 }],
      });
    expect(ventaVaciar.status).toBe(201);
    expect((await models.Producto.findByPk(prod.id)).stock).toBe(0);

    const confCarrera = await request(app)
      .post('/api/pagos/flow/confirmacion')
      .set('x-test-flow-mode', 'pagado')
      .send({ token: ordenCarrera.body.flow_token });
    expect(confCarrera.status).toBe(409);
    expect(confCarrera.body.estado).toBe('Conflicto');
    expect((await models.Producto.findByPk(prod.id)).stock).toBe(0); // Jamás negativo

    // Vendedor 403 al intentar reembolsar conflicto; Gerente 200
    const venReemb = await request(app)
      .post(`/api/pagos/flow/${ordenCarrera.body.flow_token}/reembolsar`)
      .set('Authorization', `Bearer ${ven1.token}`)
      .set('x-test-flow-mode', 'pagado');
    expect(venReemb.status).toBe(403);

    const gerReemb = await request(app)
      .post(`/api/pagos/flow/${ordenCarrera.body.flow_token}/reembolsar`)
      .set('Authorization', `Bearer ${ger.token}`)
      .set('x-test-flow-mode', 'pagado');
    expect(gerReemb.status).toBe(200);
    expect(gerReemb.body.estado).toBe('ReembolsoPendiente');
    const reembolsoRechazado = await request(app).post('/api/pagos/flow/reembolso-callback')
      .set('x-test-flow-mode', 'reembolso_rejected')
      .send({ token: `RFL${gerReemb.body.pago.flow_reembolso_id}` });
    expect(reembolsoRechazado.status).toBe(200);
    const pagoRechazado = await models.PagoFlow.findOne({ where: { flow_token: ordenCarrera.body.flow_token } });
    expect(pagoRechazado.estado).toBe('ReembolsoRechazado');
    expect(pagoRechazado.flow_reembolso_estado).toBe('rejected');

    // 7. Anular venta Flow con Reembolso_Flow: falla 503 fail-closed sin anular, luego éxito conserva gaveta
    const ventaFlowId = r1.body.venta.id;
    const detFlowId = r1.body.venta.detalles[0].id;
    const anulFail = await request(app)
      .patch(`/api/ventas/${ventaFlowId}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-flow-mode', 'reembolso_fallido')
      .send({
        motivo: 'Intento reembolso Flow caído',
        metodo_devolucion: 'Reembolso_Flow',
        detalles: [{ id: detFlowId, reponer_stock: true }],
      });
    expect(anulFail.status).toBe(503);
    expect((await models.Venta.findByPk(ventaFlowId)).estado).toBe('Completada');

    const anulOk = await request(app)
      .patch(`/api/ventas/${ventaFlowId}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-flow-mode', 'pagado')
      .send({
        motivo: 'Reembolso Flow exitoso',
        metodo_devolucion: 'Reembolso_Flow',
        detalles: [{ id: detFlowId, reponer_stock: true }],
      });
    expect(anulOk.status).toBe(200);
    expect(anulOk.body.metodo_devolucion).toBe('Reembolso_Flow');
    expect(anulOk.body.flow_reembolso_id).toBeTruthy();
    const callbackConfirmado = await request(app).post('/api/pagos/flow/reembolso-callback')
      .set('x-test-flow-mode', 'reembolso_refunded')
      .send({ token: `RFL${anulOk.body.flow_reembolso_id}` });
    expect(callbackConfirmado.status).toBe(200);

    // Efectivo físico en caja: apertura 100 + venta Efectivo 80 = 180.00 (intacto por Flow!)
    const turnoDetalle = await request(app).get(`/api/caja/${t1.body.id}`).set('Authorization', `Bearer ${adm.token}`);
    expect(turnoDetalle.status).toBe(200);
    const { calcularResumenTurno } = require('../../server/utils/caja.js');
    const resumenCaja = calcularResumenTurno(turnoDetalle.body.movimientos);
    expect(resumenCaja.esperado_efectivo).toBe(180);
    expect(resumenCaja.esperado_flow).toBe(0);

    // Auditoría: eventos Flow presentes en LogsAcceso como Operativo 180d, IP=null y CERO PII/tokens
    const logsRes = await request(app)
      .get('/api/logs-acceso?limite=50')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(logsRes.status).toBe(200);
    const jsonLogs = JSON.stringify(logsRes.body);
    expect(jsonLogs).not.toContain(ordenOk.body.flow_token);
    expect(jsonLogs).not.toContain('comprador.sintetico@ejemplo.test');
    const eventosFlow = logsRes.body.data.filter((l) => String(l.accion).startsWith('flow_'));
    expect(eventosFlow.length).toBeGreaterThanOrEqual(4);
    for (const ev of eventosFlow) {
      expect(ev.categoria_retencion).toBe('operativo_comercial');
      expect(ev.ip).toBeNull();
    }
  });
});
