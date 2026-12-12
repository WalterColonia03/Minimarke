import test from 'node:test';
import assert from 'node:assert/strict';
import { datosEmision, construirNumeroComprobante, numeroALetras } from '../src/utils/emision.js';

const empresa = { nombre: 'Prueba', direccion: 'Av. Uno', ruc: '20111111111' };
const venta = {
  id: 32, monto_total: '10.00', serie_comprobante: 'B007', numero_comprobante: 15,
  emision: { empresa, igv_porcentaje: 18, base_centimos: 847, igv_centimos: 153 },
};

test('la reimpresión conserva los céntimos y la serie registrados', () => {
  assert.equal(construirNumeroComprobante(venta), 'B007-00000015');
  assert.deepEqual(datosEmision(venta), { empresa, porcentaje: 18, base: 8.47, impuesto: 1.53 });
});

test('un registro sin datos originales se distingue de una operación con tasa cero', () => {
  assert.equal(datosEmision({ id: 32, emision: null }), null);
  assert.equal(construirNumeroComprobante({ id: 32 }), 'ID-00000032');
  const sinIgv = { ...venta, emision: { empresa, igv_porcentaje: 0, base_centimos: 1000, igv_centimos: 0 } };
  assert.deepEqual(datosEmision(sinIgv), { empresa, porcentaje: 0, base: 10, impuesto: 0 });
});

test('un desglose incoherente impide generar el documento', () => {
  assert.throws(() => datosEmision({ ...venta, monto_total: '11.00' }), /no coinciden/);
});

test('los importes en letras conservan el veinte en unidades, centenas y millares', () => {
  assert.equal(numeroALetras(20), 'VEINTE SOLES CON 00/100');
  assert.equal(numeroALetras(120.1), 'CIENTO VEINTE SOLES CON 10/100');
  assert.equal(numeroALetras(20021.9), 'VEINTE MIL VEINTIÚN SOLES CON 90/100');
  assert.equal(numeroALetras(1), 'UN SOL CON 00/100');
  assert.equal(numeroALetras(1000000), 'UN MILLÓN DE SOLES CON 00/100');
});
