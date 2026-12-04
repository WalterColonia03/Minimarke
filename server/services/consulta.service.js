// Consultas contra RENIEC/SUNAT (vía decolecta.com). Centralizado acá porque
// lo necesita más de un lugar: consulta.controller (autocompletado DNI/RUC),
// proveedor.controller (verificación server-side DEC-PRV-20) y venta.controller
// (verificación server-side para emisión de Factura).
//
// Privacidad (Ley N.° 29733): jamás imprimir DNI, RUC ni payloads de RENIEC/SUNAT
// en logs del servidor.

const { consultarDniVerifik, consultarRucVerifik } = require('./verifik.service');
const { cromaConfigurado, consultarRucCroma } = require('./croma.service');

const BASE_URL = 'https://api.decolecta.com/v1';
const DEFAULT_TIMEOUT_MS = 5000;

let mockSunatResolver = null;

const obtenerTimeoutMs = (overrideMs) => {
  const candidato = overrideMs !== undefined ? Number(overrideMs) : Number(process.env.CONSULTA_TIMEOUT_MS);
  if (Number.isInteger(candidato) && candidato > 0) {
    return candidato;
  }
  return DEFAULT_TIMEOUT_MS;
};

const construirHeaders = (token) => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/json',
});

/**
 * Permite inyectar un resolvedor determinista para pruebas unitarias/integración.
 * Solo surte efecto cuando NODE_ENV === 'test'.
 *
 * @param {Function|null} resolver
 */
const setSunatMockResolverForTest = (resolver) => {
  if (process.env.NODE_ENV !== 'test') {
    mockSunatResolver = null;
    return;
  }
  mockSunatResolver = typeof resolver === 'function' ? resolver : null;
};

const resolverMockSunatSiTest = async (ruc, opciones = {}) => {
  if (process.env.NODE_ENV !== 'test') {
    return null;
  }

  if (mockSunatResolver) {
    return mockSunatResolver(ruc, opciones);
  }

  const modoRaw = opciones.mockMode !== undefined ? opciones.mockMode : process.env.SUNAT_MOCK_MODE;
  const modo = typeof modoRaw === 'string' ? modoRaw.trim().toLowerCase() : '';
  if (!modo || modo === 'real') {
    return null;
  }

  if (modo === 'activo_habido') {
    const razonSocial = `EMPRESA VERIFICADA ${ruc}`;
    return {
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: razonSocial,
        nombre: razonSocial,
        estado: 'ACTIVO',
        condicion: 'HABIDO',
        direccion: 'AV. PRUEBA 123, LIMA',
        distrito: 'LIMA',
        provincia: 'LIMA',
        departamento: 'LIMA',
      },
    };
  }

  if (modo === 'baja' || modo === 'desfavorable' || modo === 'baja_oficio') {
    const razonSocial = `EMPRESA EN BAJA ${ruc}`;
    return {
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: razonSocial,
        nombre: razonSocial,
        estado: 'BAJA DE OFICIO',
        condicion: 'HABIDO',
        direccion: null,
        distrito: null,
        provincia: null,
        departamento: null,
      },
    };
  }

  if (modo === 'no_habido') {
    const razonSocial = `EMPRESA NO HABIDA ${ruc}`;
    return {
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: razonSocial,
        nombre: razonSocial,
        estado: 'ACTIVO',
        condicion: 'NO HABIDO',
        direccion: null,
        distrito: null,
        provincia: null,
        departamento: null,
      },
    };
  }

  if (modo === 'suspension') {
    const razonSocial = `EMPRESA SUSPENDIDA ${ruc}`;
    return {
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: razonSocial,
        nombre: razonSocial,
        estado: 'SUSPENSION TEMPORAL',
        condicion: 'HABIDO',
        direccion: null,
        distrito: null,
        provincia: null,
        departamento: null,
      },
    };
  }

  if (modo === 'estado_vacio') {
    const razonSocial = `EMPRESA SIN ESTADO ${ruc}`;
    return {
      resultado: 'encontrado',
      datos: {
        ruc,
        razon_social: razonSocial,
        nombre: razonSocial,
        estado: null,
        condicion: null,
        direccion: null,
        distrito: null,
        provincia: null,
        departamento: null,
      },
    };
  }

  if (modo === 'no_encontrado') {
    return {
      resultado: 'no_encontrado',
      codigo: 'SUNAT_NO_ENCONTRADO',
      mensaje: 'RUC no encontrado en SUNAT.',
    };
  }

  if (modo === 'no_disponible') {
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente.',
    };
  }

  return null;
};

const consultarDniReniec = async (dni, opciones = {}) => {
  const token = process.env.APIS_PERU_TOKEN?.trim();
  const verifikDisponible = Boolean(process.env.VERIFIK_API_TOKEN?.trim());
  if (!token && verifikDisponible) {
    return consultarDniVerifik(dni);
  }
  if (!token) {
    throw {
      status: 503,
      codigo: 'RENIEC_NO_DISPONIBLE',
      mensaje: 'Servicio de consulta de DNI no disponible temporalmente.',
    };
  }

  const timeoutMs = obtenerTimeoutMs(opciones.timeoutMs);
  let response;
  try {
    response = await fetch(`${BASE_URL}/reniec/dni?numero=${encodeURIComponent(dni)}`, {
      headers: construirHeaders(token),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (verifikDisponible) return consultarDniVerifik(dni);
    console.error(`Error de red/timeout al consultar RENIEC (${err?.name || 'Error'})`);
    throw {
      status: 503,
      codigo: 'RENIEC_NO_DISPONIBLE',
      mensaje: 'No se pudo conectar con el servicio de RENIEC. Intenta nuevamente en unos minutos.',
    };
  }

  if (response.status === 404) {
    throw { status: 404, codigo: 'RENIEC_NO_ENCONTRADO', mensaje: 'DNI no encontrado en RENIEC' };
  }
  if (!response.ok) {
    if (verifikDisponible && ([401, 403, 429].includes(response.status) || response.status >= 500)) {
      return consultarDniVerifik(dni);
    }
    console.error(`Error HTTP al consultar RENIEC: status=${response.status}`);
    throw {
      status: 503,
      codigo: 'RENIEC_NO_DISPONIBLE',
      mensaje: 'No se pudo consultar RENIEC en este momento. Intenta nuevamente más tarde.',
    };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    if (verifikDisponible) return consultarDniVerifik(dni);
    console.error('Respuesta de RENIEC no es JSON válido');
    throw {
      status: 503,
      codigo: 'RENIEC_NO_DISPONIBLE',
      mensaje: 'No se pudo consultar RENIEC en este momento. Intenta nuevamente más tarde.',
    };
  }

  if (data?.document_number !== dni) {
    throw {
      status: 422,
      codigo: 'RENIEC_RESPUESTA_INCONSISTENTE',
      mensaje: 'El DNI devuelto no coincide con la consulta. Revisa el número y vuelve a consultar.',
    };
  }

  return {
    nombres: data.first_name,
    apellido_paterno: data.first_last_name,
    apellido_materno: data.second_last_name,
    nombre_completo: data.full_name || `${data.first_name} ${data.first_last_name} ${data.second_last_name}`.trim(),
  };
};

/**
 * Consulta un RUC en SUNAT y clasifica estrictamente el resultado en 3 estados:
 * - `encontrado`: SUNAT respondió con datos del contribuyente
 * - `no_encontrado`: el RUC no existe en SUNAT (404/400/422 o sin razón social)
 * - `no_disponible`: timeout, error de red, HTTP 5xx/429/401/403, respuesta corrupta o falta de configuración
 *
 * @param {string} ruc
 * @param {{ timeoutMs?: number, mockMode?: string }} [opciones]
 * @returns {Promise<
 *   | { resultado: 'encontrado', datos: object }
 *   | { resultado: 'no_encontrado', codigo: string, mensaje: string }
 *   | { resultado: 'no_disponible', codigo: string, mensaje: string }
 * >}
 */
const consultarRucDetallado = async (ruc, opciones = {}) => {
  const resultadoMock = await resolverMockSunatSiTest(ruc, opciones);
  if (resultadoMock) {
    return resultadoMock;
  }

  const token = process.env.APIS_PERU_TOKEN;
  if (!token) {
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente.',
    };
  }

  const timeoutMs = obtenerTimeoutMs(opciones.timeoutMs);
  let response;
  try {
    response = await fetch(`${BASE_URL}/sunat/ruc?numero=${encodeURIComponent(ruc)}`, {
      headers: construirHeaders(token),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    console.error(`Error de red/timeout al consultar SUNAT (${err?.name || 'Error'})`);
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente.',
    };
  }

  // decolecta.com devuelve 404 (y a veces 400/422) cuando el RUC no existe en SUNAT.
  if ([400, 404, 422].includes(response.status)) {
    return {
      resultado: 'no_encontrado',
      codigo: 'SUNAT_NO_ENCONTRADO',
      mensaje: 'RUC no encontrado en SUNAT.',
    };
  }

  // HTTP 5xx, 429 (rate limit), 401/403 (credenciales/cuota del proveedor externo)
  // u otros fallos indican indisponibilidad del servicio externo.
  if (!response.ok) {
    console.error(`Error HTTP al consultar SUNAT: status=${response.status}`);
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente.',
    };
  }

  let data;
  try {
    data = await response.json();
  } catch {
    console.error('Respuesta de SUNAT no es JSON válido');
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente.',
    };
  }

  if (data?.numero_documento != null && String(data.numero_documento).trim() !== ruc) {
    return {
      resultado: 'no_disponible',
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'La respuesta tributaria no coincide con el RUC consultado.',
    };
  }

  // Algunos RUC inexistentes vuelven con 200 OK pero sin razón social.
  const razonSocial = typeof data?.razon_social === 'string' ? data.razon_social.trim() : '';
  if (!razonSocial) {
    return {
      resultado: 'no_encontrado',
      codigo: 'SUNAT_NO_ENCONTRADO',
      mensaje: 'RUC no encontrado en SUNAT.',
    };
  }

  return {
    resultado: 'encontrado',
    datos: {
      ruc: data.numero_documento || ruc,
      razon_social: razonSocial,
      nombre: razonSocial,
      estado: typeof data.estado === 'string' && data.estado.trim() ? data.estado.trim() : null,
      condicion: typeof data.condicion === 'string' && data.condicion.trim() ? data.condicion.trim() : null,
      direccion: data.direccion || null,
      distrito: data.distrito || null,
      provincia: data.provincia || null,
      departamento: data.departamento || null,
    },
  };
};

const consultarRucSunat = async (ruc, opciones = {}) => {
  let res;
  const verifikDisponible = opciones.paraVenta && Boolean(process.env.VERIFIK_API_TOKEN?.trim());
  const usarCroma = opciones.paraVenta && cromaConfigurado();
  if (usarCroma || (verifikDisponible && !process.env.APIS_PERU_TOKEN?.trim())) {
    res = await resolverMockSunatSiTest(ruc, opciones);
    if (!res) {
      if (!usarCroma) return { ...await consultarRucVerifik(ruc), proveedor: 'Verifik' };
      try {
        return await consultarRucCroma(ruc, verifikDisponible ? 12000 : undefined);
      } catch (error) {
        if (!verifikDisponible || error.status !== 503) throw error;
        return { ...await consultarRucVerifik(ruc), proveedor: 'Verifik' };
      }
    }
  }
  res ||= await consultarRucDetallado(ruc, opciones);
  if (res.resultado === 'encontrado') {
    return res.datos;
  }
  if (res.resultado === 'no_encontrado') {
    throw {
      status: 404,
      codigo: res.codigo || 'SUNAT_NO_ENCONTRADO',
      mensaje: res.mensaje || 'RUC no encontrado en SUNAT.',
    };
  }
  throw {
    status: 503,
    codigo: res.codigo || 'SUNAT_NO_DISPONIBLE',
    mensaje: res.mensaje || 'Servicio de verificación SUNAT no disponible temporalmente.',
  };
};

module.exports = {
  consultarDniReniec,
  consultarRucSunat,
  consultarRucDetallado,
  setSunatMockResolverForTest,
};
