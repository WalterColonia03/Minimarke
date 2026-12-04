/**
 * tests/integration/bloque4-auditoria-hostil.test.mjs
 *
 * Verificación empírica en PostgreSQL 18 real + Express (server/app.js) del Bloque 4:
 *  - T1 (DEC-LOG-01 · Opción D · Art. 46.3 Ley N.° 29733): RBAC exclusivo SuperAdmin
 *    en GET /api/logs-acceso y POST /api/logs-acceso/depurar-retencion (403 a los otros
 *    4 roles); login fallido en cuenta desconocida con usuario_id=null sin correo crudo;
 *    operaciones de datos personales (consulta/modificación/exportación) en categoría
 *    datos_personales_art46_3 con IP y solo IDs internos; los 6 eventos operativos en
 *    operativo_comercial con ip=null; barrido total de la tabla logs_acceso confirmando
 *    cero DNIs, RUCs, emails, contraseñas, códigos, JWTs ni cuerpos JSON crudos.
 *  - T2 (DEC-LOG-01 · Retención controlada por reloj): con ahora_simulado = 2028-06-15T12:00:00Z,
 *    Art. 46.3 (2 años - 1 día) CONSERVADO y consultable vs (2 años + 1 día) DEPURADO;
 *    operativo_comercial (179 días) CONSERVADO vs (181 días) DEPURADO; dry_run=true
 *    cuenta sin borrar.
 *  - T3 (Criterio 3 · Dinero declarado vs confirmado): 1 venta Yape S/ 25 pendiente ->
 *    monto_total=25, yape_conciliado=0, yape_pendiente=25; tras PATCH /verificar-yape ->
 *    monto_total=25, yape_conciliado=25, yape_pendiente=0 (exactamente 1 venta).
 *  - T4 (Ataque QA Hostil Bloque 4 — CERO HTTP 500): JSON malformado, body []/primitivo,
 *    prototype pollution, :id hostiles en todas las rutas de entidad, ?dias=999999999999,
 *    HPP arrays (?pagina=1&pagina=2, ?nombre=a&nombre=b), transición fuera de orden
 *    completar sobre solicitud Pendiente, carreras concurrentes cerrar×2 y anular×2, y SQLi.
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
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');
const { setSunatMockResolverForTest } = require('../../server/services/consulta.service.js');
const { calcularRetenerHasta } = require('../../server/services/auditoria.service.js');

const app = createTestApp();
const {
  sequelize,
  LogAcceso,
  Producto,
  SolicitudReposicion,
  Usuario,
} = getModels();

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;

const createProductWithStock = async (token, opts = {}) => {
  const {
    categoriaNombre = `CatB4-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    nombre = 'Producto B4',
    marca = 'Marca B4',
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
        costo_unitario: Number((precio * 0.6).toFixed(2)),
      });
    expect(entRes.status).toBe(201);
  }

  return { categoria: catRes.body, producto: prodRes.body };
};

describe('[BLOQUE-4] Auditoría DEC-LOG-01 (Opción D Art. 46.3), dinero confirmado y ataque QA hostil', () => {
  beforeEach(async () => {
    setSunatMockResolverForTest(null);
    await prepareCleanDatabase();
  });

  afterEach(() => {
    setSunatMockResolverForTest(null);
  });

  afterAll(async () => {
    await sequelize.close();
  });

  // ─── T1: DEC-LOG-01 Eventos, privacidad estricta, IP justificada y SuperAdmin-only ─
  it('[T1][DEC-LOG-01] SuperAdmin exclusivo, login desconocido sin PII, Art. 46.3 con IP, 6 eventos operativos con ip=null y cero PII/secretos en toda la tabla', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const alm = await loginAs(app, 'CTA-ALM');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    // 1. RBAC exclusivo SuperAdmin en GET /api/logs-acceso y POST /api/logs-acceso/depurar-retencion
    for (const actor of [adm, ger, alm, ven1]) {
      const denyList = await request(app)
        .get('/api/logs-acceso')
        .set('Authorization', `Bearer ${actor.token}`);
      expect(denyList.status, `GET /logs-acceso denied for ${actor.usuario.rol}`).toBe(403);

      const denyPurge = await request(app)
        .post('/api/logs-acceso/depurar-retencion')
        .set('Authorization', `Bearer ${actor.token}`)
        .send({ dry_run: true });
      expect(denyPurge.status, `POST /depurar-retencion denied for ${actor.usuario.rol}`).toBe(403);
    }

    const okListSa = await request(app)
      .get('/api/logs-acceso')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(okListSa.status).toBe(200);
    // Minimización PII del personal: row.usuario jamás expone email
    for (const row of okListSa.body.data) {
      if (row.usuario) {
        expect('email' in row.usuario).toBe(false);
      }
    }

    // 2. Login fallido sobre cuenta inexistente -> usuario_id=null, resultado=fallo, ip!=null, sin email/password
    const unknownEmail = 'desconocido.secreto@dominio-falso.pe';
    const secretPass = 'ClaveHostilNoLoguear99!';
    const failUnknown = await request(app)
      .post('/api/auth/login')
      .send({ email: unknownEmail, password: secretPass });
    expect(failUnknown.status).toBe(401);

    const logFailUnknown = await LogAcceso.findOne({
      where: { accion: 'login_fallido', usuario_id: null },
      order: [['id', 'DESC']],
      raw: true,
    });
    expect(logFailUnknown).toBeTruthy();
    expect(logFailUnknown.resultado).toBe('fallo');
    expect(logFailUnknown.categoria_retencion).toBe('datos_personales_art46_3');
    expect(logFailUnknown.ip).toBeTruthy();
    expect(logFailUnknown.nombre_usuario).toBe('Sin identificar');

    // 3. Operaciones de datos personales (consulta, modificación, exportación) -> Art. 46.3 con IP
    const { producto } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Audit T1',
      nombre: 'Combo Audit 25',
      precio: 25.0,
      cantidad: 20,
    });

    const openVen = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openVen.status).toBe(201);
    const turnoId = openVen.body.id;

    // Venta Yape con identificación Art. 8.3.10 crea Cliente -> datos_personales_modificacion
    const dniSensible = '47654321';
    const ventaYape = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '004101',
        tipo_comprobante: 'Boleta',
        identificacion_solicitada: true,
        cliente_tipo_doc: 'DNI',
        cliente_doc: dniSensible,
        cliente_apellidos: 'Salazar Vega',
        cliente_nombres: 'Marta Lucia',
        prueba_identidad: pruebaIdentidadSintetica(ven1.token, 'DNI', dniSensible, 'Marta Lucia', 'Salazar Vega'),
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(ventaYape.status).toBe(201);

    // Consulta clientes y usuarios -> datos_personales_consulta
    const getCli = await request(app)
      .get('/api/clientes')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(getCli.status).toBe(200);
    const cliRow = getCli.body.find((c) => c.dni === dniSensible);
    expect(cliRow).toBeTruthy();

    const getUsu = await request(app)
      .get('/api/usuarios')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(getUsu.status).toBe(200);

    // Modificación email de cliente -> datos_personales_modificacion (solo ID interno)
    const emailSensible = 'marta.privada@ejemplo.pe';
    const updCli = await request(app)
      .put(`/api/clientes/${cliRow.id}`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ email: emailSensible });
    expect(updCli.status).toBe(200);

    // Exportación CON datos personales -> datos_personales_exportacion (Art. 46.3 + IP)
    const expPii = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        formato: 'PDF',
        modulo: 'Clientes',
        registro_id: cliRow.id,
        incluye_datos_personales: true,
      });
    expect(expPii.status).toBe(201);
    expect(expPii.body.accion).toBe('datos_personales_exportacion');
    expect(expPii.body.categoria_retencion).toBe('datos_personales_art46_3');

    // 4. Los 6 eventos operativo_comercial (TODOS deben quedar con categoria='operativo_comercial' e ip=null)
    // (a) caja_egreso_manual
    const egr = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ turno_id: turnoId, tipo: 'Egreso', descripcion: 'Retiro auditado', monto: 10 });
    expect(egr.status).toBe(201);

    // (b) yape_conciliado
    const conc = await request(app)
      .patch(`/api/ventas/${ventaYape.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(conc.status).toBe(200);

    // (c) venta_anulada
    const anul = await request(app)
      .patch(`/api/ventas/${ventaYape.body.id}/anular`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        motivo: 'Anulación auditada T1',
        metodo_devolucion: 'Extorno_Yape',
        detalles: [{ id: ventaYape.body.detalles[0].id, reponer_stock: true }],
      });
    expect(anul.status).toBe(200);

    // (d) caja_cierre_forzado
    const cierreF = await request(app)
      .patch(`/api/caja/${turnoId}/cerrar-forzado`)
      .set('Authorization', `Bearer ${adm.token}`)
      .send({ monto_contado_efectivo: 90, monto_contado_yape: 0, motivo: 'Cierre forzado auditado T1' });
    expect(cierreF.status).toBe(200);

    // (e) proveedor_alta_manual (bajo caída SUNAT)
    const rucProvSensible = buildValidRuc('2060777888');
    setSunatMockResolverForTest(async () => ({
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'SUNAT caída simulada',
    }));
    const provManual = await request(app)
      .post('/api/proveedores')
      .set('Authorization', `Bearer ${adm.token}`)
      .send({
        ruc: rucProvSensible,
        nombre: 'Proveedor Manual Audit T1 SAC',
        alta_manual: true,
        motivo_alta_manual: 'Recepción urgente con SUNAT caída',
      });
    expect(provManual.status).toBe(201);

    // (f) reporte_exportado (incluye_datos_personales: false)
    const expRep = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'CSV',
        modulo: 'Reportes',
        filtro_desde: '2026-11-01',
        filtro_hasta: '2026-11-30',
        incluye_datos_personales: false,
      });
    expect(expRep.status).toBe(201);
    expect(expRep.body.accion).toBe('reporte_exportado');
    expect(expRep.body.categoria_retencion).toBe('operativo_comercial');

    // Verificar en PostgreSQL todas las filas creadas
    const allLogs = await LogAcceso.findAll({ raw: true });
    expect(allLogs.length).toBeGreaterThanOrEqual(12);

    // Eventos Art. 46.3 obligatorios con IP presente
    for (const acc of [
      'login_fallido',
      'datos_personales_consulta',
      'datos_personales_modificacion',
      'datos_personales_exportacion',
    ]) {
      const found = allLogs.find((r) => r.accion === acc);
      expect(found, `Missing Art. 46.3 event ${acc}`).toBeTruthy();
      expect(found.categoria_retencion).toBe('datos_personales_art46_3');
      expect(found.ip, `Expected IP on ${acc}`).toBeTruthy();
      expect(found.retener_hasta).toBeTruthy();
    }

    // Los 6 eventos operativos obligatorios con ip === null
    for (const acc of [
      'caja_cierre_forzado',
      'caja_egreso_manual',
      'venta_anulada',
      'yape_conciliado',
      'proveedor_alta_manual',
      'reporte_exportado',
    ]) {
      const found = allLogs.find((r) => r.accion === acc);
      expect(found, `Missing operativo event ${acc}`).toBeTruthy();
      expect(found.categoria_retencion).toBe('operativo_comercial');
      expect(found.ip, `Expected ip=null on operativo event ${acc}`).toBeNull();
      expect(found.retener_hasta).toBeTruthy();
    }

    // Barrido integral de privacidad: CERO PII, secretos, tokens o cuerpos JSON en TODA la tabla
    const prohibidos = [
      unknownEmail,
      secretPass,
      dniSensible,
      emailSensible,
      rucProvSensible,
      'eyJ',
      '{"',
      sa.token.slice(0, 20),
    ];
    for (const row of allLogs) {
      const serializado = [
        row.nombre_usuario,
        row.rol,
        row.accion,
        row.entidad,
        row.registro_id,
        row.detalle,
        row.detalle_tecnico,
        row.ip,
      ]
        .filter(Boolean)
        .join(' | ');
      for (const secreto of prohibidos) {
        expect(serializado, `PII/secret leak "${secreto}" in log #${row.id} (${row.accion})`).not.toContain(secreto);
      }
      // registro_id jamás puede contener un DNI de 8 dígitos ni RUC de 11 dígitos
      if (row.registro_id) {
        expect(row.registro_id).toMatch(/^\d{1,7}$/);
      }
    }
  });

  // ─── T2: Retención controlada por reloj (Art. 46.3 ≥ 2 años vs Operativo 180d) ─
  it('[T2][DEC-LOG-01] Depuración controlada por reloj: Art. 46.3 (2a-1d conservado / 2a+1d purgado), Operativo (179d conservado / 181d purgado) y dry_run', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const ahoraIso = '2028-06-15T12:00:00.000Z';
    const ahoraMs = Date.parse(ahoraIso);
    const DIA_MS = 24 * 60 * 60 * 1000;

    // 1. Art. 46.3 a 2 años - 1 día (2026-06-16 -> retener_hasta 2028-06-16 > 2028-06-15) => CONSERVAR
    const fArtConserv = new Date('2026-06-16T12:00:00.000Z');
    const logArtConserv = await LogAcceso.create({
      usuario_id: sa.usuario.id,
      nombre_usuario: sa.usuario.nombre,
      rol: 'SuperAdmin',
      tipo: 'Otro',
      accion: 'datos_personales_modificacion',
      ip: '127.0.0.1',
      entidad: 'Cliente',
      registro_id: '101',
      resultado: 'exito',
      categoria_retencion: 'datos_personales_art46_3',
      retener_hasta: calcularRetenerHasta('datos_personales_modificacion', fArtConserv),
      fecha_hora: fArtConserv,
      detalle: 'campo=email',
      detalle_tecnico: 'campo=email',
    });

    // 2. Art. 46.3 a 2 años + 1 día (2026-06-14 -> retener_hasta 2028-06-14 <= 2028-06-15) => DEPURAR
    const fArtPurge = new Date('2026-06-14T12:00:00.000Z');
    const logArtPurge = await LogAcceso.create({
      usuario_id: sa.usuario.id,
      nombre_usuario: sa.usuario.nombre,
      rol: 'SuperAdmin',
      tipo: 'Otro',
      accion: 'datos_personales_consulta',
      ip: '127.0.0.1',
      entidad: 'Cliente',
      registro_id: '102',
      resultado: 'exito',
      categoria_retencion: 'datos_personales_art46_3',
      retener_hasta: calcularRetenerHasta('datos_personales_consulta', fArtPurge),
      fecha_hora: fArtPurge,
      detalle: 'registros=2',
      detalle_tecnico: 'registros=2',
    });

    // 3. Operativo a 179 días => CONSERVAR
    const fOpConserv = new Date(ahoraMs - 179 * DIA_MS);
    const logOpConserv = await LogAcceso.create({
      usuario_id: sa.usuario.id,
      nombre_usuario: sa.usuario.nombre,
      rol: 'SuperAdmin',
      tipo: 'Otro',
      accion: 'venta_anulada',
      ip: null,
      entidad: 'Venta',
      registro_id: '201',
      resultado: 'exito',
      categoria_retencion: 'operativo_comercial',
      retener_hasta: calcularRetenerHasta('venta_anulada', fOpConserv),
      fecha_hora: fOpConserv,
      detalle: 'metodo_devolucion=Efectivo',
      detalle_tecnico: 'metodo_devolucion=Efectivo',
    });

    // 4. Operativo a 181 días => DEPURAR
    const fOpPurge = new Date(ahoraMs - 181 * DIA_MS);
    const logOpPurge = await LogAcceso.create({
      usuario_id: sa.usuario.id,
      nombre_usuario: sa.usuario.nombre,
      rol: 'SuperAdmin',
      tipo: 'Otro',
      accion: 'reporte_exportado',
      ip: null,
      entidad: 'Reporte',
      registro_id: null,
      resultado: 'exito',
      categoria_retencion: 'operativo_comercial',
      retener_hasta: calcularRetenerHasta('reporte_exportado', fOpPurge),
      fecha_hora: fOpPurge,
      detalle: 'formato=PDF modulo=Reportes',
      detalle_tecnico: 'formato=PDF modulo=Reportes',
    });

    const totalAntes = await LogAcceso.count();

    // (a) dry_run: true cuenta sin eliminar nada
    const dryRes = await request(app)
      .post('/api/logs-acceso/depurar-retencion')
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ dry_run: true, ahora_simulado: ahoraIso });
    expect(dryRes.status).toBe(200);
    expect(dryRes.body.dry_run).toBe(true);
    expect(dryRes.body.eliminados_art46_3).toBeGreaterThanOrEqual(1);
    expect(dryRes.body.eliminados_operativo).toBe(1);
    expect(await LogAcceso.count()).toBe(totalAntes);

    // (b) depuración real
    const purgeRes = await request(app)
      .post('/api/logs-acceso/depurar-retencion')
      .set('Authorization', `Bearer ${sa.token}`)
      .send({ dry_run: false, ahora_simulado: ahoraIso });
    expect(purgeRes.status).toBe(200);
    expect(purgeRes.body.dry_run).toBe(false);
    expect(purgeRes.body.eliminados_art46_3).toBeGreaterThanOrEqual(1);
    expect(purgeRes.body.eliminados_operativo).toBe(1);

    // Verificar exactamente qué se conservó y qué se eliminó en PostgreSQL
    expect(await LogAcceso.findByPk(logArtConserv.id)).not.toBeNull();
    expect(await LogAcceso.findByPk(logArtPurge.id)).toBeNull();
    expect(await LogAcceso.findByPk(logOpConserv.id)).not.toBeNull();
    expect(await LogAcceso.findByPk(logOpPurge.id)).toBeNull();

    // Verificar que el registro Art. 46.3 de 2a-1d es consultable de inmediato vía API
    const queryConserv = await request(app)
      .get('/api/logs-acceso?accion=datos_personales_modificacion&entidad=Cliente')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(queryConserv.status).toBe(200);
    expect(queryConserv.body.data.some((r) => r.id === logArtConserv.id)).toBe(true);
  });

  // ─── T3: Dinero declarado vs confirmado (S/ 25 Yape pendiente -> conciliado) ─
  it('[T3][Criterio-3] 1 venta Yape S/ 25 pendiente -> yape_conciliado=0, yape_pendiente=25; tras conciliar -> yape_conciliado=25, yape_pendiente=0 (1 venta)', async () => {
    const adm = await loginAs(app, 'CTA-ADM');
    const ger = await loginAs(app, 'CTA-GER');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    const { producto } = await createProductWithStock(adm.token, {
      categoriaNombre: 'YapeConfirm T3',
      nombre: 'Combo Confirmado 25',
      precio: 25.0,
      cantidad: 10,
    });

    const openRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openRes.status).toBe(201);

    const vRes = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '004025',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 1 }],
      });
    expect(vRes.status).toBe(201);

    // Antes de conciliar
    const resAntes = await request(app)
      .get('/api/reportes/ventas/resumen')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(resAntes.status).toBe(200);
    expect(resAntes.body.total_ventas).toBe(1);
    expect(resAntes.body.monto_total).toBe(25);
    expect(resAntes.body.efectivo_total).toBe(0);
    expect(resAntes.body.yape_conciliado).toBe(0);
    expect(resAntes.body.yape_pendiente).toBe(25);

    const concAntes = await request(app)
      .get('/api/reportes/conciliacion-turnos')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(concAntes.status).toBe(200);
    expect(concAntes.body[0].total_ventas_turno).toBe(25);
    expect(concAntes.body[0].yape_conciliado).toBe(0);
    expect(concAntes.body[0].yape_pendiente).toBe(25);

    // Conciliar venta Yape
    const verifyRes = await request(app)
      .patch(`/api/ventas/${vRes.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${ger.token}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.yape_verificado).toBe(true);

    // Después de conciliar (exactamente 1 venta)
    const resDespues = await request(app)
      .get('/api/reportes/ventas/resumen')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(resDespues.status).toBe(200);
    expect(resDespues.body.total_ventas).toBe(1);
    expect(resDespues.body.monto_total).toBe(25);
    expect(resDespues.body.efectivo_total).toBe(0);
    expect(resDespues.body.yape_conciliado).toBe(25);
    expect(resDespues.body.yape_pendiente).toBe(0);

    const concDespues = await request(app)
      .get('/api/reportes/conciliacion-turnos')
      .set('Authorization', `Bearer ${ger.token}`);
    expect(concDespues.status).toBe(200);
    expect(concDespues.body[0].total_ventas_turno).toBe(25);
    expect(concDespues.body[0].yape_conciliado).toBe(25);
    expect(concDespues.body[0].yape_pendiente).toBe(0);
  });

  // ─── T4: Ataque QA hostil integral — CERO HTTP 500 ─────────────────────────
  it('[T4][QA-Hostil] JSON malformado, []/primitivos, prototype pollution, :id hostiles, dias overflow, HPP, estados fuera de orden, concurrencia y SQLi -> CERO 500', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const adm = await loginAs(app, 'CTA-ADM');
    const alm = await loginAs(app, 'CTA-ALM');
    const ven1 = await loginAs(app, 'CTA-VEN1');

    // 1. Malformed JSON -> 400 (nunca 500)
    for (const ruta of ['/api/auth/login', '/api/ventas', '/api/configuracion']) {
      const method = ruta === '/api/configuracion' ? 'put' : 'post';
      const r = await request(app)[method](ruta)
        .set('Authorization', `Bearer ${adm.token}`)
        .set('Content-Type', 'application/json')
        .send('{bad json');
      expect(r.status, `Malformed JSON on ${ruta}`).toBe(400);
    }

    // 2. Wrong JSON root types: [], "hola", 123, null -> 400
    for (const payload of ['[]', '"hola"', '123', 'null']) {
      const r = await request(app)
        .post('/api/categorias')
        .set('Authorization', `Bearer ${adm.token}`)
        .set('Content-Type', 'application/json')
        .send(payload);
      expect(r.status, `Root type ${payload}`).toBe(400);
    }

    // 3. Prototype pollution -> strip sin contaminar Object.prototype ni 500
    const protoRes = await request(app)
      .post('/api/categorias')
      .set('Authorization', `Bearer ${adm.token}`)
      .set('Content-Type', 'application/json')
      .send('{"nombre":"CatProtoSafe","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}');
    expect(protoRes.status).toBeLessThan(500);
    expect(({}).polluted).toBeUndefined();

    // 4. :id hostiles en todas las rutas de entidad -> 400 (nunca 500)
    const badIds = ['abc', '-1', '0', '99999999999999', encodeURIComponent('1;DROP TABLE usuarios')];
    const entityTargets = [
      { method: 'get', tpl: '/api/productos/:id', token: adm.token },
      { method: 'get', tpl: '/api/ventas/:id', token: adm.token },
      { method: 'get', tpl: '/api/caja/:id', token: adm.token },
      { method: 'get', tpl: '/api/usuarios/:id', token: sa.token },
      { method: 'put', tpl: '/api/categorias/:id', token: adm.token },
      { method: 'put', tpl: '/api/proveedores/:id', token: adm.token },
      { method: 'put', tpl: '/api/clientes/:id', token: adm.token },
      { method: 'patch', tpl: '/api/inventario/solicitudes/:id/aprobar', token: adm.token },
      { method: 'patch', tpl: '/api/inventario/entradas/:id/costo', token: adm.token },
    ];
    for (const target of entityTargets) {
      for (const badId of badIds) {
        const url = target.tpl.replace(':id', badId);
        const r = await request(app)[target.method](url)
          .set('Authorization', `Bearer ${target.token}`)
          .send({});
        expect(r.status, `Hostile ID ${badId} on ${target.method.toUpperCase()} ${target.tpl}`).toBe(400);
      }
    }

    // 5. Query params hostiles: dias overflow y HPP arrays -> 400
    const badDias = await request(app)
      .get('/api/productos/vencer?dias=999999999999')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(badDias.status).toBe(400);

    const hppPaginaVentas = await request(app)
      .get('/api/ventas?pagina=1&pagina=2')
      .set('Authorization', `Bearer ${adm.token}`);
    expect(hppPaginaVentas.status).toBe(400);

    const hppPaginaLogs = await request(app)
      .get('/api/logs-acceso?pagina=1&pagina=2')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(hppPaginaLogs.status).toBe(400);

    const hppNombreLogs = await request(app)
      .get('/api/logs-acceso?nombre=a&nombre=b')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(hppNombreLogs.status).toBe(400);

    // 6. Transición de estado fuera de orden: completar solicitud Pendiente (sin aprobar) -> 400
    const { producto } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Hostil T4',
      nombre: 'Prod Hostil T4',
      precio: 10.0,
      cantidad: 10,
    });
    const { producto: prodBajo } = await createProductWithStock(adm.token, {
      categoriaNombre: 'Hostil Bajo T4',
      nombre: 'Prod Bajo T4',
      precio: 10.0,
      cantidad: 1,
    });
    const solPend = await request(app)
      .post('/api/inventario/solicitudes')
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ producto_id: prodBajo.id, cantidad: 5, notas: 'Prueba fuera de orden' });
    expect(solPend.status).toBe(201);

    const compSinAprobar = await request(app)
      .patch(`/api/inventario/solicitudes/${solPend.body.id}/completar`)
      .set('Authorization', `Bearer ${alm.token}`)
      .send({ cantidad_recibida: 5 });
    expect(compSinAprobar.status).toBe(400);
    const solDb = await SolicitudReposicion.findByPk(solPend.body.id, { raw: true });
    expect(solDb.estado).toBe('Pendiente');

    // 7. Carreras concurrentes: anular×2 sobre la misma venta y cerrar×2 sobre el mismo turno -> CERO 500
    const openVen = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({ monto_apertura: 100 });
    expect(openVen.status).toBe(201);

    const ventaRace = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${ven1.token}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 20,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: producto.id, cantidad: 2 }],
      });
    expect(ventaRace.status).toBe(201);
    expect((await Producto.findByPk(producto.id, { raw: true })).stock).toBe(8);

    const [an1, an2] = await Promise.all([
      request(app)
        .patch(`/api/ventas/${ventaRace.body.id}/anular`)
        .set('Authorization', `Bearer ${adm.token}`)
        .send({
          motivo: 'Carrera anulación 1',
          detalles: [{ id: ventaRace.body.detalles[0].id, reponer_stock: true }],
        }),
      request(app)
        .patch(`/api/ventas/${ventaRace.body.id}/anular`)
        .set('Authorization', `Bearer ${adm.token}`)
        .send({
          motivo: 'Carrera anulación 2',
          detalles: [{ id: ventaRace.body.detalles[0].id, reponer_stock: true }],
        }),
    ]);
    const anStatuses = [an1.status, an2.status].sort((a, b) => a - b);
    expect(anStatuses).toEqual([200, 400]);
    // Stock repuesto UNA sola vez (8 -> 10, nunca 12)
    expect((await Producto.findByPk(producto.id, { raw: true })).stock).toBe(10);

    const [cl1, cl2] = await Promise.all([
      request(app)
        .post('/api/caja/cerrar')
        .set('Authorization', `Bearer ${ven1.token}`)
        .send({ monto_contado_efectivo: 100, monto_contado_yape: 0 }),
      request(app)
        .post('/api/caja/cerrar')
        .set('Authorization', `Bearer ${ven1.token}`)
        .send({ monto_contado_efectivo: 100, monto_contado_yape: 0 }),
    ]);
    expect([cl1.status, cl2.status].filter((s) => s === 200)).toHaveLength(1);
    expect([cl1.status, cl2.status].every((s) => s < 500)).toBe(true);

    // 8. SQLi en búsquedas -> 200 seguro, cero 500, tabla usuarios intacta
    const sqliPayloads = ["' OR '1'='1", "%; DROP TABLE usuarios; --"];
    const searchUrls = [
      { path: '/api/productos?q=', token: adm.token },
      { path: '/api/clientes?q=', token: adm.token },
      { path: '/api/proveedores?q=', token: adm.token },
      { path: '/api/logs-acceso?nombre=', token: sa.token },
    ];
    for (const s of searchUrls) {
      for (const p of sqliPayloads) {
        const r = await request(app)
          .get(`${s.path}${encodeURIComponent(p)}`)
          .set('Authorization', `Bearer ${s.token}`);
        expect(r.status, `SQLi on ${s.path}`).toBe(200);
      }
    }
    expect(await Usuario.count()).toBeGreaterThanOrEqual(5);
  });

  // ─── T5: Auditoría obligatoria de exportaciones PDF/CSV (Art. 46.3 vs 180d) ───
  it('[T5][DEC-LOG-01][Art.46.3] POST /api/logs-acceso/exportacion clasifica PDF/CSV con datos personales (>=2a + IP + periodo sin PII) vs anónimo (180d + ip=null)', async () => {
    const sa = await loginAs(app, 'CTA-SA');
    const ger = await loginAs(app, 'CTA-GER');

    const d1 = '2026-11-30';
    const d2 = '2026-12-01';
    const dAnon1 = '2025-02-01';
    const dAnon2 = '2025-02-02';

    // 1. Exportación PDF y CSV CON datos personales (ej. cajero identificable en Reportes)
    const expPdfPii = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        filtro_desde: d1,
        filtro_hasta: d2,
        incluye_datos_personales: true,
      });
    expect(expPdfPii.status).toBe(201);
    expect(expPdfPii.body.accion).toBe('datos_personales_exportacion');
    expect(expPdfPii.body.categoria_retencion).toBe('datos_personales_art46_3');

    const expCsvPii = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'CSV',
        modulo: 'Reportes',
        filtro_desde: d1,
        filtro_hasta: d2,
        incluye_datos_personales: true,
      });
    expect(expCsvPii.status).toBe(201);
    expect(expCsvPii.body.accion).toBe('datos_personales_exportacion');
    expect(expCsvPii.body.categoria_retencion).toBe('datos_personales_art46_3');

    // 2. Exportación anónima (incluye_datos_personales: false) con rango y sin filtro
    const expCsvAnon = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'CSV',
        modulo: 'Reportes',
        filtro_desde: dAnon1,
        filtro_hasta: dAnon2,
        incluye_datos_personales: false,
      });
    expect(expCsvAnon.status).toBe(201);
    expect(expCsvAnon.body.accion).toBe('reporte_exportado');
    expect(expCsvAnon.body.categoria_retencion).toBe('operativo_comercial');

    const expPdfTodo = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        incluye_datos_personales: false,
      });
    expect(expPdfTodo.status).toBe(201);
    expect(expPdfTodo.body.accion).toBe('reporte_exportado');
    expect(expPdfTodo.body.categoria_retencion).toBe('operativo_comercial');

    // 3. Validaciones de entrada (fechas invertidas y tipo inválido -> 400)
    const badRange = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        filtro_desde: d2,
        filtro_hasta: d1,
        incluye_datos_personales: true,
      });
    expect(badRange.status).toBe(400);

    const badBool = await request(app)
      .post('/api/logs-acceso/exportacion')
      .set('Authorization', `Bearer ${ger.token}`)
      .send({
        formato: 'PDF',
        modulo: 'Reportes',
        incluye_datos_personales: 'si',
      });
    expect(badBool.status).toBe(400);

    // 4. Verificar filas persistidas en PostgreSQL + consulta inmediata por SuperAdmin
    const DIA_MS = 24 * 60 * 60 * 1000;
    for (const { id, formato } of [
      { id: expPdfPii.body.id, formato: 'PDF' },
      { id: expCsvPii.body.id, formato: 'CSV' },
    ]) {
      const row = await LogAcceso.findByPk(id, { raw: true });
      expect(row).toBeTruthy();
      expect(row.accion).toBe('datos_personales_exportacion');
      expect(row.categoria_retencion).toBe('datos_personales_art46_3');
      expect(row.entidad).toBe('Reporte');
      expect(row.resultado).toBe('exito');
      expect(row.usuario_id).toBe(ger.usuario.id);
      expect(row.ip, `Expected IP on ${formato} Art. 46.3 export`).toBeTruthy();
      const diffMs = new Date(row.retener_hasta).getTime() - new Date(row.fecha_hora).getTime();
      expect(diffMs).toBeGreaterThanOrEqual(730 * DIA_MS);
      expect(row.detalle_tecnico).toContain(`formato=${formato}`);
      expect(row.detalle_tecnico).toContain('modulo=Reportes');
      expect(row.detalle_tecnico).toContain(`periodo=${d1}..${d2}`);
      expect(row.detalle_tecnico).toContain('datos_personales=si');
      expect(row.detalle_tecnico).not.toMatch(/vendedor|dni|ruc|@/i);
    }

    const rowAnon = await LogAcceso.findByPk(expCsvAnon.body.id, { raw: true });
    expect(rowAnon).toBeTruthy();
    expect(rowAnon.accion).toBe('reporte_exportado');
    expect(rowAnon.categoria_retencion).toBe('operativo_comercial');
    expect(rowAnon.ip).toBeNull();
    const diffAnonMs = new Date(rowAnon.retener_hasta).getTime() - new Date(rowAnon.fecha_hora).getTime();
    expect(diffAnonMs).toBe(180 * DIA_MS);
    expect(rowAnon.detalle_tecnico).toContain('formato=CSV');
    expect(rowAnon.detalle_tecnico).toContain('modulo=Reportes');
    expect(rowAnon.detalle_tecnico).toContain(`periodo=${dAnon1}..${dAnon2}`);
    expect(rowAnon.detalle_tecnico).toContain('datos_personales=no');

    const rowTodo = await LogAcceso.findByPk(expPdfTodo.body.id, { raw: true });
    expect(rowTodo.ip).toBeNull();
    expect(rowTodo.detalle_tecnico).toContain('periodo=todo_historial');
    expect(rowTodo.detalle_tecnico).toContain('datos_personales=no');

    // Consulta inmediata por SuperAdmin vía GET /api/logs-acceso
    const saListPii = await request(app)
      .get('/api/logs-acceso?accion=datos_personales_exportacion')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(saListPii.status).toBe(200);
    const detallesPii = saListPii.body.data.map((r) => r.detalle_tecnico);
    expect(detallesPii.some((d) => d.includes('formato=PDF') && d.includes(`periodo=${d1}..${d2}`))).toBe(true);
    expect(detallesPii.some((d) => d.includes('formato=CSV') && d.includes(`periodo=${d1}..${d2}`))).toBe(true);
    for (const r of saListPii.body.data) {
      expect(r.usuario?.nombre).toBe('UAT Gerente');
      expect(r.usuario?.email).toBeUndefined();
      expect(r.ip).toBeTruthy();
    }

    const saListOp = await request(app)
      .get('/api/logs-acceso?accion=reporte_exportado')
      .set('Authorization', `Bearer ${sa.token}`);
    expect(saListOp.status).toBe(200);
    expect(
      saListOp.body.data.some(
        (r) => r.ip === null && r.detalle_tecnico.includes(`periodo=${dAnon1}..${dAnon2}`)
      )
    ).toBe(true);
  });
});
