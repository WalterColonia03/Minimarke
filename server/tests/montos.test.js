const { fichaVenta } = require('../utils/fichaVenta');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { leerMonto } = require('../utils/numeros');

const turno = { id: 1, estado: 'Abierto', movimientos: [] };
const precios = ['0.10', '0.20'];
const ventas = [];
const movimientos = [];
const reversiones = [];
const bajas = [];
let referenciaReembolsoEnUso = false;
const modelos = {
  Usuario: { findByPk: async () => ({ activo: true, sesion_activa: true, session_version: 0, rol: 'Vendedor' }) },
  sequelize: {
    transaction: (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }),
    query: async () => referenciaReembolsoEnUso ? [{ id: 222, venta_id: 88 }] : [],
  },
  Turno: { findOne: async () => turno, findByPk: async () => turno, create: async () => turno },
  Producto: {
    findAll: async () => [],
    findByPk: async (id) => ({ id, activo: true, stock: 10, nombre: 'Producto', afectacion_igv: '10', precio: precios[id - 1] }),
  },
  Configuracion: { findByPk: async () => ({ igv: 18, serie_boleta: 'B001', serie_factura: 'F001', qr_pago: 'data:image/png;base64,AAAA', save: async () => {} }) },
  Venta: {
    max: async () => ventas.length,
    findOne: async () => null,
    findByPk: async () => ({ ...ventas.at(-1), usuario: { id: 1 }, detalles: [] }),
    create: async (venta) => {
      ventas.push({ ...venta, id: ventas.length + 1 });
      return ventas.at(-1);
    },
  },
  DetalleVenta: { bulkCreate: async (detalles) => detalles },
  MovimientoCaja: {
    findAll: async () => [{ id: 1, metodo: 'Efectivo', tipo: 'Apertura', monto: '500.00' }],
    create: async (movimiento) => movimientos.push(movimiento),
    findOne: async () => null,
  },
  BajaInventario: { create: async (baja) => { bajas.push(baja); return { id: bajas.length, ...baja }; } },
  Cliente: { findOne: async () => null, findOrCreate: async ({ defaults }) => [{ id: 1, ...defaults }, true] },
};

function simularModulo(ruta, exports) {
  const filename = require.resolve(ruta);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}

simularModulo('../models', modelos);
simularModulo('../services/consulta.service', {
  fechaNacimientoValida: require('../services/consulta.service').fechaNacimientoValida,
  consultarDniReniec: async dni => {
    if (dni !== '00112233') throw { status: 503, mensaje: 'Servicio no disponible' };
    return { dni, nombre_completo: 'Ana Pérez' };
  },
  consultarCeVerifik: async () => ({ nombre_completo: 'John Smith' }),
  consultarRucSunat: async ruc => ({ ruc, razon_social: 'Mercado Ejemplo S.A.C.', direccion: ruc === '20999999990' ? 'Av. Ejemplo 123, Lima' : null }),
});
simularModulo('../services/inventario.service', {
  calcularStockVigente: async () => 10,
  consumirStockFIFO: async () => {},
  revertirConsumo: async (args) => { reversiones.push(args); },
});

const caja = require('../controllers/caja.controller');
const { registrar, anular } = require('../controllers/venta.controller');
const producto = require('../controllers/producto.controller');
const inventario = require('../controllers/inventario.controller');

const OPERACION = '123e4567-e89b-42d3-a456-426614174000';

// El cobro exige operacion_id y, en pagos digitales, un número de operación por depósito;
// se completan por defecto para que cada prueba declare solo lo que le importa.
function completarCobro(body) {
  const completo = { operacion_id: OPERACION, turno_id: 1, ...body };
  completo.items = body.items?.map(item => ({
    ficha_venta: fichaVenta({ id: item.producto_id, nombre: 'Producto', afectacion_igv: '10', precio: precios[item.producto_id - 1] }),
    ...item,
  }));
  if (completo.monto_digital != null && completo.referencia_digital === undefined) completo.referencia_digital = 'OP000001';
  if (Array.isArray(completo.depositos_yape)) {
    completo.depositos_yape = completo.depositos_yape.map((d, i) => ({ referencia: `OP00000${i + 1}`, ...d }));
  }
  return completo;
}

async function ejecutar(controlador, cuerpo) {
  const body = controlador === registrar ? completarCobro(cuerpo)
    : controlador === caja.registrarMovimiento ? { turno_id: 1, ...cuerpo } : cuerpo;
  const res = {
    status(codigo) { this.codigo = codigo; return this; },
    json(datos) { this.datos = datos; return this; },
  };
  await controlador({ body, params: { id: 1 }, usuario: { id: 1, rol: "Vendedor", sessionVersion: 0 } }, res);
  return res;
}

const items = [1, 2].map((producto_id) => ({ producto_id, cantidad: 1 }));

test('Acepta soles enteros o con un decimal y rechaza formatos ambiguos', async () => {
  const { leerMonto: leerMontoCliente } = await import('../../client/src/utils/format.js');
  for (const leer of [leerMonto, leerMontoCliente]) {
    for (const [valor, monto] of [['0', 0], ['10', 10], ['10.1', 10.1], ['10,1', 10.1]]) {
      assert.equal(leer(valor), monto);
    }
    for (const valor of ['10.12', '10.10', '10,15', '1e3', '.5', '-10', '10.', '10.1x', '']) {
      assert.ok(Number.isNaN(leer(valor)), valor);
    }
  }
});

test('Rechaza dos decimales en caja, precios y costo unitario', async () => {
  const cierre = { turno_id: 1, ultimo_movimiento_id: 1, monto_contado_efectivo: 500.12, monto_contado_yape: 0, motivo: 'Arqueo' };
  const casos = [
    [caja.abrir, { monto_apertura: 500.12 }],
    [caja.cerrar, cierre],
    [caja.cerrarForzado, cierre],
    [caja.registrarMovimiento, { tipo: 'Ingreso', descripcion: 'Sencillo', monto: 10.15 }],
    [producto.crear, { nombre: 'Producto', marca: 'Marca', precio: 10.15 }],
    [producto.actualizar, { precio: 10.15 }],
    [inventario.registrarEntrada, { producto_id: 1, cantidad: 1, costo_unitario: 10.15 }],
    [registrar, { metodo_pago: 'Efectivo', monto_recibido: 10.15, items }],
  ];
  for (const [controlador, body] of casos) {
    const res = await ejecutar(controlador, body);
    assert.equal(res.codigo, 400, controlador.name);
    assert.match(res.datos.mensaje, /un solo decimal/, controlador.name);
  }
  assert.equal(turno.estado, 'Abierto');
});

test('Registra la apertura de caja con S/ 500.1', async (t) => {
  t.mock.method(modelos.Turno, 'findOne', async () => null);
  const apertura = { id: 2, estado: 'Abierto', movimientos: [] };
  t.mock.method(modelos.Turno, 'findByPk', async () => apertura);
  t.mock.method(modelos.Turno, 'create', async (datos) => Object.assign(apertura, datos), { times: 1 });
  const res = await ejecutar(caja.abrir, { monto_apertura: '500,1' });
  assert.equal(res.codigo, 201, res.datos.mensaje);
  assert.equal(res.datos.monto_apertura, 500.1);
  assert.equal(movimientos.at(-1).monto, 500.1);
});

test('Cobra S/ 0.3 exactos y entrega S/ 9.8 de vuelto por un pago de S/ 10.1', async () => {
  for (const [recibido, vuelto] of [[0.3, '0.00'], [10.1, '9.80']]) {
    const res = await ejecutar(registrar, {
      metodo_pago: 'Efectivo', monto_recibido: recibido, total_esperado: 0.3, items,
    });
    assert.equal(res.codigo, 201, res.datos.mensaje);
    assert.equal(res.datos.monto_total, '0.30');
    assert.equal(res.datos.vuelto, vuelto);
    assert.equal(movimientos.at(-1).monto, res.datos.monto_total);
  }
});

test('Calcula el efectivo disponible sin perder un vuelto exacto', async () => {
  const { calcularMontosCaja } = await import('../../client/src/utils/caja.js');
  const apertura = { tipo: 'Apertura', metodo: 'Efectivo', monto: '500.00' };
  const egreso = { tipo: 'Egreso', metodo: 'Efectivo', monto: '0.10' };
  const saldo = calcularMontosCaja([apertura, ...Array(7).fill(egreso)]);
  assert.equal(saldo.efectivo, 499.3);
});

test('Yape rechaza un precio histórico con dos decimales o un total distinto al mostrado', async () => {
  const body = { metodo_pago: 'Yape', monto_digital: 0.3, pago_digital_verificado: true, total_esperado: 0.3, items };
  const cantidadVentas = ventas.length;
  precios[1] = '0.25';
  try {
    const precioHistorico = await ejecutar(registrar, body);
    assert.equal(precioHistorico.codigo, 400);
    assert.match(precioHistorico.datos.mensaje, /Corrige el precio/);
    precios[1] = '0.40';
    const precioActualizado = await ejecutar(registrar, body);
    assert.equal(precioActualizado.codigo, 409);
    assert.equal(ventas.length, cantidadVentas);
  } finally {
    precios[1] = '0.20';
  }
  const pagoCorrecto = await ejecutar(registrar, body);
  assert.equal(pagoCorrecto.codigo, 201);
  assert.equal(pagoCorrecto.datos.monto_yape, '0.30');
});

test('Dos depósitos Yape confirmados se suman sin perder su detalle en caja', async () => {
  const anterior = movimientos.length;
  const res = await ejecutar(registrar, {
    metodo_pago: 'Yape', total_esperado: 0.3, items,
    depositos_yape: [{ monto: '0.1', verificado: true }, { monto: '0.2', verificado: true }],
  });
  assert.equal(res.codigo, 201, res.datos.mensaje);
  assert.equal(res.datos.monto_yape, '0.30');
  assert.deepEqual(movimientos.slice(anterior).map(({ metodo, monto }) => [metodo, monto]), [
    ['Yape', '0.10'], ['Yape', '0.20'],
  ]);
});

test('El cobro con dos Yape exige dos confirmaciones y cuadra con el efectivo y el excedente', async () => {
  const body = {
    metodo_pago: 'Yape', total_esperado: 0.3, items, monto_efectivo: '0.1',
    depositos_yape: [{ monto: '0.1', verificado: true }, { monto: '0.1', verificado: true }],
  };
  const anteriores = movimientos.length;
  for (const cambios of [
    { depositos_yape: [{ monto: '0.1', verificado: true }, { monto: '0.1', verificado: false }] },
    { depositos_yape: [{ monto: '0.10', verificado: true }, { monto: '0.1', verificado: true }] },
    { depositos_yape: [{ monto: '0.1', verificado: true }] },
    { monto_efectivo: '0' },
    { monto_efectivo: '0.2' },
    { metodo_pago: 'Plin' },
    { monto_digital: '0.2' },
  ]) {
    const res = await ejecutar(registrar, { ...body, ...cambios });
    assert.equal(res.codigo, 400);
    assert.equal(movimientos.length, anteriores);
  }

  const exacto = await ejecutar(registrar, body);
  assert.equal(exacto.codigo, 201, exacto.datos.mensaje);
  assert.equal(exacto.datos.monto_yape, '0.20');
  assert.equal(exacto.datos.monto_efectivo, '0.10');

  const conExcedente = await ejecutar(registrar, { ...body, monto_efectivo: '0.2', devolucion_transferencia: '0.1' });
  assert.equal(conExcedente.codigo, 201, conExcedente.datos.mensaje);
  const delCobro = movimientos.slice(-4);
  assert.deepEqual(delCobro.map(({ metodo, tipo, monto }) => [metodo, tipo, monto]), [
    ['Yape', 'Venta', '0.10'], ['Yape', 'Venta', '0.10'],
    ['Efectivo', 'Venta', '0.20'], ['Efectivo', 'DevolucionTransferencia', '0.10'],
  ]);
  const { calcularEsperados } = require('../services/caja.service');
  const { calcularMontosCaja } = await import('../../client/src/utils/caja.js');
  assert.deepEqual(calcularEsperados(delCobro), {
    monto_esperado_efectivo: 0.1, monto_esperado_yape: 0.2, monto_esperado_plin: 0,
  });
  assert.deepEqual(calcularMontosCaja(delCobro), { efectivo: 0.1, yape: 0.2, plin: 0 });
});

test('Una boleta de más de S/ 700 exige identificar al cliente; con carné de extranjería se emite', async () => {
  const anterior = precios[0];
  precios[0] = '800.0';
  try {
    const base = { metodo_pago: 'Efectivo', monto_recibido: 1000, items: [items[0]], tipo_comprobante: 'Boleta' };
    const sinDocumento = await ejecutar(registrar, base);
    assert.equal(sinDocumento.codigo, 400);
    assert.match(sinDocumento.datos.mensaje, /700/);

    const documentoMalo = await ejecutar(registrar, {
      ...base, cliente_tipo_documento: 'CE', cliente_numero_documento: '123', cliente_nombre: 'John Smith',
    });
    assert.equal(documentoMalo.codigo, 400);

    const sinNombre = await ejecutar(registrar, {
      ...base, cliente_tipo_documento: 'PASAPORTE', cliente_numero_documento: 'AB123456', cliente_nombre: '',
    });
    assert.equal(sinNombre.codigo, 400);

    const extranjero = await ejecutar(registrar, {
      ...base, cliente_tipo_documento: 'CE', cliente_numero_documento: '001234567', cliente_fecha_nacimiento: '1993-08-16',
    });
    assert.equal(extranjero.codigo, 201, extranjero.datos?.mensaje);
    assert.equal(ventas.at(-1).cliente_tipo_documento, 'CE');
    assert.equal(ventas.at(-1).cliente_numero_documento, '001234567');
    assert.equal(ventas.at(-1).cliente_dni, null);
  } finally {
    precios[0] = anterior;
  }
});

test('S/ 700.0 exactos se vende como boleta simple', async () => {
  const anterior = precios[0];
  precios[0] = '700.0';
  try {
    const res = await ejecutar(registrar, { metodo_pago: 'Efectivo', monto_recibido: 700, items: [items[0]] });
    assert.equal(res.codigo, 201, res.datos?.mensaje);
  } finally {
    precios[0] = anterior;
  }
});

test('Factura simulada contrasta el titular con la consulta y detecta cambios en un reintento', async (t) => {
  const base = {
    metodo_pago: 'Efectivo', monto_recibido: 0.3, items, tipo_comprobante: 'Factura',
    operacion_id: '123e4567-e89b-42d3-a456-426614170005',
    cliente_ruc: '20999999990', cliente_razon_social: 'Mercado  Ejemplo S.A.C.',
    cliente_direccion: 'Av. Ejemplo 123, Lima',
  };
  const cantidadVentas = ventas.length;
  assert.equal((await ejecutar(registrar, { ...base, cliente_razon_social: 'Otra empresa' })).codigo, 409);
  assert.equal((await ejecutar(registrar, { ...base, cliente_direccion: 'Otra calle' })).codigo, 409);
  for (const cambio of [
    { cliente_ruc: '20999999991' },
    { cliente_nombre: 'Nombre' }, { cliente_direccion: 123 },
    { cliente_tipo_documento: 'DNI' },
    { tipo_comprobante: 'Boleta' }, { tipo_comprobante: 'Otro' },
  ]) {
    assert.equal((await ejecutar(registrar, { ...base, ...cambio })).codigo, 400);
  }
  t.mock.method(modelos.Venta, 'findOne', async ({ where }) =>
    ventas.find(v => v.operacion_id === where?.operacion_id) || null);
  const cobro = await ejecutar(registrar, base);
  assert.equal(cobro.codigo, 201, cobro.datos.mensaje);
  assert.equal(cobro.datos.cliente_razon_social, 'Mercado Ejemplo S.A.C.');
  assert.equal(cobro.datos.cliente_direccion, base.cliente_direccion);
  assert.equal(cobro.datos.cliente_numero_documento, null);
  for (const cambio of [{ cliente_direccion: 'Otra calle 55' }, { cliente_razon_social: 'Otra empresa' }]) {
    assert.equal((await ejecutar(registrar, { ...base, ...cambio })).codigo, 409);
  }
  const sinDireccion = await ejecutar(registrar, {
    ...base,
    operacion_id: '123e4567-e89b-42d3-a456-426614170006',
    cliente_ruc: '20100047218', cliente_direccion: null,
  });
  assert.equal(sinDireccion.codigo, 201, sinDireccion.datos?.mensaje);
  assert.equal(sinDireccion.datos.cliente_direccion, null);
  assert.equal(ventas.length, cantidadVentas + 2);
});

test('Boleta con DNI consulta el nombre y rechaza documentos o clientes contradictorios', async (t) => {
  const base = {
    metodo_pago: 'Efectivo', monto_recibido: 0.3, items,
    cliente_tipo_documento: 'DNI', cliente_numero_documento: '00112233', cliente_nombre: 'Ana Pérez',
  };
  for (const cambio of [
    { cliente_dni: '00998877' }, { cliente_tipo_documento: 'constructor' },
    { cliente_numero_documento: '000000009' },
    { monto_digital: 1 }, { referencia_digital: 'OP1234' },
    { cliente_nombre: 12345 }, { cliente_numero_documento: '123' },
  ]) {
    assert.equal((await ejecutar(registrar, { ...base, ...cambio })).codigo, 400);
  }
  const antes = ventas.length;
  assert.equal((await ejecutar(registrar, { ...base, cliente_numero_documento: '12345678' })).codigo, 503);
  assert.equal(ventas.length, antes);
  t.mock.method(modelos.Cliente, 'findOrCreate', async () => [{ id: 1, nombre: 'ANA PÉREZ' }, false]);
  const cobro = await ejecutar(registrar, base);
  assert.equal(cobro.codigo, 201, cobro.datos.mensaje);
  assert.equal(cobro.datos.cliente_dni, '00112233');
  assert.equal(cobro.datos.cliente_nombre, 'Ana Pérez');
  assert.equal((await ejecutar(registrar, { ...base, cliente_nombre: 'Otra Persona' })).codigo, 409);
});

test('El cobro exige operacion_id y un número de operación distinto por depósito digital', async () => {
  const sinOperacion = { metodo_pago: 'Efectivo', monto_recibido: 1, items };
  const llamada = { body: sinOperacion, params: { id: 1 }, usuario: { id: 1, rol: "Vendedor", sessionVersion: 0 } };
  const res = { status(c) { this.codigo = c; return this; }, json(d) { this.datos = d; return this; } };
  await registrar(llamada, res);
  assert.equal(res.codigo, 400);

  const sinReferencia = await ejecutar(registrar, {
    metodo_pago: 'Yape', monto_digital: 0.3, pago_digital_verificado: true, referencia_digital: '', total_esperado: 0.3, items,
  });
  assert.equal(sinReferencia.codigo, 400);

  const repetida = await ejecutar(registrar, {
    metodo_pago: 'Yape', total_esperado: 0.3, items,
    depositos_yape: [{ monto: '0.1', verificado: true, referencia: 'ABC12345' }, { monto: '0.2', verificado: true, referencia: 'ABC12345' }],
  });
  assert.equal(repetida.codigo, 400);
});

test('No devuelve una venta anterior si se reintenta el mismo ID con otros datos', async (t) => {
  t.mock.method(modelos.Venta, 'findOne', async ({ where }) => {
    if (where?.operacion_id) return ventas.find((venta) => venta.operacion_id === where.operacion_id) || null;
    return null;
  });
  const operacion_id = '123e4567-e89b-42d3-a456-426614170001';
  const base = { operacion_id, metodo_pago: 'Efectivo', monto_recibido: 0.3, total_esperado: 0.3, items };
  const antes = ventas.length;
  const primera = await ejecutar(registrar, base);
  assert.equal(primera.codigo, 201);
  assert.equal(ventas.length, antes + 1);

  const distinta = await ejecutar(registrar, { ...base, monto_recibido: 0.4 });
  assert.equal(distinta.codigo, 409);
  assert.match(distinta.datos.mensaje, /otros datos/);
  assert.equal(ventas.length, antes + 1);
});

test('La devolución de transferencia registra referencia, es idempotente y rechaza cambios', async (t) => {
  let nuevoId = 100;
  t.mock.method(modelos.MovimientoCaja, 'findOne', async ({ where }) => {
    if (where?.operacion_id) return movimientos.find((mov) => mov.operacion_id === where.operacion_id) || null;
    if (where?.referencia_pago) return movimientos.find((mov) =>
      ['Venta', 'Ingreso'].includes(mov.tipo) && ['Yape', 'Plin'].includes(mov.metodo)
      && mov.referencia_pago === where.referencia_pago
    ) || null;
    return null;
  });
  t.mock.method(modelos.MovimientoCaja, 'create', async (mov) => {
    const guardado = { id: ++nuevoId, ...mov };
    movimientos.push(guardado);
    return guardado;
  });
  t.mock.method(modelos.Venta, 'findOne', async () => null);

  const body = {
    tipo: 'DevolucionTransferencia', metodo: 'Yape', monto: 10,
    descripcion: 'Transferencia recibida por error', referencia_pago: 'ABC12345',
    verificado: true, operacion_id: '123e4567-e89b-42d3-a456-426614170002',
  };
  const antes = movimientos.length;
  const primera = await ejecutar(caja.registrarMovimiento, body);
  assert.equal(primera.codigo, 201, primera.datos?.mensaje);
  assert.deepEqual(movimientos.slice(antes).map(({ tipo, metodo, referencia_pago }) => [tipo, metodo, referencia_pago]), [
    ['Ingreso', 'Yape', 'ABC12345'],
    ['DevolucionTransferencia', 'Efectivo', 'ABC12345'],
  ]);

  const exacta = await ejecutar(caja.registrarMovimiento, body);
  assert.equal(exacta.codigo, 201);
  const cambiada = await ejecutar(caja.registrarMovimiento, { ...body, monto: 11 });
  assert.equal(cambiada.codigo, 409);
  const referenciaRepetida = await ejecutar(caja.registrarMovimiento, {
    ...body, operacion_id: '123e4567-e89b-42d3-a456-426614170003',
  });
  assert.equal(referenciaRepetida.codigo, 409);
  assert.equal(movimientos.length, antes + 2);
});

test('Anular una venta Yape devuelve por Yape (no por caja) y separa unidades perdidas de las repuestas', async (t) => {
  const venta = {
    id: 9, usuario_id: 1, turno_id: 1, estado: 'Completada', monto_total: '50.00',
    detalles: [{ id: 31, producto_id: 1, cantidad: 5, precio_unitario: '10.00', producto: { id: 1, nombre: 'Producto' } }],
    usuario: { id: 1, nombre: 'Cajero' },
    save: async () => {},
  };
  t.mock.method(modelos.Venta, 'findByPk', async () => venta);
  t.mock.method(modelos.Producto, 'findAll', async () => [{ id: 1, nombre: 'Producto', activo: true }]);
  t.mock.method(modelos.MovimientoCaja, 'findAll', async () => [
    { turno_id: 1, tipo: 'Venta', metodo: 'Yape', monto: '50.00' },
    { turno_id: 1, tipo: 'Apertura', metodo: 'Efectivo', monto: '500.00' },
  ]);
  const antes = movimientos.length;
  reversiones.length = 0;

  const sinReferencia = await ejecutar(anular, { motivo: 'Cliente devolvió', detalles: [{ id: 31, cantidad_perdida: 2, motivo_perdida: 'Dañado' }] });
  assert.equal(sinReferencia.codigo, 400);
  assert.equal(movimientos.length, antes);

  const motivoInvalido = await ejecutar(anular, {
    motivo: 'Cliente devolvió', referencia_reembolso: 'REF123456', detalles: [{ id: 31, cantidad_perdida: 2, motivo_perdida: 'Robo o faltante' }],
  });
  assert.equal(motivoInvalido.codigo, 400);

  const exceso = await ejecutar(anular, {
    motivo: 'Cliente devolvió', referencia_reembolso: 'REF123456', detalles: [{ id: 31, cantidad_perdida: 6, motivo_perdida: 'Dañado' }],
  });
  assert.equal(exceso.codigo, 400);

  referenciaReembolsoEnUso = true;
  const referenciaDuplicada = await ejecutar(anular, {
    motivo: 'Cliente devolvió', referencia_reembolso: 'REF123456', detalles: [{ id: 31, cantidad_perdida: 2, motivo_perdida: 'Dañado' }],
  });
  referenciaReembolsoEnUso = false;
  assert.equal(referenciaDuplicada.codigo, 409);
  assert.equal(movimientos.length, antes);

  const res = await ejecutar(anular, {
    motivo: 'Cliente devolvió', referencia_reembolso: 'REF123456', detalles: [{ id: 31, cantidad_perdida: 2, motivo_perdida: 'Dañado' }],
  });
  assert.equal(res.codigo, 200, res.datos?.mensaje);
  assert.deepEqual(movimientos.slice(antes).map(({ tipo, metodo, monto }) => [tipo, metodo, monto]), [['Anulacion', 'Yape', '50.00']]);
  assert.equal(bajas.at(-1).cantidad, 2);
  assert.deepEqual(reversiones.map(({ reponerStock = true, cantidadPerdida }) => [reponerStock, cantidadPerdida]), [[false, 2]]);
});

test('Un vendedor no anula ventas de un turno ya cerrado', async (t) => {
  t.mock.method(modelos.Venta, 'findByPk', async () => ({
    id: 10, usuario_id: 1, turno_id: 99, estado: 'Completada', monto_total: '5.00', detalles: [],
  }));
  const res = { status(c) { this.codigo = c; return this; }, json(d) { this.datos = d; return this; } };
  await anular({ body: { motivo: 'Cambio de producto', detalles: [] }, params: { id: 10 }, usuario: { id: 1, rol: 'Vendedor' } }, res);
  assert.equal(res.codigo, 403);
});

test('Cada reintento con CE exige la misma fecha de nacimiento', async (t) => {
  const base = {
    metodo_pago: 'Efectivo', monto_recibido: 0.3, items,
    operacion_id: '123e4567-e89b-42d3-a456-426614170008',
    cliente_tipo_documento: 'CE', cliente_numero_documento: '001234567', cliente_fecha_nacimiento: '1993-08-16',
  };
  t.mock.method(modelos.Venta, 'findOne', async ({ where }) => {
    const venta = ventas.find(v => v.operacion_id === where?.operacion_id);
    return venta ? { ...venta, usuario: { id: 1 }, detalles: [] } : null;
  });
  const cantidadVentas = ventas.length;
  assert.equal((await ejecutar(registrar, base)).codigo, 201);
  assert.equal((await ejecutar(registrar, base)).codigo, 200);
  assert.equal((await ejecutar(registrar, { ...base, cliente_fecha_nacimiento: '1993-08-17' })).codigo, 409);
  assert.equal((await ejecutar(registrar, { ...base, cliente_fecha_nacimiento: undefined })).codigo, 400);
  assert.equal(ventas.length, cantidadVentas + 1);
});

test('El nombre confirmado en una venta nueva no modifica la ficha que usa el historial', async (t) => {
  const cliente = { id: 1, nombre: 'Nombre Histórico', async update(datos) { Object.assign(this, datos); } };
  t.mock.method(modelos.Cliente, 'findOrCreate', async () => [cliente, false]);
  const cobro = await ejecutar(registrar, {
    metodo_pago: 'Efectivo', monto_recibido: 0.3, items,
    cliente_tipo_documento: 'DNI', cliente_numero_documento: '00112233',
  });
  assert.equal(cobro.codigo, 201);
  assert.equal(cobro.datos.cliente_nombre, 'Ana Pérez');
  assert.equal(cliente.nombre, 'Nombre Histórico');
});
