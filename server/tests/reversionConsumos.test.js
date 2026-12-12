const assert = require('node:assert/strict');
const { test } = require('node:test');
const { planificarReversionConsumos } = require('../utils/reversionConsumos');

test('separa las unidades perdidas de las que vuelven al lote original', () => {
  const consumos = [
    { id: 1, entrada_id: 11, cantidad: 3 },
    { id: 2, entrada_id: 12, cantidad: 2 },
  ];

  const plan = planificarReversionConsumos(consumos, 4);

  assert.deepEqual(plan.map(({ consumo, cantidadPerdida, cantidadRepuesta }) => [
    consumo.entrada_id, cantidadPerdida, cantidadRepuesta,
  ]), [
    [11, 3, 0],
    [12, 1, 1],
  ]);
  assert.equal(plan.reduce((total, fila) => total + fila.cantidadPerdida, 0), 4);
  assert.equal(plan.reduce((total, fila) => total + fila.cantidadRepuesta, 0), 1);
});

test('si no hay pérdida, repone toda la cantidad consumida', () => {
  const plan = planificarReversionConsumos([{ cantidad: 2 }, { cantidad: 3 }], 0);
  assert.deepEqual(plan.map(({ cantidadPerdida, cantidadRepuesta }) => [cantidadPerdida, cantidadRepuesta]), [[0, 2], [0, 3]]);
});

test('rechaza una pérdida mayor al consumo registrado', () => {
  assert.throws(() => planificarReversionConsumos([{ cantidad: 2 }], 3), /supera la cantidad consumida/);
});
