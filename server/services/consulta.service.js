// Consultas de identidad a través de Decolecta o APIs Perú. Las credenciales
// son de servidor; APIS_PERU_TOKEN nunca se envía a la base URL de Decolecta.
// Si existen ambas credenciales se prioriza Decolecta, salvo que
// CONSULTA_API_PROVIDER indique explícitamente "apisperu".

const DECOLECTA_API_KEY = process.env.DECOLECTA_API_KEY;
const DECOLECTA_BASE_URL = (process.env.DECOLECTA_API_URL || 'https://api.decolecta.com/v1').replace(/\/+$/, '');
const APIS_PERU_TOKEN = process.env.APIS_PERU_TOKEN;
const APIS_PERU_BASE_URL = (process.env.APIS_PERU_API_URL || 'https://dniruc.apisperu.com/api/v1').replace(/\/+$/, '');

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
  const rawText = await response.text();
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

const consultarProveedor = async (tipo, numero) => {
  const proveedor = seleccionarProveedor();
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
  return body?.data && typeof body.data === 'object' ? body.data : body;
};

const texto = (...valores) => {
  const valor = valores.find((item) => typeof item === 'string' && item.trim());
  return valor ? valor.trim() : '';
};

const normalizarDocumentoDevuelto = (valor) =>
  typeof valor === 'string' || typeof valor === 'number' ? String(valor).replace(/\D/g, '') : '';

const consultarDniReniec = async (dni) => {
  if (!/^\d{8}$/.test(dni)) throw { status: 400, mensaje: 'El DNI debe tener 8 dígitos.' };
  const data = await consultarProveedor('dni', dni);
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
    [apellidoPaterno, apellidoMaterno, nombres].filter(Boolean).join(' '),
  ).replace(/\s+/g, ' ');

  if (!nombreCompleto) throw { status: 404, mensaje: 'DNI no encontrado en la consulta RENIEC.' };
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
  const data = await consultarProveedor('ruc', ruc);
  const rucDevuelto = normalizarDocumentoDevuelto(data.ruc || data.numero_documento || data.document_number);
  if (rucDevuelto !== ruc) {
    throw { status: 502, mensaje: 'La consulta no confirmó el mismo número de RUC.' };
  }

  const razonSocial = texto(data.razon_social, data.razonSocial, data.business_name, data.display_name, data.name);
  if (!razonSocial) throw { status: 404, mensaje: 'RUC no encontrado en la consulta SUNAT.' };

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

module.exports = { consultarDniReniec, consultarRucSunat };
