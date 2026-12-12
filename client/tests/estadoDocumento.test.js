import test from 'node:test';
import assert from 'node:assert/strict';
import { obtenerEstadoDocumentoInterno } from '../src/utils/estadoDocumento.js';

test('un registro de una venta anulada queda identificado e inhabilitado', () => {
  assert.deepEqual(obtenerEstadoDocumentoInterno({ estado: 'Anulada' }), {
    anulado: true,
    etiqueta: 'REGISTRO INTERNO ANULADO',
    sufijoArchivo: '_ANULADO',
  });
});

test('una venta completada conserva el nombre de registro interno activo', () => {
  assert.deepEqual(obtenerEstadoDocumentoInterno({ estado: 'Completada' }), {
    anulado: false,
    etiqueta: 'REGISTRO INTERNO DE VENTA',
    sufijoArchivo: '',
  });
});

test('el registro histórico sin estado sigue tratándose como no anulado', () => {
  assert.equal(obtenerEstadoDocumentoInterno({}).anulado, false);
});
