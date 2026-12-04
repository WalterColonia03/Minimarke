/**
 * tests/integration/bloque3-criticos.test.mjs
 *
 * Verificación empírica en PostgreSQL real + Express (server/app.js) de todas
 * las decisiones aprobadas del Bloque 3:
 *  - T1 (DEC-CAJ-01, DEC-CAJ-02/03): apertura < S/ 100.00 -> 400 y 100.00 -> 201;
 *    Vendedor Ingreso -> 201, Egreso -> 403; Administrador Egreso sobre turno_id
 *    de Vendedor con motivo -> 201 (sin motivo o excediendo efectivo -> 400);
 *    segregación estricta: auto-aprobar y auto-cierre-forzado -> 403, otro supervisor -> 200.
 *  - T2 (DEC-VEN-01, DEC-VEN-03): Yape preserva ceros ("00002501-A"), nace yape_verificado=false,
 *    Vendedor verificar-yape -> 403, Gerente -> 200 (y 400 sobre Anulada);
 *    3 casos devolución S/ 25: Efectivo, Extorno_Yape y Reutilizar_Abono con venta_reemplazada_id.
 *  - T3 (DEC-VEN-02, DEC-DOC-01): Art. 8.3.10 R.S. 007-99/SUNAT (S/ 700.00 sin ID -> 201,
 *    S/ 700.01 sin ID -> 400, S/ 700.01 con DNI+apellidos+nombres -> 201, S/ 50.00 con
 *    identificacion_solicitada=true incompleta -> 400 y con CE completo -> 201);
 *    snapshots inmutables de emisor/IGV/producto tras mutar Configuracion y Producto.
 *  - T4 (DEC-AUT-01/02, DEC-USU-01, DEC-CLI-01, DEC-CFG-01): JWT 12h exactas (43200s),
 *    cambio de rol invalida JWT anterior con 401 ("Cambio de rol por SuperAdmin"),
 *    forgotPassword persiste hash bcrypt de código 6 dígitos en BD antes de SMTP (200 ante fallo SMTP),
 *    Administrador solo lectura en /api/usuarios, Clientes almacena DNI/RUC con conteo solo Completada
 *    y sin llave email para Gerente (Ley 29733), Configuracion RUC 10/20 + NRUS bloquea Factura +
 *    rechaza IGV decimal + bloquea cambio de serie tras ventas.
 *  - T5 (DEC-REP-02 + glue Gerente GET /inventario/entradas): turno nocturno medianoche Lima
 *    80 (D1 23:30) + 50 (D2 00:30) = 130 con cruza_medianoche=true, desglose_por_dia [80, 50],
 *    Yape conciliado vs pendiente, devoluciones Efectivo y Extorno_Yape en resumen,
 *    por-metodo-pago y conciliacion-turnos.
 */

import { createRequire } from 'node:module';
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import {
  createTestApp,
  getModels,
  prepareCleanDatabase,
  loginAs,
  request,
  pruebaIdentidadSintetica,
} from './helpers.mjs';

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');
const { calcularResumenTurno } = require('../../server/utils/caja.js');
const { setSunatMockResolverForTest } = require('../../server/services/consulta.service.js');
const mailService = require('../../server/services/mail.service.js');

const app = createTestApp();
const {
  sequelize,
  Usuario,
  Venta,
  Cliente,
  Configuracion,
  Producto,
} = getModels();

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;

const createProductWithStock = async (token, opts = {}) => {
  const {
    categoriaNombre = `CatB3-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    nombre = 'Producto B3',
    marca = 'Marca B3',
    precio = 25.0,
    cantidad = 20,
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
      maneja_vencimiento: false,
      stock_minimo: 2,
    });
  expect(prodRes.status).toBe(201);

  if (cantidad > 0) {
    const entRes = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${token}`)
      .send({
        producto_id: prodRes.body.id,
        cantidad,
        costo_unitario: Number((Math.round(precio * 6) / 10).toFixed(2)),
      });
    expect(entRes.status).toBe(201);
  }

  return { categoria: catRes.body, producto: prodRes.body };
};

describe('[BLOQUE-3] Verificación de integración en PostgreSQL real', () => {
  const originalEnviarCorreo = mailService.enviarCorreo;

  beforeEach(async () => {
    setSunatMockResolverForTest(null);
    mailService.enviarCorreo = originalEnviarCorreo;
    await prepareCleanDatabase();
  });

  afterEach(() => {
    setSunatMockResolverForTest(null);
    mailService.enviarCorreo = originalEnviarCorreo;
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── T1: Caja S/ 100, Egresos solo Admin y segregación estricta ────────────
  it('[T1][DEC-CAJ-01][DEC-CAJ-03] Apertura mínima S/ 100, Egreso restringido a Admin y segregación en aprobar/cierre forzado', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    // 99.77 -> 400 (centavos); 99.90 -> 400 (mínimo); 100.00 -> 201
    const openCent = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 99.77 });
    expect(openCent.status).toBe(400);

    const openLow = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 99.9 });
    expect(openLow.status).toBe(400);
    expect(openLow.body.mensaje).toContain('S/ 100.00');

    const openOk = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100.0 });
    expect(openOk.status).toBe(201);
    const turnoVenId = openOk.body.id;

    // Vendedor Ingreso -> 201; Vendedor Egreso -> 403
    const ingVen = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Ingreso', descripcion: 'Refuerzo de sencillo', monto: 20 });
    expect(ingVen.status).toBe(201);

    const egrVen = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ tipo: 'Egreso', descripcion: 'Intento retiro vendedor', monto: 10 });
    expect(egrVen.status).toBe(403);

    // Administrador Egreso sobre turno_id del Vendedor: sin motivo -> 400, > disponible -> 400, válido -> 201
    const egrSinMotivo = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: turnoVenId, tipo: 'Egreso', descripcion: '   ', monto: 10 });
    expect(egrSinMotivo.status).toBe(400);

    const egrExcesivo = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: turnoVenId, tipo: 'Egreso', motivo: 'Retiro mayor al saldo', monto: 120.1 });
    expect(egrExcesivo.status).toBe(400);
    expect(egrExcesivo.body.mensaje).toMatch(/insuficiente/i);

    const egrAdmOk = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: turnoVenId, tipo: 'Egreso', motivo: 'Compra bolsas autorizada', monto: 20 });
    expect(egrAdmOk.status).toBe(201);

    // Vendedor cierra normalmente con S/ 100.00 exactos (100 + 20 - 20)
    const closeVen = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_contado_efectivo: 100, monto_contado_yape: 0, observaciones: 'Cuadre exacto B3' });
    expect(closeVen.status).toBe(200);
    expect(closeVen.body.estado).toBe('Cerrado');
    expect(closeVen.body.monto_esperado_efectivo).toBe(100);
    expect(closeVen.body.diferencia_efectivo).toBe(0);

    // Segregación estricta: Administrador abre su propio turno -> no puede forzarse ni auto-aprobarse (403)
    const openAdm = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_apertura: 100 });
    expect(openAdm.status).toBe(201);
    const turnoAdmId = openAdm.body.id;

    const selfForce = await request(app)
      .patch(`/api/caja/${turnoAdmId}/cerrar-forzado`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_contado_efectivo: 100, monto_contado_yape: 0, motivo: 'Auto-cierre prohibido' });
    expect(selfForce.status).toBe(403);

    const closeAdm = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_contado_efectivo: 100, monto_contado_yape: 0, observaciones: 'Cierre normal admin' });
    expect(closeAdm.status).toBe(200);

    const selfApprove = await request(app)
      .patch(`/api/caja/${turnoAdmId}/aprobar`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(selfApprove.status).toBe(403);

    // Otro supervisor (Gerente) SÍ puede aprobar el turno del Administrador -> 200
    const gerApprove = await request(app)
      .patch(`/api/caja/${turnoAdmId}/aprobar`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(gerApprove.status).toBe(200);
    expect(gerApprove.body.aprobador?.id).toBe(ger.usuario.id);

    // Otro supervisor (SuperAdmin) SÍ puede forzar cierre de un turno abierto del Administrador -> 200
    const openAdm2 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_apertura: 150 });
    expect(openAdm2.status).toBe(201);

    const saForce = await request(app)
      .patch(`/api/caja/${openAdm2.body.id}/cerrar-forzado`)
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ monto_contado_efectivo: 150, monto_contado_yape: 0, motivo: 'Supervisión de relevo' });
    expect(saForce.status).toBe(200);
    expect(saForce.body.estado).toBe('Cerrado');
    expect(saForce.body.cerrado_por?.id).toBe(sa.usuario.id);
  });

  // ─── T2: Yape verificación por supervisor + 3 casos devolución S/ 25 ───────
  it('[T2][DEC-VEN-01][DEC-VEN-03] Yape preserva ceros, conciliación supervisor y 3 casos devolución S/ 25 (Efectivo, Extorno_Yape, Reutilizar_Abono)', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    const { producto } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Yape T2',
      nombre: 'Combo Yape 25',
      precio: 25.0,
      cantidad: 20,
    });

    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100.0 });
    expect(openRes.status).toBe(201);
    const turnoId = openRes.body.id;

    // Caso (a): Yape "00002501-A" -> nace yape_verificado=false, Vendedor 403, Gerente 200, anular con Efectivo
    const v1Res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '00002501-a',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(v1Res.status).toBe(201);
    expect(v1Res.body.referencia_pago).toBe('00002501-A');
    const ref = (valor) => request(app).post('/api/ventas').set('Authorization', `Bearer ${ven1.token}`)
      .send({ metodo_pago: 'Yape', referencia_pago: valor, items: [{ producto_id: producto.id, cantidad: 1 }] });
    for (const valor of ['', 'INVÁLIDA', 'A'.repeat(33), 2501, '00002501-A']) {
      await ref(valor).expect(400);
    }
    expect((await Producto.findByPk(producto.id)).stock).toBe(19);
    expect(await getModels().EntradaMercaderia.sum('cantidad_restante', { where: { producto_id: producto.id } })).toBe(19);
    expect(await getModels().MovimientoCaja.count({ where: { turno_id: turnoId, tipo: 'Venta', metodo: 'Yape' } })).toBe(1);
    expect(v1Res.body.yape_verificado).toBe(false);
    expect(v1Res.body.estado_abono_yape).toBe('vigente');

    const venVerify = await request(app)
      .patch(`/api/ventas/${v1Res.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ven1.token}`);
    expect(venVerify.status).toBe(403);

    const gerVerify = await request(app)
      .patch(`/api/ventas/${v1Res.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(gerVerify.status).toBe(200);
    expect(gerVerify.body.yape_verificado).toBe(true);
    expect(gerVerify.body.verificadorYape?.id).toBe(ger.usuario.id);

    const anularA = await request(app)
      .patch(`/api/ventas/${v1Res.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Devolución S/ 25 en efectivo de gaveta',
        metodo_devolucion: 'Efectivo',
        detalles: [{ id: v1Res.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularA.status).toBe(200);
    expect(anularA.body.estado).toBe('Anulada');
    expect(anularA.body.metodo_devolucion).toBe('Efectivo');
    expect(anularA.body.estado_abono_yape).toBe('devuelto');

    const turnoTrasA = await request(app)
      .get(`/api/caja/${turnoId}`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(turnoTrasA.status).toBe(200);
    const resumenTrasA = calcularResumenTurno(turnoTrasA.body.movimientos);
    expect(resumenTrasA.esperado_efectivo).toBe(75);
    expect(resumenTrasA.esperado_yape).toBe(25);

    // Reutilizar "00002501-A" (devuelto) -> 400
    const reuseA = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '00002501-A',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(reuseA.status).toBe(400);

    // Caso (b): Yape "002502" -> anular con Extorno_Yape (efectivo intacto, Yape baja 25, verificar-yape en Anulada -> 400)
    const v2Res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '002502',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(v2Res.status).toBe(201);

    const anularB = await request(app)
      .patch(`/api/ventas/${v2Res.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Devolución por extorno Yape',
        metodo_devolucion: 'Extorno_Yape',
        detalles: [{ id: v2Res.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularB.status).toBe(200);
    expect(anularB.body.metodo_devolucion).toBe('Extorno_Yape');
    expect(anularB.body.estado_abono_yape).toBe('devuelto');

    const verifyAnulada = await request(app)
      .patch(`/api/ventas/${v2Res.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(verifyAnulada.status).toBe(400);

    const turnoTrasB = await request(app)
      .get(`/api/caja/${turnoId}`)
      .set('Authorization', `Bearer ${adm.token}`);
    const resumenTrasB = calcularResumenTurno(turnoTrasB.body.movimientos);
    expect(resumenTrasB.esperado_efectivo).toBe(75);
    expect(resumenTrasB.esperado_yape).toBe(25);

    const reuseB = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '002502',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(reuseB.status).toBe(400);

    // Caso (c): Yape "002503" -> anular con Reutilizar_Abono -> venta reemplazo vinculada -> 3er reuso -> 400
    const v3Res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '002503',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(v3Res.status).toBe(201);

    const anularC = await request(app)
      .patch(`/api/ventas/${v3Res.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Cambio de producto con mismo abono Yape',
        metodo_devolucion: 'Reutilizar_Abono',
        detalles: [{ id: v3Res.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularC.status).toBe(200);
    expect(anularC.body.estado_abono_yape).toBe('vigente');
    expect(anularC.body.metodo_devolucion).toBe('Reutilizar_Abono');

    const v4Reemplazo = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '002503',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(v4Reemplazo.status).toBe(201);
    expect(v4Reemplazo.body.venta_reemplazada_id).toBe(v3Res.body.id);
    expect(v4Reemplazo.body.referencia_pago).toBe('002503');
    expect(v4Reemplazo.body.estado_abono_yape).toBe('vigente');

    const v3Db = await Venta.findByPk(v3Res.body.id, { raw: true });
    expect(v3Db.estado_abono_yape).toBe('reutilizado');

    // 3er intento de reusar "002503" -> 400
    const reuseC3 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '002503',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(reuseC3.status).toBe(400);
  });

  // ─── T3: Art. 8.3.10 SUNAT + Snapshots inmutables ──────────────────────────
  it('[T3][DEC-VEN-02][DEC-DOC-01] Art. 8.3.10 (S/ 700.00 / S/ 700.01 / S/ 50 solicitada) y snapshot inmutable tras mutar Configuración y Producto', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    const rucEmisor = buildValidRuc('2060123456');
    const cfgInit = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Minimarket Emisor Original SAC',
        ruc: rucEmisor,
        direccion: 'Jr. Emisor Original 100, Lima',
        telefono: '987654321',
        igv: 18,
        serie_boleta: 'B001',
        serie_factura: 'F001',
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
      });
    expect(cfgInit.status).toBe(200);

    const { producto: prod700 } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Art8 T3',
      nombre: 'Canasta Premium 700',
      marca: 'Marca Original',
      precio: 700.0,
      cantidad: 10,
    });
    const { producto: prodCent } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Centavo T3',
      nombre: 'Bolsa 0.10',
      marca: 'Genérica',
      precio: 0.1,
      cantidad: 10,
    });
    const { producto: prod50 } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Abarrotes 50 T3',
      nombre: 'Pack Arroz Original',
      marca: 'Costeño Original',
      precio: 50.0,
      cantidad: 10,
    });

    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openRes.status).toBe(201);

    // S/ 700.00 exacto SIN identificación -> 201
    const v700 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 700.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod700.id, cantidad: 1 }],
      });
    expect(v700.status).toBe(201);

    // S/ 700.10 SIN identificación -> 400
    const v70001Fail = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 700.1,
        tipo_comprobante: 'Boleta',
        items: [
          { producto_id: prod700.id, cantidad: 1 },
          { producto_id: prodCent.id, cantidad: 1 },
        ],
      });
    expect(v70001Fail.status).toBe(400);
    expect(v70001Fail.body.mensaje).toMatch(/700/);

    // S/ 700.10 CON DNI + apellidos + nombres -> 201
    const v70001Ok = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 700.1,
        tipo_comprobante: 'Boleta',
        cliente_tipo_doc: 'DNI',
        cliente_doc: '45678912',
        cliente_apellidos: 'Quispe Mamani',
        cliente_nombres: 'Rosa Elena',
        prueba_identidad: pruebaIdentidadSintetica(ven1.token, 'DNI', '45678912', 'Rosa Elena', 'Quispe Mamani'),
        items: [
          { producto_id: prod700.id, cantidad: 1 },
          { producto_id: prodCent.id, cantidad: 1 },
        ],
      });
    expect(v70001Ok.status).toBe(201);
    expect(v70001Ok.body.cliente_tipo_doc).toBe('DNI');
    expect(v70001Ok.body.cliente_doc).toBe('45678912');
    expect(v70001Ok.body.cliente_apellidos).toBe('Quispe Mamani');
    expect(v70001Ok.body.cliente_nombres).toBe('Rosa Elena');

    // S/ 50.00 con identificacion_solicitada=true: incompleta -> 400; con CE completo -> 201
    const v50Incomp = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 50.0,
        tipo_comprobante: 'Boleta',
        identificacion_solicitada: true,
        cliente_tipo_doc: 'CE',
        cliente_doc: 'CE0099887',
        cliente_apellidos: '',
        cliente_nombres: 'Luis',
        items: [{ producto_id: prod50.id, cantidad: 1 }],
      });
    expect(v50Incomp.status).toBe(400);

    const v50Ok = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 50.0,
        tipo_comprobante: 'Boleta',
        identificacion_solicitada: true,
        cliente_tipo_doc: 'CE',
        cliente_doc: 'CE0099887',
        cliente_apellidos: 'Gomez Perez',
        cliente_nombres: 'Luis Alberto',
        prueba_identidad: pruebaIdentidadSintetica(ven1.token, 'CE', 'CE0099887', 'Luis Alberto', 'Gomez Perez'),
        items: [{ producto_id: prod50.id, cantidad: 1 }],
      });
    expect(v50Ok.status).toBe(201);
    expect(v50Ok.body.identificacion_solicitada).toBe(true);
    expect(v50Ok.body.cliente_tipo_doc).toBe('CE');
    expect(v50Ok.body.cliente_doc).toBe('CE0099887');
    expect(v50Ok.body.cliente_apellidos).toBe('Gomez Perez');
    expect(v50Ok.body.cliente_nombres).toBe('Luis Alberto');

    // Verificar persistencia en Cliente
    const cliCe = await Cliente.findOne({ where: { dni: 'CE0099887' }, raw: true });
    expect(cliCe).toBeTruthy();
    expect(cliCe.tipo_documento).toBe('CE');
    expect(cliCe.apellidos).toBe('Gomez Perez');
    expect(cliCe.nombres).toBe('Luis Alberto');

    // Mutar Configuración y Producto DESPUÉS de la venta y comprobar snapshot inmutable
    const cfgMut = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Minimarket Mutado Nuevo SAC',
        ruc: rucEmisor,
        direccion: 'Av. Mutada 999, Trujillo',
        telefono: '911222333',
        igv: 10,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      });
    expect(cfgMut.status).toBe(200);

    const prodMut = await request(app)
      .put(`/api/productos/${prod50.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ nombre: 'Pack Arroz Renombrado', marca: 'Marca Mutada', precio: 60.0 });
    expect(prodMut.status).toBe(200);

    const getSnap = await request(app)
      .get(`/api/ventas/${v50Ok.body.id}`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(getSnap.status).toBe(200);
    expect(getSnap.body.emisor_nombre_snapshot).toBe('Minimarket Emisor Original SAC');
    expect(getSnap.body.emisor_ruc_snapshot).toBe(rucEmisor);
    expect(getSnap.body.emisor_direccion_snapshot).toBe('Jr. Emisor Original 100, Lima');
    expect(getSnap.body.emisor_telefono_snapshot).toBe('987654321');
    expect(getSnap.body.igv_porcentaje_snapshot).toBe(18);
    expect(getSnap.body.detalles[0].producto_nombre_snapshot).toBe('Pack Arroz Original');
    expect(getSnap.body.detalles[0].producto_marca_snapshot).toBe('Costeño Original');

    // Confirmar que el producto actual sí cambió en BD
    const prodActual = await Producto.findByPk(prod50.id, { raw: true });
    expect(prodActual.nombre).toBe('Pack Arroz Renombrado');
  });

  // ─── T4: Auth 12h, Revocación por rol, Reset 6d, Usuarios, Clientes, Config ─
  it('[T4][DEC-AUT-01/02][DEC-USU-01][DEC-CLI-01][DEC-CFG-01] JWT 12h, revocación cambio de rol, reset 6d BD->SMTP, Usuarios read-only Admin, Clientes Ley 29733 y Config RUC 10/20/NRUS/series', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ven2 = await loginAs(app, 'CTA-VEN2');

    // 1. JWT 12h exactas (43200 segundos)
    const decoded = jwt.decode(ven1.token);
    expect(decoded.exp - decoded.iat).toBe(43200);

    // 2. Cambio de rol por SuperAdmin revoca sesión de inmediato (401 + mensaje motivo)
    const meBefore = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ven2.token}`);
    expect(meBefore.status).toBe(200);
    const svAntes = (await Usuario.findByPk(ven2.usuario.id, { raw: true })).session_version;

    const rolChange = await request(app)
      .put(`/api/usuarios/${ven2.usuario.id}`)
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ rol: 'Almacenero' });
    expect(rolChange.status).toBe(200);
    expect(rolChange.body.rol).toBe('Almacenero');

    const ven2Db = await Usuario.findByPk(ven2.usuario.id, { raw: true });
    expect(ven2Db.session_version).toBe(svAntes + 1);
    expect(ven2Db.motivo_sesion_cerrada).toBe('Cambio de rol por SuperAdmin');

    const meAfter = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ven2.token}`);
    expect(meAfter.status).toBe(401);
    expect(meAfter.body.mensaje).toMatch(/rol fue modificado por un SuperAdmin/i);

    // 3. forgotPassword persiste hash bcrypt de 6 dígitos en BD ANTES de invocar SMTP (aun si SMTP falla -> 200)
    let codigoCapturado = null;
    let hashEnBdCuandoLlamoSmtp = null;
    mailService.enviarCorreo = async ({ html }) => {
      const m = String(html).match(/\b(\d{6})\b/);
      codigoCapturado = m ? m[1] : null;
      const uSnap = await Usuario.findByPk(ven2.usuario.id, { raw: true });
      hashEnBdCuandoLlamoSmtp = uSnap.reset_code;
      const smtpErr = new Error('SMTP_SIMULATED_DOWN');
      smtpErr.code = 'ECONNREFUSED';
      throw smtpErr;
    };

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: ven2.actor.email });
    expect(forgotRes.status).toBe(200);
    expect(codigoCapturado).toMatch(/^\d{6}$/);
    expect(hashEnBdCuandoLlamoSmtp).toBeTruthy();
    expect(hashEnBdCuandoLlamoSmtp).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare(codigoCapturado, hashEnBdCuandoLlamoSmtp)).toBe(true);

    // Código de 4 dígitos rechazado -> 400; código de 6 dígitos válido -> 200
    const reset4 = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: ven2.actor.email, codigo: '1234', password_nueva: 'NuevaClaveB3!' });
    expect(reset4.status).toBe(400);

    const reset6 = await request(app)
      .post('/api/auth/reset-password')
      .send({ email: ven2.actor.email, codigo: codigoCapturado, password_nueva: 'NuevaClaveB3!' });
    expect(reset6.status).toBe(200);

    // 4. Administrador en /api/usuarios: solo lectura (GET 200, mutaciones 403)
    const admListUsers = await request(app)
      .get('/api/usuarios')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(admListUsers.status).toBe(200);
    expect(Array.isArray(admListUsers.body)).toBe(true);

    const admGetUser = await request(app)
      .get(`/api/usuarios/${ven1.usuario.id}`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(admGetUser.status).toBe(200);

    const admCreateUser = await request(app)
      .post('/api/usuarios')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ nombre: 'No Permitido', email: 'nop@minimarket.test', password: 'Password1!', rol: 'Vendedor' });
    expect(admCreateUser.status).toBe(403);

    const admPutUser = await request(app)
      .put(`/api/usuarios/${ven1.usuario.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ nombre: 'Edit Prohibido' });
    expect(admPutUser.status).toBe(403);

    const admDeact = await request(app)
      .patch(`/api/usuarios/${ven1.usuario.id}/desactivar`)
      .set('Authorization', `Bearer ${adm.token}`);
    expect(admDeact.status).toBe(403);

    // 5. Configuración: RUC 10 y RUC 20 válidos -> 200; IGV decimal -> 400
    const ruc10 = buildValidRuc('1045678912');
    const ruc20 = buildValidRuc('2060987654');

    const cfgRuc10 = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Bodega Persona Natural 10',
        ruc: ruc10,
        direccion: 'Jr. Lima 101',
        telefono: '987654321',
        igv: 18,
        serie_boleta: 'B001',
        serie_factura: 'F001',
        regimen_tributario: 'RMT',
        emite_factura: true,
      });
    expect(cfgRuc10.status).toBe(200);
    expect(cfgRuc10.body.ruc).toBe(ruc10);

    const cfgIgvDec = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Bodega Persona Natural 10',
        ruc: ruc10,
        direccion: 'Jr. Lima 101',
        telefono: '987654321',
        igv: 18.5,
      });
    expect(cfgIgvDec.status).toBe(400);

    const cfgRuc20 = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Minimarket SAC RUC 20',
        ruc: ruc20,
        direccion: 'Av. Larco 202',
        telefono: '987654321',
        igv: 18,
        serie_boleta: 'B001',
        serie_factura: 'F001',
        regimen_tributario: 'Régimen General',
        emite_factura: true,
      });
    expect(cfgRuc20.status).toBe(200);
    expect(cfgRuc20.body.ruc).toBe(ruc20);

    // 6. Clientes DNI + RUC + conteo solo Completada + Ley 29733 (sin email para Gerente)
    const rucCliente = buildValidRuc('2051122334');
    setSunatMockResolverForTest(async (ruc) => ({
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: 'DISTRIBUIDORA CLIENTE B3 SAC',
        nombre: 'DISTRIBUIDORA CLIENTE B3 SAC',
        estado: 'ACTIVO',
        condicion: 'HABIDO',
        direccion: 'AV. COMERCIAL 450, LIMA',
      },
    }));

    const { producto } = await createProductWithStock(adm.token, {
      categoriaNombre: 'CliCfg T4',
      nombre: 'Aceite T4',
      precio: 15.0,
      cantidad: 20,
    });

    const openVen = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openVen.status).toBe(201);

    // 2 Boletas para DNI 41234567 (una se anula => total_compras debe ser 1)
    const b1 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 15,
        tipo_comprobante: 'Boleta',
        identificacion_solicitada: true,
        cliente_tipo_doc: 'DNI',
        cliente_doc: '41234567',
        cliente_apellidos: 'Vargas Rojas',
        cliente_nombres: 'Ana Maria',
        prueba_identidad: pruebaIdentidadSintetica(ven1.token, 'DNI', '41234567', 'Ana Maria', 'Vargas Rojas'),
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(b1.status).toBe(201);

    const b2 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 15,
        tipo_comprobante: 'Boleta',
        identificacion_solicitada: true,
        cliente_tipo_doc: 'DNI',
        cliente_doc: '41234567',
        cliente_apellidos: 'Vargas Rojas',
        cliente_nombres: 'Ana Maria',
        prueba_identidad: pruebaIdentidadSintetica(ven1.token, 'DNI', '41234567', 'Ana Maria', 'Vargas Rojas'),
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(b2.status).toBe(201);

    const anularB2 = await request(app)
      .patch(`/api/ventas/${b2.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Anulada para probar conteo solo Completada',
        detalles: [{ id: b2.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anularB2.status).toBe(200);

    // 1 Factura para RUC 2051122334x
    const authFactura = 'Bearer ' + ven1.token;
    const ficha = await request(app).get('/api/consulta/ruc/' + rucCliente).query({ uso: 'venta' })
      .set('Authorization', authFactura).expect(200);
    const cotejo = await request(app).post('/api/consulta/confirmar-identidad').set('Authorization', authFactura)
      .send({ tipo: 'RUC', numero: rucCliente, nombres: ficha.body.razon_social,
        apellidos: ficha.body.direccion, prueba_identidad: ficha.body.prueba_identidad }).expect(200);
    const f1 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 15,
        tipo_comprobante: 'Factura',
        cliente_ruc: rucCliente,
        cliente_razon_social: ficha.body.razon_social,
        cliente_direccion: ficha.body.direccion,
        prueba_identidad: cotejo.body.prueba_identidad,
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(f1.status).toBe(201);

    // Admin asigna email al cliente DNI y verifica ambos (DNI + RUC)
    const cliAdm = await request(app)
      .get('/api/clientes')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(cliAdm.status).toBe(200);
    const cliDni = cliAdm.body.find((c) => c.dni === '41234567');
    const cliRuc = cliAdm.body.find((c) => c.dni === rucCliente);
    expect(cliDni).toBeTruthy();
    expect(cliDni.tipo_documento).toBe('DNI');
    expect(cliDni.total_compras).toBe(1);
    expect(cliRuc).toBeTruthy();
    expect(cliRuc.tipo_documento).toBe('RUC');
    expect(cliRuc.total_compras).toBe(1);

    const updEmail = await request(app)
      .put(`/api/clientes/${cliDni.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ email: 'ana.privado@ejemplo.test' });
    expect(updEmail.status).toBe(200);
    expect(updEmail.body.cliente.email).toBe('ana.privado@ejemplo.test');

    // Gerente NO recibe clave `email` en JSON ni puede buscar por email (Ley 29733)
    const cliGer = await request(app)
      .get('/api/clientes')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(cliGer.status).toBe(200);
    expect(cliGer.body.length).toBeGreaterThanOrEqual(2);
    for (const row of cliGer.body) {
      expect('email' in row).toBe(false);
    }
    const cliGerDni = cliGer.body.find((c) => c.dni === '41234567');
    expect(cliGerDni.total_compras).toBe(1);

    const cliGerSearchEmail = await request(app)
      .get('/api/clientes?q=ana.privado@ejemplo.test')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(cliGerSearchEmail.status).toBe(200);
    expect(cliGerSearchEmail.body).toEqual([]);

    // 7. Configuración: bloquear cambio de series B001/F001 tras ventas emitidas -> 400
    const chSerieB = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Minimarket SAC RUC 20',
        ruc: ruc20,
        direccion: 'Av. Larco 202',
        telefono: '987654321',
        igv: 18,
        serie_boleta: 'B002',
        serie_factura: 'F001',
      });
    expect(chSerieB.status).toBe(400);

    const chSerieF = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Minimarket SAC RUC 20',
        ruc: ruc20,
        direccion: 'Av. Larco 202',
        telefono: '987654321',
        igv: 18,
        serie_boleta: 'B001',
        serie_factura: 'F002',
      });
    expect(chSerieF.status).toBe(400);

    // 8. NRUS fuerza emite_factura=false y bloquea emisión de Facturas -> 400
    const cfgNrusBad = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Bodega NRUS',
        ruc: ruc10,
        direccion: 'Jr. Lima 101',
        telefono: '987654321',
        igv: 0,
        regimen_tributario: 'NRUS',
        emite_factura: true,
      });
    expect(cfgNrusBad.status).toBe(400);

    const cfgNrusOk = await request(app)
      .put('/api/configuracion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre_empresa: 'Bodega NRUS',
        ruc: ruc10,
        direccion: 'Jr. Lima 101',
        telefono: '987654321',
        igv: 0,
        regimen_tributario: 'NRUS',
      });
    expect(cfgNrusOk.status).toBe(200);
    expect(cfgNrusOk.body.regimen_tributario).toBe('NRUS');
    expect(cfgNrusOk.body.emite_factura).toBe(false);

    const factEnNrus = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 15,
        tipo_comprobante: 'Factura',
        cliente_ruc: rucCliente,
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(factEnNrus.status).toBe(400);
    expect(factEnNrus.body.mensaje).toMatch(/no habilita la emisión de Facturas/i);
  });

  // ─── T5: Conciliación Medianoche 80 + 50 = 130, Yape y Gerente lotes ───────
  it('[T5][DEC-REP-02] Conciliación medianoche 80 (D1 23:30) + 50 (D2 00:30) = 130, Yape conciliado/pendiente, devoluciones y GET /inventario/entradas Gerente', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    const { producto: p10 } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Nocturno T5',
      nombre: 'Producto 10 T5',
      precio: 10.0,
      cantidad: 50,
    });
    const { producto: p25 } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Devolucion T5',
      nombre: 'Producto 25 T5',
      precio: 25.0,
      cantidad: 20,
    });

    // Glue check: Gerente puede consultar GET /api/inventario/entradas ("Ver lotes" en ProductosPage) pero NO POST
    const gerLotes = await request(app)
      .get(`/api/inventario/entradas?producto_id=${p10.id}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(gerLotes.status).toBe(200);
    expect(Array.isArray(gerLotes.body)).toBe(true);
    expect(gerLotes.body.length).toBeGreaterThanOrEqual(1);

    const gerPostLote = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({ producto_id: p10.id, cantidad: 5 });
    expect(gerPostLote.status).toBe(403);

    // Abrir 1 turno con S/ 100.00
    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openRes.status).toBe(201);
    const turnoId = openRes.body.id;

    // D1 (23:30-05:00): Efectivo S/ 30 + Yape conciliado S/ 50 = S/ 80
    const vD1Cash = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 30,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p10.id, cantidad: 3 }],
      });
    expect(vD1Cash.status).toBe(201);

    const vD1Yape = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '008001',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p10.id, cantidad: 5 }],
      });
    expect(vD1Yape.status).toBe(201);

    const verD1 = await request(app)
      .patch(`/api/ventas/${vD1Yape.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(verD1.status).toBe(200);

    // D2 (00:30-05:00): Yape pendiente S/ 50 = S/ 50 (total turno = 80 + 50 = 130)
    const vD2Yape = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '008002',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p10.id, cantidad: 5 }],
      });
    expect(vD2Yape.status).toBe(201);

    // D2 (00:40-05:00): 2 devoluciones Yape S/ 25 (una Efectivo, una Extorno_Yape)
    const vRefEf = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '008003',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(vRefEf.status).toBe(201);

    const anEf = await request(app)
      .patch(`/api/ventas/${vRefEf.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Devolución en efectivo nocturna',
        metodo_devolucion: 'Efectivo',
        detalles: [{ id: vRefEf.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anEf.status).toBe(200);

    const vRefExt = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '008004',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: p25.id, cantidad: 1 }],
      });
    expect(vRefExt.status).toBe(201);

    const anExt = await request(app)
      .patch(`/api/ventas/${vRefExt.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Extorno Yape nocturno',
        metodo_devolucion: 'Extorno_Yape',
        detalles: [{ id: vRefExt.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anExt.status).toBe(200);

    // Fijar timestamps exactos en America/Lima (-05:00) directamente en PostgreSQL
    const D1 = '2026-11-10';
    const D2 = '2026-11-11';
    await sequelize.query(
      `UPDATE turnos SET fecha_apertura = '2026-11-10 23:00:00-05' WHERE id = :turnoId`,
      { replacements: { turnoId } }
    );
    await sequelize.query(
      `UPDATE ventas SET "createdAt" = '2026-11-10 23:30:00-05' WHERE id IN (:ids)`,
      { replacements: { ids: [vD1Cash.body.id, vD1Yape.body.id] } }
    );
    await sequelize.query(
      `UPDATE ventas SET "createdAt" = '2026-11-11 00:30:00-05' WHERE id = :id`,
      { replacements: { id: vD2Yape.body.id } }
    );
    await sequelize.query(
      `UPDATE ventas SET "createdAt" = '2026-11-11 00:40:00-05' WHERE id IN (:ids)`,
      { replacements: { ids: [vRefEf.body.id, vRefExt.body.id] } }
    );

    // 1. Resumen por día calendario estricto Lima: D1 = 80, D2 = 50
    const resD1 = await request(app)
      .get(`/api/reportes/ventas/resumen?fecha_inicio=${D1}&fecha_hasta=${D1}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(resD1.status).toBe(200);
    expect(resD1.body.monto_total).toBe(80);
    expect(resD1.body.total_ventas).toBe(2);
    expect(resD1.body.efectivo_total).toBe(30);
    expect(resD1.body.yape_conciliado).toBe(50);
    expect(resD1.body.yape_pendiente).toBe(0);

    const resD2 = await request(app)
      .get(`/api/reportes/ventas/resumen?fecha_inicio=${D2}&fecha_hasta=${D2}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(resD2.status).toBe(200);
    expect(resD2.body.monto_total).toBe(50);
    expect(resD2.body.total_ventas).toBe(1);
    expect(resD2.body.yape_conciliado).toBe(0);
    expect(resD2.body.yape_pendiente).toBe(50);
    expect(resD2.body.devuelto_efectivo).toBe(25);
    expect(resD2.body.devuelto_yape_extorno).toBe(25);

    // 2. Por método de pago (rango D1..D2) y alias /ventas/metodos-pago
    const metRes = await request(app)
      .get(`/api/reportes/ventas/por-metodo-pago?fecha_inicio=${D1}&fecha_hasta=${D2}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(metRes.status).toBe(200);
    const rowEf = metRes.body.find((r) => r.metodo_pago === 'Efectivo');
    const rowYape = metRes.body.find((r) => r.metodo_pago === 'Yape');
    expect(rowEf.monto_total).toBe(30);
    expect(rowYape.monto_total).toBe(100);
    expect(rowYape.yape_conciliado).toBe(50);
    expect(rowYape.yape_pendiente).toBe(50);
    expect(rowYape.devuelto_efectivo).toBe(25);
    expect(rowYape.devuelto_yape_extorno).toBe(25);

    const aliasRes = await request(app)
      .get(`/api/reportes/ventas/metodos-pago?fecha_inicio=${D1}&fecha_hasta=${D2}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(aliasRes.status).toBe(200);
    expect(aliasRes.body).toEqual(metRes.body);

    // 3. Conciliación por turno: total 130, cruza_medianoche=true, desglose [80, 50]
    const concRes = await request(app)
      .get(`/api/reportes/conciliacion-turnos?fecha_inicio=${D1}&fecha_hasta=${D2}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(concRes.status).toBe(200);
    expect(concRes.body).toHaveLength(1);
    const turno = concRes.body[0];
    expect(turno.turno_id).toBe(turnoId);
    expect(turno.total_ventas_turno).toBe(130);
    expect(turno.cantidad_ventas_turno).toBe(3);
    expect(turno.cruza_medianoche).toBe(true);
    expect(turno.desglose_por_dia).toEqual([
      { fecha_lima: D1, cantidad_ventas: 2, total: 80 },
      { fecha_lima: D2, cantidad_ventas: 1, total: 50 },
    ]);
    expect(turno.efectivo_ventas).toBe(30);
    expect(turno.yape_conciliado).toBe(50);
    expect(turno.yape_pendiente).toBe(50);
    expect(turno.devuelto_efectivo).toBe(25);
    expect(turno.devuelto_yape_extorno).toBe(25);
    // 100 apertura + 30 cash - 25 devolución efectivo = 105
    expect(turno.esperado_efectivo).toBe(105);
    // 50 + 50 + 25 (abono Yape aún en cuenta tras devolver en efectivo) + 25 - 25 (extorno) = 125
    expect(turno.esperado_yape).toBe(125);

    // Consultando solo D2 también trae el turno que cruzó medianoche con su total completo (130)
    const concSoloD2 = await request(app)
      .get(`/api/reportes/conciliacion-turnos?fecha_inicio=${D2}&fecha_hasta=${D2}`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(concSoloD2.status).toBe(200);
    expect(concSoloD2.body).toHaveLength(1);
    expect(concSoloD2.body[0].total_ventas_turno).toBe(130);
    expect(concSoloD2.body[0].cruza_medianoche).toBe(true);
  });
});
