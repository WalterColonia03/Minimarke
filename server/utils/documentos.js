// Documentos de identidad aceptados para identificar al comprador en una
// boleta. Códigos de tipo según el catálogo 06 de SUNAT.
// Art. 8 num. 3.10 del Reglamento de Comprobantes de Pago: si el total de la
// boleta supera S/ 700 se consignan apellidos y nombres y el tipo y número del
// documento de identidad del adquirente.
const UMBRAL_IDENTIFICACION = 700;

const TIPOS_DOCUMENTO = {
  DNI:       { codigo: '1', etiqueta: 'DNI',                     patron: /^\d{8}$/ },
  CE:        { codigo: '4', etiqueta: 'Carné de extranjería',    patron: /^[A-Z0-9]{9,12}$/ },
  PASAPORTE: { codigo: '7', etiqueta: 'Pasaporte',               patron: /^[A-Z0-9]{6,12}$/ },
  PTP:       { codigo: 'F', etiqueta: 'Permiso Temporal de Permanencia (PTP)', patron: /^[A-Z0-9]{6,15}$/ },
  CPP:       { codigo: 'H', etiqueta: 'Carné de Permiso Temporal de Permanencia (CPP)', patron: /^[A-Z0-9]{6,15}$/ },
  OTRO:      { codigo: 'B', etiqueta: 'Documento de identidad del país de residencia (no domiciliado)', patron: /^[A-Z0-9]{6,15}$/ },
};

const normalizarNumeroDocumento = (valor) =>
  typeof valor === 'string' ? valor.trim().toUpperCase().replace(/[\s-]/g, '') : '';

const normalizarNombre = (valor) =>
  typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';

const NOMBRE_VALIDO = /^[\p{L}][\p{L}\s.'-]{2,149}$/u;

// Devuelve null si el documento es válido, o el mensaje de error.
function validarDocumento(tipo, numero) {
  const definicion = TIPOS_DOCUMENTO[tipo];
  if (!definicion) return 'Tipo de documento no válido';
  if (!definicion.patron.test(normalizarNumeroDocumento(numero))) {
    return `Número de ${definicion.etiqueta} no válido`;
  }
  return null;
}

// total en soles. Estrictamente mayor a 700: S/ 700.00 exactos no obligan.
const exigeIdentificacion = (total) => Number(total) > UMBRAL_IDENTIFICACION;

module.exports = {
  UMBRAL_IDENTIFICACION, TIPOS_DOCUMENTO, NOMBRE_VALIDO,
  normalizarNumeroDocumento, normalizarNombre, validarDocumento, exigeIdentificacion,
};
