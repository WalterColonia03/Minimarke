import html2pdf from 'html2pdf.js';
import { TIPOS_DOCUMENTO, documentoValido, exigeIdentificacion } from './documentos';
import { obtenerEstadoDocumentoInterno } from './estadoDocumento';
import { construirNumeroComprobante, datosEmision, numeroALetras } from './emision';
export { construirNumeroComprobante };

// ─── Utilidades de escape / formato ────────────────────────────────────────

function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function money(valor) {
  return `S/ ${Number(valor || 0).toFixed(2)}`;
}

// ─── Número de comprobante (serie + correlativo) ───────────────────────────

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
      codigo: d.producto?.codigo_barras || '',
      cantidad,
      precioUnitario,
      subtotal: Number(d.subtotal ?? cantidad * precioUnitario),
    };
  });

  const total = Number(venta?.monto_total ?? venta?.total ?? filas.reduce((s, f) => s + f.subtotal, 0));
  return { filas, total, emision: datosEmision(venta) };
}

// ─── Validación previa a la generación del comprobante ─────────────────────

export function validarComprobante(venta) {
  if (!venta?.id) return 'La venta no tiene un identificador válido.';

  const detalles = venta.detalles || venta.items || [];
  if (!detalles.length) return 'El comprobante no tiene productos.';
  if (!(Number(venta.monto_total ?? venta.total) > 0)) return 'El comprobante tiene un importe total inválido.';

  if (esFacturaVenta(venta)) {
    if (!/^\d{11}$/.test(venta.cliente_ruc || '')) return 'La factura requiere un RUC de cliente válido (11 dígitos).';
    if (!venta.cliente_razon_social?.trim()) return 'La factura requiere la razón social del cliente.';
  } else if (venta.cliente_numero_documento || venta.cliente_dni) {
    const tipo = venta.cliente_tipo_documento || 'DNI';
    if (!documentoValido(tipo, venta.cliente_numero_documento || venta.cliente_dni)) {
      return 'El documento del cliente no es válido.';
    }
  } else if (exigeIdentificacion(venta.monto_total ?? venta.total)) {
    return 'Una boleta de más de S/ 700 debe identificar al cliente.';
  }
  return null;
}

// ─── Generación del PDF ─────────────────────────────────────────────────────

export async function generarComprobantePDF(venta) {
  const error = validarComprobante(venta);
  if (error) throw new Error(error);

  const esFactura = esFacturaVenta(venta);
  const numero = construirNumeroComprobante(venta);
  const estadoDocumento = obtenerEstadoDocumentoInterno(venta);
  const desglose = calcularDesglose(venta);
  const { emision } = desglose;
  const empresa = emision?.empresa;
  const fecha = new Date(venta.createdAt);
  if (!venta.createdAt || Number.isNaN(fecha.getTime())) throw new Error('No se conoce la fecha original de la venta.');
  const fechaAnulacion = venta.anulado_en ? new Date(venta.anulado_en) : null;
  const fechaAnulacionTexto = fechaAnulacion && !Number.isNaN(fechaAnulacion.getTime())
    ? fechaAnulacion.toLocaleString('es-PE', { timeZone: 'America/Lima' })
    : '';
  const numeroDocCliente = venta.cliente_numero_documento || venta.cliente_dni;
  const tipoDocLabel = esFactura ? 'RUC' : (numeroDocCliente ? (TIPOS_DOCUMENTO[venta.cliente_tipo_documento || 'DNI']?.etiqueta || 'Documento') : 'Documento');
  const nroDoc = esFactura ? venta.cliente_ruc : (numeroDocCliente || '—');
  const nombreCliente = esFactura
    ? venta.cliente_razon_social
    : (venta.cliente_nombre || venta.cliente?.nombre || venta.cliente_razon_social || 'Clientes varios');
  const direccionCliente = esFactura ? venta.cliente_direccion : '';

  const filasHTML = desglose.filas.map((f, i) => `
    <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};">
      <td style="padding:6px 8px;text-align:center;border-bottom:1px solid #f3f4f6;">${f.cantidad}</td>
      ${esFactura ? `<td style="padding:6px 8px;border-bottom:1px solid #f3f4f6;color:#6b7280;">${esc(f.codigo) || '—'}</td>` : ''}
      <td style="padding:6px 8px;border-bottom:1px solid #f3f4f6;">${esc(f.nombre)}${f.marca ? ` <span style="color:#9ca3af;">(${esc(f.marca)})</span>` : ''}</td>
      <td style="padding:6px 8px;text-align:right;border-bottom:1px solid #f3f4f6;">${money(f.precioUnitario)}</td>
      <td style="padding:6px 8px;text-align:right;border-bottom:1px solid #f3f4f6;font-weight:600;">${money(f.subtotal)}</td>
    </tr>
  `).join('');

  const container = document.createElement('div');
  container.innerHTML = `
    <div style="width:190mm;padding:14mm 16mm;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1f2937;background:#ffffff;box-sizing:border-box;">

      <table style="width:100%;border-collapse:collapse;margin-bottom:12px;">
        <tr>
          <td style="width:58%;vertical-align:top;">
            ${empresa ? `
            <div style="font-size:17px;font-weight:700;">${esc(empresa.nombre)}</div>
            <div style="margin-top:4px;font-size:10px;color:#6b7280;line-height:1.6;">
              ${esc(empresa.direccion)}<br>
              ${empresa.telefono ? `Tel: ${esc(empresa.telefono)}<br>` : ''}
              RUC ${esc(empresa.ruc)}
            </div>` : `
            <div style="font-size:13px;font-weight:700;">REGISTRO HISTÓRICO PARCIAL</div>
            <div style="font-size:10px;margin-top:6px;">Sin emisor ni IGV originales. Los nombres de productos y del vendedor corresponden a las fichas actuales.</div>`}
          </td>
          <td style="width:42%;vertical-align:top;">
            <div style="float:right;width:220px;border:1.5px solid #6366f1;border-radius:10px;padding:10px 14px;text-align:center;background:#eef2ff;">
              <div style="font-size:10px;font-weight:700;color:#4338ca;letter-spacing:.5px;">
                ${estadoDocumento.etiqueta}
              </div>
              <div style="margin-top:6px;font-size:11px;color:#4338ca;">Tipo: ${esFactura ? 'Factura' : 'Boleta'}</div>
              <div style="margin-top:3px;font-size:15px;font-weight:700;color:#4338ca;">N° interno ${esc(numero)}</div>
            </div>
          </td>
        </tr>
      </table>

      <div style="height:3px;background:#6366f1;border-radius:2px;margin-bottom:12px;"></div>

      ${estadoDocumento.anulado ? `
      <div style="border:2px solid #dc2626;border-radius:8px;padding:10px 12px;margin-bottom:12px;background:#fef2f2;color:#991b1b;">
        <div style="font-size:13px;font-weight:800;letter-spacing:.6px;">ANULADO EN EL REGISTRO INTERNO · INHABILITADO</div>
        ${venta.motivo_anulacion ? `<div style="margin-top:4px;font-size:10px;">Motivo: ${esc(venta.motivo_anulacion)}</div>` : ''}
        ${venta.anulado_por?.nombre ? `<div style="margin-top:3px;font-size:10px;">Anulado por: ${esc(venta.anulado_por.nombre)}</div>` : ''}
        ${fechaAnulacionTexto ? `<div style="margin-top:3px;font-size:10px;">Fecha de anulación: ${esc(fechaAnulacionTexto)}</div>` : ''}
      </div>` : ''}

      <div style="border:1px solid #e5e7eb;border-radius:10px;padding:10px 14px;margin-bottom:12px;background:#f9fafb;">
        <div style="font-size:9px;font-weight:700;color:#6366f1;letter-spacing:.5px;margin-bottom:6px;">
          ${esFactura ? 'CLIENTE' : 'ADQUIRENTE'}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:10px;">
          <tr>
            <td style="width:16%;padding:2px 0;color:#6b7280;">${tipoDocLabel}:</td>
            <td style="width:34%;padding:2px 0;font-weight:600;">${esc(nroDoc)}</td>
            <td style="width:16%;padding:2px 0;color:#6b7280;">Fecha emisión:</td>
            <td style="width:34%;padding:2px 0;font-weight:600;">${fecha.toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}</td>
          </tr>
          <tr>
            <td style="padding:2px 0;color:#6b7280;">${esFactura ? 'Razón social' : 'Nombre'}:</td>
            <td style="padding:2px 0;font-weight:600;" colspan="3">${esc(nombreCliente)}</td>
          </tr>
          ${direccionCliente ? `
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Dirección:</td>
            <td style="padding:2px 0;font-weight:600;" colspan="3">${esc(direccionCliente)}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Moneda:</td>
            <td style="padding:2px 0;font-weight:600;">Soles (PEN)</td>
            <td style="padding:2px 0;color:#6b7280;">IGV:</td>
            <td style="padding:2px 0;font-weight:600;">${emision ? emision.porcentaje + '%' : 'Sin registro'}</td>
          </tr>
        </table>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:10px;">
        <thead>
          <tr style="background:#6366f1;color:#ffffff;">
            <th style="padding:7px 8px;text-align:center;font-weight:600;">Cant.</th>
            ${esFactura ? '<th style="padding:7px 8px;text-align:left;font-weight:600;">Código</th>' : ''}
            <th style="padding:7px 8px;text-align:left;font-weight:600;">Descripción</th>
            <th style="padding:7px 8px;text-align:right;font-weight:600;">P. Unit.</th>
            <th style="padding:7px 8px;text-align:right;font-weight:600;">Importe</th>
          </tr>
        </thead>
        <tbody>
          ${filasHTML}
        </tbody>
      </table>

      <table style="width:100%;border-collapse:collapse;margin-top:14px;">
        <tr>
          <td style="width:55%;vertical-align:top;padding-top:4px;">
            <div style="font-size:9px;color:#6b7280;">Importe en letras</div>
            <div style="font-size:10px;font-weight:600;margin-top:2px;">${numeroALetras(desglose.total)}</div>
          </td>
          <td style="width:45%;vertical-align:top;">
            <table style="width:100%;border-collapse:collapse;font-size:10px;">
              ${emision ? `<tr>
                <td style="padding:4px 8px;color:#6b7280;text-align:right;">Importe sin IGV</td>
                <td style="padding:4px 8px;text-align:right;font-weight:600;width:90px;">${money(emision.base)}</td>
              </tr>
              <tr>
                <td style="padding:4px 8px;color:#6b7280;text-align:right;">IGV (${emision.porcentaje}%)</td>
                <td style="padding:4px 8px;text-align:right;font-weight:600;">${money(emision.impuesto)}</td>
              </tr>` : ''}
              <tr style="background:#eef2ff;">
                <td style="padding:6px 8px;text-align:right;font-weight:700;color:#4338ca;">Importe total</td>
                <td style="padding:6px 8px;text-align:right;font-weight:700;color:#4338ca;">${money(desglose.total)}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <div style="margin-top:16px;border-top:1px solid #e5e7eb;padding-top:10px;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="vertical-align:top;font-size:8px;color:#6b7280;line-height:1.6;">
              Este documento es un registro interno; su estado refleja el momento de descarga. Verifica el estado actual en el historial de ventas. No es un comprobante de pago electrónico (CPE) y el sistema no lo envía ni lo anula ante SUNAT. Si emitiste un CPE con otro proveedor, gestiona la anulación con ese emisor.<br>
              ${empresa ? `Emisor registrado: ${esc(empresa.nombre)} — RUC ${esc(empresa.ruc)}` : 'Registro anterior a la conservación de los datos de emisión.'}
            </td>
          </tr>
        </table>
      </div>
    </div>
  `;

  const opt = {
    margin: 8,
    filename: `registro_venta_${numero}${estadoDocumento.sufijoArchivo}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
  };

  await html2pdf().set(opt).from(container.firstElementChild).save();
}
