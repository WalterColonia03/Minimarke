const test = require('node:test');
const assert = require('node:assert/strict');
const { exigeIdentificacion, TIPOS_DOCUMENTO, validarDocumento, normalizarNumeroDocumento, NOMBRE_VALIDO } = require('../utils/documentos');
const { planReembolso } = require('../services/caja.service');

test('Caja y servidor validan el mismo RUC de ejemplo y los datos simulados del comprador', async () => {
  const caja = await import('../../client/src/utils/documentos.js');
  for (const reglas of [caja, require('../utils/documentos')]) {
    assert.equal(reglas.rucValido('20999999990'), true);
    for (const invalido of ['20999999991', '2099999999', '99999999999', 20999999990, null]) {
      assert.equal(reglas.rucValido(invalido), false);
    }
    assert.equal(reglas.razonSocialValida('Mercado Ejemplo S.A.C.'), true);
    assert.equal(reglas.razonSocialValida('     '), false);
    assert.equal(reglas.razonSocialValida('1234'), false);
    assert.equal(reglas.direccionValida('Av. Ejemplo 123, Lima'), true);
    assert.equal(reglas.direccionValida('A'.repeat(201)), false);
  }
});

test('S/ 700.00 exactos no exigen identificación; S/ 700.10 sí', () => {
  assert.equal(exigeIdentificacion(700), false);
  assert.equal(exigeIdentificacion(699.9), false);
  assert.equal(exigeIdentificacion(700.1), true);
  assert.equal(exigeIdentificacion('1500'), true);
});

test('documentos: DNI, carné de extranjería y pasaporte', () => {
  assert.equal(validarDocumento('DNI', '12345678'), null);
  assert.notEqual(validarDocumento('DNI', '1234567'), null);
  assert.notEqual(validarDocumento('DNI', 'A2345678'), null);
  assert.equal(validarDocumento('CE', '001234567'), null);
  assert.equal(validarDocumento('CE', ' 00-1234567 '.trim()), null);
  assert.notEqual(validarDocumento('CE', '12345'), null);
  assert.equal(validarDocumento('PASAPORTE', 'ab123456'), null);
  assert.notEqual(validarDocumento('PASAPORTE', 'AB1'), null);
  assert.notEqual(validarDocumento('INVENTADO', '12345678'), null);
  assert.equal(normalizarNumeroDocumento(' ab-12 34 '), 'AB1234');
  assert.equal(TIPOS_DOCUMENTO.PTP.codigo, 'F');
  assert.equal(TIPOS_DOCUMENTO.CPP.codigo, 'H');
  assert.equal(TIPOS_DOCUMENTO.OTRO.codigo, 'B');
  assert.notEqual(validarDocumento('PTP', '12345'), null);
  assert.equal(validarDocumento('PTP', 'ABC123456'), null);
  assert.equal(validarDocumento('CPP', 'ABC123456'), null);
});

test('nombres con tildes, ñ y apóstrofe; rechaza vacío y símbolos', () => {
  assert.ok(NOMBRE_VALIDO.test("Müller Muñoz, José".replace(',', '')));
  assert.ok(NOMBRE_VALIDO.test("O'Brien Smith"));
  assert.ok(!NOMBRE_VALIDO.test('  '));
  assert.ok(!NOMBRE_VALIDO.test('<script>x</script>'));
  assert.ok(!NOMBRE_VALIDO.test('12345'));
});

test('reembolso en efectivo devuelve todo en efectivo', () => {
  const plan = planReembolso([{ tipo: 'Venta', metodo: 'Efectivo', monto: '25.50' }]);
  assert.equal(plan.devoluciones.Efectivo, 25.5);
  assert.equal(plan.efectivoNeto, 25.5);
  assert.equal(plan.devoluciones.Yape, 0);
});

test('reembolso de venta Yape no saca efectivo de la caja', () => {
  const plan = planReembolso([{ tipo: 'Venta', metodo: 'Yape', monto: '50.00' }]);
  assert.equal(plan.devoluciones.Yape, 50);
  assert.equal(plan.efectivoNeto, 0);
});

test('reembolso de pago mixto con excedente devuelto en efectivo', () => {
  // Total 100: 30 efectivo + 80 Yape (excedente 10 entregado en efectivo).
  const plan = planReembolso([
    { tipo: 'Venta', metodo: 'Yape', monto: '80.00' },
    { tipo: 'Venta', metodo: 'Efectivo', monto: '30.00' },
    { tipo: 'DevolucionTransferencia', metodo: 'Efectivo', monto: '10.00' },
  ]);
  assert.equal(plan.devoluciones.Yape, 80);
  assert.equal(plan.devoluciones.Efectivo, 30);
  assert.equal(plan.reintegroEfectivo, 10);
  assert.equal(plan.efectivoNeto, 20);
});

test('reembolso suma céntimos sin error de coma flotante', () => {
  const plan = planReembolso([
    { tipo: 'Venta', metodo: 'Efectivo', monto: '0.10' },
    { tipo: 'Venta', metodo: 'Efectivo', monto: '0.20' },
  ]);
  assert.equal(plan.devoluciones.Efectivo, 0.3);
});
