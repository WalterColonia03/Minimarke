import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { calcularDesglose, construirNumeroComprobante, esFacturaVenta, validarComprobante, afectaciones } from './comprobante.js';
import { numeroALetras } from './emision.js';

const tinta = '#152E47';
const verde = '#006657';
const gris = '#465D71';
const claro = '#F1F5F8';
const blanco = '#FFFFFF';
const dos = valor => Number(valor).toFixed(2);
const limpiar = valor => String(valor ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
const tipos = { DNI: '1', CE: '4', RUC: '6', PASAPORTE: '7', OTRO: 'B', PTP: 'F', CPP: 'H' };

function fechaLima(venta) {
  const fecha = new Date(venta.createdAt);
  if (!venta.createdAt || Number.isNaN(fecha.getTime())) throw new Error('Falta la fecha original de la venta.');
  const opciones = { timeZone: 'America/Lima' };
  return {
    iso: fecha.toLocaleDateString('sv-SE', opciones),
    hora: fecha.toLocaleTimeString('es-PE', { ...opciones, hourCycle: 'h23' }),
  };
}

function adquirente(venta) {
  if (esFacturaVenta(venta)) return { tipo: 'RUC', doc: venta.cliente_ruc, nombre: venta.cliente_razon_social };
  const doc = venta.cliente_numero_documento || venta.cliente_dni;
  return { tipo: doc ? venta.cliente_tipo_documento || 'DNI' : '', doc,
    nombre: venta.cliente_nombre || venta.cliente?.nombre || 'Consumidor final' };
}

// Se reserva el último campo vacío. No existe un XML firmado ni DigestValue.
export function contenidoQR(venta) {
  const { emision, total } = calcularDesglose(venta);
  const { tipo, doc } = adquirente(venta);
  if (!emision || !venta.serie_comprobante || !venta.numero_comprobante) return null;
  return [emision.empresa.ruc, esFacturaVenta(venta) ? '01' : '03', venta.serie_comprobante,
    venta.numero_comprobante, dos(emision.impuesto), dos(total), fechaLima(venta).iso,
    tipos[tipo] || '', doc || '', '', ''].join('|');
}

function dibujarQR(pdf, datos, x, y) {
  const { modules } = QRCode.create(datos, { errorCorrectionLevel: 'Q' });
  const lado = 35 / (modules.size + 8);
  pdf.setFillColor('#000000');
  for (let i = 0; i < modules.size; i++) {
    for (let j = 0; j < modules.size; j++) {
      if (modules.get(i, j)) pdf.rect(x + (4 + j) * lado, y + (4 + i) * lado, lado + 0.015, lado + 0.015, 'F');
    }
  }
}

function cobro(v) {
  if (v.metodo_pago === 'Efectivo') {
    return v.monto_recibido == null ? 'Efectivo' :
      'Recibido S/ ' + dos(v.monto_recibido) + '    ·    Vuelto S/ ' + dos(v.vuelto);
  }
  const partes = [v.metodo_pago + ' aplicado S/ ' + dos(v.monto_plin ?? v.monto_yape ?? v.monto_total)];
  if (+v.monto_efectivo > 0) partes.push('Efectivo S/ ' + dos(v.monto_efectivo));
  if (+v.devolucion_transferencia > 0) partes.push('Excedente devuelto S/ ' + dos(v.devolucion_transferencia));
  return partes.join('    ·    ');
}

export function crearPDF(venta) {
  const error = validarComprobante(venta);
  if (error) throw new Error(error);
  const { filas, total, emision, bases } = calcularDesglose(venta);
  const { nombre, tipo, doc } = adquirente(venta);
  const { iso, hora } = fechaLima(venta);
  const empresa = emision?.empresa;
  const factura = esFacturaVenta(venta);
  const titulo = factura ? 'FACTURA SIMULADA' : 'BOLETA DE VENTA SIMULADA';
  const numero = construirNumeroComprobante(venta);
  const qr = venta.estado === 'Anulada' ? null : contenidoQR(venta);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true, precision: 3 });
  pdf.setProperties({ title: 'Simulación sin valor tributario · ' + titulo + ' ' + numero });
  function fuente(tam, negrita) {
    pdf.setFont('helvetica', negrita ? 'bold' : 'normal').setFontSize(tam);
  }
  function texto(str, x, y, tam = 9, negrita = false, color = tinta, align = 'left', ancho = 180) {
    fuente(tam, negrita);
    const valor = limpiar(str);
    const largo = pdf.getTextWidth(valor);
    if (largo > ancho) pdf.setFontSize(tam * ancho / largo);
    pdf.setTextColor(color).text(valor, x, y, { align });
  }
  function bloque(str, x, y, ancho, tam, negrita = false, color = tinta) {
    fuente(tam, negrita);
    for (const linea of pdf.splitTextToSize(limpiar(str), ancho)) {
      texto(linea, x, y, tam, negrita, color);
      y += tam * 0.44;
    }
    return y;
  }
  function fondo(x, y, w, h, color) {
    pdf.setFillColor(color).rect(x, y, w, h, 'F');
  }
  function cabecera() {
    fondo(0, 0, 210, 10, tinta);
    texto('SIMULACIÓN ACADÉMICA     /     SIN VALOR TRIBUTARIO     /     NO ENVIADO A SUNAT', 105, 6.6, 8, true, blanco, 'center');
    if (pdf.getNumberOfPages() > 1) {
      texto(titulo, 14, 21, 10, true);
      texto(numero, 196, 21, 11, true, verde, 'right');
      return 26;
    }
    fondo(122, 17, 74, 29, '#E4F4EF');
    texto(empresa ? 'RUC  ' + empresa.ruc : 'RUC NO DISPONIBLE', 159, 24, 9, true, verde, 'center');
    texto(titulo, 159, 32, 10, true, tinta, 'center', 69);
    texto(numero, 159, 41, 14, true, tinta, 'center');
    let y = bloque(empresa?.nombre || 'Registro histórico parcial', 14, 24, 103, 14, true);
    if (empresa) {
      y = bloque(empresa.direccion, 14, y + 1, 102, 9, false, gris);
      if (empresa.telefono) y = bloque('Tel. ' + empresa.telefono, 14, y, 102, 8.5, false, gris);
    } else {
      y = bloque('Faltan los datos originales del emisor y del impuesto. Los nombres pueden proceder de fichas actuales.', 14, y + 2, 102, 9, false, gris);
    }
    y = Math.max(y + 3, 51);
    fondo(14, y, 182, 16, claro);
    const columnas = [['EMISIÓN EN LIMA', iso.split('-').reverse().join('/') + '   ' + hora, 18],
      ['MONEDA', 'Soles (PEN)', 80], ['FORMA DE PAGO', 'Contado', 115],
      ['MEDIO', venta.metodo_pago + (venta.metodo_pago !== 'Efectivo' && +venta.monto_efectivo > 0 ? ' + efectivo' : ''), 157]];
    for (const [etiqueta, valor, x] of columnas) {
      texto(etiqueta, x, y + 6, 7, true, gris);
      texto(valor, x, y + 12, 9, true);
    }
    y += 24;
    texto('ADQUIRENTE', 14, y, 7.5, true, verde);
    if (doc) texto(tipo + '   ' + doc, 196, y, 9, true, tinta, 'right');
    y = bloque(nombre, 14, y + 6, 180, 10, true);
    if (factura && venta.cliente_direccion) y = bloque(venta.cliente_direccion, 14, y, 180, 9, false, gris);
    return y + 4;
  }
  const campos = [['CANT.', 29, 13], ['UND.', 41, 11], ['V. UNIT.', 121, 22], ['P. UNIT.', 144, 22], ['IGV', 165, 19], ['IMPORTE', 193, 26]];
  function tabla(y) {
    fondo(14, y, 182, 9, tinta);
    texto('DESCRIPCIÓN  /  CÓDIGO', 44, y + 6, 7.2, true, blanco);
    for (const [etiqueta, x] of campos) texto(etiqueta, x, y + 6, 7.2, true, blanco, 'right');
    return y + 9;
  }
  let y = tabla(cabecera());
  filas.forEach((f, i) => {
    const t = f.tributo;
    fuente(8.5, true);
    const lineas = pdf.splitTextToSize(limpiar([f.nombre, f.marca].filter(Boolean).join(' · ')), 53);
    fuente(7.5, false);
    const segunda = pdf.splitTextToSize(limpiar([f.codigo, t && afectaciones[t.codigo] + ' ' + t.codigo].filter(Boolean).join(' / ')), 53);
    const altura = 5 + (lineas.length + segunda.length) * 4;
    if (y + altura > (i === filas.length - 1 ? 194 : 275)) { pdf.addPage(); y = tabla(cabecera()); }
    if (i % 2 === 0) fondo(14, y, 182, altura, claro);
    lineas.forEach((s, k) => texto(s, 44, y + 5.5 + 4 * k, 8.5, true));
    segunda.forEach((s, k) => texto(s, 44, y + 5.5 + 4 * (lineas.length + k), 7.5, false, gris));
    const valores = [f.cantidad, 'NIU', t ? (f.precioUnitario * 100 / (100 + t.porcentaje)).toFixed(6) : '-',
      dos(f.precioUnitario), t ? dos(t.igv_centimos / 100) : '-', dos(f.subtotal)];
    campos.forEach(([, x, w], k) => texto(valores[k], x, y + 5.5, 8.5, k === 5, tinta, 'right', w));
    y += altura;
  });
  if (y > 194) { pdf.addPage(); y = cabecera(); }
  fondo(14, y, 182, 0.4, verde);
  y += 8;
  const totales = bases ? [
    ['Op. gravadas', bases['10'] / 100], ['Op. exoneradas', bases['20'] / 100], ['Op. inafectas', bases['30'] / 100],
  ] : emision ? [['Valor de venta', emision.base]] : [];
  if (emision) totales.push(['IGV (' + emision.porcentaje + ' %)', emision.impuesto]);
  for (const [etiqueta, valor] of totales) {
    texto(etiqueta, 127, y, 9, false, gris);
    texto(dos(valor), 193, y, 9, true, tinta, 'right');
    y += 6;
  }
  fondo(123, y - 2, 73, 12, verde);
  texto('TOTAL   S/', 127, y + 5.7, 10, true, blanco);
  texto(dos(total), 193, y + 5.7, 13, true, blanco, 'right', 40);
  const inicio = y - 6 * totales.length;
  texto('IMPORTE EN LETRAS', 14, inicio, 7.5, true, verde);
  let fin = bloque(numeroALetras(total), 14, inicio + 6, 102, 9, true);
  fin = bloque(cobro(venta), 14, fin + 2, 102, 8.5, false, gris);
  fin = bloque('Atendió  ' + (venta.usuario?.nombre || 'Sin registro'), 14, fin + 1, 102, 8, false, gris);
  y = Math.max(fin + 3, y + 18);
  if (y > 241) { pdf.addPage(); y = cabecera(); }
  if (qr) dibujarQR(pdf, qr, 14, y);
  const x = qr ? 54 : 14;
  texto('Documento de práctica', x, y + 9, 10, true, verde);
  texto(venta.estado === 'Anulada' ? 'Registro interno anulado; no vigente.' : qr ? 'QR de simulación sin firma digital ni valor resumen.' : 'Registro histórico con información parcial.', x, y + 15, 8.5, false, gris);
  texto('Este PDF no acredita una operación tributaria ni se comunica a SUNAT.', x, y + 20, 8.5, false, gris);
  texto('NIU = unidad. El precio unitario incluye el IGV cuando corresponde.', x, y + 25, 8.5, false, gris);
  if (venta.reembolsos?.length) {
    texto('Importe original · Reembolsado S/ ' + dos(total - venta.monto_neto) +
      ' · Venta neta S/ ' + dos(venta.monto_neto), x, y + 31, 9, true, verde);
  }
  const paginas = pdf.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    pdf.setPage(i);
    if (venta.estado === 'Anulada') {
      pdf.saveGraphicsState();
      pdf.setGState(new pdf.GState({ opacity: 0.35 }));
      pdf.setTextColor('#B00020').setFont('helvetica', 'bold').setFontSize(52);
      pdf.text('ANULADA', 105, 150, { align: 'center', angle: 25 });
      pdf.restoreGraphicsState();
      texto((factura ? 'FACTURA' : 'BOLETA') + ' ANULADA · REGISTRO INTERNO', 105, 277, 12, true, '#B00020', 'center');
    }
    fondo(14, 282, 182, 0.3, '#C4D4DC');
    texto('VENTA ' + venta.id + '     /     ' + numero + '     /     SIMULACIÓN', 14, 288, 7.5, true, gris);
    texto('Página ' + i + ' de ' + paginas, 196, 288, 8, false, gris, 'right');
  }
  return pdf;
}
