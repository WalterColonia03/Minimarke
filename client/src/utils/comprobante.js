// ─── Utilidades de escape / formato (DEC-DOC-01, DEC-MSG-01) ───────────────

function esc(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function money(valor) {
  return `S/ ${Number(valor || 0).toFixed(2)}`;
}

// ─── Fecha oficial en zona horaria America/Lima (UTC-5) ────────────────────

export function formatearFechaLimaQR(fecha) {
  const d = fecha instanceof Date ? fecha : new Date(fecha || Date.now());
  if (Number.isNaN(d.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(d);
}

export function formatearFechaLimaVisible(fecha) {
  const d = fecha instanceof Date ? fecha : new Date(fecha || Date.now());
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

// ─── Resolución prioritaria de snapshots inmutables (DEC-DOC-01) ───────────

export function resolverEmisorComprobante(venta, empresa, igvRateFallback = 0.18) {
  const nombre = venta?.emisor_nombre_snapshot ?? empresa?.nombre ?? empresa?.nombre_empresa ?? '';
  const ruc = venta?.emisor_ruc_snapshot ?? empresa?.ruc ?? '';
  const direccion = venta?.emisor_direccion_snapshot ?? empresa?.direccion ?? '';
  const telefono = venta?.emisor_telefono_snapshot ?? empresa?.telefono ?? '';
  const serieBoleta = empresa?.serieBoleta ?? empresa?.serie_boleta ?? 'B001';
  const serieFactura = empresa?.serieFactura ?? empresa?.serie_factura ?? 'F001';

  let igvRate;
  if (venta?.igv_porcentaje_snapshot != null && Number.isFinite(Number(venta.igv_porcentaje_snapshot))) {
    igvRate = Number(venta.igv_porcentaje_snapshot) / 100;
  } else if (typeof igvRateFallback === 'number' && Number.isFinite(igvRateFallback)) {
    igvRate = igvRateFallback;
  } else if (empresa?.igv != null && Number.isFinite(Number(empresa.igv))) {
    igvRate = Number(empresa.igv) > 1 ? Number(empresa.igv) / 100 : Number(empresa.igv);
  } else {
    igvRate = 0.18;
  }

  return {
    nombre: String(nombre || '').trim(),
    ruc: String(ruc || '').trim(),
    direccion: String(direccion || '').trim(),
    telefono: String(telefono || '').trim(),
    serieBoleta,
    serieFactura,
    igvRate,
    igvPorcentaje: Math.round(igvRate * 100),
  };
}

export function resolverProductoDetalle(detalle) {
  const nombre =
    detalle?.producto_nombre_snapshot ||
    detalle?.producto?.nombre ||
    detalle?.nombre ||
    'Producto';
  const marca =
    detalle?.producto_marca_snapshot ??
    detalle?.producto?.marca ??
    detalle?.marca ??
    '';
  const codigo = detalle?.producto?.codigo_barras || detalle?.codigo_barras || '';
  return { nombre, marca, codigo };
}

// ─── Monto en letras (Soles) ────────────────────────────────────────────────

export function numeroALetras(num) {
  const u = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE',
    'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const d = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const ve = ['', 'VEINTIUN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
  const c = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
  function convertir(n) {
    if (n === 0) return '';
    if (n < 20) return u[n];
    if (n < 30) return ve[n - 20];
    if (n < 100) {
      const dec = d[Math.floor(n / 10)];
      const uni = n % 10;
      return uni > 0 ? dec + ' Y ' + u[uni] : dec;
    }
    if (n < 1000) return (n === 100 ? 'CIEN' : c[Math.floor(n / 100)] + (n % 100 > 0 ? ' ' + convertir(n % 100) : ''));
    if (n < 1000000) return (Math.floor(n / 1000) === 1 ? 'MIL' : convertir(Math.floor(n / 1000)) + ' MIL') + (n % 1000 > 0 ? ' ' + convertir(n % 1000) : '');
    return (Math.floor(n / 1000000) === 1 ? 'UN MILLÓN' : convertir(Math.floor(n / 1000000)) + ' MILLONES') + (n % 1000000 > 0 ? ' ' + convertir(n % 1000000) : '');
  }
  const entero = Math.floor(num);
  const decimal = Math.round((num - entero) * 100);
  const letras = entero === 0 ? 'CERO' : convertir(entero);
  return `SON: ${letras} CON ${String(decimal).padStart(2, '0')}/100 SOLES`;
}

// ─── Número de comprobante (serie + correlativo) ───────────────────────────

export function esFacturaVenta(venta) {
  return venta?.tipo_comprobante === 'Factura';
}

export function construirNumeroComprobante(venta, empresa) {
  const serieBoleta = empresa?.serieBoleta ?? empresa?.serie_boleta ?? 'B001';
  const serieFactura = empresa?.serieFactura ?? empresa?.serie_factura ?? 'F001';
  if (venta?.numero_comprobante != null) {
    const serie = venta.serie_comprobante || (esFacturaVenta(venta) ? serieFactura : serieBoleta);
    return `${serie}-${String(venta.numero_comprobante).padStart(8, '0')}`;
  }
  const serie = esFacturaVenta(venta) ? serieFactura : serieBoleta;
  return `${serie}-${String(venta?.id ?? 0).padStart(8, '0')}`;
}

export function construirNombreArchivoComprobante(venta, empresa) {
  const esFactura = esFacturaVenta(venta);
  const numero = construirNumeroComprobante(venta, empresa);
  const prefijo = venta?.estado === 'Anulada' ? 'ANULADO_' : '';
  return `${prefijo}${esFactura ? 'factura_interna' : 'boleta_interna'}_${numero}.pdf`;
}

// ─── Desglose de montos (operación gravada/inafecta + IGV en centavos exactos)

export function calcularDesglose(venta, igvRate) {
  const detalles = venta?.detalles || venta?.items || [];
  const filas = detalles.map((d) => {
    const cantidad = Number(d.cantidad ?? 0);
    const precioUnitario = Number(d.precio_unitario ?? d.precio ?? 0);
    const prod = resolverProductoDetalle(d);
    return {
      nombre: prod.nombre,
      marca: prod.marca,
      codigo: prod.codigo,
      cantidad,
      precioUnitario,
      subtotal: Number(d.subtotal ?? cantidad * precioUnitario),
    };
  });

  const tasaEfectiva =
    venta?.igv_porcentaje_snapshot != null && Number.isFinite(Number(venta.igv_porcentaje_snapshot))
      ? Number(venta.igv_porcentaje_snapshot) / 100
      : Number(igvRate ?? 0.18);

  const totalBruto = Number(venta?.monto_total ?? venta?.total ?? filas.reduce((s, f) => s + f.subtotal, 0));
  const totalCentavos = Math.round((Number.isFinite(totalBruto) ? totalBruto : 0) * 100);
  const tieneIgv = tasaEfectiva > 0;
  const gravadaCentavos = tieneIgv ? Math.round(totalCentavos / (1 + tasaEfectiva)) : 0;
  const igvCentavos = tieneIgv ? totalCentavos - gravadaCentavos : 0;

  const total = totalCentavos / 100;
  const gravada = gravadaCentavos / 100;
  const igv = igvCentavos / 100;
  const inafecta = tieneIgv ? 0 : total;

  return { filas, total, gravada, igv, inafecta, tieneIgv, igvRate: tasaEfectiva };
}

// ─── Validación previa a la generación del comprobante ─────────────────────

export function validarComprobante(venta, empresa) {
  const emisor = resolverEmisorComprobante(venta, empresa);
  if (!emisor.nombre) return 'Configura el nombre de la empresa en "Datos del Negocio" antes de generar comprobantes.';
  if (!/^\d{11}$/.test(emisor.ruc)) return 'Configura un RUC de empresa válido (11 dígitos) antes de generar comprobantes.';
  if (!emisor.direccion) return 'Configura la dirección de la empresa antes de generar comprobantes.';
  if (!venta?.id) return 'La venta no tiene un identificador válido.';

  const detalles = venta.detalles || venta.items || [];
  if (!detalles.length) return 'El comprobante no tiene productos.';
  if (!(Number(venta.monto_total ?? venta.total) > 0)) return 'El comprobante tiene un importe total inválido.';

  if (esFacturaVenta(venta)) {
    if (!/^\d{11}$/.test(venta.cliente_ruc || '')) return 'La factura requiere un RUC de cliente válido (11 dígitos).';
    if (!venta.cliente_razon_social?.trim()) return 'La factura requiere la razón social del cliente.';
  } else {
    const docCliente = venta.cliente_doc || venta.cliente_dni || '';
    const tipoDoc = venta.cliente_tipo_doc || (docCliente ? 'DNI' : '');
    if (docCliente) {
      if (tipoDoc === 'DNI' && !/^\d{8}$/.test(docCliente)) {
        return 'El DNI del adquirente no es válido.';
      }
      if ((tipoDoc === 'CE' || tipoDoc === 'Pasaporte') && !/^[A-Za-z0-9-]{6,15}$/.test(docCliente)) {
        return `El número de ${tipoDoc} del adquirente no es válido.`;
      }
    }
  }
  return null;
}

// ─── QR de referencia interna (zona horaria America/Lima) ──────────────────

function tipoDocComprobante(venta) {
  return esFacturaVenta(venta) ? '01' : '03';
}

function codigoTipoDocCliente(venta) {
  if (venta?.cliente_ruc || venta?.cliente_tipo_doc === 'RUC') return '6';
  if (venta?.cliente_tipo_doc === 'CE') return '4';
  if (venta?.cliente_tipo_doc === 'Pasaporte') return '7';
  if (venta?.cliente_tipo_doc === 'DNI' || venta?.cliente_doc || venta?.cliente_dni) return '1';
  return '0';
}

function nroDocCliente(venta) {
  return venta?.cliente_ruc || venta?.cliente_doc || venta?.cliente_dni || '-';
}

export function construirContenidoQR({ venta, empresa, numero, desglose, fecha }) {
  const emisor = resolverEmisorComprobante(venta, empresa);
  const [serie, correlativo] = String(numero || 'B001-00000000').split('-');
  return [
    emisor.ruc,
    tipoDocComprobante(venta),
    serie,
    correlativo,
    desglose.igv.toFixed(2),
    desglose.total.toFixed(2),
    formatearFechaLimaQR(fecha),
    codigoTipoDocCliente(venta),
    nroDocCliente(venta),
  ].join('|');
}

// ─── Generación del PDF (Comprobante interno de venta) ─────────────────────

export function construirHtmlComprobante({ venta, empresa, igvRate, qrDataUrl = '' } = {}) {
  const emisor = resolverEmisorComprobante(venta, empresa, igvRate);
  const esFactura = esFacturaVenta(venta);
  const esAnulada = venta?.estado === 'Anulada';
  const numero = construirNumeroComprobante(venta, emisor);
  const desglose = calcularDesglose(venta, emisor.igvRate);
  const fecha = new Date(venta.createdAt || Date.now());

  const docBoleta = venta.cliente_doc || venta.cliente_dni || '';
  const tipoDocLabel = esFactura
    ? 'RUC'
    : (venta.cliente_tipo_doc || (docBoleta ? 'DNI' : 'Documento'));
  const nroDoc = esFactura ? venta.cliente_ruc : (docBoleta || '—');

  const tieneApellidosNombres = Boolean(venta.cliente_apellidos || venta.cliente_nombres);
  const nombreCompuestoBoleta = [venta.cliente_nombres, venta.cliente_apellidos].filter(Boolean).join(' ').trim();
  const nombreCliente = esFactura
    ? venta.cliente_razon_social
    : (nombreCompuestoBoleta || venta.cliente?.nombre || venta.cliente_razon_social || 'Cliente varios');
  const direccionCliente = esFactura ? venta.cliente_direccion : '';

  const colorAcento = esAnulada ? '#dc2626' : '#6366f1';
  const colorAcentoOscuro = esAnulada ? '#991b1b' : '#4338ca';
  const bgAcentoSuave = esAnulada ? '#fef2f2' : '#eef2ff';
  const metodoPagoTexto =
    venta.metodo_pago === 'Flow'
      ? `${venta.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow Perú'}${venta.flow_order ? ` (Orden #${venta.flow_order})` : ''}`
      : venta.metodo_pago === 'Yape'
        ? `Yape/IziPay${venta.referencia_pago ? ` (Ref. ${venta.referencia_pago})` : ''}`
        : 'Efectivo';

  const bannerAnuladaHtml = esAnulada
    ? `
      <div style="border:2px solid #dc2626;border-radius:10px;background:#fef2f2;padding:10px 14px;margin-bottom:12px;text-align:center;">
        <div style="font-size:14px;font-weight:800;color:#b91c1c;letter-spacing:.8px;">
          COMPROBANTE ANULADO — SIN VALOR
        </div>
        ${venta.motivo_anulacion ? `<div style="margin-top:3px;font-size:10px;color:#7f1d1d;">Motivo: ${esc(venta.motivo_anulacion)}</div>` : ''}
        ${venta.anulado_en ? `<div style="margin-top:2px;font-size:9px;color:#991b1b;">Anulado el ${formatearFechaLimaVisible(venta.anulado_en)}</div>` : ''}
      </div>`
    : '';

  const filasHTML = desglose.filas.map((f, i) => `
    <tr style="background:${i % 2 === 0 ? '#ffffff' : '#f9fafb'};">
      <td style="padding:6px 8px;text-align:center;border-bottom:1px solid #f3f4f6;">${f.cantidad}</td>
      ${esFactura ? `<td style="padding:6px 8px;border-bottom:1px solid #f3f4f6;color:#6b7280;">${esc(f.codigo) || '—'}</td>` : ''}
      <td style="padding:6px 8px;border-bottom:1px solid #f3f4f6;">${esc(f.nombre)}${f.marca ? ` <span style="color:#9ca3af;">(${esc(f.marca)})</span>` : ''}</td>
      <td style="padding:6px 8px;text-align:right;border-bottom:1px solid #f3f4f6;">${money(f.precioUnitario)}</td>
      <td style="padding:6px 8px;text-align:right;border-bottom:1px solid #f3f4f6;font-weight:600;">${money(f.subtotal)}</td>
    </tr>
  `).join('');

  return `
    <div style="width:190mm;padding:14mm 16mm;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1f2937;background:#ffffff;box-sizing:border-box;">
      ${bannerAnuladaHtml}
      <table style="width:100%;border-collapse:collapse;margin-bottom:12px;">
        <tr>
          <td style="width:56%;vertical-align:top;">
            <div style="font-size:17px;font-weight:700;">${esc(emisor.nombre)}</div>
            <div style="margin-top:4px;font-size:10px;color:#6b7280;line-height:1.6;">
              ${esc(emisor.direccion)}<br>
              ${emisor.telefono ? `Tel: ${esc(emisor.telefono)}<br>` : ''}
              RUC ${esc(emisor.ruc)}
            </div>
          </td>
          <td style="width:44%;vertical-align:top;">
            <div style="float:right;width:240px;border:1.5px solid ${colorAcento};border-radius:10px;padding:10px 14px;text-align:center;background:${bgAcentoSuave};">
              <div style="font-size:9px;font-weight:700;color:${colorAcentoOscuro};letter-spacing:.5px;">
                COMPROBANTE INTERNO DE VENTA${esAnulada ? ' (ANULADO)' : ''}
              </div>
              <div style="margin-top:3px;font-size:11px;font-weight:600;color:${colorAcento};">
                ${esFactura ? 'Factura Interna' : 'Boleta Interna'}
              </div>
              <div style="margin-top:5px;font-size:15px;font-weight:700;color:${colorAcentoOscuro};">${esc(numero)}</div>
            </div>
          </td>
        </tr>
      </table>

      <div style="height:3px;background:${colorAcento};border-radius:2px;margin-bottom:12px;"></div>

      <div style="border:1px solid #e5e7eb;border-radius:10px;padding:10px 14px;margin-bottom:12px;background:#f9fafb;">
        <div style="font-size:9px;font-weight:700;color:${colorAcento};letter-spacing:.5px;margin-bottom:6px;">
          ${esFactura ? 'CLIENTE' : 'ADQUIRENTE'}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:10px;">
          <tr>
            <td style="width:18%;padding:2px 0;color:#6b7280;">${esc(tipoDocLabel)}:</td>
            <td style="width:32%;padding:2px 0;font-weight:600;">${esc(nroDoc)}</td>
            <td style="width:18%;padding:2px 0;color:#6b7280;">Fecha emisión:</td>
            <td style="width:32%;padding:2px 0;font-weight:600;">${formatearFechaLimaVisible(fecha)}</td>
          </tr>
          ${!esFactura && tieneApellidosNombres ? `
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Apellidos:</td>
            <td style="padding:2px 0;font-weight:600;">${esc(venta.cliente_apellidos || '—')}</td>
            <td style="padding:2px 0;color:#6b7280;">Nombres:</td>
            <td style="padding:2px 0;font-weight:600;">${esc(venta.cliente_nombres || '—')}</td>
          </tr>` : `
          <tr>
            <td style="padding:2px 0;color:#6b7280;">${esFactura ? 'Razón social' : 'Nombre'}:</td>
            <td style="padding:2px 0;font-weight:600;" colspan="3">${esc(nombreCliente)}</td>
          </tr>`}
          ${direccionCliente ? `
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Dirección:</td>
            <td style="padding:2px 0;font-weight:600;" colspan="3">${esc(direccionCliente)}</td>
          </tr>` : ''}
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Moneda:</td>
            <td style="padding:2px 0;font-weight:600;">Soles (S/)</td>
            <td style="padding:2px 0;color:#6b7280;">IGV:</td>
            <td style="padding:2px 0;font-weight:600;">${emisor.igvPorcentaje}%</td>
          </tr>
          <tr>
            <td style="padding:2px 0;color:#6b7280;">Medio de pago:</td>
            <td style="padding:2px 0;font-weight:600;" colspan="3">${esc(metodoPagoTexto)}${esAnulada ? ' · ESTADO: ANULADA' : ''}</td>
          </tr>
        </table>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:10px;">
        <thead>
          <tr style="background:${colorAcento};color:#ffffff;">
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
              <tr>
                <td style="padding:4px 8px;color:#6b7280;text-align:right;">${desglose.tieneIgv ? 'Operación gravada' : 'Operación inafecta'}</td>
                <td style="padding:4px 8px;text-align:right;font-weight:600;width:90px;">${money(desglose.tieneIgv ? desglose.gravada : desglose.inafecta)}</td>
              </tr>
              <tr>
                <td style="padding:4px 8px;color:#6b7280;text-align:right;">IGV (${emisor.igvPorcentaje}%)</td>
                <td style="padding:4px 8px;text-align:right;font-weight:600;">${money(desglose.igv)}</td>
              </tr>
              <tr style="background:${bgAcentoSuave};">
                <td style="padding:6px 8px;text-align:right;font-weight:700;color:${colorAcentoOscuro};">Importe total</td>
                <td style="padding:6px 8px;text-align:right;font-weight:700;color:${colorAcentoOscuro};">${money(desglose.total)}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <div style="margin-top:16px;border-top:1px solid #e5e7eb;padding-top:10px;">
        <table style="width:100%;border-collapse:collapse;">
          <tr>
            <td style="width:70px;vertical-align:top;">
              ${qrDataUrl ? `<img src="${qrDataUrl}" style="width:64px;height:64px;" />` : ''}
            </td>
            <td style="vertical-align:top;padding-left:10px;font-size:8px;color:#6b7280;line-height:1.6;">
              <strong style="color:#374151;">Comprobante interno de venta — Sin validez tributaria SUNAT</strong><br>
              Documento de control interno del minimarket (no reemplaza un Comprobante de Pago Electrónico XML UBL 2.1 con CDR SUNAT).<br>
              Emisor: ${esc(emisor.nombre)} — RUC ${esc(emisor.ruc)}
            </td>
          </tr>
        </table>
      </div>
    </div>
  `;
}

export async function generarComprobantePDF(venta, empresa, igvRate) {
  const error = validarComprobante(venta, empresa);
  if (error) throw new Error(error);

  const [{ default: html2pdf }, { default: QRCode }] = await Promise.all([
    import('html2pdf.js'),
    import('qrcode'),
  ]);

  const emisor = resolverEmisorComprobante(venta, empresa, igvRate);
  const numero = construirNumeroComprobante(venta, emisor);
  const desglose = calcularDesglose(venta, emisor.igvRate);
  const fecha = new Date(venta.createdAt || Date.now());
  const contenidoQR = construirContenidoQR({ venta, empresa: emisor, numero, desglose, fecha });

  const qrDataUrl = await QRCode.toDataURL(contenidoQR, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 200,
    color: { dark: '#111827', light: '#ffffff' },
  });

  const container = document.createElement('div');
  container.innerHTML = construirHtmlComprobante({ venta, empresa: emisor, igvRate, qrDataUrl });

  const opt = {
    margin: 8,
    filename: construirNombreArchivoComprobante(venta, emisor),
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
  };

  await html2pdf().set(opt).from(container.firstElementChild).save();
}
