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
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const tokens = {};
  for (const rol of ['Administrador', 'Almacenero']) {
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
    assert.equal((await entrada(p, { clave_recepcion: randomUUID(), cantidad: 2 })).estado, 201);
    assert.equal((await p.reload()).stock, 5);
  });

  await t.test('reintentos devuelven la entrada original; una clave nueva admite otra entrega del mismo lote', async () => {
    const p = await producto('Reintentos');
    const recepcion = { clave_recepcion: randomUUID(), codigo_lote: 'LOTE-A', costo_unitario: '3,5' };
    const respuestas = await Promise.all([entrada(p, recepcion), entrada(p, recepcion)]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [200, 201], JSON.stringify(respuestas));
    assert.equal(respuestas[0].datos.id, respuestas[1].datos.id);
    assert.equal((await entrada(p, { ...recepcion, cantidad: 6 })).estado, 409);
    assert.equal((await p.reload()).stock, 5);

    assert.equal((await entrada(p, { ...recepcion, clave_recepcion: randomUUID() })).estado, 201);
    const antigua = { codigo_lote: 'LOTE-B', cantidad: 2 };
    assert.equal((await entrada(p, antigua)).estado, 201);
    assert.equal((await entrada(p, antigua)).estado, 200);
    assert.equal((await p.reload()).stock, 12);
  });

  await t.test('solo una primera carga concurrente de almacenero se registra', async () => {
    const p = await producto('Primera carga');
    const respuestas = await Promise.all([
      entrada(p, { cantidad: 2, clave_recepcion: randomUUID() }, 'Almacenero'),
      entrada(p, { cantidad: 3, clave_recepcion: randomUUID() }, 'Almacenero'),
    ]);
    assert.deepEqual(respuestas.map((r) => r.estado).sort(), [201, 403], JSON.stringify(respuestas));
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
    const ajustar = (cantidad_contada) => llamar('POST', '/inventario/ajustes', { producto_id: p.id, cantidad_contada });
    assert.equal((await ajustar(9)).estado, 201);
    assert.equal((await ajustar(4)).estado, 201);
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.deepEqual(lotes.map((lote) => lote.cantidad_restante), [4]);
    assert.equal((await p.reload()).stock, 4);
  });

  await t.test('merma de varios lotes cuenta una sola baja y preserva los costos conocidos', async () => {
    const p = await producto('Merma', { maneja_vencimiento: true });
    assert.equal((await entrada(p, { fecha_vencimiento: fechaFutura(3), cantidad: 3, costo_unitario: '2.5' })).estado, 201);
    assert.equal((await entrada(p, { fecha_vencimiento: fechaFutura(4), cantidad: 4 })).estado, 201);
    const baja = await llamar('POST', '/inventario/bajas', { producto_id: p.id, cantidad: 5, motivo: 'Robo o faltante' });
    assert.equal(baja.estado, 201);
    assert.equal((await p.reload()).stock, 2);
    const reporte = async () => (await llamar('GET', '/reportes/inventario/mermas-por-motivo')).datos;
    const esperado = [{
      motivo: 'Robo o faltante', num_bajas: 1, cantidad_total: 5, costo_valorizado: 7.5, unidades_sin_costo: 2,
    }];
    assert.deepEqual(await reporte(), esperado);
    assert.equal((await entrada(p, { fecha_vencimiento: fechaFutura(8), costo_unitario: '9.6' })).estado, 201);
    assert.deepEqual(await reporte(), esperado);
  });
});
