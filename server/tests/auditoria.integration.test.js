const { fichaVenta } = require('../utils/fichaVenta');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: esperar } = require('node:timers/promises');
const { test } = require('node:test');

const url = process.env.MINIMARKET_TEST_DATABASE_URL;

test('regresiones de inventario, reportes y sesiones en PostgreSQL', {
  skip: !url && 'Configura MINIMARKET_TEST_DATABASE_URL con una base local vacía minimarket_test_*',
}, async (t) => {
  const db = new URL(url);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(db.hostname));
  assert.match(db.pathname, /^\/minimarket_test_[a-z0-9_]+$/);

  Object.assign(process.env, {
    DATABASE_URL: url,
    DB_SSL: 'false',
    VERCEL: '1',
    JWT_SECRET: randomUUID(),
    JWT_EXPIRES_IN: '1h',
    BOOTSTRAP_ADMIN_NAME: '',
    BOOTSTRAP_ADMIN_EMAIL: '',
    BOOTSTRAP_ADMIN_PASSWORD: '',
  });

  const bcrypt = require('bcryptjs');
  const {
    sequelize, Usuario, Producto, SolicitudReposicion, EntradaMercaderia,
    Venta, DetalleVenta, BajaInventario, ConsumoLote,
  } = require('../models');
  let server;
  t.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await sequelize.close();
  });

  assert.deepEqual(await sequelize.getQueryInterface().showAllTables(), []);
  await sequelize.sync();

  const adminData = { email: 'admin@example.invalid', password: randomUUID() };
  const admin = await Usuario.create({
    nombre: 'Admin de prueba',
    email: adminData.email,
    password_hash: await bcrypt.hash(adminData.password, 4),
    rol: 'Administrador',
  });

  const solicitante = await Usuario.create({
    nombre: 'Solicitante de prueba', email: 'solicitante@example.invalid',
    password_hash: 'solo-pruebas', rol: 'Almacenero',
  });
  const { hoyPeru } = require('../utils/fechas');

  const indices = () => sequelize.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname",
      { type: sequelize.QueryTypes.SELECT },
    );
  const antes = await indices();
  const autenticar = sequelize.authenticate.bind(sequelize);
  let primeraConexion = true;
  t.mock.method(sequelize, 'authenticate', async (...args) => {
    if (primeraConexion) {
      primeraConexion = false;
      throw new Error('Fallo temporal de conexión simulado');
    }
    return autenticar(...args);
  });
  const app = require('../app');
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = async (method, route, body, token) => {
    const response = await fetch(base + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  };
  await t.test('el arranque se recupera después de un fallo de conexión', async () => {
    assert.equal((await request('GET', '/auth/me')).status, 503);
    assert.equal((await request('GET', '/auth/me')).status, 401);
  });

  const login = () => request('POST', '/auth/login', adminData);
  const initial = await login();
  assert.equal(initial.status, 200);
  const token = initial.data.token;
  const api = (method, route, body) => request(method, route, body, token);

  await t.test('un arranque en producción conserva los índices existentes', async () => {
    assert.equal((await api('GET', '/auth/me')).status, 200);
    assert.deepEqual(await indices(), antes);
  });

  const producto = (nombre) => Producto.create({
    nombre, precio: 10, marca: 'QA', maneja_vencimiento: false,
  });
  const solicitud = (productoId, estado) => SolicitudReposicion.create({
    producto_id: productoId, cantidad: 5, estado, usuario_solicitante_id: admin.id,
  });
  async function solicitudesEnParalelo(id, operaciones) {
    const transaction = await sequelize.transaction();
    let responses;
    try {
      await SolicitudReposicion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      responses = Promise.all(operaciones.map(([accion, body]) =>
        api('PATCH', '/inventario/solicitudes/' + id + '/' + accion, body)));
      await esperar(300);
    } finally {
      await transaction.rollback();
    }
    return responses;
  }

  await t.test('dos recepciones parciales contabilizan un lote y un seguimiento', async () => {
    const item = await producto('Reposición de prueba');
    const orden = await solicitud(item.id, 'Aprobada');
    const recibir = ['completar', { cantidad_recibida: 3, costo_unitario: 4 }];
    const responses = await solicitudesEnParalelo(orden.id, [recibir, recibir]);
    assert.deepEqual(responses.map((row) => row.status).sort(), [200, 409]);
    assert.equal((await item.reload()).stock, 3);
    const lotes = await EntradaMercaderia.findAll({ where: { solicitud_id: orden.id } });
    assert.equal(lotes.length, 1);
    assert.equal(Number(lotes[0].costo_unitario), 4);
    const faltantes = await SolicitudReposicion.findAll({ where: { solicitud_origen_id: orden.id } });
    assert.deepEqual(faltantes.map((row) => row.cantidad), [2]);
  });

  await t.test('una aprobación y un rechazo simultáneos solo deciden una vez', async () => {
    const item = await producto('Decisión de prueba');
    const orden = await solicitud(item.id, 'Pendiente');
    await orden.update({ usuario_solicitante_id: solicitante.id });
    const responses = await solicitudesEnParalelo(orden.id, [
      ['aprobar', { fecha_estimada: hoyPeru() }], ['rechazar', { motivo_rechazo: 'Prueba de concurrencia' }],
    ]);
    assert.deepEqual(responses.map((row) => row.status).sort(), [200, 409]);
  });

  await t.test('margen y merma se cuentan una sola vez al usar varios lotes', async () => {
    const item = await producto('Reporte de prueba');
    const venta = await Venta.create({ usuario_id: admin.id, metodo_pago: 'Efectivo', monto_total: 20 });
    const detalle = await DetalleVenta.create({
      venta_id: venta.id, producto_id: item.id, cantidad: 2, precio_unitario: 10, subtotal: 20,
    });
    const baja = await BajaInventario.create({
      producto_id: item.id, cantidad: 2, motivo: 'Dañado', usuario_id: admin.id,
    });
    for (let lote = 0; lote < 2; lote++) {
      const entrada = await EntradaMercaderia.create({
        producto_id: item.id, cantidad: 2, cantidad_restante: 0,
        costo_unitario: 4, usuario_id: admin.id,
      });
      await ConsumoLote.bulkCreate([
        { entrada_id: entrada.id, cantidad: 1, tipo: 'Venta', detalle_venta_id: detalle.id },
        { entrada_id: entrada.id, cantidad: 1, tipo: 'Baja', baja_id: baja.id },
      ]);
    }
    const margen = await api('GET', '/reportes/margen/productos');
    assert.equal(margen.status, 200);
    const fila = margen.data.find((row) => row.producto_id === item.id);
    assert.deepEqual([fila.total_vendido, fila.ingreso_total, fila.costo_total, fila.margen], [2, 20, 8, 12]);
    const merma = await api('GET', '/reportes/inventario/mermas-por-motivo');
    assert.equal(merma.status, 200);
    assert.deepEqual(merma.data, [
      { motivo: 'Dañado', num_bajas: 1, cantidad_total: 2, costo_valorizado: 8, unidades_sin_costo: 0 },
    ]);
  });

  await t.test('el margen queda incompleto si faltan costos sin ocultar las ventas', async () => {
    const item = await producto('Reporte con costo faltante');
    const venta = await Venta.create({ usuario_id: admin.id, metodo_pago: 'Efectivo', monto_total: 30 });
    const detalle = await DetalleVenta.create({
      venta_id: venta.id, producto_id: item.id, cantidad: 3, precio_unitario: 10, subtotal: 30,
    });
    const [entradaConCosto, entradaSinCosto] = await Promise.all([
      EntradaMercaderia.create({
        producto_id: item.id, cantidad: 1, cantidad_restante: 0,
        costo_unitario: 4, usuario_id: admin.id,
      }),
      EntradaMercaderia.create({
        producto_id: item.id, cantidad: 2, cantidad_restante: 0,
        costo_unitario: null, usuario_id: admin.id,
      }),
    ]);
    await ConsumoLote.bulkCreate([
      { entrada_id: entradaConCosto.id, cantidad: 1, tipo: 'Venta', detalle_venta_id: detalle.id },
      { entrada_id: entradaSinCosto.id, cantidad: 2, tipo: 'Venta', detalle_venta_id: detalle.id },
    ]);

    const margen = await api('GET', '/reportes/margen/productos');
    assert.equal(margen.status, 200);
    const fila = margen.data.find((row) => row.producto_id === item.id);
    assert.deepEqual([
      fila.total_vendido,
      fila.ingreso_total,
      fila.costo_total,
      fila.unidades_sin_costo,
      fila.margen,
      fila.margen_pct,
    ], [3, 30, 4, 2, null, null]);
  });

  await t.test('el reporte de Lima excluye la medianoche del día siguiente', async () => {
    const moverVenta = async (createdAt) => {
      const venta = await Venta.create({ usuario_id: admin.id, metodo_pago: 'Efectivo', monto_total: 7 });
      await sequelize.query('UPDATE ventas SET "createdAt" = :fecha WHERE id = :id', {
        replacements: { fecha: new Date(createdAt), id: venta.id },
      });
    };
    await moverVenta('2026-01-16T04:59:59Z');
    await moverVenta('2026-01-16T05:00:00Z');
    const reporte = await api('GET', '/reportes/ventas/resumen?fecha_inicio=2026-01-15&fecha_hasta=2026-01-15');
    assert.equal(reporte.status, 200);
    assert.equal(reporte.data.total_ventas, 1);
    assert.equal(reporte.data.monto_total, 7);
  });

  await t.test('Gerencia concilia ventas, margen y stock tras anular una venta con merma parcial', async () => {
    const datos = { email: 'gerencia@example.invalid', password: randomUUID() };
    await Usuario.create({
      nombre: 'Gerente de prueba', email: datos.email, rol: 'Gerente',
      password_hash: await bcrypt.hash(datos.password, 4),
    });
    const sesion = await request('POST', '/auth/login', datos);
    assert.equal(sesion.status, 200);
    const reporte = async (ruta) => {
      const respuesta = await request('GET', '/reportes/' + ruta, undefined, sesion.data.token);
      assert.equal(respuesta.status, 200, ruta);
      return respuesta.data;
    };

    const item = await producto('Conciliación de devoluciones');
    const entrada = await api('POST', '/inventario/entradas', {
      producto_id: item.id, cantidad: 6, costo_unitario: 4, clave_recepcion: randomUUID(),
    });
    assert.equal(entrada.status, 201);
    const apertura = await api('POST', '/caja/abrir', { monto_apertura: 500 });
    assert.equal(apertura.status, 201, apertura.data.mensaje);
    const vender = async (cantidad) => {
      const venta = await api('POST', '/ventas', {
        operacion_id: randomUUID(), metodo_pago: 'Efectivo',
        monto_recibido: cantidad * 10, total_esperado: cantidad * 10,
        turno_id: apertura.data.id,
        items: [{ producto_id: item.id, cantidad, ficha_venta: fichaVenta(item) }],
      });
      assert.equal(venta.status, 201, venta.data.mensaje);
      return venta.data;
    };
    await vender(2);
    const resumen = await reporte('ventas/resumen');
    const pagos = await reporte('ventas/por-metodo-pago');
    const dias = await reporte('ventas/por-dia');
    const devuelta = await vender(4);
    assert.equal((await reporte('ventas/resumen')).monto_total, resumen.monto_total + 40);
    assert.equal((await item.reload()).stock, 0);

    const ruta = '/ventas/' + devuelta.id + '/anular';
    const parcial = {
      version: 0, turno_id: apertura.data.id, motivo: 'Una unidad vencida',
      detalles: [{ id: devuelta.detalles[0].id, cantidad_devuelta: 1, cantidad_perdida: 1, motivo_perdida: 'Vencido' }],
    };
    const resultado = await request('PATCH', ruta, parcial, sesion.data.token);
    assert.equal(resultado.status, 200, resultado.data.mensaje);
    assert.equal(resultado.data.estado, 'Completada');
    assert.equal(resultado.data.monto_neto, 30);
    assert.equal(resultado.data.devueltas[devuelta.detalles[0].id], 1);
    assert.equal((await request('PATCH', ruta, parcial, sesion.data.token)).status, 409);
    assert.equal((await item.reload()).stock, 0);
    assert.equal((await reporte('ventas/resumen')).monto_total, resumen.monto_total + 30);
    assert.equal((await reporte('ventas/por-metodo-pago')).find(m => m.metodo_pago === 'Efectivo').monto_total,
      pagos.find(m => m.metodo_pago === 'Efectivo').monto_total + 30);
    const parcialTop = (await reporte('ventas/productos-top')).find(row => row.producto_id === item.id);
    assert.deepEqual([parcialTop.total_vendido, parcialTop.ingreso_total], [5, 50]);
    const parcialMargen = (await reporte('margen/productos')).find(row => row.producto_id === item.id);
    assert.deepEqual([parcialMargen.ingreso_total, parcialMargen.costo_total, parcialMargen.margen], [50, 20, 30]);
    const anulacion = await request('PATCH', ruta, {
      version: 1, turno_id: apertura.data.id, motivo: 'Devolución del saldo',
      detalles: [{ id: devuelta.detalles[0].id, cantidad_devuelta: 3, cantidad_perdida: 0 }],
    }, sesion.data.token);
    assert.equal(anulacion.status, 200, anulacion.data.mensaje);
    assert.deepEqual(await reporte('ventas/resumen'), resumen);
    assert.deepEqual(await reporte('ventas/por-metodo-pago'), pagos);
    assert.deepEqual(await reporte('ventas/por-dia'), dias);
    const delProducto = (row) => row.producto_id === item.id;
    const top = (await reporte('ventas/productos-top')).find(delProducto);
    assert.deepEqual([top.total_vendido, top.ingreso_total], [2, 20]);
    const margen = (await reporte('margen/productos')).find(delProducto);
    assert.deepEqual([margen.total_vendido, margen.ingreso_total, margen.costo_total, margen.margen], [2, 20, 8, 12]);

    const mermas = await reporte('inventario/mermas-por-motivo');
    assert.deepEqual(mermas.find((row) => row.motivo === 'Vencido'), {
      motivo: 'Vencido', num_bajas: 1, cantidad_total: 1, costo_valorizado: 4, unidades_sin_costo: 0,
    });
    const stock = (await reporte('inventario/stock-critico')).find((row) => row.id === item.id);
    const lote = await EntradaMercaderia.findByPk(entrada.data.id);
    assert.deepEqual([stock.stock, (await item.reload()).stock, lote.cantidad_restante], [3, 3, 3]);
  });

  await t.test('el token anterior queda invalidado al cerrar y volver a iniciar sesión', async () => {
    assert.equal((await api('POST', '/auth/logout')).status, 200);
    assert.equal((await api('GET', '/auth/me')).status, 401);
    const nueva = await login();
    assert.equal(nueva.status, 200);
    assert.equal((await api('GET', '/auth/me')).status, 401);
    assert.equal((await request('GET', '/auth/me', undefined, nueva.data.token)).status, 200);
  });

  await t.test('los accesos correctos de la tienda no agotan el límite de fallos de sesión', async () => {
    for (let i = 0; i < 11; i++) assert.equal((await login()).status, 200);
    const vacio = () => request('POST', '/auth/login', {});
    for (let i = 0; i < 10; i++) assert.equal((await vacio()).status, 401);
    assert.equal((await vacio()).status, 429);
    assert.equal((await request('POST', '/auth/forgot-password', {})).status, 200);
  });
});
