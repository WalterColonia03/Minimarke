const { fichaVenta } = require('../utils/fichaVenta');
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
    sequelize, Usuario, Producto, Proveedor, EntradaMercaderia, ConsumoLote, Venta, DetalleVenta,
    Turno, MovimientoCaja, Configuracion,
  } = require('../models');
  conexion = sequelize;
  await sequelize.sync();
  t.mock.method(require('../services/consulta.service'), 'consultarRucSunat', async ruc => ({ ruc, razon_social: 'Comercial Demo SAC', direccion: 'Jr. Uno 125' }));
  const app = express();
  app.use(express.json());
  app.use('/inventario', require('../routes/inventario.routes'));
  app.use('/usuarios', require('../routes/usuario.routes'));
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
      vender: async (...productos) => llamar('POST', '/ventas', {
        turno_id: apertura.datos.id,
        operacion_id: randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 20,
        total_esperado: productos.length * 10,
        items: await Promise.all(productos.map(async ({ id }) => ({ producto_id: id, cantidad: 1, ficha_venta: fichaVenta(await Producto.findByPk(id)) }))),
      }),
      devolver: (venta) => llamar('PATCH', '/ventas/' + venta.id + '/anular', {
        motivo: 'Devolución del cliente', detalles: venta.detalles.map(({ id }) => ({ id, cantidad_perdida: 0 })),
      }),
      cerrar: async (efectivo) => llamar('POST', '/caja/cerrar', {
        turno_id: apertura.datos.id,
        ultimo_movimiento_id: await MovimientoCaja.max('id', { where: { turno_id: apertura.datos.id } }),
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

  await t.test('desactivar al vendedor tras validar la sesión impide cobrar y permite el arqueo por gerencia', async () => {
    const cajero = await vendedor('desactivación');
    const admin = await crearUsuario('SuperAdmin', 'Responsable de usuarios');
    const gerente = await crearUsuario('Gerente', 'Gerencia de caja');
    const articulo = await producto('Pan de desactivación');
    const ruta = '/usuarios/' + cajero.id;
    let respuesta;
    Usuario.addHook('beforeFind', 'desactivarAntesDeCobrar', async opciones => {
      if (opciones.lock && opciones.where.id === cajero.id) {
        Usuario.removeHook('beforeFind', 'desactivarAntesDeCobrar');
        respuesta = await admin.llamar('PATCH', ruta + '/desactivar', {});
      }
    });
    try {
      const intento = await cajero.vender(articulo);
      assert.equal(respuesta?.estado, 200, JSON.stringify(respuesta));
      assert.equal(intento.estado, 401, JSON.stringify(intento));
    } finally {
      Usuario.removeHook('beforeFind', 'desactivarAntesDeCobrar');
    }
    assert.equal(await Venta.count({ where: { turno_id: cajero.turno } }), 0);
    await articulo.verificarStock(1);
    const cierre = await gerente.llamar('PATCH', '/caja/' + cajero.turno + '/cerrar-forzado', {
      motivo: 'Cuenta desactivada durante el turno', monto_contado_efectivo: 500,
      monto_contado_yape: 0, monto_contado_plin: 0,
      ultimo_movimiento_id: await MovimientoCaja.max('id', { where: { turno_id: cajero.turno } }),
    });
    assert.equal(cierre.estado, 200, JSON.stringify(cierre));
    assert.equal((await admin.llamar('PATCH', ruta + '/reactivar', {})).estado, 200);
    const cuenta = await Usuario.findByPk(cajero.id);
    assert.equal(cuenta.session_version, 1);
    await cuenta.update({ sesion_activa: true });
    assert.equal((await cajero.historial()).estado, 401);
  });

  await t.test('una devolución exige decidir cada línea y descarta productos vencidos', async () => {
    const vendedorPrueba = await vendedor('caducidad');
    const articulo = await producto('Queso de caducidad');
    await Producto.update({ maneja_vencimiento: true }, { where: { id: articulo.id } });
    const lotes = { where: { producto_id: articulo.id } };
    await EntradaMercaderia.update({ fecha_vencimiento: '2099-01-01' }, lotes);
    const venta = (await vendedorPrueba.vender(articulo)).datos;
    const linea = { id: venta.detalles[0].id, cantidad_perdida: 1 };
    const devolver = detalles => vendedorPrueba.llamar('PATCH', '/ventas/' + venta.id + '/anular', {
      motivo: 'Producto vencido', detalles,
    });
    for (const detalles of [[linea, linea], [{ ...linea, cantidad_perdida: null }],
      [{ ...linea, motivo_perdida: 'Otro' }], [{ ...linea, motivo_perdida: 'Dañado', motivo_perdida_detalle: 'x'.repeat(256) }]]) {
      assert.equal((await devolver(detalles)).estado, 400);
    }
    await EntradaMercaderia.update({ fecha_vencimiento: '2020-01-01' }, lotes);
    assert.equal((await vendedorPrueba.devolver(venta)).estado, 409);
    assert.equal((await Venta.findByPk(venta.id)).estado, 'Completada');
    assert.equal(await MovimientoCaja.count({ where: { venta_id: venta.id } }), 1);
    assert.equal((await devolver([{ ...linea, motivo_perdida: 'Vencido' }])).estado, 200);
    await articulo.verificarStock(0);
    assert.equal((await vendedorPrueba.cerrar(500)).estado, 200);
  });

  await t.test('dos devoluciones de la misma boleta reponen y reembolsan una sola vez', async () => {
    const uno = await vendedor(1);
    const aceite = await producto('Aceite');
    const venta = await uno.vender(aceite);
    assert.equal(venta.estado, 201, JSON.stringify(venta));
    const previa = await uno.llamar('GET', '/ventas/' + venta.datos.id + '/reembolso');
    assert.equal(previa.estado, 200);
    assert.equal(previa.datos.turno_id, uno.turno);
    assert.equal(previa.datos.devoluciones.Efectivo, 10);
    const otroTurno = await uno.llamar('PATCH', '/ventas/' + venta.datos.id + '/anular', {
      turno_id: uno.turno + 1, motivo: 'Cambio de turno',
      detalles: [{ id: venta.datos.detalles[0].id, cantidad_perdida: 0 }],
    });
    assert.equal(otroTurno.estado, 409);
    const resultados = await Promise.all([uno.devolver(venta.datos), uno.devolver(venta.datos)]);
    assert.equal((await uno.llamar('GET', '/ventas/' + venta.datos.id + '/reembolso')).estado, 409);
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
      turno_id: caja.turno,
      items: await Promise.all([a, b, c].map(async p => ({
        producto_id: p.id, cantidad: 1, ficha_venta: fichaVenta(await Producto.findByPk(p.id)),
      }))),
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
    const respuestas = await Promise.all(cajas.map(async (caja, i) => caja.llamar('POST', '/ventas', {
      turno_id: caja.turno,
      operacion_id: randomUUID(), tipo_comprobante: 'Factura', ...clientes, metodo_pago: 'Efectivo',
      total_esperado: 10, monto_recibido: 10, items: [{ producto_id: productos[i].id, cantidad: 1, ficha_venta: fichaVenta(await Producto.findByPk(productos[i].id)) }],
    })));
    assert.deepEqual(respuestas.map(r => r.estado), [201, 201], JSON.stringify(respuestas));
    assert.deepEqual(respuestas.map(r => r.datos.numero_comprobante).sort(), [1, 2]);
    assert.equal(respuestas[0].datos.cliente.id, respuestas[1].datos.cliente.id);
    assert.equal(respuestas[0].datos.serie_comprobante, 'F001');
    const { crearPDF } = await import('../../client/src/utils/pdfSimulado.js');
    assert.equal(crearPDF(respuestas[0].datos).getNumberOfPages(), 1);
  });

  await t.test('cambios de precio compensados o de IGV requieren revisar el carrito sin mover caja ni stock', async () => {
    const caja = await vendedor(12);
    const productos = [await producto('Pan de prueba'), await producto('Fruta de prueba')];
    const filas = async () => Promise.all(productos.map(async p => ({
      producto_id: p.id, cantidad: 1, ficha_venta: fichaVenta(await Producto.findByPk(p.id)),
    })));
    const original = { turno_id: caja.turno, operacion_id: randomUUID(), metodo_pago: 'Efectivo',
      total_esperado: 20, monto_recibido: 20, items: await filas() };
    const cobrar = documento => caja.llamar('POST', '/ventas', documento);
    const cambiar = (i, datos) => Producto.update(datos, { where: { id: productos[i].id } });
    await cambiar(0, { precio: 9 });
    await cambiar(1, { precio: 11 });
    const precios = await cobrar(original);
    assert.equal(precios.estado, 409);
    assert.match(precios.datos.mensaje, /ficha/);
    const corregido = { ...original, items: await filas() };
    await cambiar(1, { afectacion_igv: '20' });
    assert.equal((await cobrar(corregido)).estado, 409);
    for (const p of productos) await p.verificarStock(1);
    assert.equal(await MovimientoCaja.count({ where: { turno_id: caja.turno, tipo: 'Venta' } }), 0);
    const final = { ...original, items: await filas() };
    const respuesta = await cobrar(final);
    assert.equal(respuesta.estado, 201, JSON.stringify(respuesta));
    assert.equal((await cobrar(final)).datos.id, respuesta.datos.id);
    for (const p of productos) await p.verificarStock(0);
    assert.equal(await MovimientoCaja.count({ where: { turno_id: caja.turno, tipo: 'Venta' } }), 1);
  });

  await t.test('una pantalla del turno cerrado no cobra en la siguiente apertura', async () => {
    const caja = await vendedor(13);
    const p = await producto('Té');
    const linea = { producto_id: p.id, cantidad: 1, ficha_venta: fichaVenta(await Producto.findByPk(p.id)) };
    const cobrar = datos => caja.llamar('POST', '/ventas', {
      operacion_id: randomUUID(), metodo_pago: 'Efectivo', total_esperado: 10, monto_recibido: 10,
      turno_id: caja.turno, items: [linea], ...datos,
    });
    assert.equal((await cobrar({ items: [linea, linea] })).estado, 400);
    assert.equal((await caja.cerrar(500)).estado, 200);
    const siguiente = await caja.llamar('POST', '/caja/abrir', { monto_apertura: 500 });
    assert.equal(siguiente.estado, 201);
    assert.equal((await cobrar({})).estado, 409);
    await p.verificarStock(1);
    const venta = await cobrar({ turno_id: siguiente.datos.id });
    assert.equal(venta.estado, 201);
    assert.equal(venta.datos.turno_id, siguiente.datos.id);
  });

  await t.test('seis cuentas concilian la solicitud, el lote y dos ventas hasta la aprobación del arqueo', async () => {
    const [admin, superadmin, gerente, uno, dos] = await Promise.all([
      crearUsuario('Administrador', 'Administración'), crearUsuario('SuperAdmin', 'Dirección'),
      crearUsuario('Gerente', 'Gerencia'), vendedor(14), vendedor(15),
    ]);
    const ok = async (peticion, estado = 200) => {
      const r = await peticion;
      assert.equal(r.estado, estado, JSON.stringify(r));
      return r.datos;
    };
    const articulo = await ok(admin.llamar('POST', '/productos', {
      nombre: 'Tostadas integrales', marca: 'Costa', precio: 10, maneja_vencimiento: false,
    }), 201);
    const proveedor = await Proveedor.create({ nombre: 'Distribuidora QA', ruc: '20999999990' });
    const solicitudes = '/inventario/solicitudes';
    const pedido = await ok(almacen.llamar('POST', solicitudes, {
      producto_id: articulo.id, cantidad: 2, proveedor_id: proveedor.id,
    }), 201);
    const desactivar = () => superadmin.llamar('PATCH', '/productos/' + articulo.id + '/desactivar');
    await ok(desactivar(), 409);
    const ruta = solicitudes + '/' + pedido.id;
    await ok(gerente.llamar('PATCH', ruta + '/aprobar', { fecha_estimada: require('../utils/fechas').hoyPeru() }));
    const recibir = actor => actor.llamar('PATCH', ruta + '/completar', {
      cantidad_recibida: 2, costo_unitario: 4, codigo_lote: 'QA-220',
    });
    const resultados = await Promise.all([recibir(almacen), recibir(admin)]);
    assert.deepEqual(resultados.map(r => r.estado).sort(), [200, 409], JSON.stringify(resultados));
    await ok(desactivar(), 409);
    const lote = await EntradaMercaderia.findOne({ where: { solicitud_id: pedido.id } });
    assert.equal(lote.cantidad_restante, 2);
    const cobrar = async actor => {
      const productos = await ok(actor.llamar('GET', '/productos/activos'));
      const p = productos.find(p => p.id === articulo.id);
      assert.ok(p?.ficha_venta);
      return ok(actor.llamar('POST', '/ventas', {
        turno_id: actor.turno, operacion_id: randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 10, total_esperado: 10,
        items: [{ producto_id: p.id, ficha_venta: p.ficha_venta, cantidad: 1 }],
      }), 201);
    };
    const tickets = await Promise.all([cobrar(uno), cobrar(dos)]);
    assert.notEqual(tickets[0].numero_comprobante, tickets[1].numero_comprobante);
    assert.equal((await lote.reload()).cantidad_restante, 0);
    assert.equal((await Producto.findByPk(articulo.id)).stock, 0);
    assert.equal(await ConsumoLote.count({ where: { entrada_id: lote.id } }), 2);
    await ok(desactivar());
    for (const cajero of [uno, dos]) {
      const activo = await ok(cajero.llamar('GET', '/caja/activo'));
      const cierre = await ok(cajero.llamar('POST', '/caja/cerrar', {
        turno_id: activo.id, ultimo_movimiento_id: activo.ultimo_movimiento_id,
        monto_contado_efectivo: 510, monto_contado_yape: 0, monto_contado_plin: 0,
      }));
      assert.equal(cierre.diferencia_efectivo, 0);
      const aprobado = await ok(gerente.llamar('PATCH', '/caja/' + activo.id + '/aprobar'));
      assert.equal(aprobado.aprobador.id, gerente.id);
    }
  });
  await t.test('el arqueo conserva el saldo al devolver Plin mixto y Yape con excedente', async () => {
    const caja = await vendedor('reembolsos digitales');
    const articulo = await producto('Cacao de devolución digital', 2);
    await Configuracion.update({ qr_pago: 'QR de prueba' }, { where: { id: 1 } });
    for (const [metodo, digital, efectivo, excedente] of [['Plin', 6, 4, 0], ['Yape', 12, 0, 2]]) {
      const pago = await caja.llamar('POST', '/ventas', {
        turno_id: caja.turno, operacion_id: randomUUID(), metodo_pago: metodo,
        total_esperado: 10, monto_digital: digital, monto_efectivo: efectivo,
        devolucion_transferencia: excedente, referencia_digital: 'COBRO' + metodo,
        pago_digital_verificado: true, items: [{ producto_id: articulo.id, cantidad: 1,
          ficha_venta: fichaVenta(await Producto.findByPk(articulo.id)) }],
      });
      assert.equal(pago.estado, 201, JSON.stringify(pago));
      const ruta = '/ventas/' + pago.datos.id;
      const previa = await caja.llamar('GET', ruta + '/reembolso');
      assert.equal(previa.estado, 200);
      assert.equal(previa.datos.devoluciones[metodo], digital);
      assert.equal(previa.datos.devoluciones.Efectivo, efectivo);
      assert.equal(previa.datos.reintegroEfectivo, excedente);
      const respuesta = await caja.llamar('PATCH', ruta + '/anular', {
        turno_id: caja.turno, motivo: 'Pedido duplicado', referencia_reembolso: 'DEVUELTO' + metodo,
        detalles: [{ id: pago.datos.detalles[0].id, cantidad_perdida: 0 }],
      });
      assert.equal(respuesta.estado, 200, JSON.stringify(respuesta));
    }
    await articulo.verificarStock(2);
    const cierre = await caja.cerrar(500);
    assert.equal(cierre.estado, 200);
    assert.deepEqual(['efectivo', 'yape', 'plin'].map(m => cierre.datos['diferencia_' + m]), [0, 0, 0]);
  });

  await t.test('dos intentos de devolver un producto dejan el otro vigente al precio original', async () => {
    const caja = await vendedor('dos productos');
    const a = await producto('Arroz integral de devolución');
    const b = await producto('Lentejas de devolución');
    const venta = (await caja.vender(a, b)).datos;
    const ruta = '/ventas/' + venta.id;
    const devolver = (version, elegido) => caja.llamar('PATCH', ruta + '/anular', {
      turno_id: caja.turno, version, motivo: 'Envase dañado',
      detalles: venta.detalles.map(d => ({
        id: d.id, cantidad_devuelta: Number(d.producto.id === elegido), cantidad_perdida: 0,
      })),
    });
    await Producto.update({ precio: 18 }, { where: { id: a.id } });
    const intentos = await Promise.all([devolver(0, a.id), devolver(0, a.id)]);
    assert.deepEqual(intentos.map(r => r.estado).sort(), [200, 409]);
    const vigente = (await caja.consultar(venta.id)).datos;
    assert.equal(vigente.monto_neto, 10);
    assert.equal(vigente.estado, 'Completada');
    assert.equal(vigente.reembolsos.length, 1);
    assert.equal((await devolver(1, a.id)).estado, 400);
    await a.verificarStock(1);
    await b.verificarStock(0);
    const fin = await devolver(1, b.id);
    assert.equal(fin.datos.estado, 'Anulada');
    assert.equal(fin.datos.reembolsos.length, 2);
    await b.verificarStock(1);
    assert.equal((await caja.cerrar(500)).datos.diferencia_efectivo, 0);
  });

  await t.test('reembolsos sucesivos con Plin mixto y Yape con excedente cuadran por medio', async () => {
    const caja = await vendedor('digital parcial');
    const articulo = await producto('Leche devolución parcial', 3);
    await Configuracion.update({ qr_pago: 'QR de prueba' }, { where: { id: 1 } });
    for (const [metodo, digital, efectivo, excedente] of [['Plin', 16, 14, 0], ['Yape', 32, 0, 2]]) {
      const pago = await caja.llamar('POST', '/ventas', {
        turno_id: caja.turno, operacion_id: randomUUID(), metodo_pago: metodo,
        total_esperado: 30, monto_digital: digital, monto_efectivo: efectivo,
        devolucion_transferencia: excedente, referencia_digital: 'PARCIAL' + metodo,
        pago_digital_verificado: true, items: [{ producto_id: articulo.id, cantidad: 3,
          ficha_venta: fichaVenta(await Producto.findByPk(articulo.id)) }],
      });
      assert.equal(pago.estado, 201, JSON.stringify(pago));
      for (let version = 0; version < 3; version++) {
        const respuesta = await caja.llamar('PATCH', '/ventas/' + pago.datos.id + '/anular', {
          version, turno_id: caja.turno, motivo: 'Cambio de pedido',
          referencia_reembolso: metodo === 'Plin' && version === 0 ? undefined : 'PARDEV' + metodo + version,
          detalles: [{ id: pago.datos.detalles[0].id, cantidad_devuelta: 1, cantidad_perdida: 0 }],
        });
        assert.equal(respuesta.estado, 200, JSON.stringify(respuesta));
        assert.equal(respuesta.datos.monto_neto, 20 - version * 10);
        const op = respuesta.datos.reembolsos.at(-1);
        assert.equal(op.reintegro, version === 2 ? excedente : 0);
        assert.equal(op.pagos[metodo], (metodo === 'Plin' ? [0, 6, 10] : [10, 10, 12])[version]);
      }
    }
    await articulo.verificarStock(3);
    const cierre = await caja.cerrar(500);
    assert.deepEqual(['efectivo', 'yape', 'plin'].map(m => cierre.datos['diferencia_' + m]), [0, 0, 0]);
  });


  await t.test('dos usuarios reciben, dos cajas compiten y se devuelve solo el segundo lote', async () => {
    const [admin, gerente, superadmin, uno, dos] = await Promise.all([
      crearUsuario('Administrador', 'Administración lotes'), crearUsuario('Gerente', 'Gerencia lotes'),
      crearUsuario('SuperAdmin', 'Dirección lotes'), vendedor(75), vendedor(76),
    ]);
    const p = await Producto.create({ nombre: 'Lotes simultáneos', marca: 'QA', precio: 10, maneja_vencimiento: false });
    const proveedor = await Proveedor.create({ nombre: 'Proveedor lotes', ruc: '20100000009' });
    const s = await almacen.llamar('POST', '/inventario/solicitudes', { producto_id: p.id, cantidad: 4, proveedor_id: proveedor.id });
    const ruta = '/inventario/solicitudes/' + s.datos.id;
    assert.equal((await gerente.llamar('PATCH', ruta + '/aprobar', { fecha_estimada: require('../utils/fechas').hoyPeru() })).estado, 200);
    const recibir = actor => actor.llamar('PATCH', ruta + '/completar', {
      lotes: ['UNO', 'DOS'].map(codigo_lote => ({ codigo_lote, cantidad_recibida: 2, costo_unitario: 4 })),
    });
    assert.deepEqual((await Promise.all([recibir(admin), recibir(almacen)])).map(r => r.estado).sort(), [200, 409]);
    const entradas = await EntradaMercaderia.findAll({ where: { producto_id: p.id }, order: [['id', 'ASC']] });
    assert.equal(entradas.length, 2);
    const [primera, segunda] = entradas;
    const rutaLote = '/inventario/entradas/' + segunda.id;
    const cambiar = (actor, version, bloqueado) => actor.llamar('PATCH', rutaLote + '/bloqueo',
      { motivo: 'Control de calidad', version, bloqueado });
    const cambios = await Promise.all([cambiar(almacen, 0, true), cambiar(superadmin, 0, true)]);
    assert.deepEqual(cambios.map(r => r.estado).sort(), [200, 409]);
    const catalogo = await uno.llamar('GET', '/productos/activos');
    const articulo = catalogo.datos.find(a => a.id === p.id);
    assert.deepEqual([articulo.stock, articulo.stock_vigente, articulo.stock_vencido], [4, 2, 0]);
    const vender = caja => caja.llamar('POST', '/ventas', {
      turno_id: caja.turno, operacion_id: randomUUID(), metodo_pago: 'Efectivo', monto_recibido: 30,
      total_esperado: 30, items: [{ producto_id: p.id, cantidad: 3, ficha_venta: fichaVenta(p) }],
    });
    assert.equal((await vender(uno)).estado, 400);
    assert.equal((await cambiar(superadmin, 1, false)).estado, 200);
    const ventas = await Promise.all([vender(uno), vender(dos)]);
    const indice = ventas.findIndex(v => v.estado === 201);
    assert.notEqual(indice, -1, JSON.stringify(ventas));
    assert.ok([400, 409].includes(ventas[1 - indice].estado));
    const caja = [uno, dos][indice];
    const venta = ventas[indice].datos;
    const detalle = venta.detalles[0];
    assert.deepEqual(venta.lotes_disponibles[detalle.id].map(l => l.cantidad), [2, 1]);
    const devolver = lotes => caja.llamar('PATCH', '/ventas/' + venta.id + '/anular', {
      motivo: 'Envase roto', version: 0, turno_id: caja.turno, detalles: [{
        id: detalle.id, cantidad_devuelta: 1, cantidad_perdida: 1, motivo_perdida: 'Dañado', lotes,
      }],
    });
    const valido = { entrada_id: segunda.id, cantidad: 1, baja: 1 };
    for (const datos of [undefined, [], [valido, valido], [{ ...valido, entrada_id: 9999999 }], [{ ...valido, baja: 0 }]]) {
      assert.equal((await devolver(datos)).estado, 400);
    }
    const devueltas = await Promise.all([devolver([valido]), devolver([valido])]);
    assert.deepEqual(devueltas.map(r => r.estado).sort(), [200, 409]);
    assert.equal((await primera.reload()).cantidad_restante, 0);
    assert.equal((await segunda.reload()).cantidad_restante, 1);
    assert.equal((await p.reload()).stock, 1);
    assert.equal(await ConsumoLote.count({ where: { entrada_id: segunda.id, tipo: 'Baja' } }), 1);
    assert.equal((await caja.llamar('GET', rutaLote + '/ventas')).estado, 403);
    const traza = await almacen.llamar('GET', rutaLote + '/ventas');
    assert.equal(traza.estado, 200, JSON.stringify(traza));
    assert.deepEqual(traza.datos.map(v => [v.id, v.pendiente, v.devuelta]), [[venta.id, 0, 1]]);
    assert.equal((await caja.cerrar(520)).datos.diferencia_efectivo, 0);
    assert.equal((await [uno, dos][1 - indice].cerrar(500)).datos.diferencia_efectivo, 0);
  });
});
