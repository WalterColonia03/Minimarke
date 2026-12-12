import test from 'node:test';
import assert from 'node:assert/strict';
import { leerCarrito, revisarCarrito } from '../src/utils/carrito.js';

const item = { id: 1, nombre: 'Té', precio: '10.00', activo: true, cantidad: 3, stock: 5, ficha_venta: 'original' };

test('un saldo menor no modifica silenciosamente la compra', () => {
  const r = revisarCarrito([item], [{ ...item, stock_vigente: 1 }], 1, 1);
  assert.equal(r.cambios.length, 1);
  assert.equal(r.actualizado[0].cantidad, 1);
  assert.equal(item.cantidad, 3);
  assert.deepEqual(revisarCarrito([item], [{ ...item, stock: 4 }], 1, 1).cambios, []);
});

test('caducidad, desactivación, ficha modificada y cambio de turno se muestran en caja', () => {
  for (const lista of [[], [{ ...item, activo: false }], [{ ...item, stock_vigente: 0 }]]) {
    const r = revisarCarrito([item], lista, 1, 1);
    assert.equal(r.cambios.length, 1);
    assert.deepEqual(r.actualizado, []);
  }
  const cambio = revisarCarrito([item], [{ ...item, ficha_venta: 'nueva' }], 1, 2);
  assert.equal(cambio.cambios.length, 2);
  assert.equal(cambio.actualizado[0].ficha_venta, 'nueva');
});

test('recupera el turno del borrador y descarta datos dañados o repetidos', () => {
  const guardado = { items: [item], turno: 5 };
  assert.deepEqual(leerCarrito(JSON.stringify(guardado)), guardado);
  assert.deepEqual(leerCarrito(JSON.stringify([item])), { items: [item], turno: null });
  for (const valor of ['corrupto', null, '[null]', JSON.stringify([item, item])]) {
    assert.deepEqual(leerCarrito(valor).items, []);
  }
});
