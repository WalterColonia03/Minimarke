// Debe coincidir con server/utils/documentos.js (no hay config compartida entre
// cliente y servidor). Art. 8 num. 3.10 del Reglamento de Comprobantes de Pago:
// una boleta de más de S/ 700 consigna nombres y documento de identidad.
export const UMBRAL_IDENTIFICACION = 700;

export const TIPOS_DOCUMENTO = {
  DNI:       { etiqueta: 'DNI',                      patron: /^\d{8}$/ },
  CE:        { etiqueta: 'Carné de extranjería',     patron: /^[A-Z0-9]{9,12}$/ },
  PASAPORTE: { etiqueta: 'Pasaporte',                patron: /^[A-Z0-9]{6,12}$/ },
  PTP:       { etiqueta: 'Permiso Temporal de Permanencia (PTP)', patron: /^[A-Z0-9]{6,15}$/ },
  CPP:       { etiqueta: 'Carné de Permiso Temporal de Permanencia (CPP)', patron: /^[A-Z0-9]{6,15}$/ },
  OTRO:      { etiqueta: 'Documento de identidad del país de residencia (no domiciliado)', patron: /^[A-Z0-9]{6,15}$/ },
};

export const normalizarDocumento = (valor) => String(valor ?? '').trim().toUpperCase().replace(/[\s-]/g, '');

export const documentoValido = (tipo, numero) =>
  Boolean(TIPOS_DOCUMENTO[tipo]?.patron.test(normalizarDocumento(numero)));

export const nombreValido = (nombre) => /^[\p{L}][\p{L}\s.'-]{2,149}$/u.test(String(nombre ?? '').trim().replace(/\s+/g, ' '));

export const referenciaValida = (valor) => /^[A-Z0-9]{6,30}$/.test(normalizarDocumento(valor));

export const exigeIdentificacion = (total) => Number(total) > UMBRAL_IDENTIFICACION;
