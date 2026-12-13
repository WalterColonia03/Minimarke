const test = require('node:test');
const assert = require('node:assert/strict');
const servidor = require('../utils/documentos');
const filtros = require('../middlewares/filtros');

test('DNI y CE aplican las mismas reglas en caja y servidor', async () => {
  const caja = await import('../../client/src/utils/documentos.js');
  assert.deepEqual(Object.keys(caja.TIPOS_DOCUMENTO), ['DNI', 'CE']);
  for (const tipo of ['PASAPORTE', 'PTP', 'CPP', 'OTRO']) {
    assert.equal(caja.documentoValido(tipo, 'ABC123456'), false);
    assert.notEqual(servidor.validarDocumento(tipo, 'ABC123456'), null);
    assert.equal(caja.documentoHistoricoValido(tipo, 'ABC123456'), true);
  }
  for (const [tipo, ejemplo, max] of [
    ['DNI', '00112233', 8], ['CE', '001234567', 12],
  ]) {
    for (const valor of [ejemplo, '1'.repeat(max), '', '1'.repeat(max + 1), ejemplo + '@', null, 12345678]) {
      const esperado = valor === ejemplo || valor === '1'.repeat(max);
      assert.equal(caja.documentoValido(tipo, valor), esperado);
      assert.equal(servidor.validarDocumento(tipo, valor) === null, esperado);
    }
  }
  for (const nombre of ['A..', 'Juan', 'Ana 123', 'A-- Pérez']) {
    assert.equal(caja.nombreValido(nombre), false);
    assert.equal(servidor.NOMBRE_VALIDO.test(nombre), false);
  }
  assert.ok(caja.nombreValido('María-José D’Ávila'));
  assert.ok(!caja.documentoValido('DNI', '00000000'));
  assert.ok(!servidor.rucValido('10000000006'));
});

test('La caja distingue al titular de RUC 10 y acepta nombres con apóstrofo', async () => {
  const caja = await import('../../client/src/utils/documentos.js');
  assert.equal(caja.datosFacturaValidos('10001122334', 'Ana D’Ávila', ''), true);
  assert.equal(caja.datosFacturaValidos('10001122334', 'Mercado', ''), false);
  assert.equal(caja.datosFacturaValidos('20999999990', 'Mercado', ''), true);
  assert.equal(caja.documentoValido('DNI', '0011-2233'), false);
  assert.ok(servidor.validarDocumento('DNI', '0011-2233'));
  for (const reglas of [caja, servidor]) {
    assert.equal(reglas.exigeIdentificacion(700), false);
    assert.equal(reglas.exigeIdentificacion(700.01), true);
  }
});

test('Historial rechaza fechas imposibles, filtros y páginas ambiguas', () => {
  const consultar = query => filtros({ path: '/ventas', query }, {status: n => ({json: () => n})}, () => 200);
  for (const query of [{fecha_inicio: '2026-02-29'}, {fecha_inicio:'2026-11-02', fecha_hasta:'2026-11-01'},
    {pagina:'1a'}, {limite:'101'}, {producto_id:'-1'}, {estado:'Abierto'}, {metodo_pago:'Otro'}, {umbral:'0.2'}]) {
    assert.equal(consultar(query), 400);
  }
  assert.equal(consultar({fecha_inicio:'2024-02-29', umbral:'0', metodo_pago:'Yape'}), 200);
});
