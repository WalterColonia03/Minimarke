const assert = require('node:assert/strict');
const { test } = require('node:test');

const consumos = [
  { id: 1, entrada_id: 11, cantidad: 3, tipo: 'Venta', detalle_venta_id: 31, baja_id: null, save: async () => {}, destroy: async () => {} },
  { id: 2, entrada_id: 12, cantidad: 2, tipo: 'Venta', detalle_venta_id: 31, baja_id: null, save: async () => {}, destroy: async () => {} },
];
const lotes = new Map([
  [11, { id: 11, producto_id: 5, cantidad_restante: 0, save: async () => {} }],
  [12, { id: 12, producto_id: 5, cantidad_restante: 0, save: async () => {} }],
]);
const producto = { id: 5, stock: 0, save: async () => {} };
const modelos = {
  ConsumoLote: { findAll: async () => consumos },
  EntradaMercaderia: { findByPk: async (id) => lotes.get(id) },
  Producto: { findByPk: async () => producto },
};
const modelosPath = require.resolve('../models');
require.cache[modelosPath] = { id: modelosPath, filename: modelosPath, loaded: true, exports: modelos };

const { revertirConsumo } = require('../services/inventario.service');

test('la devolución parcial conserva solo las unidades perdidas como baja y repone las demás', async () => {
  const transaction = { LOCK: { UPDATE: 'UPDATE', NO_KEY_UPDATE: 'NO_KEY_UPDATE' } };

  await revertirConsumo({
    tipo: 'Venta', referencia_id: 31, reponerStock: false, bajaId: 91, cantidadPerdida: 4,
  }, transaction);

  assert.deepEqual(consumos.map(({ cantidad, tipo, baja_id, detalle_venta_id }) => [
    cantidad, tipo, baja_id, detalle_venta_id,
  ]), [
    [3, 'Baja', 91, null],
    [1, 'Baja', 91, null],
  ]);
  assert.equal(lotes.get(11).cantidad_restante, 0);
  assert.equal(lotes.get(12).cantidad_restante, 1);
  assert.equal(producto.stock, 1);
});
