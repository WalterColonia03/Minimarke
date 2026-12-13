import { documentoHistoricoValido, exigeIdentificacion } from './documentos.js';
import { construirNumeroComprobante, datosEmision } from './emision.js';
export { construirNumeroComprobante };

export const afectaciones = { '10': 'Gravado', '20': 'Exonerado', '30': 'Inafecto' };

export function esFacturaVenta(venta) {
  return venta?.tipo_comprobante === 'Factura';
}

export function calcularDesglose(venta) {
  const detalles = venta?.detalles || venta?.items || [];
  const filas = detalles.map((d) => {
    const cantidad = Number(d.cantidad ?? 0);
    const precioUnitario = Number(d.precio_unitario ?? d.precio ?? 0);
    return {
      nombre: d.producto?.nombre || d.nombre || 'Producto',
      marca: d.producto?.marca || d.marca || '',
      codigo: d.producto?.codigo_barras || String(d.producto?.id || ''),
      tributo: d.tributo,
      cantidad,
      precioUnitario,
      subtotal: Number(d.subtotal ?? cantidad * precioUnitario),
    };
  });

  const total = Number(venta?.monto_total ?? venta?.total ?? filas.reduce((s, f) => s + f.subtotal, 0));
  const emision = datosEmision(venta);
  const bases = { '10': 0, '20': 0, '30': 0 };
  const detallado = filas.some(f => f.tributo);
  let suma = 0;
  let impuesto = 0;
  for (const f of filas) {
    const importe = Math.round(f.subtotal * 100);
    if (!Number.isSafeInteger(f.cantidad) || f.cantidad < 1 || !Number.isSafeInteger(importe) || importe <= 0 ||
        Math.round(f.precioUnitario * 100) * f.cantidad !== importe) {
      throw new Error('La cantidad y el precio no coinciden con el subtotal.');
    }
    suma += importe;
    if (!detallado) continue;
    const t = f.tributo;
    if (!emision || !t || !Object.hasOwn(bases, t.codigo) ||
        t.porcentaje !== (t.codigo === '10' ? emision.porcentaje : 0) ||
        t.base_centimos !== Math.round(importe * 100 / (100 + t.porcentaje)) ||
        t.igv_centimos !== importe - t.base_centimos) {
      throw new Error('El impuesto de un producto no coincide con la venta original.');
    }
    bases[t.codigo] += t.base_centimos;
    impuesto += t.igv_centimos;
  }
  if (suma !== Math.round(total * 100) || (detallado && impuesto !== venta.emision.igv_centimos)) {
    throw new Error('El detalle no coincide con los totales de la venta.');
  }
  return { filas, total, emision, bases: detallado ? bases : null };
}

// ─── Validación previa a la generación del comprobante ─────────────────────

export function validarComprobante(venta) {
  if (venta?.estado === 'Anulada') return 'No se puede emitir un comprobante de una venta anulada.';
  if (!venta?.id) return 'La venta no tiene un identificador válido.';

  const detalles = venta.detalles || venta.items || [];
  if (!detalles.length) return 'El comprobante no tiene productos.';
  if (!(Number(venta.monto_total ?? venta.total) > 0)) return 'El comprobante tiene un importe total inválido.';

  if (esFacturaVenta(venta)) {
    if (!/^\d{11}$/.test(venta.cliente_ruc || '')) return 'La factura requiere un RUC de cliente válido (11 dígitos).';
    if (!venta.cliente_razon_social?.trim()) return 'La factura requiere la razón social del cliente.';
  } else if (venta.cliente_numero_documento || venta.cliente_dni) {
    const tipo = venta.cliente_tipo_documento || 'DNI';
    if (!documentoHistoricoValido(tipo, venta.cliente_numero_documento || venta.cliente_dni)) {
      return 'El documento del cliente no es válido.';
    }
    if (!(venta.cliente_nombre || venta.cliente?.nombre)?.trim()) return 'Falta el nombre del comprador.';
  } else if (exigeIdentificacion(venta.monto_total ?? venta.total)) {
    return 'Una boleta de más de S/ 700 debe identificar al cliente.';
  }
  return null;
}

export async function generarComprobantePDF(venta) {
  const { crearPDF } = await import('./pdfSimulado.js');
  const pdf = crearPDF(venta);
  const tipo = esFacturaVenta(venta) ? 'Factura' : 'Boleta';
  await pdf.save(tipo + '_SIMULADA_' + construirNumeroComprobante(venta) + '.pdf', { returnPromise: true });
}
