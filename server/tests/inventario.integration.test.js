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
  const { sequelize, Usuario, Producto, Proveedor, SolicitudReposicion, EntradaMercaderia, AjusteInventario } = require('../models');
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
  app.use('/categorias', require('../routes/categoria.routes'));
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

  await t.test('reintentar una entrada sin lote conserva el identificador interno', async () => {
    const p = await producto('Recepción sin código manual');
    const datos = { clave_recepcion: randomUUID() };
    const primera = await entrada(p, datos, 'Almacenero');
    const segunda = await entrada(p, datos, 'Almacenero');
    assert.equal(primera.estado, 201);
    assert.equal(segunda.estado, 200, JSON.stringify(segunda));
    assert.equal(primera.datos.id, segunda.datos.id);
    assert.equal(segunda.datos.codigo_lote, null);
    assert.match(segunda.datos.codigo_entrada, /^ENT-\d{6,}$/);
    assert.equal((await entrada(p, { ...datos, codigo_lote: 'OTRO' }, 'Almacenero')).estado, 409);
    assert.equal((await p.reload()).stock, 5);
  });

  await t.test('el catálogo no mezcla un saldo anterior con lotes de una recepción más reciente', async () => {
    const p = await producto('Lectura concurrente', { maneja_vencimiento: true });
    // Intercalar el commit de la recepción inmediatamente después del SELECT de la ficha.
    let intercalada = false;
    Producto.addHook('afterFind', 'recepcionDuranteLectura', async resultado => {
      if (intercalada || (Array.isArray(resultado) ? resultado[0] : resultado)?.id !== p.id) return;
      intercalada = true;
      assert.equal((await entrada(p, { fecha_vencimiento: fechaFutura(10) }, 'Almacenero')).estado, 201);
    });
    try {
      const antes = await llamar('GET', '/productos/' + p.id, undefined, 'SuperAdmin');
      assert.equal(antes.estado, 200);
      assert.equal(intercalada, true);
      assert.deepEqual([antes.datos.stock, antes.datos.stock_vigente, antes.datos.proxima_fecha_vencimiento], [0, 0, null]);
    } finally {
      Producto.removeHook('afterFind', 'recepcionDuranteLectura');
    }
    const despues = await llamar('GET', '/productos/' + p.id, undefined, 'SuperAdmin');
    assert.deepEqual([despues.datos.stock, despues.datos.stock_vigente, despues.datos.proxima_fecha_vencimiento], [5, 5, fechaFutura(10)]);
  });

  await t.test('conserva la identidad de un producto durante la solicitud y su recepción parcial', async () => {
    const p = await producto('Artículo del pedido', { codigo_barras: '400100' });
    const pedido = await solicitud(p);
    const editar = cambios => llamar('PUT', '/productos/' + p.id, cambios, 'SuperAdmin');
    for (const cambio of [{ nombre: 'Otro artículo' }, { marca: 'Otra' }, { codigo_barras: '400101' }, { codigo_barras: null }]) {
      assert.equal((await editar(cambio)).estado, 409);
    }
    assert.equal((await editar({ precio: 8, stock_minimo: 2 })).estado, 200);
    const parcial = await completar(pedido, { cantidad_recibida: 6 });
    assert.equal(parcial.estado, 200);
    assert.equal((await editar({ nombre: 'Sustituido' })).estado, 409);
    const pendiente = parcial.datos.solicitud_seguimiento;
    assert.equal(pendiente.cantidad, 4);
    const cancelar = await llamar('PATCH', '/inventario/solicitudes/' + pendiente.id + '/cancelar', {
      motivo_cancelacion: 'No hay stock en proveedor',
    }, 'SuperAdmin');
    assert.equal(cancelar.estado, 200);
    assert.equal((await editar({ marca: 'Corregida' })).estado, 200);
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
      codigo_lote: cantidad_contada > stock_esperado ? 'SOBRANTE-01' : null,
    });
    assert.equal((await ajustar(9, 0)).estado, 409);
    assert.equal((await entrada(p, { cantidad: 5 })).estado, 201);
    assert.equal((await ajustar(9, 5)).estado, 201);
    assert.equal((await ajustar(4, 5)).estado, 409);
    assert.equal((await ajustar(4, 9)).estado, 201);
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.equal(lotes.find(l => l.ajuste_id).codigo_lote, 'SOBRANTE-01');
    assert.deepEqual(lotes.map((lote) => lote.cantidad_restante).sort(), [0, 4]);
    assert.equal((await p.reload()).stock, 4);
  });

  await t.test('la migración del IGV conserva productos anteriores y las clasificaciones posteriores', async () => {
    const { migrar } = require('../scripts/migrar_afectacion_igv');
    const previo = await producto('Producto anterior al IGV', { precio: 3.5 });
    await sequelize.getQueryInterface().removeColumn('productos', 'afectacion_igv');
    await sequelize.query('DROP INDEX IF EXISTS ventas_serie_numero_unico');
    const antes = await migrar(sequelize);
    assert.equal(antes.columna, false);
    assert.equal(antes.indice_unico, false);
    const despues = await migrar(sequelize, true);
    assert.equal(despues.restriccion, true);
    assert.equal(despues.indice_unico, true);
    assert.equal(despues.duplicados, 0);
    assert.equal((await previo.reload()).afectacion_igv, '10');
    assert.equal(Number(previo.precio), 3.5);
    await previo.update({ afectacion_igv: '20' });
    assert.equal((await migrar(sequelize, true)).restriccion, true);
    assert.equal((await previo.reload()).afectacion_igv, '20');
    await assert.rejects(
      sequelize.query("UPDATE productos SET afectacion_igv = '99' WHERE id = $1", { bind: [previo.id] }),
      (err) => err.original?.code === '23514'
    );
  });

  await t.test('el catálogo valida el IGV, conserva ediciones parciales y evita cambios simultáneos', async () => {
    const crear = (afectacion_igv) => llamar('POST', '/productos', {
      nombre: 'Producto de venta exonerada', marca: 'Prueba', precio: 7, afectacion_igv,
    });
    for (const codigo of ['99', ' 10', null, 20, ['30']]) {
      assert.equal((await crear(codigo)).estado, 400);
    }
    const alta = await crear('20');
    assert.equal(alta.estado, 201);
    assert.equal(alta.datos.afectacion_igv, '20');
    const ruta = '/productos/' + alta.datos.id;
    assert.equal((await llamar('PUT', ruta, { afectacion_igv: '30' })).estado, 409);
    assert.equal((await llamar('PUT', ruta, { afectacion_igv: '00', version: alta.datos.version })).estado, 400);
    const editar = (afectacion_igv, rol) => llamar('PUT', ruta, { afectacion_igv, version: alta.datos.version }, rol);
    const cambios = await Promise.all([editar('30', 'Administrador'), editar('10', 'SuperAdmin')]);
    assert.deepEqual(cambios.map(c => c.estado).sort(), [200, 409]);
    const confirmado = cambios.find(c => c.estado === 200).datos;
    assert.ok(['10', '30'].includes(confirmado.afectacion_igv));
    const parcial = await llamar('PUT', ruta, { precio: 8, version: confirmado.version });
    assert.equal(parcial.datos.afectacion_igv, confirmado.afectacion_igv);
    const activos = await llamar('GET', '/productos/activos');
    assert.equal(activos.datos.find(p => p.id === alta.datos.id).afectacion_igv, confirmado.afectacion_igv);
  });

  await t.test('las altas concurrentes conservan una sola identidad y los códigos vacíos se pueden editar', async () => {
    const alta = (nombre, marca, rol) => llamar('POST', '/productos', { nombre, marca, precio: 7 }, rol);
    const dos = await Promise.all([alta('Catálogo simultáneo', 'QA'), alta(' CATÁLOGO SIMULTÁNEO ', 'qa', 'SuperAdmin')]);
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
      llamar('PATCH', '/productos/' + p.id + '/desactivar', undefined, 'SuperAdmin'),
    ]);
    await p.reload();
    assert.deepEqual([recepcion.estado, desactivar.estado, p.activo, p.stock], p.activo
      ? [201, 409, true, 4] : [404, 200, false, 0]);
  });

  await t.test('dos responsables reciben el mismo pedido una sola vez y el lote identifica al ganador', async () => {
    const p = await producto('Pedido de dos responsables');
    const s = await solicitud(p);
    const roles = ['Administrador', 'SuperAdmin'];
    const respuestas = await Promise.all(roles.map((rol) =>
      llamar('PATCH', '/inventario/solicitudes/' + s.id + '/completar', { cantidad_recibida: 10 }, rol)));
    assert.deepEqual(respuestas.map(r => r.estado).sort(), [200, 409]);
    const ganador = roles[respuestas.findIndex(r => r.estado === 200)];
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.deepEqual(lotes.map(l => [l.solicitud_id, l.usuario_id, l.cantidad_restante]), [[s.id, tokens[ganador].id, 10]]);
    assert.equal((await p.reload()).stock, 10);
    assert.equal((await s.reload()).estado, 'Completada');
  });

  await t.test('dos conteos con el mismo saldo inicial registran un ajuste y piden recontar al otro usuario', async () => {
    const p = await producto('Conteos simultáneos');
    assert.equal((await entrada(p, { cantidad: 10 })).estado, 201);
    await p.reload();
    const roles = ['Administrador', 'SuperAdmin'];
    const respuestas = await Promise.all(roles.map((rol, i) => llamar('POST', '/inventario/ajustes', {
      producto_id: p.id, cantidad_contada: i ? 12 : 8, stock_esperado: 10,
      version_esperada: p.updatedAt.getTime(), observaciones: 'Recuento de ' + rol,
    }, rol)));
    assert.deepEqual(respuestas.map(r => r.estado).sort(), [201, 409]);
    const i = respuestas.findIndex(r => r.estado === 201);
    const where = { producto_id: p.id };
    const ajustes = await AjusteInventario.findAll({ where });
    assert.deepEqual(ajustes.map(a => [a.cantidad_sistema, a.cantidad_contada, a.usuario_id]), [[10, i ? 12 : 8, tokens[roles[i]].id]]);
    assert.equal((await p.reload()).stock, i ? 12 : 8);
    assert.equal(await EntradaMercaderia.sum('cantidad_restante', { where }), p.stock);
  });

  await t.test('dos pedidos idénticos concurrentes requieren revisar el primero antes de repetir', async () => {
    const p = await producto('Pedido repetido');
    const nuevo = (rol, extra) => llamar('POST', '/inventario/solicitudes', { producto_id: p.id, cantidad: 9, ...extra }, rol);
    const respuestas = await Promise.all([nuevo('Administrador'), nuevo('SuperAdmin')]);
    assert.deepEqual(respuestas.map(r => r.estado).sort(), [201, 409]);
    const id = respuestas.find(r => r.estado === 201).datos.id;
    assert.equal(respuestas.find(r => r.estado === 409).datos.solicitud_abierta_id, id);
    assert.equal(await SolicitudReposicion.count({ where: { producto_id: p.id } }), 1);
    assert.equal((await nuevo('Administrador', { confirmado_sobre_id: id })).estado, 201);
    assert.equal((await nuevo('SuperAdmin', { confirmado_sobre_id: id })).estado, 409);
  });

  await t.test('recepción y cancelación simultáneas dejan un único resultado de negocio', async () => {
    const p = await producto('Recepción o cancelación');
    const s = await solicitud(p);
    const ruta = '/inventario/solicitudes/' + s.id;
    const [recibir, cancelar] = await Promise.all([
      llamar('PATCH', ruta + '/completar', { cantidad_recibida: 10 }),
      llamar('PATCH', ruta + '/cancelar', { motivo_cancelacion: 'Proveedor canceló' }, 'SuperAdmin'),
    ]);
    const recibida = (await s.reload()).estado === 'Completada';
    assert.deepEqual([recibir.estado, cancelar.estado], recibida ? [200, 409] : [400, 200]);
    if (!recibida) assert.equal(s.usuario_cancelador_id, tokens.SuperAdmin.id);
    assert.equal((await p.reload()).stock, recibida ? 10 : 0);
    assert.equal(await EntradaMercaderia.count({ where: { solicitud_id: s.id } }), recibida ? 1 : 0);
  });

  await t.test('un conteo previo a la recepción no reemplaza el saldo recién recibido', async () => {
    const p = await producto('Conteo y recepción');
    await entrada(p, { cantidad: 10 });
    await p.reload();
    const s = await solicitud(p, { cantidad: 4 });
    const [recepcion, ajuste] = await Promise.all([
      llamar('PATCH', '/inventario/solicitudes/' + s.id + '/completar', { cantidad_recibida: 4 }, 'SuperAdmin'),
      llamar('POST', '/inventario/ajustes', { producto_id: p.id, stock_esperado: 10,
        version_esperada: p.updatedAt.getTime(), cantidad_contada: 9, observaciones: 'Falta una unidad' }),
    ]);
    assert.equal(recepcion.estado, 200);
    assert.ok([201, 409].includes(ajuste.estado));
    assert.equal((await p.reload()).stock, ajuste.estado === 201 ? 13 : 14);
    const where = { producto_id: p.id };
    assert.equal(await EntradaMercaderia.sum('cantidad_restante', { where }), p.stock);
    assert.equal(await AjusteInventario.count({ where }), ajuste.estado === 201 ? 1 : 0);
  });

  await t.test('pedido aprobado y carga directa concurrentes conservan solo el lote del pedido', async () => {
    const p = await producto('Dos vías de recepción');
    const s = await solicitud(p);
    const [directa, reposicion] = await Promise.all([
      entrada(p, { cantidad: 10, clave_recepcion: randomUUID() }, 'SuperAdmin'),
      llamar('PATCH', '/inventario/solicitudes/' + s.id + '/completar', { cantidad_recibida: 10 }),
    ]);
    assert.deepEqual([directa.estado, reposicion.estado], [409, 200]);
    assert.equal((await p.reload()).stock, 10);
    const lotes = await EntradaMercaderia.findAll({ where: { producto_id: p.id } });
    assert.deepEqual(lotes.map(l => [l.solicitud_id, l.usuario_id]), [[s.id, tokens.Administrador.id]]);
  });

  await t.test('una categoría usada se conserva y dos eliminaciones de una libre solo tienen un éxito', async () => {
    const crear = async nombre => (await llamar('POST', '/categorias', { nombre })).datos.id;
    const eliminar = (id, rol) => llamar('DELETE', '/categorias/' + id, undefined, rol);
    const usada = await crear('Abarrotes');
    const p = await producto('Con categoría', { categoria_id: usada });
    assert.equal((await eliminar(usada)).estado, 400);
    assert.equal((await p.reload()).categoria_id, usada);
    const libre = await crear('Libre');
    const respuestas = await Promise.all([eliminar(libre), eliminar(libre, 'SuperAdmin')]);
    assert.deepEqual(respuestas.map(r => r.estado).sort(), [200, 404]);
  });

  await t.test('dos altas de categoría con el mismo nombre guardan una sola categoría', async () => {
    const altas = await Promise.all(['Café molido', 'CAFÉ MOLIDO'].map((nombre, i) =>
      llamar('POST', '/categorias', { nombre }, i ? 'SuperAdmin' : 'Administrador')));
    assert.deepEqual(altas.map(r => r.estado).sort(), [201, 400]);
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
  await t.test('dos bajas sobre el mismo conteo deben pedir revisar la segunda', async () => {
    const p = await producto('Merma simultánea');
    await entrada(p, { cantidad: 10 });
    await p.reload();
    const respuestas = await Promise.all(['Administrador', 'SuperAdmin'].map(rol => llamar('POST', '/inventario/bajas', {
      producto_id: p.id, cantidad: 3, motivo: 'Robo o faltante', stock_esperado: 10, version_esperada: p.updatedAt.getTime(),
    }, rol)));
    assert.deepEqual(respuestas.map(r => r.estado).sort(), [201, 409]);
    assert.equal((await p.reload()).stock, 7);
    assert.equal(await EntradaMercaderia.sum('cantidad_restante', { where: { producto_id: p.id } }), 7);
  });

});
