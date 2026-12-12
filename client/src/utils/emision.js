export function construirNumeroComprobante(venta) {
  if (venta?.serie_comprobante && venta.numero_comprobante != null) {
    return `${venta.serie_comprobante}-${String(venta.numero_comprobante).padStart(8, '0')}`;
  }
  // Una venta sin serie y correlativo solo se puede identificar por su ID interno.
  return `ID-${String(venta?.id ?? 0).padStart(8, '0')}`;
}

export function datosEmision(venta) {
  const emision = venta?.emision;
  if (!emision) return null;
  const { empresa, igv_porcentaje, base_centimos, igv_centimos } = emision;
  if (!empresa?.nombre?.trim() || !empresa.direccion?.trim() || !/^\d{11}$/.test(empresa.ruc) ||
      !Number.isInteger(igv_porcentaje) || igv_porcentaje < 0 || igv_porcentaje > 100 ||
      !Number.isSafeInteger(base_centimos) || base_centimos < 0 ||
      !Number.isSafeInteger(igv_centimos) || igv_centimos < 0 ||
      base_centimos + igv_centimos !== Math.round(Number(venta.monto_total) * 100)) {
    throw new Error('Los datos originales de la venta están incompletos o no coinciden con el importe.');
  }
  return { empresa, porcentaje: igv_porcentaje, base: base_centimos / 100, impuesto: igv_centimos / 100 };
}

// ─── Monto en letras (Soles) ────────────────────────────────────────────────

export function numeroALetras(num) {
  const u = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE',
    'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const d = ['', 'DIEZ', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const ve = ['VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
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
  const centimos = Math.round(num * 100);
  const entero = Math.floor(centimos / 100);
  const decimal = centimos % 100;
  const letras = entero === 0 ? 'CERO' : convertir(entero);
  const moneda = entero === 1 ? 'SOL' : entero > 0 && entero % 1000000 === 0 ? 'DE SOLES' : 'SOLES';
  return `${letras} ${moneda} CON ${String(decimal).padStart(2, '0')}/100`;
}
