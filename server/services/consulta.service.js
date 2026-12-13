const { hoyPeru } = require('../utils/fechas');
const { NOMBRE_VALIDO, razonSocialValida } = require('../utils/documentos');
// Consultas de identidad a través de Decolecta o APIs Perú. Las credenciales
// son de servidor; APIS_PERU_TOKEN nunca se envía a la base URL de Decolecta.
// Si existen ambas credenciales se prioriza Decolecta, salvo que
// CONSULTA_API_PROVIDER indique explícitamente "apisperu".

const DECOLECTA_API_KEY = process.env.DECOLECTA_API_KEY;
const DECOLECTA_BASE_URL = (process.env.DECOLECTA_API_URL || 'https://api.decolecta.com/v1').replace(/\/+$/, '');
const APIS_PERU_TOKEN = process.env.APIS_PERU_TOKEN;
const APIS_PERU_BASE_URL = (process.env.APIS_PERU_API_URL || 'https://dniruc.apisperu.com/api/v1').replace(/\/+$/, '');
const VERIFIK_API_TOKEN = process.env.VERIFIK_API_TOKEN;

const seleccionarProveedor = () => {
  const elegido = process.env.CONSULTA_API_PROVIDER?.trim().toLowerCase();
  if (elegido && !['decolecta', 'apisperu'].includes(elegido)) {
    throw { status: 500, mensaje: 'CONSULTA_API_PROVIDER debe ser decolecta o apisperu.' };
  }
  return elegido || (DECOLECTA_API_KEY ? 'decolecta' : 'apisperu');
};

const obtenerToken = (proveedor) => {
  const token = proveedor === 'decolecta' ? DECOLECTA_API_KEY : APIS_PERU_TOKEN;
  if (!token) {
    const variable = proveedor === 'decolecta' ? 'DECOLECTA_API_KEY' : 'APIS_PERU_TOKEN';
    throw { status: 503, mensaje: `Servicio de consulta ${proveedor} no configurado (${variable}).` };
  }
  return token;
};

const leerJson = async (response, servicio, documento) => {
  let rawText;
  try {
    rawText = await response.text();
  } catch {
    throw { status: 502, mensaje: 'La respuesta del servicio de validación se interrumpió.' };
  }
  if ([400, 404, 422].includes(response.status)) {
    throw { status: 404, mensaje: `${documento} no encontrado en la consulta ${servicio}.` };
  }
  if (!response.ok) {
    console.error(`Error de consulta ${servicio}: status=${response.status}`);
    throw {
      status: response.status === 429 ? 503 : 502,
      mensaje: `No se pudo validar ${documento} en este momento. Intenta nuevamente más tarde.`,
    };
  }

  try {
    return JSON.parse(rawText);
  } catch {
    console.error(`Respuesta de consulta ${servicio} no es JSON válido`);
    throw { status: 502, mensaje: 'El servicio de validación devolvió una respuesta inválida.' };
  }
};

const consultarUnProveedor = async (tipo, numero, proveedor) => {
  const token = obtenerToken(proveedor);
  const servicio = tipo === 'dni' ? 'RENIEC' : 'SUNAT';
  const base = proveedor === 'decolecta' ? DECOLECTA_BASE_URL : APIS_PERU_BASE_URL;
  const url = proveedor === 'decolecta'
    ? new URL(`${base}/${tipo === 'dni' ? 'reniec/dni' : 'sunat/ruc'}`)
    : new URL(`${base}/${tipo}/${numero}`);

  if (proveedor === 'decolecta') url.searchParams.set('numero', numero);
  else url.searchParams.set('token', token);

  const headers = { Accept: 'application/json' };
  if (proveedor === 'decolecta') headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  } catch (err) {
    console.error(`Error de red al consultar ${servicio} con ${proveedor}:`, err.name || 'network');
    throw { status: 503, mensaje: `No se pudo conectar con el servicio de consulta ${servicio}. Intenta nuevamente.` };
  }

  const body = await leerJson(response, proveedor, servicio);
  if (body?.success === false) {
    const mensajeProveedor = [body.message, body.mensaje, body.error]
      .filter((valor) => typeof valor === 'string')
      .join(' ');
    if (/(?:no\s+(?:(?:se\s+)?encuentra|se\s+encontr[oó](?:n)?|se\s+encontraron|existe|fue\s+encontrad[oa])|not\s+found|does\s+not\s+exist|inexistente)/i.test(mensajeProveedor)) {
      throw { status: 404, mensaje: `${servicio === 'RENIEC' ? 'DNI' : 'RUC'} no encontrado en la consulta ${servicio}.` };
    }
    throw { status: 502, mensaje: `El servicio de consulta ${servicio} no devolvió una identidad válida.` };
  }
  if (!body || typeof body !== 'object') throw { status: 502, mensaje: 'Respuesta de identidad incompleta.' };
  return body?.data && typeof body.data === 'object' ? body.data : body;
};

const proveedoresConfigurados = () => {
  const preferido = seleccionarProveedor();
  return [preferido, preferido === 'decolecta' ? 'apisperu' : 'decolecta']
    .filter((proveedor) => proveedor === 'decolecta' ? Boolean(DECOLECTA_API_KEY) : Boolean(APIS_PERU_TOKEN));
};

const consultarProveedor = async (tipo, numero, validarRespuesta) => {
  const proveedores = proveedoresConfigurados();
  if (!proveedores.length) {
    throw { status: 503, mensaje: 'Configura DECOLECTA_API_KEY o APIS_PERU_TOKEN para consultar documentos.' };
  }

  let ultimoError;
  for (const proveedor of proveedores) {
    try {
      const datos = await consultarUnProveedor(tipo, numero, proveedor);
      return validarRespuesta(datos, numero);
    } catch (err) {
      if (![502, 503].includes(err.status)) throw err;
      ultimoError = err;
    }
  }
  throw ultimoError;
};

const texto = (...valores) => {
  const valor = valores.find((item) => typeof item === 'string' && item.trim());
  return valor ? valor.trim() : '';
};

const normalizarDocumentoDevuelto = (valor) =>
  typeof valor === 'string' || typeof valor === 'number' ? String(valor).trim() : '';

const consultarDniReniec = async (dni) => {
  if (!/^\d{8}$/.test(dni)) throw { status: 400, mensaje: 'El DNI debe tener 8 dígitos.' };
  return consultarProveedor('dni', dni, validarDniConsultado);
};

const validarDniConsultado = (data, dni) => {
  const dniDevuelto = normalizarDocumentoDevuelto(data.dni || data.numero_documento || data.document_number);
  if (!dniDevuelto || dniDevuelto !== dni) {
    throw { status: 502, mensaje: 'La consulta devolvió datos asociados a otro DNI.' };
  }

  const nombres = texto(data.nombres, data.first_name, data.first_names);
  const apellidoPaterno = texto(data.apellidoPaterno, data.apellido_paterno, data.first_last_name, data.paternal_surname);
  const apellidoMaterno = texto(data.apellidoMaterno, data.apellido_materno, data.second_last_name, data.maternal_surname);
  const nombreCompleto = texto(
    data.nombre_completo,
    data.full_name,
    data.fullName,
    data.nombreCompleto,
    nombres && apellidoPaterno && [apellidoPaterno, apellidoMaterno, nombres].filter(Boolean).join(' '),
  ).replace(/\s+/g, ' ');

  if (!NOMBRE_VALIDO.test(nombreCompleto)) throw { status: 502, mensaje: 'La consulta no confirmó el nombre completo.' };
  return {
    dni: dniDevuelto,
    nombres,
    apellido_paterno: apellidoPaterno,
    apellido_materno: apellidoMaterno,
    nombre_completo: nombreCompleto,
  };
};

const consultarRucSunat = async (ruc) => {
  if (!/^\d{11}$/.test(ruc)) throw { status: 400, mensaje: 'El RUC debe tener 11 dígitos.' };
  return consultarProveedor('ruc', ruc, validarRucConsultado);
};

const validarRucConsultado = (data, ruc) => {
  const rucDevuelto = normalizarDocumentoDevuelto(data.ruc || data.numero_documento || data.document_number);
  if (rucDevuelto !== ruc) {
    throw { status: 502, mensaje: 'La consulta no confirmó el mismo número de RUC.' };
  }

  const razonSocial = texto(data.razon_social, data.razonSocial, data.business_name, data.display_name, data.name);
  if (!razonSocialValida(razonSocial) || (ruc.startsWith('10') && !NOMBRE_VALIDO.test(razonSocial.replace(/\s+/g, ' ')))) {
    throw { status: 502, mensaje: 'La consulta no confirmó el titular del RUC.' };
  }

  return {
    ruc: rucDevuelto,
    razon_social: razonSocial,
    estado: texto(data.estado, data.status) || null,
    condicion: texto(data.condicion, data.condition) || null,
    direccion: texto(data.direccion, data['dirección'], data.direccion_fiscal, data.address, data.fiscal_address) || null,
    distrito: texto(data.distrito, data.district) || null,
    provincia: texto(data.provincia, data.province) || null,
    departamento: texto(data.departamento, data.department) || null,
  };
};

const fechaNacimientoValida = (fecha) => {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const fechaReal = new Date(Date.UTC(anio, mes - 1, dia));
  return fechaReal.getUTCFullYear() === anio && fechaReal.getUTCMonth() === mes - 1 &&
    fechaReal.getUTCDate() === dia && fecha <= hoyPeru();
};

const consultarCeVerifik = async (documento, fechaNacimiento) => {
  const numero = (typeof documento === 'string' ? documento : '').trim().toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z0-9]{9,12}$/.test(numero)) {
    throw { status: 400, mensaje: 'El carné de extranjería debe tener entre 9 y 12 letras o dígitos.' };
  }
  if (!fechaNacimientoValida(fechaNacimiento)) {
    throw { status: 400, mensaje: 'Ingresa una fecha de nacimiento válida para consultar el carné de extranjería.' };
  }
  if (!VERIFIK_API_TOKEN) {
    throw { status: 503, mensaje: 'Servicio de consulta de carné de extranjería no configurado (VERIFIK_API_TOKEN).' };
  }

  const [anio, mes, dia] = fechaNacimiento.split('-');
  const url = new URL('https://api.verifik.co/v2/pe/foreigner-id/ce');
  url.searchParams.set('documentNumber', numero);
  url.searchParams.set('dateOfBirth', `${dia}/${mes}/${anio}`);

  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${VERIFIK_API_TOKEN}` },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error('Error de red al consultar carné de extranjería con Verifik:', err.name || 'network');
    throw { status: 503, mensaje: 'No se pudo conectar con el servicio de consulta de carné de extranjería. Intenta nuevamente.' };
  }

  let body;
  try {
    body = await response.json();
  } catch {
    console.error('Respuesta de Verifik para carné de extranjería no es JSON válido');
    throw { status: 502, mensaje: 'El servicio de validación devolvió una respuesta inválida.' };
  }
  if (response.status === 404 || body?.code === 'NotFound') {
    throw { status: 404, mensaje: 'Carné de extranjería no encontrado en la consulta de Migraciones.' };
  }
  if (!response.ok) {
    console.error(`Error de consulta de carné de extranjería con Verifik: status=${response.status}`);
    throw {
      status: response.status === 429 ? 503 : 502,
      mensaje: 'No se pudo validar el carné de extranjería en este momento. Intenta nuevamente más tarde.',
    };
  }

  const data = body?.data && typeof body.data === 'object' ? body.data : body;
  if (!data || data.dateOfBirth !== url.searchParams.get('dateOfBirth')) {
    throw { status: 422, mensaje: 'No se pudo confirmar la fecha de nacimiento del titular.' };
  }
  const numeroDevuelto = typeof data.documentNumber === 'string'
    ? data.documentNumber.trim().toUpperCase().replace(/[\s-]/g, '')
    : '';
  const nombreCompleto = texto(data.fullName, data.full_name, data.nombre_completo).replace(/\s+/g, ' ');
  if (numeroDevuelto !== numero || !NOMBRE_VALIDO.test(nombreCompleto)) {
    throw { status: 502, mensaje: 'La consulta no confirmó el mismo carné de extranjería o no devolvió un nombre verificable.' };
  }
  const venceDocumento = texto(data.foreignerIdExpiration) || null;
  const vencimiento = venceDocumento?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!vencimiento) throw { status: 502, mensaje: 'No se pudo verificar la vigencia del carné.' };
  const [, diaVence, mesVence, anioVence] = vencimiento;
  const vence = [anioVence, mesVence, diaVence].join('-');
  const fecha = new Date(vence);
  if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== vence) {
    throw { status: 502, mensaje: 'Fecha de vencimiento inválida en la consulta.' };
  }
  if (vence < hoyPeru()) throw { status: 422, mensaje: 'El carné de extranjería figura vencido.' };
  return { numero_documento: numero, nombre_completo: nombreCompleto };
};

module.exports = { fechaNacimientoValida, consultarDniReniec, consultarRucSunat, consultarCeVerifik };
