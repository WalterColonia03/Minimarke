import test from 'node:test';
import assert from 'node:assert/strict';
import { crearPDF, contenidoQR } from '../src/utils/pdfSimulado.js';
import { validarComprobante } from '../src/utils/comprobante.js';

function ejemplo(cantidad = 1) {
  return {
    id: 3, tipo_comprobante: 'Boleta', serie_comprobante: 'B0A1', numero_comprobante: 40,
    estado: 'Completada', createdAt: '2026-12-13T04:59:59Z', monto_total: cantidad * 10, metodo_pago: 'Efectivo',
    emision: {
      empresa: { nombre: 'Tienda de prueba', direccion: 'Av. Uno 123', ruc: '20999999981' },
      igv_porcentaje: 18, base_centimos: cantidad * 847, igv_centimos: cantidad * 153,
    },
    detalles: Array.from({ length: cantidad }, (_, i) => ({
      producto: { nombre: 'Café con sabor a avellanas ' + i, marca: 'Prueba' },
      precio_unitario: 10, cantidad: 1, subtotal: 10,
      tributo: { codigo: '10', porcentaje: 18, base_centimos: 847, igv_centimos: 153 },
    })),
  };
}

test('el QR usa el día de Lima y deja vacío el resumen de la firma', () => {
  const venta = ejemplo();
  assert.equal(contenidoQR(venta), '20999999981|03|B0A1|40|1.53|10.00|2026-12-12||||');
  Object.assign(venta, { tipo_comprobante: 'Factura', serie_comprobante: 'F001',
    cliente_ruc: '20999999990', cliente_razon_social: 'Comprador de ejemplo SAC' });
  assert.equal(contenidoQR(venta), '20999999981|01|F001|40|1.53|10.00|2026-12-12|6|20999999990||');
  assert.equal(crearPDF(venta).getNumberOfPages(), 1);
});

test('S/ 700 exactos admite boleta simple y la venta mayor requiere identificación', () => {
  assert.equal(validarComprobante(ejemplo(70)), null);
  const venta = ejemplo(71);
  assert.throws(() => crearPDF(venta), /identificar/);
  Object.assign(venta, { cliente_dni: '00000001', cliente_nombre: 'Cliente de muestra' });
  assert.ok(crearPDF(venta).getNumberOfPages() > 1);
});

test('cada identificación conserva el tipo y el número en el QR del PDF interno', () => {
  for (const [tipo, codigo, numero] of [
    ['DNI', '1', '00112233'], ['CE', '4', 'AB1234567'], ['PASAPORTE', '7', 'PAS123'],
    ['PTP', 'F', 'TMP123'], ['CPP', 'H', 'CPP123'], ['OTRO', 'B', 'RES123'],
  ]) {
    const venta = { ...ejemplo(), cliente_tipo_documento: tipo,
      cliente_numero_documento: numero, cliente_nombre: 'Ana Pérez' };
    assert.ok(contenidoQR(venta).endsWith('|' + codigo + '|' + numero + '||'));
    assert.equal(crearPDF(venta).getNumberOfPages(), 1);
  }
});

test('bloquea importes o impuestos incoherentes al descargar', () => {
  const venta = ejemplo();
  venta.detalles[0].cantidad++;
  assert.throws(() => crearPDF(venta), /subtotal/);
  venta.detalles[0].cantidad--;
  venta.detalles[0].tributo.codigo = '30';
  assert.throws(() => crearPDF(venta), /impuesto/);
});

test('no inventa datos fiscales para registros históricos parciales', () => {
  const venta = ejemplo();
  venta.emision = null;
  venta.detalles[0].tributo = null;
  assert.equal(contenidoQR(venta), null);
  assert.equal(crearPDF(venta).getNumberOfPages(), 1);
});

test('boleta y factura anuladas muestran el aviso en cada página', () => {
  for (const tipo of ['Boleta', 'Factura']) {
    const venta = { ...ejemplo(20), estado: 'Anulada', tipo_comprobante: tipo };
    if (tipo === 'Factura') Object.assign(venta, { cliente_ruc: '20999999990', cliente_razon_social: 'Empresa de prueba' });
    const pdf = crearPDF(venta);
    assert.ok(pdf.getNumberOfPages() > 1);
    const data = pdf.output();
    assert.ok(data.length > 0);
    for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
      const page = pdf.internal.pages[i].join(' ');
      assert.match(page, /ANULADA/);
    }
  }
});
