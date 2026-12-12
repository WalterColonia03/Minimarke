// Debe coincidir con server/utils/documentos.js (no hay config compartida entre
// cliente y servidor). Art. 8 num. 3.10 del Reglamento de Comprobantes de Pago:
// una boleta de más de S/ 700 consigna nombres y documento de identidad.
export const UMBRAL_IDENTIFICACION = 700;

export const TIPOS_DOCUMENTO = {
  DNI:       { etiqueta: 'DNI',                      patron: /^(?!0{8}$)\d{8}$/ },
  CE:        { etiqueta: 'Carné de extranjería',     patron: /^[A-Z0-9]{9,12}$/ },
  PASAPORTE: { etiqueta: 'Pasaporte',                patron: /^[A-Z0-9]{6,12}$/ },
  PTP:       { etiqueta: 'Permiso Temporal de Permanencia (PTP)', patron: /^[A-Z0-9]{6,15}$/ },
  CPP:       { etiqueta: 'Carné de Permiso Temporal de Permanencia (CPP)', patron: /^[A-Z0-9]{6,15}$/ },
  OTRO:      { etiqueta: 'Documento de identidad del país de residencia (no domiciliado)', patron: /^[A-Z0-9]{6,15}$/ },
};

export const normalizarDocumento = (valor) => String(valor ?? '').trim().toUpperCase().replace(/[\s-]/g, '');

export const documentoValido = (tipo, numero) =>
  typeof numero === 'string' && typeof tipo === 'string' && Object.hasOwn(TIPOS_DOCUMENTO, tipo) && TIPOS_DOCUMENTO[tipo].patron.test(tipo === 'DNI' ? numero.trim() : normalizarDocumento(numero));

// Solo comprueba la estructura local. No acredita inscripción, estado ni domicilio.
export const rucValido = (valor) => {
  if (typeof valor !== 'string' || !/^(?!\d{2}0{8}\d$)(10|15|16|17|20)\d{9}$/.test(valor)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((total, peso, i) => total + peso * Number(valor[i]), 0);
  return (11 - suma % 11) % 10 === Number(valor[10]);
};

export const razonSocialValida = (valor) => typeof valor === 'string' &&
  /^(?=.*\p{L})(?=(?:.*[\p{L}\d]){2})[\p{L}\d .,'’"#&()º°/+-]{2,150}$/u.test(valor.trim().replace(/\s+/g, ' '));

export const direccionValida = (valor) => typeof valor === 'string' &&
  /^(?=.*\p{L})(?=(?:.*[\p{L}\d]){2})[\p{L}\d .,'’"#&()º°/+-]{3,200}$/u.test(valor.trim().replace(/\s+/g, ' '));

export const titularValido = (ruc, titular) =>
  razonSocialValida(titular) && (!String(ruc).startsWith('10') || nombreValido(titular));

export const datosFacturaValidos = (ruc, razonSocial, direccion) => {
  if (!rucValido(ruc) || !titularValido(ruc, razonSocial)) return false;
  if (direccion != null && typeof direccion !== 'string') return false;
  const direccionIngresada = (direccion ?? '').trim();
  return !direccionIngresada || direccionValida(direccionIngresada);
};

export const nombreValido = (nombre) => typeof nombre === 'string' && /^(?=.{3,150}$)(?=.* )\p{L}+(?:[’'-]\p{L}+)*\.?(?: \p{L}+(?:[’'-]\p{L}+)*\.?)+$/u.test(String(nombre ?? '').trim().replace(/\s+/g, ' '));

export const referenciaValida = (valor) => /^[A-Z0-9]{6,30}$/.test(normalizarDocumento(valor));

export const exigeIdentificacion = (total) => Number(total) > UMBRAL_IDENTIFICACION;
