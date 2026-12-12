import test from 'node:test';
import assert from 'node:assert/strict';
import { filtrarMovimientos } from '../src/modules/inventario/historialInventario.js';

test('los filtros de inventario conservan fechas de Lima, producto y solicitud tras recibir datos nuevos', () => {
  const crear = (id, createdAt, producto = 8, solicitud = 4) => ({
    id, createdAt, producto: { id: producto }, solicitud_id: solicitud,
  });
  const entradas = [
    crear(1, '2026-12-12T04:59:59.999Z'),
    crear(2, '2026-12-12T05:00:00Z'),
    crear(3, '2026-12-13T05:00:00Z'),
  ];
  const actualizadas = [
    ...entradas,
    crear(4, '2026-12-13T04:59:59.999Z'),
    crear(5, '2026-12-13T04:59:59.999Z', 9),
    crear(6, '2026-12-13T04:59:59.999Z', 8, 5),
  ];
  const filtrar = filas => filtrarMovimientos(filas, '2026-12-12', '2026-12-12', '8', 4).map(e => e.id);
  assert.deepEqual(filtrar(entradas), [2]);
  assert.deepEqual(filtrar(actualizadas), [2, 4]);
  assert.deepEqual(filtrarMovimientos(actualizadas, '', '', ''), actualizadas);
  assert.deepEqual(filtrarMovimientos(actualizadas, '', '2026-12-11', '').map(e => e.id), [1]);
});
