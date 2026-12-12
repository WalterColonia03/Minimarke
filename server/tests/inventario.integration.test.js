const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');

const urlPruebas = process.env.INVENTARIO_TEST_DATABASE_URL;

test('Recepciones, saldos y mermas con PostgreSQL', { skip: !urlPruebas }, async (t) => {
  const { Client } = require('pg');
  const destino = new URL(urlPruebas);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(destino.hostname), 'Usa un PostgreSQL local de pruebas');

  const dbPrueba = 'inventario_test_' + randomUUID().replaceAll('-', '');
  const administradorBD = new Client({ connectionString: destino.href });
  await administradorBD.connect();
  t.after(() => administradorBD.end());
  await administradorBD.query('CREATE DATABASE ' + dbPrueba);
  destino.pathname = '/' + dbPrueba;
  process.env.DATABASE_URL = destino.href;
  process.env.DB_SSL = 'false';
  process.env.JWT_SECRET = randomUUID();

  const express = require('express');
  const jwt = require('jsonwebtoken');
  const { sequelize, Usuario, Producto, Proveedor, SolicitudReposicion, EntradaMercaderia } = require('../models');
  const { hoyPeru } = require('../utils/fechas');
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
      await sequelize.close();
    } finally {
      // Esta base se acaba de crear con un nombre aleatorio para esta prueba.
      const catalogo = new Client({ connectionString: urlPruebas });
      await catalogo.connect();
      try { await catalogo.query('DROP DATABASE ' + dbPrueba); } finally { await catalogo.end(); }
    }
  });

  await sequelize.sync();
  const app = express();
  app.use(express.json());
  app.use('/inventario', require('../routes/inventario.routes'));
  app.use('/reportes', require('../routes/reporte.routes'));
  app.use('/productos', require('../routes/producto.routes'));
  app.use('/proveedores', require('../routes/proveedor.routes'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const tokens = {};
  for (const rol of ['Administrador', 'Almacenero', 'SuperAdmin']) {
    const usuario = await Usuario.create({
      nombre: rol, email: rol + '@example.test', rol, password_hash: 'solo-para-pruebas',
      sesion_activa: true, session_version: 0,
    });
    tokens[rol] = { id: usuario.id, token: jwt.sign({ id: usuario.id, sv: 0 }, process.env.JWT_SECRET) };
  }

  async function llamar(metodo, ruta, datos, rol = 'Administrador') {
    const respuesta = await fetch('http://127.0.0.1:' + server.address().port + ruta, {
      method: metodo,
      headers: { Authorization: 'Bearer ' + tokens[rol].token, 'Content-Type': 'application/json' },
      body: datos === undefined ? undefined : JSON.stringify(datos),
      signal: AbortSignal.timeout(10000),
    });
    return { estado: respuesta.status, datos: await respuesta.json() };
  }

  const producto = (nombre, extra = {}) => Producto.create({
    nombre, marca: 'Prueba', precio: 10, maneja_vencimiento: false, ...extra,
  });
  const entrada = (p, datos, rol) => llamar('POST', '/inventario/entradas', {
    producto_id: p.id, cantidad: 5, ...datos,
  }, rol);
  const completar = (solicitud, datos) => llamar('PATCH', '/inventario/solicitudes/' + solicitud.id + '/completar', datos, 'Almacenero');
  const solicitud = (p, extra = {}) => SolicitudReposicion.create({
    producto_id: p.id, cantidad: 10, estado: 'Aprobada', usuario_solicitante_id: tokens.Almacenero.id, ...extra,
  });
  const fechaFutura = (dias) => new Date(Date.parse(hoyPeru()) + dias * 86400000).toISOString().slice(0, 10);

  await t.test('la actualización del esquema conserva las entradas previas', async () => {
    const p = await producto('Entrada anterior', { stock: 3 });
    const tabla = sequelize.getQueryInterface();
    await tabla.removeColumn('entradas_mercaderia', 'clave_recepcion');
    await tabla.bulkInsert('entradas_mercaderia', [{
      producto_id: p.id, cantidad: 3, cantidad_restante: 3, codigo_lote: 'LOTE-ANTERIOR',
      usuario_id: tokens.Administrador.id, createdAt: new Date(), updatedAt: new Date(),
    }]);
    await sequelize.sync({ alter: true });
    const anterior = await EntradaMercaderia.findOne({ where: { producto_id: p.id } });
    assert.equal(anterior.clave_recepcion, null);
    assert.equal(anterior.cantidad_restante, 3);
    assert.equal((await entrada(p, { clave_recepcion: randomUUID(), cantidad: 2 })).estado, 409);
    assert.equal((await p.reload()).stock, 3);
  });

  await t.test('reintentos devuelven el lote original y una clave nueva no convierte la reposición en primera carga', async () => {
    const p = await producto('Reintentos');
    const recepcion = { clave_recepcion: randomUUID(), codigo_lote: 'LOTE-A', costo_unitario: '3,5' };
    const respuestas = await Promise.all([entrada(p, recepcion), entrada(p, recepcion)]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 201], JSON.stringify(respuestas));
    assert.equal(respuestas[0].datos.id, respuestas[1].datos.id);
    assert.equal((await entrada(p, { ...recepcion, cantidad: 6 })).estado, 409);
    assert.equal((await p.reload()).stock, 5);

    assert.equal((await entrada(p, { ...recepcion, clave_recepcion: randomUUID() })).estado, 409);
    const previo = await producto('Recepción anterior');
    const antigua = { codigo_lote: 'LOTE-B', cantidad: 2 };
    assert.equal((await entrada(previo, antigua)).estado, 201);
    assert.equal((await entrada(previo, antigua)).estado, 200);
    assert.equal((await p.reload()).stock, 5);
    assert.equal((await previo.reload()).stock, 2);
  });

  await t.test('solo una primera carga concurrente de almacenero se registra', async () => {
    const p = await producto('Primera carga');
    const respuestas = await Promise.all([
      entrada(p, { cantidad: 2, clave_recepcion: randomUUID() }, 'Almacenero'),
      entrada(p, { cantidad: 3, clave_recepcion: randomUUID() }, 'Almacenero'),
    ]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [201, 409], JSON.stringify(respuestas));
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.equal(lotes.length, 1);
    assert.equal((await p.reload()).stock, lotes[0].cantidad_restante);
  });

  await t.test('recepción concurrente y parcial crea un lote y un único faltante', async () => {
    const p = await producto('Reposición parcial');
    const s = await solicitud(p);
    assert.equal((await completar(s, { cantidad_recibida: 12 })).estado, 400);
    assert.equal((await completar(s, { cantidad_recibida: '6.5' })).estado, 400);
    const datos = { cantidad_recibida: 6, costo_unitario: '1.2' };
    const respuestas = await Promise.all([completar(s, datos), completar(s, datos)]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 409], JSON.stringify(respuestas));
    assert.equal((await p.reload()).stock, 6);
    assert.equal(await EntradaMercaderia.count({ where: { solicitud_id: s.id } }), 1);
    const faltantes = await SolicitudReposicion.findAll({ where: { solicitud_origen_id: s.id } });
    assert.deepEqual(faltantes.map((f) => [f.cantidad, f.estado]), [[4, 'Pendiente']]);
  });

  await t.test('rechaza vencimientos inválidos, tipos inválidos y catálogo desactivado', async () => {
    const p = await producto('Perecible', { maneja_vencimiento: true });
    for (const datos of [
      { fecha_vencimiento: hoyPeru() },
      { fecha_vencimiento: (Number(hoyPeru().slice(0, 4)) + 1) + '-02-30' },
      { fecha_vencimiento: fechaFutura(4), codigo_lote: 12 },
      { fecha_vencimiento: fechaFutura(4), costo_unitario: '1.234' },
    ]) assert.equal((await entrada(p, datos)).estado, 400);

    const proveedor = await Proveedor.create({ nombre: 'Proveedor inactivo', ruc: '20100190797', activo: false });
    const s = await solicitud(p, { proveedor_id: proveedor.id });
    assert.equal((await completar(s, { fecha_vencimiento: fechaFutura(4) })).estado, 404);
    await proveedor.update({ activo: true });
    await p.update({ activo: false });
    assert.equal((await completar(s, { fecha_vencimiento: fechaFutura(4) })).estado, 404);
    assert.equal((await p.reload()).stock, 0);
    assert.equal((await s.reload()).estado, 'Aprobada');
  });

  await t.test('los ajustes positivos y negativos conservan el saldo por lote', async () => {
    const p = await producto('Ajuste');
    const ajustar = (cantidad_contada, stock_esperado) => llamar('POST', '/inventario/ajustes', {
      producto_id: p.id, cantidad_contada, stock_esperado, observaciones: 'Conteo verificado',
    });
    assert.equal((await ajustar(9, 0)).estado, 409);
    assert.equal((await entrada(p, { cantidad: 5 })).estado, 201);
    assert.equal((await ajustar(9, 5)).estado, 201);
    assert.equal((await ajustar(4, 5)).estado, 409);
    assert.equal((await ajustar(4, 9)).estado, 201);
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.deepEqual(lotes.map((lote) => lote.cantidad_restante).sort(), [0, 4]);
    assert.equal((await p.reload()).stock, 4);
  });

  await t.test('las altas concurrentes conservan una sola identidad y los códigos vacíos se pueden editar', async () => {
    const alta = (nombre, marca) => llamar('POST', '/productos', { nombre, marca, precio: 7 });
    const dos = await Promise.all([alta('Catálogo simultáneo', 'QA'), alta(' CATÁLOGO SIMULTÁNEO ', 'qa')]);
    assert.equal(dos.filter((respuesta) => respuesta.estado === 201).length, 1, JSON.stringify(dos));
    assert.ok(dos.some((respuesta) => [400, 409].includes(respuesta.estado)), JSON.stringify(dos));
    const duplicados = await Producto.findAll({ where: { marca: ['QA', 'qa'] } });
    assert.equal(duplicados.length, 1);

    const legado = await producto('Precio legado', { precio: 9.99 });
    await producto('Otro código vacío');
    const editado = await llamar('PUT', '/productos/' + legado.id, {
      stock_minimo: 8, codigo_barras: null, version: legado.updatedAt.getTime(),
    });
    assert.equal(editado.estado, 200);
    assert.equal(Number(editado.datos.precio), 9.99);
    assert.equal((await llamar('PUT', '/productos/' + legado.id, { stock_minimo: 9, version: 0 })).estado, 409);

    const alterno = await producto('Ficha histórica', { activo: false });
    await producto('Ficha histórica', { activo: false });
    assert.equal((await llamar('PATCH', '/productos/' + alterno.id + '/reactivar')).estado, 200);
    const archivado = await Producto.findOne({ where: { nombre: 'Ficha histórica', activo: false } });
    assert.equal((await llamar('PATCH', '/productos/' + archivado.id + '/reactivar')).estado, 409);
  });

  await t.test('primera carga, vencimiento, aprobación, cancelación y ajustes aplican el mismo pedido', async () => {
    const p = await producto('Pedido abierto');
    const habitual = await Proveedor.create({ nombre: 'Habitual', ruc: '20100190796' });
    const propuesta = await Proveedor.create({ nombre: 'Propuesta', ruc: '20100190795' });
    await p.update({ proveedor_id: habitual.id });
    const nueva = await llamar('POST', '/inventario/solicitudes', { producto_id: p.id, cantidad: 4, proveedor_id: propuesta.id });
    assert.equal(nueva.estado, 201);
    const path = '/inventario/solicitudes/' + nueva.datos.id;
    const cambiar = (suffix, datos, rol = 'SuperAdmin') => llamar('PATCH', path + '/' + suffix, datos, rol);
    assert.equal((await entrada(p, {}, 'SuperAdmin')).estado, 409);
    assert.equal((await llamar('PATCH', '/proveedores/' + propuesta.id + '/desactivar')).estado, 409);
    assert.equal((await llamar('PUT', '/productos/' + p.id, { maneja_vencimiento: true })).estado, 409);
    assert.equal((await llamar('PATCH', '/productos/' + p.id + '/desactivar')).estado, 409);
    assert.equal((await cambiar('aprobar', { fecha_estimada: fechaFutura(1) }, 'Administrador')).estado, 403);
    assert.equal((await cambiar('aprobar', {})).estado, 400);
    assert.equal((await cambiar('rechazar', { motivo_rechazo: '   ' })).estado, 400);
    const aprobada = await cambiar('aprobar', { fecha_estimada: fechaFutura(1), proveedor_id: null });
    assert.equal(aprobada.estado, 200);
    assert.equal(aprobada.datos.proveedor, null);
    assert.equal((await llamar('POST', '/inventario/ajustes', {
      producto_id: p.id, cantidad_contada: 4, stock_esperado: 0, observaciones: 'Conteo de prueba',
    })).estado, 409);
    const cancelada = await cambiar('cancelar', { motivo_cancelacion: '  Compra cancelada  ' });
    assert.equal(cancelada.datos.estado, 'Cancelada');
    assert.equal(cancelada.datos.motivo_cancelacion, 'Compra cancelada');
    assert.equal(cancelada.datos.aprobador.id, tokens.SuperAdmin.id);
    assert.equal(cancelada.datos.cancelador.id, tokens.SuperAdmin.id);
    assert.equal((await entrada(p, {}, 'SuperAdmin')).estado, 201);
    assert.equal((await entrada(p, {}, 'SuperAdmin')).estado, 409);

    const inactivo = await producto('Pedido legado inactivo', { activo: false });
    const orden = await solicitud(inactivo, { estado: 'Pendiente' });
    assert.equal((await llamar('PATCH', '/inventario/solicitudes/' + orden.id + '/aprobar', { fecha_estimada: fechaFutura(1) })).estado, 409);
  });

  await t.test('desactivar y registrar la primera entrada no deja un producto inactivo con stock', async () => {
    const p = await producto('Desactivación concurrente');
    const [recepcion, desactivar] = await Promise.all([
      entrada(p, { cantidad: 4, clave_recepcion: randomUUID() }),
      llamar('PATCH', '/productos/' + p.id + '/desactivar'),
    ]);
    await p.reload();
    assert.deepEqual([recepcion.estado, desactivar.estado, p.activo, p.stock], p.activo
      ? [201, 409, true, 4] : [404, 200, false, 0]);
  });

  await t.test('el lote que vence hoy aparece como vencido en catálogo', async () => {
    const p = await producto('Vence hoy', { maneja_vencimiento: true, stock: 3 });
    await EntradaMercaderia.create({
      producto_id: p.id, cantidad: 3, cantidad_restante: 3,
      usuario_id: tokens.Administrador.id, fecha_vencimiento: hoyPeru(),
    });
    const resultado = await llamar('GET', '/productos/vencer');
    assert.equal(resultado.estado, 200);
    const vencido = resultado.datos.find(({ id }) => id === p.id);
    assert.equal(vencido.stock_vencido, 3);
    assert.equal(vencido.stock_por_vencer, 0);
  });

  await t.test('merma de varios lotes cuenta una sola baja y preserva los costos conocidos', async () => {
    const p = await producto('Merma', { maneja_vencimiento: true });
    assert.equal((await entrada(p, { fecha_vencimiento: fechaFutura(3), cantidad: 3, costo_unitario: '2.5' })).estado, 201);
    assert.equal((await completar(await solicitud(p, { cantidad: 4 }), { fecha_vencimiento: fechaFutura(4) })).estado, 200);
    const baja = await llamar('POST', '/inventario/bajas', { producto_id: p.id, cantidad: 5, motivo: 'Robo o faltante' });
    assert.equal(baja.estado, 201);
    assert.equal((await p.reload()).stock, 2);
    const reporte = async () => (await llamar('GET', '/reportes/inventario/mermas-por-motivo')).datos;
    const esperado = [{
      motivo: 'Robo o faltante', num_bajas: 1, cantidad_total: 5, costo_valorizado: 7.5, unidades_sin_costo: 2,
    }];
    assert.deepEqual(await reporte(), esperado);
    assert.equal((await completar(await solicitud(p, { cantidad: 5 }), { fecha_vencimiento: fechaFutura(8), costo_unitario: '9.6' })).estado, 200);
    assert.deepEqual(await reporte(), esperado);
  });
});
