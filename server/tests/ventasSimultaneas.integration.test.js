const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { test } = require('node:test');
const { setTimeout: esperar } = require('node:timers/promises');

const urlPruebas = process.env.INVENTARIO_TEST_DATABASE_URL;

test('Ventas y turnos simultáneos con PostgreSQL', { skip: !urlPruebas }, async (t) => {
  const { Client } = require('pg');
  const destino = new URL(urlPruebas);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(destino.hostname), 'Usa PostgreSQL local de pruebas');
  assert.equal(destino.search, '', 'Usa una URL local sin parámetros');
  const dbPrueba = 'ventas_test_' + randomUUID().replaceAll('-', '');
  const catalogo = new Client({ connectionString: destino.href });
  await catalogo.connect();
  let creada = false;
  let server;
  let conexion;
  t.after(async () => {
    try {
      if (server) await new Promise((resolve) => server.close(resolve));
      if (conexion) await conexion.close();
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
  const {
    sequelize, Usuario, Producto, EntradaMercaderia, ConsumoLote, Venta, DetalleVenta,
    Turno, MovimientoCaja, Configuracion,
  } = require('../models');
  conexion = sequelize;
  await sequelize.sync();
  const app = express();
  app.use(express.json());
  app.use('/ventas', require('../routes/venta.routes'));
  app.use('/caja', require('../routes/caja.routes'));
  app.use('/productos', require('../routes/producto.routes'));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  async function crearUsuario(rol, nombre) {
    const usuario = await Usuario.create({
      nombre, email: randomUUID() + '@example.test', rol,
      password_hash: 'solo-pruebas', sesion_activa: true, session_version: 0,
    });
    const token = jwt.sign({ id: usuario.id, sv: 0 }, process.env.JWT_SECRET);
    const llamar = async (metodo, ruta, datos) => {
      const respuesta = await fetch('http://127.0.0.1:' + server.address().port + ruta, {
        method: metodo,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
        signal: AbortSignal.timeout(10000),
      });
      return { estado: respuesta.status, datos: await respuesta.json() };
    };
    return { id: usuario.id, llamar };
  }

  const almacen = await crearUsuario('Almacenero', 'Almacén de prueba');

  async function vendedor(numero) {
    const { id, llamar } = await crearUsuario('Vendedor', 'Vendedor ' + numero);
    const apertura = await llamar('POST', '/caja/abrir', { monto_apertura: 500 });
    assert.equal(apertura.estado, 201, JSON.stringify(apertura));
    return {
      id, llamar,
      turno: apertura.datos.id,
      consultar: idVenta => llamar('GET', '/ventas/' + idVenta),
      vender: (...productos) => llamar('POST', '/ventas', {
        operacion_id: randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 20,
        total_esperado: productos.length * 10,
        items: productos.map(({ id }) => ({ producto_id: id, cantidad: 1 })),
      }),
      devolver: (venta) => llamar('PATCH', '/ventas/' + venta.id + '/anular', {
        motivo: 'Devolución del cliente', detalles: venta.detalles.map(({ id }) => ({ id, cantidad_perdida: 0 })),
      }),
      cerrar: (efectivo) => llamar('POST', '/caja/cerrar', {
        monto_contado_efectivo: efectivo, monto_contado_yape: 0, monto_contado_plin: 0,
      }),
      historial: () => llamar('GET', '/ventas?limite=1'),
    };
  }

  async function producto(nombre, stock = 1) {
    const p = await Producto.create({ nombre, stock, precio: 10, marca: 'QA', maneja_vencimiento: false });
    const lote = await EntradaMercaderia.create({
      producto_id: p.id, cantidad: stock, cantidad_restante: stock, usuario_id: almacen.id,
    });
    return {
      id: p.id,
      verificarStock: async (saldo) => {
        assert.equal((await p.reload()).stock, saldo);
        assert.equal((await lote.reload()).cantidad_restante, saldo);
        assert.equal(Number(await ConsumoLote.sum('cantidad', { where: { entrada_id: lote.id } })), stock - saldo);
      },
    };
  }

  await t.test('migrar dos veces conserva las ventas antiguas sin atribuirles datos actuales', async () => {
    const { migrar } = require('../scripts/migrar_historial_ventas');
    const p = await producto('Producto histórico');
    const v = await Venta.create({ usuario_id: almacen.id, metodo_pago: 'Efectivo', monto_total: 10 });
    await DetalleVenta.create({ venta_id: v.id, producto_id: p.id, cantidad: 1, precio_unitario: 10, subtotal: 10 });
    const tabla = sequelize.getQueryInterface();
    await tabla.removeColumn('ventas', 'emision');
    await tabla.removeColumn('detalle_ventas', 'producto_original');
    assert.equal((await migrar(sequelize)).columnas, 0);
    assert.equal((await migrar(sequelize, true)).columnas, 2);
    assert.equal((await migrar(sequelize, true)).columnas, 2);
    const registro = await Venta.findByPk(v.id, { include: ['usuario', { association: 'detalles', include: ['producto'] }] });
    assert.equal(registro.emision, null);
    assert.equal(registro.detalles[0].producto_original, null);
    const historico = require('../presenters/venta.presenter').presentarVenta(registro);
    assert.equal(historico.emision, null);
    assert.equal(historico.detalles[0].producto.nombre, 'Producto histórico');
    assert.equal(Number(historico.monto_total), 10);
  });

  await t.test('las primeras dos ventas de artículos distintos reciben boletas consecutivas', async () => {
    const [uno, dos] = await Promise.all([vendedor(1), vendedor(2)]);
    const arroz = await producto('Arroz');
    const leche = await producto('Leche');
    // Permite que ambas transacciones lean la configuración inicial antes de escribirla.
    const pausa = await sequelize.transaction();
    let ventas;
    try {
      await sequelize.query('LOCK TABLE configuracion IN SHARE MODE', { transaction: pausa });
      ventas = Promise.all([uno.vender(arroz), dos.vender(leche)]);
      await esperar(300);
    } finally {
      await pausa.rollback();
    }
    const respuestas = await ventas;
    assert.deepEqual(respuestas.map((r) => r.estado), [201, 201], JSON.stringify(respuestas));
    assert.deepEqual(respuestas.map((r) => r.datos.numero_comprobante).sort(), [1, 2]);
    assert.equal((await Configuracion.findByPk(1)).correlativo_boleta, 2);
    await arroz.verificarStock(0);
    await leche.verificarStock(0);
  });

  await t.test('solo una caja cobra la última unidad y ambas cierran con el efectivo exacto', async () => {
    const vendedores = await Promise.all([vendedor(1), vendedor(2)]);
    const cafe = await producto('Café');
    const ventas = await Promise.all(vendedores.map((v) => v.vender(cafe)));
    assert.deepEqual(ventas.map((r) => r.estado).sort(), [201, 400], JSON.stringify(ventas));
    assert.match(ventas.find((r) => r.estado === 400).datos.mensaje, /stock/i);
    const indice = ventas.findIndex((r) => r.estado === 201);
    const ganador = vendedores[indice];
    const venta = ventas[indice].datos;
    assert.equal(venta.usuario.id, ganador.id);
    assert.equal(venta.turno_id, ganador.turno);
    assert.equal(Number(venta.vuelto), 10);
    assert.equal(await DetalleVenta.count({ where: { producto_id: cafe.id } }), 1);
    await cafe.verificarStock(0);

    const cierres = await Promise.all(vendedores.map((v) => v.cerrar(v === ganador ? 510 : 500)));
    for (const [i, cierre] of cierres.entries()) {
      assert.equal(cierre.estado, 200, JSON.stringify(cierre));
      assert.equal(cierre.datos.monto_esperado_efectivo, i === indice ? 510 : 500);
      assert.equal(cierre.datos.diferencia_efectivo, 0);
      const cobros = cierre.datos.movimientos.filter((m) => m.tipo === 'Venta');
      assert.deepEqual(cobros.map((m) => [m.venta_id, m.monto]), i === indice ? [[venta.id, 10]] : []);
    }
  });

  await t.test('dos devoluciones de la misma boleta reponen y reembolsan una sola vez', async () => {
    const uno = await vendedor(1);
    const aceite = await producto('Aceite');
    const venta = await uno.vender(aceite);
    assert.equal(venta.estado, 201, JSON.stringify(venta));
    const resultados = await Promise.all([uno.devolver(venta.datos), uno.devolver(venta.datos)]);
    assert.deepEqual(resultados.map((r) => r.estado).sort(), [200, 400], JSON.stringify(resultados));
    assert.match(resultados.find((r) => r.estado === 400).datos.mensaje, /ya fue anulada/i);
    assert.equal((await Venta.findByPk(venta.datos.id)).estado, 'Anulada');
    await aceite.verificarStock(1);
    const reembolsos = await MovimientoCaja.findAll({ where: { venta_id: venta.datos.id, tipo: 'ReembolsoVenta' } });
    assert.deepEqual(reembolsos.map((m) => [m.turno_id, Number(m.monto)]), [[uno.turno, 10]]);
    assert.equal((await uno.cerrar(500)).estado, 200);
  });

  await t.test('la devolución con reposición espera a que se reactive el producto agotado', async () => {
    const dos = await vendedor(2);
    const sal = await producto('Sal');
    const venta = await dos.vender(sal);
    assert.equal(venta.estado, 201, JSON.stringify(venta));
    const ruta = '/productos/' + sal.id;
    assert.equal((await almacen.llamar('PATCH', ruta + '/desactivar')).estado, 200);
    const devolucion = await dos.devolver(venta.datos);
    const ficha = await Producto.findByPk(sal.id);
    const boleta = await Venta.findByPk(venta.datos.id);
    const reembolsos = await MovimientoCaja.count({ where: { venta_id: boleta.id, tipo: 'ReembolsoVenta' } });
    assert.deepEqual([devolucion.estado, ficha.activo, ficha.stock, boleta.estado, reembolsos],
      [409, false, 0, 'Completada', 0]);
    assert.match(devolucion.datos.mensaje, /Sal.*inactivo.*react[ií]v/i);
    await sal.verificarStock(0);
    assert.equal((await almacen.llamar('PATCH', ruta + '/reactivar')).estado, 200);
    assert.equal((await dos.devolver(venta.datos)).estado, 200);
    await sal.verificarStock(1);
    assert.equal((await dos.cerrar(500)).estado, 200);
  });

  await t.test('un cambio de vencimiento tras agotar el stock no devuelve un lote incompatible', async () => {
    const uno = await vendedor(1);
    const harina = await producto('Harina');
    const venta = await uno.vender(harina);
    assert.equal(venta.estado, 201);
    const cambiar = (valor) => almacen.llamar('PUT', '/productos/' + harina.id, { maneja_vencimiento: valor });
    assert.equal((await cambiar(true)).estado, 200);
    const respuesta = await uno.devolver(venta.datos);
    assert.equal(respuesta.estado, 409);
    assert.match(respuesta.datos.mensaje, /vencimiento/i);
    await harina.verificarStock(0);
    assert.equal(await MovimientoCaja.count({ where: { venta_id: venta.datos.id, tipo: 'ReembolsoVenta' } }), 0);
    assert.equal((await Venta.findByPk(venta.datos.id)).estado, 'Completada');
    assert.equal((await cambiar(false)).estado, 200);
    assert.equal((await uno.devolver(venta.datos)).estado, 200);
    await harina.verificarStock(1);
    assert.equal((await uno.cerrar(500)).estado, 200);
  });

  await t.test('dos carritos en orden inverso generan una sola venta por vendedor en su historial', async () => {
    const vendedores = await Promise.all([vendedor(1), vendedor(2)]);
    const pan = await producto('Pan', 2);
    const queso = await producto('Queso', 2);
    const ventas = await Promise.all([vendedores[0].vender(pan, queso), vendedores[1].vender(queso, pan)]);
    assert.deepEqual(ventas.map((r) => r.estado), [201, 201], JSON.stringify(ventas));
    assert.notEqual(ventas[0].datos.numero_comprobante, ventas[1].datos.numero_comprobante);
    await pan.verificarStock(0);
    await queso.verificarStock(0);
    const historiales = await Promise.all(vendedores.map((v) => v.historial()));
    for (const [i, historial] of historiales.entries()) {
      assert.equal(historial.estado, 200, JSON.stringify(historial));
      assert.deepEqual(historial.datos.data.map((v) => v.id), [ventas[i].datos.id]);
      assert.equal(historial.datos.data[0].detalles.length, 2);
      assert.equal(historial.datos.pagination.total, 1);
      assert.equal(historial.datos.pagination.totalPaginas, 1);
    }
  });

  await t.test('dos cierres simultáneos conservan un único arqueo', async () => {
    const dos = await vendedor(2);
    const cierres = await Promise.all([dos.cerrar(500), dos.cerrar(500)]);
    assert.deepEqual(cierres.map((r) => r.estado).sort(), [200, 404], JSON.stringify(cierres));
    const turno = await Turno.findByPk(dos.turno);
    assert.equal(turno.estado, 'Cerrado');
    assert.equal(Number(turno.monto_esperado_efectivo), 500);
    assert.equal(Number(turno.diferencia_efectivo), 0);
  });

  await t.test('el historial conserva los datos del cobro tras cambiar empresa, tasa, vendedor y producto', async () => {
    const uno = await vendedor(1);
    const item = await producto('Galletas', 2);
    const config = await Configuracion.findByPk(1);
    await config.update({ nombre_empresa: 'Tienda original', direccion: 'Av. Uno', ruc: '20111111111',
      telefono: '900000001', serie_boleta: 'B004', igv: 18, qr_pago: 'QR de prueba' });
    const ruta = '/productos/' + item.id;
    assert.equal((await almacen.llamar('PUT', ruta, { codigo_barras: '012345' })).estado, 200);
    const venta = await uno.vender(item);
    assert.equal(venta.estado, 201);
    await config.update({ nombre_empresa: 'Otra empresa', direccion: 'Av. Dos', ruc: '20222222222',
      telefono: '900000002', serie_boleta: 'B005', igv: 0 });
    await Usuario.update({ nombre: 'Otro nombre' }, { where: { id: uno.id } });
    assert.equal((await almacen.llamar('PUT', ruta, {
      nombre: 'Galletas nuevas', marca: 'Cambio', codigo_barras: '654321',
    })).estado, 200);
    const original = venta.datos;
    const historico = (await uno.consultar(original.id)).datos;
    assert.equal(historico.detalles[0].producto.nombre, 'Galletas');
    assert.equal(historico.detalles[0].producto.marca, 'QA');
    assert.equal(historico.detalles[0].producto.codigo_barras, '012345');
    assert.equal(historico.usuario.nombre, 'Vendedor 1');
    assert.equal(historico.serie_comprobante, 'B004');
    assert.deepEqual(historico.emision, {
      empresa: { nombre: 'Tienda original', direccion: 'Av. Uno', ruc: '20111111111', telefono: '900000001' },
      igv_porcentaje: 18, base_centimos: 847, igv_centimos: 153,
    });
    assert.deepEqual(historico.emision, original.emision);
    const listado = (await uno.historial()).datos.data[0];
    assert.deepEqual(listado.detalles, original.detalles);
    assert.deepEqual(listado.emision, original.emision);
    const otra = (await uno.vender(item)).datos;
    assert.equal(otra.emision.empresa.nombre, 'Otra empresa');
    assert.equal(otra.emision.igv_porcentaje, 0);
    assert.equal(otra.emision.igv_centimos, 0);
    assert.equal(otra.emision.base_centimos, 1000);
    assert.equal(otra.detalles[0].producto.nombre, 'Galletas nuevas');
    const anulacion = await uno.devolver(original);
    assert.equal(anulacion.estado, 200);
    assert.equal(anulacion.datos.estado, 'Anulada');
    assert.deepEqual(anulacion.datos.emision, original.emision);
    assert.deepEqual(anulacion.datos.detalles, original.detalles);
    await item.verificarStock(1);
  });

  await t.test('el impuesto mixto sobrevive a una edición y cada serie reanuda su numeración', async () => {
    const caja = await vendedor(9);
    const config = await Configuracion.findByPk(1);
    await config.update({ serie_boleta: 'BA01', igv: 18 });
    const a = await producto('Gravado', 3);
    const b = await producto('Exonerado', 1);
    const c = await producto('Inafecto', 1);
    await Producto.update({ afectacion_igv: '20' }, { where: { id: b.id } });
    await Producto.update({ afectacion_igv: '30' }, { where: { id: c.id } });
    const compra = await caja.llamar('POST', '/ventas', {
      operacion_id: randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 30, total_esperado: 30,
      items: [a, b, c].map(p => ({ producto_id: p.id, cantidad: 1 })),
    });
    assert.equal(compra.estado, 201, JSON.stringify(compra));
    assert.equal(compra.datos.numero_comprobante, 1);
    assert.equal(compra.datos.emision.igv_centimos, 153);
    assert.equal(compra.datos.emision.base_centimos, 2847);
    await Producto.update({ afectacion_igv: '10' }, { where: { id: b.id } });
    const copia = (await caja.consultar(compra.datos.id)).datos;
    assert.deepEqual(copia.detalles.map(d => d.tributo.codigo), ['10', '20', '30']);
    assert.deepEqual(copia.detalles.map(d => d.tributo.igv_centimos), [153, 0, 0]);
    assert.equal((await caja.devolver(copia)).estado, 200);
    await config.update({ serie_boleta: 'BA02' });
    assert.equal((await caja.vender(a)).datos.numero_comprobante, 1);
    await config.update({ serie_boleta: 'BA01' });
    assert.equal((await caja.vender(a)).datos.numero_comprobante, 2);
  });

  await t.test('dos cajas facturan simultáneamente y el comprador queda vinculado una sola vez', async () => {
    const cajas = await Promise.all([vendedor(10), vendedor(11)]);
    const productos = await Promise.all([producto('Pera'), producto('Manzana')]);
    const clientes = { cliente_ruc: '20999999990', cliente_razon_social: 'Comercial Demo SAC', cliente_direccion: 'Jr. Uno 125' };
    const respuestas = await Promise.all(cajas.map((caja, i) => caja.llamar('POST', '/ventas', {
      operacion_id: randomUUID(), tipo_comprobante: 'Factura', ...clientes, metodo_pago: 'Efectivo',
      total_esperado: 10, monto_recibido: 10, items: [{ producto_id: productos[i].id, cantidad: 1 }],
    })));
    assert.deepEqual(respuestas.map(r => r.estado), [201, 201], JSON.stringify(respuestas));
    assert.deepEqual(respuestas.map(r => r.datos.numero_comprobante).sort(), [1, 2]);
    assert.equal(respuestas[0].datos.cliente.id, respuestas[1].datos.cliente.id);
    assert.equal(respuestas[0].datos.serie_comprobante, 'F001');
    const { crearPDF } = await import('../../client/src/utils/pdfSimulado.js');
    assert.equal(crearPDF(respuestas[0].datos).getNumberOfPages(), 1);
  });
});
