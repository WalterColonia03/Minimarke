const { esFechaIsoValida, hoyPeru } = require('../utils/fechas');

const ORIGEN = 'https://api.verifik.co';
const MAX_IMAGEN_BYTES = 700 * 1024;
const NUMERO_CE = /^\d{6,15}$/;
const NUMERO_PASAPORTE = /^[A-Za-z0-9-]{6,15}$/;
const NO_DISPONIBLE = 'Verifik no está disponible. Reintenta antes de emitir la boleta identificada.';

function errorConsulta(status, mensaje) {
  return Object.assign(new Error('Consulta Verifik'), { status, mensaje });
}

async function pedirVerifik(url, opciones, tipo) {
  const token = process.env.VERIFIK_API_TOKEN?.trim();
  if (!token) throw errorConsulta(503, NO_DISPONIBLE);

  let respuesta;
  try {
    respuesta = await fetch(url, {
      ...opciones,
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token, ...opciones.headers },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw errorConsulta(503, NO_DISPONIBLE);
  }

  if (respuesta.status === 404 && tipo !== 'Pasaporte') {
    const documento = tipo === 'CE' ? 'carné' : tipo;
    throw errorConsulta(404, 'Verifik no encontró el ' + documento + '. Revisa los datos de la consulta.');
  }
  if (tipo === 'Pasaporte' && [400, 404, 409, 422].includes(respuesta.status)) {
    throw errorConsulta(422, 'Verifik no pudo leer el pasaporte. Prueba con una imagen clara.');
  }
  if (!respuesta.ok) throw errorConsulta(503, NO_DISPONIBLE);

  try {
    return (await respuesta.json()).data;
  } catch {
    throw errorConsulta(503, NO_DISPONIBLE);
  }
}

function exportarNombres(persona) {
  const nombres = typeof persona?.firstName === 'string' ? persona.firstName.trim() : '';
  const apellidos = typeof persona?.lastName === 'string' ? persona.lastName.trim() : '';
  if (!nombres || !apellidos || nombres.length > 150 || apellidos.length > 150 || nombres.length + apellidos.length + 1 > 255) {
    throw errorConsulta(422, 'Verifik no devolvió un nombre completo. Reintenta con el documento correcto.');
  }
  return { nombres, apellidos };
}

async function consultarCeVerifik({ numero, fecha_nacimiento: fechaNacimiento }) {
  if (typeof numero !== 'string' || !NUMERO_CE.test(numero)) {
    throw errorConsulta(400, 'Para consultar Verifik, ingresa un número de carné de 6 a 15 dígitos.');
  }
  if (!esFechaIsoValida(fechaNacimiento) || fechaNacimiento > hoyPeru()) {
    throw errorConsulta(400, 'Ingresa una fecha de nacimiento válida.');
  }
  const [anio, mes, dia] = fechaNacimiento.split('-');
  const fechaProveedor = [dia, mes, anio].join('/');
  const url = new URL('/v2/pe/foreigner-id/ce', ORIGEN);
  url.searchParams.set('documentNumber', numero);
  url.searchParams.set('dateOfBirth', fechaProveedor);

  const persona = await pedirVerifik(url, { method: 'GET' }, 'CE');
  if (persona?.documentNumber !== numero || (persona?.dateOfBirth && persona.dateOfBirth !== fechaProveedor)) {
    throw errorConsulta(422, 'Los datos devueltos por Verifik no coinciden con la consulta. Verifica el carné físico.');
  }
  const partesVencimiento = typeof persona.foreignerIdExpiration === 'string'
    ? persona.foreignerIdExpiration.split('/')
    : [];
  const vencimiento = partesVencimiento.reverse().join('-');
  const vigencia = esFechaIsoValida(vencimiento)
    ? (vencimiento < hoyPeru() ? 'vencido' : 'vigente')
    : 'sin_dato';
  return { ...exportarNombres(persona), resultado: 'encontrado', vigencia };
}

function imagenValida(imagen, tipo) {
  if (typeof imagen !== 'string' || imagen.length > Math.ceil(MAX_IMAGEN_BYTES / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imagen)) return false;
  const bytes = Buffer.from(imagen, 'base64');
  if (bytes.length > MAX_IMAGEN_BYTES || bytes.toString('base64') !== imagen) return false;
  if (tipo === 'image/jpeg') return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (tipo === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return false;
}

async function leerPasaporteVerifik({ imagen, tipo_imagen: tipo }) {
  if (!imagenValida(imagen, tipo)) {
    throw errorConsulta(400, 'Selecciona una imagen JPEG o PNG de hasta 700 KB.');
  }
  const respuesta = await pedirVerifik(new URL('/v3/ocr/scan-studio', ORIGEN), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentType: 'PA', image: imagen }),
  }, 'Pasaporte');
  const datos = respuesta?.documentType === 'PA' ? respuesta.OCRExtraction : null;
  const numero = typeof datos?.documentNumber === 'string' ? datos.documentNumber.trim() : '';
  if (!NUMERO_PASAPORTE.test(numero)) {
    throw errorConsulta(422, 'Verifik no pudo leer un número de pasaporte utilizable. Vuelve a leer la página de datos.');
  }
  return { ...exportarNombres(datos), numero, resultado: 'lectura_ocr' };
}

async function consultarRegistroVerifik(ruta, tipo, numero) {
  const url = new URL(ruta, ORIGEN);
  url.searchParams.set('documentType', tipo);
  url.searchParams.set('documentNumber', numero);
  const datos = await pedirVerifik(url, { method: 'GET' }, tipo);
  if (datos?.documentNumber !== numero || datos?.documentType !== tipo) {
    throw errorConsulta(422, 'Verifik devolvió otro documento. Revisa el dato y vuelve a consultar.');
  }
  return datos;
}

async function consultarDniVerifik(dni) {
  const identidad = await consultarRegistroVerifik('/v3/pe/cedula', 'DNI', dni);
  const { nombres, apellidos } = exportarNombres(identidad);
  return { nombres, apellido_paterno: apellidos, apellido_materno: '', nombre_completo: nombres + ' ' + apellidos };
}

async function consultarRucVerifik(ruc) {
  const ficha = await consultarRegistroVerifik('/v3/pe/company', 'RUC', ruc);
  const razon = typeof ficha.businessName === 'string' ? ficha.businessName.trim() : '';
  if (!razon || razon.length > 255) throw errorConsulta(422, 'Verifik no devolvió una razón social utilizable.');
  return {
    ruc,
    razon_social: razon,
    nombre: razon,
    estado: typeof ficha.stateTaxpayer === 'string' ? ficha.stateTaxpayer.trim() : null,
    condicion: typeof ficha.conditionTaxpayer === 'string' ? ficha.conditionTaxpayer.trim() : null,
    direccion: typeof ficha.address === 'string' ? ficha.address.trim() || null : null,
  };
}

module.exports = { consultarCeVerifik, leerPasaporteVerifik, consultarDniVerifik, consultarRucVerifik };
