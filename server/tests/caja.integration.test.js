const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { setTimeout: esperar } = require('node:timers/promises');

const origen = process.env.INVENTARIO_TEST_DATABASE_URL;

test('Arqueo concurrente y trazabilidad de caja', { skip: !origen }, async (t) => {
  const destino = new URL(origen);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(destino.hostname));
  assert.equal(destino.search, '');
  const { Client } = require('pg');
  const admin = new Client({ connectionString: destino.href });
  const base = 'caja_test_' + randomUUID().replaceAll('-', '');
  await admin.connect();
  let creada = false;
  let conexion;
  t.after(async () => {
    try {
      if (conexion) await conexion.close();
      if (creada) await admin.query('DROP DATABASE ' + base);
    } finally {
      await admin.end();
    }
  });
  await admin.query('CREATE DATABASE ' + base);
  creada = true;
  destino.pathname = '/' + base;
  process.env.DATABASE_URL = destino.href;
  process.env.DB_SSL = 'false';
  const { sequelize, Usuario, MovimientoCaja, Turno } = require('../models');
  conexion = sequelize;
  await sequelize.sync();
  const caja = require('../controllers/caja.controller');
  const [uno, dos, gerente, supervisor] = await Promise.all(['Vendedor', 'Vendedor', 'Gerente', 'SuperAdmin'].map(
    (rol, i) => Usuario.create({ rol, sesion_activa: true, nombre: rol + i, password_hash: 'prueba', email: i + '@example.test' })
  ));
  async function llamar(usuario, accion, body = {}, id) {
    const res = { codigo: 200, status(n) { this.codigo = n; return this; }, json(datos) { this.datos = datos; } };
    await caja[accion]({ usuario: { id: usuario.id, rol: usuario.rol, sessionVersion: usuario.session_version }, body, params: { id }, query: {} }, res);
    return res;
  }
  async function abrir(usuario) {
    const respuesta = await llamar(usuario, 'abrir', { monto_apertura: 500 });
    assert.equal(respuesta.codigo, 201);
    return respuesta.datos;
  }
  const cierre = turno => ({
    turno_id: turno.id, ultimo_movimiento_id: turno.movimientos.at(-1).id,
    monto_contado_efectivo: 500, monto_contado_yape: 0, monto_contado_plin: 0,
    observaciones: 'Conteo del turno',
  });

  await t.test('dos responsables no pueden sobrescribir la aprobación del arqueo', async () => {
    const turno = await abrir(uno);
    assert.equal((await llamar(uno, 'cerrar', cierre(turno))).codigo, 200);
    // Ambas peticiones se solapan antes de que se permita escribir la aprobación.
    const bloqueo = await sequelize.transaction();
    let pendientes;
    try {
      await Turno.findByPk(turno.id, { transaction: bloqueo, lock: bloqueo.LOCK.UPDATE });
      pendientes = Promise.all([gerente, supervisor].map(u => llamar(u, 'aprobar', {}, turno.id)));
      await esperar(150);
    } finally {
      await bloqueo.rollback();
    }
    const resultados = await pendientes;
    assert.deepEqual(resultados.map(r => r.codigo).sort(), [200, 409]);
    const ganador = resultados.find(r => r.codigo === 200);
    assert.equal((await Turno.findByPk(turno.id)).aprobado_por, ganador.datos.aprobador.id);
  });

  await t.test('un movimiento nuevo obliga a revisar el conteo, incluido el cierre forzado', async () => {
    const turno = await abrir(dos);
    const consulta = (await llamar(gerente, 'obtenerTurno', {}, turno.id)).datos;
    assert.equal(consulta.ultimo_movimiento_id, turno.movimientos[0].id);
    const ingreso = await llamar(dos, 'registrarMovimiento', {
      turno_id: turno.id, tipo: 'Ingreso', descripcion: 'Sencillo', monto: 10,
    });
    assert.equal(ingreso.codigo, 201);
    assert.equal((await llamar(dos, 'cerrar', cierre(turno))).codigo, 409);
    const forzado = { ...cierre(turno), ultimo_movimiento_id: consulta.ultimo_movimiento_id, motivo: 'Ausencia del cajero' };
    assert.equal((await llamar(gerente, 'cerrarForzado', forzado, turno.id)).codigo, 409);
    const activo = (await llamar(dos, 'obtenerActivo')).datos;
    assert.equal(activo.ultimo_movimiento_id, ingreso.datos.id);
    const revision = (await llamar(gerente, 'obtenerTurno', {}, turno.id)).datos;
    assert.equal(revision.ultimo_movimiento_id, activo.ultimo_movimiento_id);
    const actualizado = { ...forzado, ultimo_movimiento_id: revision.ultimo_movimiento_id, monto_contado_efectivo: 510 };
    assert.equal((await llamar(gerente, 'cerrarForzado', actualizado, turno.id)).codigo, 200);
    assert.equal((await llamar(gerente, 'aprobar', {}, turno.id)).codigo, 403);
    const historial = (await llamar(supervisor, 'historial')).datos;
    assert.equal(historial.find(t => t.id === turno.id).cerrado_por.id, gerente.id);
    assert.equal((await llamar(supervisor, 'aprobar', {}, turno.id)).codigo, 200);
  });

  await t.test('el formulario del turno anterior no afecta al siguiente ni desvía el efectivo', async () => {
    const anterior = await abrir(uno);
    assert.equal((await llamar(uno, 'cerrar', cierre(anterior))).codigo, 200);
    const actual = await abrir(uno);
    const devolucion = { turno_id: anterior.id, tipo: 'DevolucionTransferencia', metodo: 'Yape',
      monto: 10, verificado: true, operacion_id: randomUUID(), descripcion: 'Depósito equivocado', referencia_pago: 'TEST1234' };
    assert.equal((await llamar(uno, 'registrarMovimiento', devolucion)).codigo, 409);
    assert.equal((await llamar(uno, 'cerrar', cierre(anterior))).codigo, 409);
    assert.equal((await llamar(uno, 'cerrar', { ...cierre(actual), turno_id: undefined })).codigo, 400);
    assert.equal((await llamar(uno, 'cerrar', { ...cierre(actual), ultimo_movimiento_id: undefined })).codigo, 400);
    assert.equal(await MovimientoCaja.count({ where: { turno_id: actual.id } }), 1);
    assert.equal((await llamar(uno, 'cerrar', cierre(actual))).codigo, 200);
  });
});
