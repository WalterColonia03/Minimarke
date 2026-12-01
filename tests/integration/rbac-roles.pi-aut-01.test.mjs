/**
 * tests/integration/rbac-roles.pi-aut-01.test.mjs
 *
 * PI-AUT-01 (proteger correcto · Inmediata · RN-AUT-02, CA-USU-01, CA-CAT-02, CA-VEN-02)
 * Verifica la matriz RBAC (ver vs operar) contra Express + PostgreSQL real con
 * las 5 cuentas sintéticas (`SuperAdmin`, `Administrador`, `Almacenero`, `Vendedor`,
 * `Gerente`) más petición anónima sin token, comprobando ausencia de escrituras
 * en todos los rechazos 401/403.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  prepareCleanDatabase,
  createTestApp,
  getModels,
  loginAs,
  request,
} from './helpers.mjs';

describe('[PI-AUT-01] Matriz RBAC en API para los 5 roles (ver vs operar) en PostgreSQL real', () => {
  let app;
  let tokens;

  beforeAll(async () => {
    await prepareCleanDatabase();
    app = createTestApp();
    tokens = {
      sa: (await loginAs(app, 'CTA-SA')).token,
      adm: (await loginAs(app, 'CTA-ADM')).token,
      alm: (await loginAs(app, 'CTA-ALM')).token,
      ven: (await loginAs(app, 'CTA-VEN1')).token,
      ger: (await loginAs(app, 'CTA-GER')).token,
    };
  });

  afterAll(async () => {
    await getModels().sequelize.close();
  });

  it('[PI-AUT-01][CA-AUT-02] Peticiones anónimas sin token devuelven 401 en rutas protegidas', async () => {
    for (const ruta of ['/api/usuarios', '/api/ventas', '/api/caja/activo', '/api/reportes/ventas/resumen']) {
      const res = await request(app).get(ruta);
      expect(res.status).toBe(401);
    }
  });

  it('[PI-AUT-01][CA-USU-01][CP-USU-01] Usuarios: Administrador puede leer (200) pero recibe 403 al crear sin persistir filas; otros roles 403', async () => {
    const models = getModels();
    const usuariosAntes = await models.Usuario.count();

    const getAdm = await request(app)
      .get('/api/usuarios')
      .set('Authorization', `Bearer ${tokens.adm}`);
    expect(getAdm.status).toBe(200);
    expect(Array.isArray(getAdm.body)).toBe(true);

    // Administrador NO puede dar de alta usuarios (solo SuperAdmin)
    const postAdm = await request(app)
      .post('/api/usuarios')
      .set('Authorization', `Bearer ${tokens.adm}`)
      .send({
        nombre: 'Intento Admin',
        email: 'intento.admin@minimarket.test',
        password: 'ValidPass2026*',
        rol: 'Vendedor',
      });
    expect(postAdm.status).toBe(403);

    // Gerente, Vendedor y Almacenero no tienen lectura en /api/usuarios
    for (const tok of [tokens.ger, tokens.ven, tokens.alm]) {
      const res = await request(app)
        .get('/api/usuarios')
        .set('Authorization', `Bearer ${tok}`);
      expect(res.status).toBe(403);
    }

    expect(await models.Usuario.count()).toBe(usuariosAntes);
  });

  it('[PI-AUT-01][CA-VEN-02][CA-CAT-02][CP-CAT-02] Separación ver vs operar: Gerente lee ventas (200) pero no vende (403); Almacenero no borra categorías (403); Vendedor/Almacenero sin acceso a reportes (403)', async () => {
    const models = getModels();

    // Gerente: ver ventas OK, registrar venta 403
    const gerGetVentas = await request(app)
      .get('/api/ventas')
      .set('Authorization', `Bearer ${tokens.ger}`);
    expect(gerGetVentas.status).toBe(200);

    const gerPostVenta = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokens.ger}`)
      .send({ metodo_pago: 'Efectivo', monto_recibido: 10, items: [{ producto_id: 1, cantidad: 1 }] });
    expect(gerPostVenta.status).toBe(403);
    expect(await models.Venta.count()).toBe(0);

    // Almacenero crea categoría (201) pero NO puede eliminarla (403); la fila sobrevive
    const catRes = await request(app)
      .post('/api/categorias')
      .set('Authorization', `Bearer ${tokens.alm}`)
      .send({ nombre: 'Cat RBAC Ensayo' });
    expect(catRes.status).toBe(201);

    const delAlm = await request(app)
      .delete(`/api/categorias/${catRes.body.id}`)
      .set('Authorization', `Bearer ${tokens.alm}`);
    expect(delAlm.status).toBe(403);
    expect(await models.Categoria.findByPk(catRes.body.id)).not.toBeNull();

    // Reportes prohibidos para Vendedor y Almacenero; permitidos para Gerente y SuperAdmin
    for (const tok of [tokens.ven, tokens.alm]) {
      const repDeny = await request(app)
        .get('/api/reportes/ventas/resumen')
        .set('Authorization', `Bearer ${tok}`);
      expect(repDeny.status).toBe(403);
    }
    for (const tok of [tokens.ger, tokens.sa]) {
      const repOk = await request(app)
        .get('/api/reportes/ventas/resumen')
        .set('Authorization', `Bearer ${tok}`);
      expect(repOk.status).toBe(200);
    }
  });
});
