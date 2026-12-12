import test from 'node:test';
import assert from 'node:assert/strict';
import { cambioSolicitud, consultarSolicitudes, datosRecepcion, incorporarOperacion } from '../src/modules/solicitudes/estadoSolicitudes.js';

const aprobada = {
  id: 82, cantidad: 10, estado: 'Aprobada',
  producto: { id: 5, marca: 'Valle', nombre: 'Arroz', activo: true, maneja_vencimiento: false },
  proveedor: { id: 4, nombre: 'Proveedor de prueba', activo: true },
};

test('una respuesta atrasada no vuelve a abrir la recepción que otra caja completó', async () => {
  const antigua = new AbortController();
  let responder;
  const pendiente = new Promise(resolve => { responder = resolve; });
  const apiVieja = { get: ruta => ruta.endsWith('solicitudes') ? pendiente : { data: [] } };
  const primera = consultarSolicitudes(apiVieja, antigua.signal);
  antigua.abort();
  const completada = { ...aprobada, estado: 'Completada', cantidad_recibida: 6 };
  const saldo = { id: 83, cantidad: 4, estado: 'Pendiente', solicitud_origen_id: 82 };
  const apiNueva = { get: ruta => ({ data: ruta.endsWith('solicitudes') ? [saldo, completada] : [] }) };
  const segunda = await consultarSolicitudes(apiNueva, new AbortController().signal);
  responder({ data: [aprobada] });
  assert.equal(await primera, null);
  assert.deepEqual(segunda.solicitudes, [saldo, completada]);
  assert.equal(cambioSolicitud(aprobada, segunda.solicitudes), true);
});

test('se exige revisar una ficha cambiada, cancelada o desaparecida sin afectar sondeos idénticos', () => {
  assert.equal(cambioSolicitud(aprobada, [structuredClone(aprobada)]), false);
  assert.equal(cambioSolicitud(aprobada, []), true);
  assert.equal(cambioSolicitud(aprobada, [{ ...aprobada, estado: 'Cancelada' }]), true);
  assert.equal(cambioSolicitud(aprobada, [{ ...aprobada, producto: { ...aprobada.producto, marca: 'Otra' } }]), true);
  assert.equal(cambioSolicitud(aprobada, [{ ...aprobada, proveedor: { ...aprobada.proveedor, activo: false } }]), true);
  assert.equal(cambioSolicitud(aprobada, [{ ...aprobada, proveedor: null }]), true);
});

test('la recepción parcial conserva lote, costo y vencimiento sin arrastrar datos vacíos', () => {
  const datos = { cantidad: 6, costo: '2,5', lote: ' A ', vencimiento: '2030-06-03', manejaVencimiento: true };
  assert.deepEqual(datosRecepcion(datos), {
    cantidad_recibida: 6, costo_unitario: '2,5', codigo_lote: 'A', fecha_vencimiento: '2030-06-03',
  });
  assert.deepEqual(datosRecepcion({ ...datos, costo: '', lote: '   ', manejaVencimiento: false }), {
    cantidad_recibida: 6, costo_unitario: null, codigo_lote: null, fecha_vencimiento: null,
  });
});

test('una lista incompleta no se interpreta como ausencia de pedidos', async () => {
  const api = { get: ruta => ({ data: ruta.endsWith('solicitudes') ? null : [] }) };
  await assert.rejects(consultarSolicitudes(api, new AbortController().signal), /incompleta/);
});

test('refleja inmediatamente la recepción y su saldo sin duplicarlos al sincronizar', () => {
  const saldo = { id: 83, cantidad: 4, estado: 'Pendiente', solicitud_origen_id: 82 };
  const completada = { ...aprobada, estado: 'Completada', cantidad_recibida: 6 };
  const respuesta = { ...completada, solicitud_seguimiento: saldo };
  const primera = incorporarOperacion([aprobada], respuesta);
  assert.deepEqual(primera, [saldo, completada]);
  assert.deepEqual(incorporarOperacion(primera, respuesta), primera);
  assert.equal(aprobada.estado, 'Aprobada');
});
