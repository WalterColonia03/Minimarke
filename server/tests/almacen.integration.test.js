const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');

const urlPruebas = process.env.INVENTARIO_TEST_DATABASE_URL;

test('Almacenero: reposiciones de perecibles con PostgreSQL', { skip: !urlPruebas }, async (t) => {
  const { Client } = require('pg');
  const destino = new URL(urlPruebas);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(destino.hostname) && !destino.search,
    'Usa un PostgreSQL local de pruebas sin parámetros adicionales');
  const dbPrueba = 'almacen_test_' + randomUUID().replaceAll('-', '');
  const catalogo = new Client({ connectionString: destino.href });
  await catalogo.connect();
  let creada = false;
  let sequelize;
  let server;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (sequelize) await sequelize.close();
      if (creada) await catalogo.query('DROP DATABASE ' + dbPrueba);
    } finally {
      await catalogo.end();
    }
  });
  await catalogo.query('CREATE DATABASE ' + dbPrueba);
  creada = true;
  destino.pathname = '/' + dbPrueba;
  process.env.DATABASE_URL = destino.href;
  process.env.DB_SSL = 'false';
  process.env.JWT_SECRET = randomUUID();

  const express = require('express');
  const jwt = require('jsonwebtoken');
  const modelos = require('../models');
  const { Usuario, Producto, Proveedor, SolicitudReposicion } = modelos;
  const { hoyPeru } = require('../utils/fechas');
  sequelize = modelos.sequelize;
  await sequelize.sync();
  const app = express();
  app.use(express.json());
  app.use('/inventario', require('../routes/inventario.routes'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const empleados = {};
  for (const rol of ['Almacenero', 'Gerente', 'Administrador', 'Vendedor']) {
    const { id } = await Usuario.create({
      nombre: rol, email: rol + '@example.test', rol, password_hash: 'solo-para-pruebas',
      sesion_activa: true, session_version: 0,
    });
    empleados[rol] = { id, token: jwt.sign({ id, sv: 0 }, process.env.JWT_SECRET) };
  }

  async function llamar(metodo, ruta, datos, esperado = 200, rol = 'Almacenero') {
    const respuesta = await fetch('http://127.0.0.1:' + server.address().port + '/inventario' + ruta, {
      method: metodo,
      headers: { Authorization: 'Bearer ' + empleados[rol].token, 'Content-Type': 'application/json' },
      body: datos === undefined ? undefined : JSON.stringify(datos),
      signal: AbortSignal.timeout(10000),
    });
    const cuerpo = await respuesta.json();
    assert.equal(respuesta.status, esperado, [rol, metodo, ruta, cuerpo.mensaje].join(' '));
    return cuerpo;
  }

  const proveedor = await Proveedor.create({ nombre: 'Proveedor QA', ruc: '20000000001' });
  const fecha = (dias) => new Date(Date.parse(hoyPeru()) + dias * 86400000).toISOString().slice(0, 10);
  const cambiar = (s, accion, datos, estado, rol) =>
    llamar('PATCH', '/solicitudes/' + s.id + '/' + accion, datos, estado, rol);
  const aprobar = (s) => cambiar(s, 'aprobar', { fecha_estimada: fecha(1) }, 200, 'Gerente');
  const entradas = (s) => llamar('GET', '/entradas?solicitud_id=' + s.id);
  const parcial = { cantidad_recibida: 6, codigo_lote: ' A ', fecha_vencimiento: fecha(12), costo_unitario: '2,5' };
  const resto = { cantidad_recibida: 4, codigo_lote: 'B', fecha_vencimiento: fecha(5), costo_unitario: '3,5' };

  async function solicitar(nombre) {
    const producto = await Producto.create({ nombre, marca: 'QA', precio: 6, maneja_vencimiento: true });
    const pedido = await llamar('POST', '/solicitudes', {
      producto_id: producto.id, cantidad: 10, proveedor_id: proveedor.id,
    }, 201);
    assert.equal(pedido.estado, 'Pendiente');
    assert.equal(pedido.solicitante.id, empleados.Almacenero.id);
    return { producto, pedido };
  }

  await t.test('recepción por lote, bloqueo entre entregas y permisos', async () => {
    const { producto, pedido } = await solicitar('Leche en dos lotes');
    await aprobar(pedido);
    for (const lotes of [[], [parcial, parcial], [null], [parcial, { ...resto, codigo_lote: '  ' }],
      [parcial, { ...resto, fecha_vencimiento: hoyPeru() }], [{ ...resto, cantidad_recibida: 0 }]]) {
      await cambiar(pedido, 'completar', { lotes }, 400);
    }
    assert.equal((await producto.reload()).stock, 0);
    assert.deepEqual(await entradas(pedido), []);
    const datos = { lotes: [parcial, { ...resto, cantidad_recibida: 2 }] };
    await cambiar(pedido, 'completar', datos, 403, 'Vendedor');
    await cambiar(pedido, 'completar', datos, 403, 'Gerente');
    const recibida = await cambiar(pedido, 'completar', datos);
    assert.equal(recibida.cantidad_recibida, 8);
    const siguiente = recibida.solicitud_seguimiento;
    assert.equal(siguiente.cantidad, 2);
    await aprobar(siguiente);
    await cambiar(siguiente, 'completar', { ...parcial, cantidad_recibida: 2, fecha_vencimiento: fecha(20) }, 409);
    await cambiar(siguiente, 'completar', { ...parcial, cantidad_recibida: 2 });
    const [a, b] = (await entradas(pedido)).sort((x, y) => x.codigo_lote.localeCompare(y.codigo_lote));
    assert.match(a.codigo_entrada, /^ENT-\d{6,}$/);
    assert.notEqual(a.codigo_entrada, b.codigo_entrada);
    const ruta = '/entradas/' + a.id + '/bloqueo';
    const bloqueo = { bloqueado: true, motivo: 'Envase con defecto', version: 0 };
    for (const rol of ['Gerente', 'Vendedor']) await llamar('PATCH', ruta, bloqueo, 403, rol);
    await llamar('PATCH', ruta, bloqueo);
    await llamar('PATCH', ruta, bloqueo, 409, 'Administrador');
    assert.equal((await entradas(siguiente))[0].bloqueado, true);
    assert.equal((await producto.reload()).stock, 10);
    const { calcularStockVigente } = require('../services/inventario.service');
    assert.equal(await calcularStockVigente(producto.id), 2);
    const liberar = { ...bloqueo, bloqueado: false, version: 1, motivo: 'Inspección conforme' };
    await llamar('PATCH', ruta, liberar, 403);
    await llamar('PATCH', ruta, liberar, 200, 'Administrador');
    assert.equal(await calcularStockVigente(producto.id), 10);
  });

  await t.test('el costo no depende del orden y un conflicto revierte las filas anteriores', async () => {
    for (const invertir of [false, true]) {
      const { producto, pedido } = await solicitar('Costos ' + invertir);
      await aprobar(pedido);
      const primera = await cambiar(pedido, 'completar', { ...parcial, cantidad_recibida: 4, costo_unitario: 1 });
      const siguiente = primera.solicitud_seguimiento;
      await aprobar(siguiente);
      const lotes = [{ ...resto, cantidad_recibida: 2, costo_unitario: null }, { ...parcial, cantidad_recibida: 4, costo_unitario: 4 }];
      await cambiar(siguiente, 'completar', { lotes: [lotes[0], { ...lotes[1], fecha_vencimiento: fecha(3) }] }, 409);
      assert.deepEqual(await entradas(siguiente), []);
      assert.equal((await producto.reload()).stock, 4);
      await cambiar(siguiente, 'completar', { lotes: invertir ? lotes.reverse() : lotes });
      assert.equal(Number((await producto.reload()).costo_promedio), 2.5);
    }
  });

  await t.test('la fecha estimada admite hoy, el vencimiento exige un día posterior', async () => {
    const { producto, pedido } = await solicitar('Leche');
    await cambiar(pedido, 'aprobar', { fecha_estimada: fecha(1) }, 403);
    await cambiar(pedido, 'completar', parcial, 400);
    await cambiar(pedido, 'aprobar', { fecha_estimada: fecha(-1) }, 400, 'Gerente');
    const aprobada = await cambiar(pedido, 'aprobar', { fecha_estimada: hoyPeru() }, 200, 'Gerente');
    assert.equal(aprobada.fecha_estimada, hoyPeru());
    assert.equal(aprobada.aprobador.id, empleados.Gerente.id);
    for (const vencimiento of [null, hoyPeru(), '2030-02-30', fecha(16 * 365)]) {
      await cambiar(pedido, 'completar', { ...parcial, fecha_vencimiento: vencimiento }, 400);
    }
    assert.deepEqual(await entradas(pedido), []);
    assert.equal((await producto.reload()).stock, 0);
    assert.equal((await SolicitudReposicion.findByPk(pedido.id)).estado, 'Aprobada');
    assert.equal(await SolicitudReposicion.count({ where: { solicitud_origen_id: pedido.id } }), 0);
  });

  await t.test('el faltante requiere aprobación y la baja consume primero el lote que vence antes', async () => {
    const { producto, pedido } = await solicitar('Yogur');
    await aprobar(pedido);
    const recibida = await cambiar(pedido, 'completar', parcial);
    assert.equal(recibida.estado, 'Completada');
    assert.equal(recibida.cantidad_recibida, 6);
    assert.equal((await producto.reload()).stock, 6);
    const seguimiento = recibida.solicitud_seguimiento;
    assert.equal(seguimiento.solicitud_origen_id, pedido.id);
    assert.equal(seguimiento.estado, 'Pendiente');
    assert.equal(seguimiento.cantidad, 4);
    assert.equal(seguimiento.proveedor.id, proveedor.id);
    assert.equal(seguimiento.solicitante.id, empleados.Almacenero.id);
    await cambiar(seguimiento, 'completar', resto, 400);
    await aprobar(seguimiento);
    const cierre = await cambiar(seguimiento, 'completar', resto);
    assert.equal(cierre.cantidad_recibida, 4);
    assert.equal(cierre.solicitud_seguimiento, undefined);
    assert.equal((await producto.reload()).stock, 10);
    assert.equal(Number(producto.costo_promedio), 2.9);
    for (const [solicitud, datos] of [[recibida, parcial], [cierre, resto]]) {
      const lotes = await entradas(solicitud);
      assert.equal(lotes.length, 1);
      const [lote] = lotes;
      assert.deepEqual(solicitud.lotes, [{ id: lote.id, codigo_lote: datos.codigo_lote.trim() }]);
      assert.equal(lote.usuario.id, empleados.Almacenero.id);
      assert.equal(lote.proveedor.id, proveedor.id);
      assert.equal(lote.fecha_vencimiento, datos.fecha_vencimiento);
      assert.equal(lote.cantidad_restante, datos.cantidad_recibida);
    }
    const baja = await llamar('POST', '/bajas', {
      producto_id: producto.id, cantidad: 5, motivo: 'Robo o faltante',
    }, 201);
    assert.equal(baja.lotes.length, 2);
    assert.equal((await entradas(pedido))[0].cantidad_restante, 5);
    assert.equal((await entradas(seguimiento))[0].cantidad_restante, 0);
    assert.equal((await producto.reload()).stock, 5);
  });

  await t.test('cancelar el saldo aprobado conserva la recepción parcial y sus responsables', async () => {
    const { producto, pedido } = await solicitar('Queso');
    await aprobar(pedido);
    const { solicitud_seguimiento: seguimiento } = await cambiar(pedido, 'completar', parcial);
    await aprobar(seguimiento);
    const motivo = { motivo_cancelacion: 'Proveedor sin existencias' };
    await cambiar(seguimiento, 'cancelar', motivo, 403);
    await cambiar(pedido, 'cancelar', motivo, 409, 'Administrador');
    await cambiar(seguimiento, 'cancelar', motivo, 200, 'Administrador');
    await cambiar(seguimiento, 'completar', resto, 400);
    const canceladas = await llamar('GET', '/solicitudes?estado=Cancelada');
    const saldo = canceladas.find((s) => s.id === seguimiento.id);
    assert.equal(saldo.motivo_cancelacion, motivo.motivo_cancelacion);
    assert.equal(saldo.aprobador.id, empleados.Gerente.id);
    assert.equal(saldo.cancelador.id, empleados.Administrador.id);
    assert.equal(saldo.cantidad_recibida, 0);
    assert.deepEqual(await entradas(seguimiento), []);
    assert.equal((await entradas(pedido))[0].cantidad_restante, 6);
    assert.equal((await producto.reload()).stock, 6);
  });
});
