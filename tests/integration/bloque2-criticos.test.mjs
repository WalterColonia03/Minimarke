/**
 * tests/integration/bloque2-criticos.test.mjs
 *
 * Verificación empírica en PostgreSQL real + Express (server/app.js) de todas
 * las decisiones aprobadas del Bloque 2:
 *  - T1 (DEC-INV-01, DEC-PRO-20, DEC-DAS-02): vence-hoy rechazado al ingreso (400),
 *    mañana aceptado (201); lote vencido hoy => stock 10 / stock_vigente 0 / stock_vencido 10
 *    en /productos, /reportes/inventario/stock-critico y /reportes/inventario/resumen,
 *    POS bloquea venta (400), Almacenero da baja Vencido(10) -> stock físico 0;
 *    bajas Dañado (con entrada_id) y Error de registro -> 201.
 *  - T2 (DEC-INV-20, DEC-SOL-20, DEC-INV-22): primera carga única histórica Almacenero
 *    con codigo_lote editable, 403 en segunda carga directa aun con stock=0 (tiene_entradas:true),
 *    solicitud aprobada de 10: sobreentrega 11 -> 400, inválidos -> 400, doble clic concurrente
 *    completar(6)+completar(6) con costo_unitario null y lote editable -> 1×200 + 1×400, +6 exactos,
 *    padre Completada y exactamente 1 hija Pendiente de 4 con solicitud_origen_id = padre.id.
 *  - T3 (DEC-INV-21, DEC-REP-01): demo exacto 2 uds × S/ 10 (1 @ S/ 6 + 1 @ NULL) ->
 *    total_vendido 2, ingreso_total 20, unidades_con_costo 1, ingreso_con_costo 10,
 *    costo_total 6, margen 4, margen_pct 40, unidades_sin_costo 1, ingreso_sin_costo 10;
 *    PATCH /api/inventario/entradas/:id/costo -> 200 Admin/Gerente, 403 Vendedor/Almacenero.
 *  - T4 (DEC-PRV-20): RUC 10 y 20 Módulo 11 válidos aceptados en ACTIVO+HABIDO (201, verificado),
 *    prefijo 15 y dígito malo rechazados (400); baja/no_habido/no_encontrado bloqueados 400 aun
 *    con alta_manual=true; no_disponible -> 503 SUNAT_NO_DISPONIBLE sin alta_manual, 400 sin motivo,
 *    201 con alta_manual=true + motivo -> pendiente_verificacion + autorizado_manual_por visible.
 *  - T5 (DEC-CAT-20): ajustes rechaza "", "   ", null, false, true, 6.5, "abc" con 400 sin tocar
 *    stock, acepta 0 y "0" (201 -> stock=0); editar producto con codigo_barras:null junto a otro
 *    null -> 200; precio<=0 / nombre vacío -> 400; duplicado categoría/proveedor (incl. carrera)
 *    sin 500; comodines %/_ escapados en búsquedas.
 */

import { createRequire } from 'node:module';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import {
  createTestApp,
  getModels,
  prepareCleanDatabase,
  loginAs,
  request,
} from './helpers.mjs';

const require = createRequire(import.meta.url);
const { hoyPeru } = require('../../server/utils/fechas.js');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');

const app = createTestApp();
const {
  sequelize,
  Producto,
  EntradaMercaderia,
  SolicitudReposicion,
  AjusteInventario,
  Proveedor,
} = getModels();

const addDaysIso = (baseIso, days) => {
  const dt = new Date(`${baseIso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;

const createCatAndProd = async (token, opts = {}) => {
  const {
    categoriaNombre = `CatB2-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    nombre = 'Producto B2',
    marca = 'Marca B2',
    precio = 10.0,
    manejaVencimiento = true,
    stockMinimo = 5,
    codigoBarras = null,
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
      codigo_barras: codigoBarras,
    });
  expect(prodRes.status).toBe(201);
  return { categoria: catRes.body, producto: prodRes.body };
};

describe('[BLOQUE-2] Verificación de integración en PostgreSQL real', () => {
  beforeEach(async () => {
    await prepareCleanDatabase();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── T1: DEC-INV-01, DEC-PRO-20, DEC-DAS-02 ────────────────────────────────
  it('[T1][DEC-INV-01][DEC-PRO-20][DEC-DAS-02] Vence hoy rechazado al ingreso, 10 uds vencidas = 0 vendibles en Productos/POS/Reportes/Dashboard, bajas Vencido/Dañado/Error de registro', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const alm = await loginAs(app, 'CTA-ALM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ger = await loginAs(app, 'CTA-GER');

    const hoy = hoyPeru();
    const manana = addDaysIso(hoy, 1);
    const en30Dias = addDaysIso(hoy, 30);

    const { producto: lacteo } = await createCatAndProd(adm.token, {
      categoriaNombre: 'Lácteos T1',
      nombre: 'Leche Vencida T1',
      precio: 4.5,
      manejaVencimiento: true,
      stockMinimo: 5,
    });

    // 1. Ingreso con fecha_vencimiento === hoyPeru() -> 400
    const ingHoy = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: lacteo.id, cantidad: 10, fecha_vencimiento: hoy });
    expect(ingHoy.status).toBe(400);

    // 2. Ingreso con fecha_vencimiento === mañana -> 201
    const ingManana = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: lacteo.id, cantidad: 10, fecha_vencimiento: manana, costo_unitario: 3.0 });
    expect(ingManana.status).toBe(201);

    // Simular paso del tiempo: lote vence hoy (hoyPeru())
    await EntradaMercaderia.update({ fecha_vencimiento: hoy }, { where: { id: ingManana.body.id } });

    // 3. Verificar stock: 10, stock_vigente: 0, stock_vencido: 10 en /productos, /stock-critico y /resumen
    const prodsRes = await request(app)
      .get('/api/productos')
      .set('Authorization', `Bearer ${alm.token}`);
    expect(prodsRes.status).toBe(200);
    const lacteoList = prodsRes.body.find((p) => p.id === lacteo.id);
    expect(lacteoList).toMatchObject({
      stock: 10,
      stock_vigente: 0,
      stock_vencido: 10,
      tiene_entradas: true,
    });

    const criticoRes = await request(app)
      .get('/api/reportes/inventario/stock-critico?umbral=0')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(criticoRes.status).toBe(200);
    const lacteoCrit = criticoRes.body.find((p) => p.id === lacteo.id);
    expect(lacteoCrit).toMatchObject({
      stock: 10,
      stock_vigente: 0,
      stock_vencido: 10,
    });

    const resumenInv = await request(app)
      .get('/api/reportes/inventario/resumen')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(resumenInv.status).toBe(200);
    expect(resumenInv.body.productos_sin_stock).toBe(1);
    expect(resumenInv.body.sin_stock).toBe(1);
    expect(resumenInv.body.unidades_vencidas).toBe(10);
    expect(resumenInv.body.productos_con_vencidos).toBe(1);

    // 4. POS bloquea venta de lote vencido hoy (400) conservando stock físico 10
    await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });
    const ventaBlock = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: lacteo.id, cantidad: 1 }],
      });
    expect(ventaBlock.status).toBe(400);
    expect((await Producto.findByPk(lacteo.id)).stock).toBe(10);

    // 5. Almacenero registra baja Vencido (10) -> 201 y stock físico baja a 0
    const bajaVenc = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({
        producto_id: lacteo.id,
        cantidad: 10,
        motivo: 'Vencido',
        entrada_id: ingManana.body.id,
        observacion: 'Baja por vencimiento hoyPeru',
      });
    expect(bajaVenc.status).toBe(201);
    expect((await EntradaMercaderia.findByPk(ingManana.body.id)).cantidad_restante).toBe(0);
    expect((await Producto.findByPk(lacteo.id)).stock).toBe(0);

    // 6. Bajas Dañado (con entrada_id vigente) y Error de registro -> 201
    const loteVigente = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: lacteo.id, cantidad: 5, fecha_vencimiento: en30Dias, costo_unitario: 3.1 });
    expect(loteVigente.status).toBe(201);

    const bajaDanado = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({
        producto_id: lacteo.id,
        cantidad: 2,
        motivo: 'Dañado',
        entrada_id: loteVigente.body.id,
        observacion: 'Envase roto en anaquel',
      });
    expect(bajaDanado.status).toBe(201);

    const bajaError = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({
        producto_id: lacteo.id,
        cantidad: 1,
        motivo: 'Error de registro',
        observacion: 'Corrección de carga inicial',
      });
    expect(bajaError.status).toBe(201);
    expect((await Producto.findByPk(lacteo.id)).stock).toBe(2);
  });

  // ─── T2: DEC-INV-20, DEC-SOL-20, DEC-INV-22 ────────────────────────────────
  it('[T2][DEC-INV-20][DEC-SOL-20][DEC-INV-22] Primera carga única histórica (403 aun stock=0), lote editable y doble clic concurrente completar(6) sobre 10 -> +6 y 1 hija de 4', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const alm = await loginAs(app, 'CTA-ALM');
    const ger = await loginAs(app, 'CTA-GER');

    const manana = addDaysIso(hoyPeru(), 15);
    const { producto } = await createCatAndProd(adm.token, {
      categoriaNombre: 'Abarrotes T2',
      nombre: 'Atún Parcial T2',
      precio: 6.5,
      manejaVencimiento: true,
      stockMinimo: 3,
    });

    // Primera carga del Almacenero con código de lote editable -> 201
    const firstLoad = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({
        producto_id: producto.id,
        cantidad: 2,
        fecha_vencimiento: manana,
        codigo_lote: 'FAB-2026-XYZ',
      });
    expect(firstLoad.status).toBe(201);
    expect(firstLoad.body.codigo_lote).toBe('FAB-2026-XYZ');

    // Vaciar stock a 0 vía baja -> segunda carga directa del Almacenero SIGUE siendo 403!
    const bajaTodo = await request(app)
      .post('/api/inventario/bajas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: producto.id, cantidad: 2, motivo: 'Consumo interno' });
    expect(bajaTodo.status).toBe(201);
    expect((await Producto.findByPk(producto.id)).stock).toBe(0);

    const prodAfterZero = await request(app)
      .get('/api/productos')
      .set('Authorization', `Bearer ${alm.token}`);
    expect(prodAfterZero.body.find((p) => p.id === producto.id).tiene_entradas).toBe(true);

    const secondLoadBlocked = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: producto.id, cantidad: 5, fecha_vencimiento: manana });
    expect(secondLoadBlocked.status).toBe(403);

    // Solicitud de reposición de 10 unidades -> aprobada por Gerente
    const solCreate = await request(app)
      .post('/api/inventario/solicitudes')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: producto.id, cantidad: 10 });
    expect(solCreate.status).toBe(201);
    const solId = solCreate.body.id;

    const solApprove = await request(app)
      .patch(`/api/inventario/solicitudes/${solId}/aprobar`)
      .set('Authorization', `Bearer ${ger.token}`)
      .send({});
    expect(solApprove.status).toBe(200);

    // Sobreentrega (11 > 10) e inválidos (0, "", 6.5, "abc") -> 400
    for (const badQty of [11, 0, '', 6.5, 'abc']) {
      const badRes = await request(app)
        .patch(`/api/inventario/solicitudes/${solId}/completar`)
        .set('Authorization', `Bearer ${alm.token}`)
        .send({ cantidad_recibida: badQty, fecha_vencimiento: manana });
      expect(badRes.status, `bad cantidad_recibida=${JSON.stringify(badQty)}`).toBe(400);
    }

    // Doble clic concurrente completar(6) + completar(6) con costo_unitario: null y lote editable
    const [r1, r2] = await Promise.all([
      request(app)
        .patch(`/api/inventario/solicitudes/${solId}/completar`)
        .set('Authorization', `Bearer ${alm.token}`)
        .send({
          cantidad_recibida: 6,
          fecha_vencimiento: manana,
          costo_unitario: null,
          codigo_lote: 'ENV-2026-06',
        }),
      request(app)
        .patch(`/api/inventario/solicitudes/${solId}/completar`)
        .set('Authorization', `Bearer ${alm.token}`)
        .send({
          cantidad_recibida: 6,
          fecha_vencimiento: manana,
          costo_unitario: null,
          codigo_lote: 'ENV-2026-06',
        }),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 400]);

    const winner = r1.status === 200 ? r1.body : r2.body;
    expect(winner.estado).toBe('Completada');
    expect(winner.entrada.codigo_lote).toBe('ENV-2026-06');
    expect(winner.entrada.costo_unitario).toBeNull();
    expect(winner.solicitud_hija).toMatchObject({
      estado: 'Pendiente',
      cantidad: 4,
      solicitud_origen_id: solId,
    });

    // BD exacta: stock === 6, padre Completada, exactamente 1 hija Pendiente de 4
    expect((await Producto.findByPk(producto.id)).stock).toBe(6);
    const parentDb = await SolicitudReposicion.findByPk(solId);
    expect(parentDb.estado).toBe('Completada');
    const childrenDb = await SolicitudReposicion.findAll({ where: { solicitud_origen_id: solId } });
    expect(childrenDb).toHaveLength(1);
    expect(childrenDb[0].estado).toBe('Pendiente');
    expect(childrenDb[0].cantidad).toBe(4);
  });

  // ─── T3: DEC-INV-21, DEC-REP-01 (Demo exacto 2×10: 1@6 + 1@NULL) ──────────
  it('[T3][DEC-INV-21][DEC-REP-01] Demo exacto 2×S/10 (1@S/6 + 1@NULL) -> margen 4 sobre 10 (40%), excluido 1 ud / S/10; PATCH costo RBAC', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const alm = await loginAs(app, 'CTA-ALM');
    const ven1 = await loginAs(app, 'CTA-VEN1');
    const ger = await loginAs(app, 'CTA-GER');

    const { producto } = await createCatAndProd(adm.token, {
      categoriaNombre: 'MargenMixto T3',
      nombre: 'Café Parcial T3',
      precio: 10.0,
      manejaVencimiento: true,
    });

    const lotA = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        producto_id: producto.id,
        cantidad: 1,
        costo_unitario: 6.0,
        fecha_vencimiento: addDaysIso(hoyPeru(), 20),
        codigo_lote: 'MIX-A',
      });
    expect(lotA.status).toBe(201);

    const lotB = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        producto_id: producto.id,
        cantidad: 1,
        costo_unitario: '',
        fecha_vencimiento: addDaysIso(hoyPeru(), 40),
        codigo_lote: 'MIX-B',
      });
    expect(lotB.status).toBe(201);
    expect(lotB.body.costo_unitario).toBeNull();

    await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 500 });

    const ventaRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 20,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 2 }],
      });
    expect(ventaRes.status).toBe(201);
    expect(ventaRes.body.monto_total).toBe('20.00');

    // Reporte de margen como Gerente: exactitud matemática al centavo
    const margenRes = await request(app)
      .get('/api/reportes/margen/productos')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(margenRes.status).toBe(200);
    expect(margenRes.body).toHaveLength(1);
    expect(margenRes.body[0]).toMatchObject({
      producto_id: producto.id,
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 1,
      ingreso_con_costo: 10,
      costo_total: 6,
      margen: 4,
      margen_pct: 40,
      unidades_sin_costo: 1,
      ingreso_sin_costo: 10,
    });

    // PATCH /api/inventario/entradas/:id/costo: 403 para Vendedor/Almacenero, 200 para Admin/Gerente
    const venPatch = await request(app)
      .patch(`/api/inventario/entradas/${lotB.body.id}/costo`)
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ costo_unitario: 7.0 });
    expect(venPatch.status).toBe(403);

    const almPatch = await request(app)
      .patch(`/api/inventario/entradas/${lotB.body.id}/costo`)
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ costo_unitario: 7.0 });
    expect(almPatch.status).toBe(403);

    const gerPatch = await request(app)
      .patch(`/api/inventario/entradas/${lotB.body.id}/costo`)
      .set('Authorization', `Bearer ${ger.token}`)
      .send({ costo_unitario: 7.0 });
    expect(gerPatch.status).toBe(200);
    expect(Number(gerPatch.body.costo_unitario)).toBe(7);

    const admPatch = await request(app)
      .patch(`/api/inventario/entradas/${lotB.body.id}/costo`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ costo_unitario: 8.0 });
    expect(admPatch.status).toBe(200);
    expect(Number(admPatch.body.costo_unitario)).toBe(8);

    // Tras completar costo del Lote B (S/ 8), ahora 2 uds con costo (6+8=14), margen 6/20 = 30%, 0 sin costo
    const margenAfter = await request(app)
      .get('/api/reportes/margen/productos')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(margenAfter.body[0]).toMatchObject({
      total_vendido: 2,
      ingreso_total: 20,
      unidades_con_costo: 2,
      ingreso_con_costo: 20,
      costo_total: 14,
      margen: 6,
      margen_pct: 30,
      unidades_sin_costo: 0,
      ingreso_sin_costo: 0,
    });
  });

  // ─── T4: DEC-PRV-20 (RUC 10/20 Módulo 11 + SUNAT + fallback auditado) ──────
  it('[T4][DEC-PRV-20] RUC 10/20 Módulo 11, bloqueo desfavorable/no_encontrado aun con alta_manual, y fallback auditado solo ante caída SUNAT', async () => {
    const adm = await loginAs(app, 'CTA-ADM');

    const ruc10 = buildValidRuc('1045678901');
    const ruc20 = buildValidRuc('2045678901');
    const ruc20Outage = buildValidRuc('2098765432');
    const ruc15 = buildValidRuc('1545678901');
    const badCheckDigit = `${ruc20.slice(0, 10)}${(Number(ruc20[10]) + 1) % 10}`;

    // Prefijo 15 y dígito verificador incorrecto -> 400
    const badPrefixRes = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({ nombre: 'Prov Prefijo 15', ruc: ruc15 });
    expect(badPrefixRes.status).toBe(400);

    const badCheckRes = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({ nombre: 'Prov Mal Digito', ruc: badCheckDigit });
    expect(badCheckRes.status).toBe(400);

    // RUC 10 y RUC 20 válidos + ACTIVO/HABIDO -> 201 verificado
    const ok10 = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({ nombre: 'Bodega Natural RUC 10', ruc: ruc10 });
    expect(ok10.status).toBe(201);
    expect(ok10.body).toMatchObject({
      ruc: ruc10,
      alta_manual: false,
      verificacion_sunat_estado: 'verificado',
    });

    const ok20 = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'activo_habido')
      .send({ nombre: 'Distribuidora SAC RUC 20', ruc: ruc20 });
    expect(ok20.status).toBe(201);
    expect(ok20.body).toMatchObject({
      ruc: ruc20,
      alta_manual: false,
      verificacion_sunat_estado: 'verificado',
    });

    // Desfavorable (baja / no_habido) y no_encontrado -> BLOQUEADO 400 AUN CON alta_manual: true!
    for (const mode of ['baja', 'no_habido', 'no_encontrado']) {
      const blocked = await request(app)
        .post('/api/proveedores')
        .set('Authorization', `Bearer ${adm.token}`)
        .set('x-test-sunat-mode', mode)
        .send({
          nombre: `Prov Bloqueado ${mode}`,
          ruc: ruc20Outage,
          alta_manual: true,
          motivo_alta_manual: 'Intento de bypass que debe bloquearse',
        });
      expect(blocked.status, `mode=${mode} must block even with alta_manual`).toBe(400);
    }

    // Caída SUNAT (no_disponible): sin alta_manual -> 503 SUNAT_NO_DISPONIBLE
    const outage503 = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'no_disponible')
      .send({ nombre: 'Prov Caida Sin Manual', ruc: ruc20Outage });
    expect(outage503.status).toBe(503);
    expect(outage503.body.codigo).toBe('SUNAT_NO_DISPONIBLE');

    // Caída SUNAT con alta_manual: true pero sin motivo -> 400
    const outageNoMotivo = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'no_disponible')
      .send({ nombre: 'Prov Caida Sin Motivo', ruc: ruc20Outage, alta_manual: true, motivo_alta_manual: '   ' });
    expect(outageNoMotivo.status).toBe(400);

    // Caída SUNAT con alta_manual: true + motivo válido -> 201 pendiente_verificacion + auditoría
    const outageOk = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('x-test-sunat-mode', 'no_disponible')
      .send({
        nombre: 'Distribuidora Contingencia SAC',
        ruc: ruc20Outage,
        alta_manual: true,
        motivo_alta_manual: 'Caída temporal de API SUNAT al recibir camión',
      });
    expect(outageOk.status).toBe(201);
    expect(outageOk.body).toMatchObject({
      ruc: ruc20Outage,
      alta_manual: true,
      verificacion_sunat_estado: 'pendiente_verificacion',
      motivo_alta_manual: 'Caída temporal de API SUNAT al recibir camión',
      autorizado_manual_por: adm.usuario.id,
      autorizadorManual: { id: adm.usuario.id, nombre: adm.usuario.nombre },
    });

    // Visible en GET /api/proveedores con autorizadorManual.nombre
    const listProv = await request(app)
      .get('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(listProv.status).toBe(200);
    const provFound = listProv.body.find((p) => p.ruc === ruc20Outage);
    expect(provFound.verificacion_sunat_estado).toBe('pendiente_verificacion');
    expect(provFound.autorizadorManual.nombre).toBe(adm.usuario.nombre);
    expect((await Proveedor.findByPk(outageOk.body.id)).autorizado_manual_en).toBeTruthy();
  });

  // ─── T5: DEC-CAT-20 (Ajustes estrictos, null barcode, validaciones, LIKE) ──
  it('[T5][DEC-CAT-20] Ajustes rechaza ""/null/bool/float/abc (400) y acepta 0/"0" (201), null barcode edit 200, validaciones producto, duplicados y escape %/_', async () => {
    const adm = await loginAs(app, 'CTA-ADM');

    const { categoria, producto: prodA } = await createCatAndProd(adm.token, {
      categoriaNombre: 'Cat_Especial%100',
      nombre: 'Prod NullCode A',
      precio: 5.0,
      manejaVencimiento: false,
      codigoBarras: null,
    });
    const prodBRes = await request(app)
      .post('/api/productos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        nombre: 'Prod NullCode B',
        marca: 'Marca B2',
        precio: 6.0,
        categoria_id: categoria.id,
        maneja_vencimiento: false,
        codigo_barras: null,
      });
    expect(prodBRes.status).toBe(201);

    await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: prodA.id, cantidad: 5 });

    // Ajustes inválidos -> 400 sin tocar stock ni crear AjusteInventario
    for (const badVal of ['', '   ', null, false, true, 6.5, 'abc']) {
      const r = await request(app)
        .post('/api/inventario/ajustes')
        .set('Authorization', `Bearer ${adm.token}`)
        .send({ producto_id: prodA.id, cantidad_contada: badVal });
      expect(r.status, `ajuste badVal=${JSON.stringify(badVal)}`).toBe(400);
    }
    expect((await Producto.findByPk(prodA.id)).stock).toBe(5);
    expect(await AjusteInventario.count()).toBe(0);

    // Ajuste explícito 0 -> 201 (stock = 0)
    const ajZeroNum = await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: prodA.id, cantidad_contada: 0, observaciones: 'Conteo físico cero numérico' });
    expect(ajZeroNum.status).toBe(201);
    expect((await Producto.findByPk(prodA.id)).stock).toBe(0);

    // Recargar 3 y probar ajuste explícito "0" (string) -> 201 (stock = 0)
    await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: prodA.id, cantidad: 3 });
    const ajZeroStr = await request(app)
      .post('/api/inventario/ajustes')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ producto_id: prodA.id, stock_nuevo: '0', observaciones: 'Conteo físico cero string' });
    expect(ajZeroStr.status).toBe(201);
    expect((await Producto.findByPk(prodA.id)).stock).toBe(0);

    // Editar prodA manteniendo codigo_barras: null mientras prodB también tiene null -> 200 (H-PRO-01)
    const editNullBarcode = await request(app)
      .put(`/api/productos/${prodA.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ nombre: 'Prod NullCode A Editado', codigo_barras: null, precio: 5.5 });
    expect(editNullBarcode.status).toBe(200);

    // PUT /productos/:id con precio<=0 o nombre en blanco -> 400
    const badPrice = await request(app)
      .put(`/api/productos/${prodA.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ precio: 0 });
    expect(badPrice.status).toBe(400);

    const negPrice = await request(app)
      .put(`/api/productos/${prodA.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ precio: -2 });
    expect(negPrice.status).toBe(400);

    const blankName = await request(app)
      .put(`/api/productos/${prodA.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ nombre: '   ' });
    expect(blankName.status).toBe(400);

    // Categoría duplicada concurrente -> cero 500 (uno 201 y otro 400/409)
    const [c1, c2] = await Promise.all([
      request(app).post('/api/categorias').set('Authorization', `Bearer ${adm.token}`).send({ nombre: 'CatDuplicadaRace' }),
      request(app).post('/api/categorias').set('Authorization', `Bearer ${adm.token}`).send({ nombre: 'CatDuplicadaRace' }),
    ]);
    const catStatuses = [c1.status, c2.status].sort((a, b) => a - b);
    expect(catStatuses[0]).toBe(201);
    expect([400, 409]).toContain(catStatuses[1]);

    // Proveedor duplicado concurrente -> cero 500 (uno 201 y otro 400/409)
    const rucDup = buildValidRuc('2055566677');
    const [p1, p2] = await Promise.all([
      request(app)
        .post('/api/proveedores')
        .set('Authorization', `Bearer ${adm.token}`)
        .set('x-test-sunat-mode', 'activo_habido')
        .send({ nombre: 'Prov Race 1', ruc: rucDup }),
      request(app)
        .post('/api/proveedores')
        .set('Authorization', `Bearer ${adm.token}`)
        .set('x-test-sunat-mode', 'activo_habido')
        .send({ nombre: 'Prov Race 2', ruc: rucDup }),
    ]);
    const provStatuses = [p1.status, p2.status].sort((a, b) => a - b);
    expect(provStatuses[0]).toBe(201);
    expect([400, 409]).toContain(provStatuses[1]);

    // Escape de comodines % y _ en búsquedas (solo debe coincidir con texto literal, no comodín)
    const searchPct = await request(app)
      .get('/api/categorias?buscar=%25')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(searchPct.status).toBe(200);
    expect(searchPct.body.map((c) => c.nombre)).toEqual(['Cat_Especial%100']);

    const searchUnder = await request(app)
      .get('/api/categorias?buscar=_')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(searchUnder.status).toBe(200);
    expect(searchUnder.body.map((c) => c.nombre)).toEqual(['Cat_Especial%100']);

    const searchProdPct = await request(app)
      .get('/api/productos?buscar=%25')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(searchProdPct.status).toBe(200);
    expect(searchProdPct.body).toHaveLength(0);
  });
});
