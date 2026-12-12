import test from 'node:test';
import assert from 'node:assert/strict';
import { datosFacturaValidos } from '../src/utils/documentos.js';

test('una factura simulada no requiere dirección del adquirente', () => {
  assert.equal(datosFacturaValidos('20999999990', 'Mercado Ejemplo S.A.C.', ''), true);
  assert.equal(datosFacturaValidos('20999999990', 'Mercado Ejemplo S.A.C.', null), true);
});

test('la dirección de factura es opcional, pero se valida si se ingresa', () => {
  assert.equal(datosFacturaValidos('20999999990', 'Mercado Ejemplo S.A.C.', 'Av. Uno 123'), true);
  assert.equal(datosFacturaValidos('20999999990', 'Mercado Ejemplo S.A.C.', '-'), false);
});

test('la factura simulada mantiene obligatorios el RUC con dígito y la razón social', () => {
  assert.equal(datosFacturaValidos('20999999991', 'Mercado Ejemplo S.A.C.', ''), false);
  assert.equal(datosFacturaValidos('20999999990', '', ''), false);
});
