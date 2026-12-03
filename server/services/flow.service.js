/**
 * server/services/flow.service.js
 *
 * Cliente e integrador oficial para Pasarela de Pagos Flow Perú (https://web.flow.cl/es-pe/).
 * Cumple estricto principio de cero secretos en logs/errores: lee únicamente variables de
 * entorno en tiempo de ejecución (FLOW_API_URL, FLOW_API_KEY, FLOW_SECRET_KEY, FLOW_CURRENCY,
 * FLOW_PAYMENT_METHOD, FLOW_URL_CONFIRMATION, FLOW_URL_RETURN, FLOW_TIMEOUT_MS) y jamás
 * imprime llaves, firmas HMAC-SHA256, tokens ni correos.
 *
 * Incluye modo mock determinista únicamente cuando `process.env.NODE_ENV === 'test'`.
 */

const crypto = require('node:crypto');
const { aCentavos, centavosADecimalString } = require('../utils/dinero');

const DEFAULT_FLOW_API_URL = 'https://sandbox.flow.cl/api';
const DEFAULT_TIMEOUT_MS = 10000;
const STATUS_PENDIENTE = 1;
const STATUS_PAGADO = 2;
const STATUS_RECHAZADO = 3;
const STATUS_ANULADO = 4;

let mockFlowResolver = null;
const mockPendienteLuegoPagadoCounts = new Map();
const reembolsosSimulados = new Map();

const obtenerApiUrl = () => {
  const raw = typeof process.env.FLOW_API_URL === 'string' ? process.env.FLOW_API_URL.trim() : '';
  const base = raw || DEFAULT_FLOW_API_URL;
  return base.replace(/\/+$/, '');
};

const obtenerTimeoutMs = (overrideMs) => {
  const candidato = overrideMs !== undefined ? Number(overrideMs) : Number(process.env.FLOW_TIMEOUT_MS);
  if (Number.isInteger(candidato) && candidato > 0) {
    return candidato;
  }
  return DEFAULT_TIMEOUT_MS;
};

const obtenerMonedaConfigurada = () => {
  const raw = typeof process.env.FLOW_CURRENCY === 'string' ? process.env.FLOW_CURRENCY.trim().toUpperCase() : '';
  return raw || 'PEN';
};

const obtenerMetodoPagoConfigurado = () => {
  const raw = Number(process.env.FLOW_PAYMENT_METHOD);
  if (Number.isInteger(raw) && raw > 0) {
    return raw;
  }
  return 9; // Todos los medios contratados en Flow Perú
};

const normalizarModoMockTest = (opciones = {}) => {
  if (process.env.NODE_ENV !== 'test') {
    return '';
  }
  const raw = opciones.mockMode !== undefined ? opciones.mockMode : process.env.FLOW_MOCK_MODE;
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
};

/**
 * Permite inyectar un resolvedor determinista para pruebas unitarias/integración.
 * Solo surte efecto cuando NODE_ENV === 'test'.
 *
 * @param {Function|null} resolver
 */
const setFlowMockResolverForTest = (resolver) => {
  if (process.env.NODE_ENV !== 'test') {
    mockFlowResolver = null;
    return;
  }
  mockFlowResolver = typeof resolver === 'function' ? resolver : null;
};

/**
 * Reinicia contadores en memoria usados por el modo mock `pendiente_luego_pagado`.
 * Solo surte efecto en NODE_ENV === 'test'.
 */
const resetFlowMockStateForTest = () => {
  if (process.env.NODE_ENV !== 'test') return;
  mockPendienteLuegoPagadoCounts.clear();
  reembolsosSimulados.clear();
};

/**
 * Genera la firma HMAC-SHA256 requerida por Flow API (`s`):
 * 1. Excluye la propia clave `s` y entradas con valor null, undefined o cadena vacía.
 * 2. Convierte cada valor a String.
 * 3. Ordena los nombres de parámetros en orden alfabético ascendente.
 * 4. Concatena `nombre + valor` sin separadores ni codificación URL.
 * 5. Calcula HMAC-SHA256 hexadecimal UTF-8 usando `secretKey`.
 *
 * @param {Record<string, unknown>} params
 * @param {string} secretKey
 * @returns {string}
 */
const generarFirmaFlow = (params = {}, secretKey = '') => {
  if (typeof secretKey !== 'string' || !secretKey) {
    throw new Error('Falta secretKey para firmar petición Flow');
  }
  const entradas = Object.entries(params || {})
    .filter(([k, v]) => k !== 's' && v !== undefined && v !== null && String(v) !== '')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  let toSign = '';
  for (const [clave, valor] of entradas) {
    toSign += `${clave}${String(valor)}`;
  }

  return crypto.createHmac('sha256', secretKey).update(toSign, 'utf8').digest('hex');
};

/**
 * Normaliza los parámetros de envío a strings y adjunta exactamente su firma `s`
 * calculada sobre esos mismos pares clave/valor.
 *
 * @param {Record<string, unknown>} params
 * @param {string} secretKey
 * @returns {Record<string, string>}
 */
const construirParamsFirmadosFlow = (params = {}, secretKey = '') => {
  const normalizados = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (k === 's' || v === undefined || v === null) continue;
    const texto = String(v);
    if (texto === '') continue;
    normalizados[k] = texto;
  }
  const firma = generarFirmaFlow(normalizados, secretKey);
  return {
    ...normalizados,
    s: firma,
  };
};

/**
 * Retorna información pública no sensible de configuración Flow para el cliente UI.
 */
const obtenerConfigPublicaFlow = (opciones = {}) => {
  const baseUrl = obtenerApiUrl();
  const modoMock = normalizarModoMockTest(opciones);
  const tieneCredenciales = Boolean(
    typeof process.env.FLOW_API_KEY === 'string' &&
    process.env.FLOW_API_KEY.trim() &&
    typeof process.env.FLOW_SECRET_KEY === 'string' &&
    process.env.FLOW_SECRET_KEY.trim()
  );
  const ambiente = baseUrl.includes('sandbox.flow.cl') ? 'sandbox' : 'produccion';

  return {
    habilitado: Boolean(tieneCredenciales || mockMockDisponible(opciones, modoMock)),
    moneda: obtenerMonedaConfigurada(),
    ambiente,
    metodo_pago_defecto: obtenerMetodoPagoConfigurado(),
  };
};

function mockMockDisponible(opciones = {}, modoMock = '') {
  if (process.env.NODE_ENV !== 'test') return false;
  if (mockFlowResolver) return true;
  if (modoMock && modoMock !== 'real') return true;
  if (opciones.forceMock === true) return true;
  return false;
}

const construirOrdenMockDeterminista = ({ commerceOrder }) => {
  const sufijo = crypto
    .createHash('sha256')
    .update(String(commerceOrder || Date.now()))
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
  const token = `FLWTST${sufijo}`;
  const numHash = parseInt(sufijo.slice(0, 7), 16) || 100001;
  const flowOrder = 9000000 + (numHash % 8999999);
  const baseUrl = obtenerApiUrl().replace(/\/api$/, '');
  return {
    url: `${baseUrl}/app/web/pay.php`,
    token,
    flowOrder,
  };
};

const ejecutarMockSiTest = async (operacion, payload = {}, opciones = {}) => {
  if (process.env.NODE_ENV !== 'test') {
    return null;
  }

  if (mockFlowResolver) {
    return mockFlowResolver(operacion, payload, opciones);
  }

  const modo = normalizarModoMockTest(opciones);
  if (!modo || modo === 'real') {
    return null;
  }

  if (operacion === 'payment/create') {
    if (modo === 'no_disponible') {
      throw {
        status: 503,
        codigo: 'FLOW_NO_DISPONIBLE',
        mensaje: 'La pasarela Flow no está disponible en este momento. Intenta nuevamente o usa otro medio de pago.',
      };
    }
    if (modo === 'rechazo_creacion') {
      throw {
        status: 400,
        codigo: 'FLOW_RECHAZADO',
        mensaje: 'Flow rechazó los parámetros de la orden de pago.',
      };
    }
    return construirOrdenMockDeterminista(payload);
  }

  if (operacion === 'payment/getStatus') {
    if (modo === 'no_disponible') {
      throw {
        status: 503,
        codigo: 'FLOW_NO_DISPONIBLE',
        mensaje: 'No se pudo consultar el estado del pago en Flow. Intenta nuevamente.',
      };
    }

    const token = String(payload.token || '');
    const meta = opciones.pagoMeta || {};
    const montoBaseCentavos = aCentavos(meta.monto || 0);
    const montoDecimal = montoBaseCentavos > 0 ? Number(centavosADecimalString(montoBaseCentavos)) : 0;
    const monedaBase = meta.moneda || obtenerMonedaConfigurada();
    const commerceOrder = meta.commerce_order || 'MMK-MOCK';
    const flowOrder = meta.flow_order || 9000001;

    if (modo === 'pendiente') {
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_PENDIENTE,
        amount: montoDecimal,
        currency: monedaBase,
        paymentData: null,
      };
    }

    if (modo === 'pendiente_luego_pagado') {
      const vistas = (mockPendienteLuegoPagadoCounts.get(token) || 0) + 1;
      mockPendienteLuegoPagadoCounts.set(token, vistas);
      if (vistas === 1) {
        return {
          flowOrder,
          commerceOrder,
          status: STATUS_PENDIENTE,
          amount: montoDecimal,
          currency: monedaBase,
          paymentData: null,
        };
      }
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_PAGADO,
        amount: montoDecimal,
        currency: monedaBase,
        paymentData: {
          date: '2026-12-02 20:50:00',
          media: 'Flow Sandbox (Yape/Tarjeta)',
          amount: montoDecimal,
          currency: monedaBase,
        },
      };
    }

    if (modo === 'rechazado') {
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_RECHAZADO,
        amount: montoDecimal,
        currency: monedaBase,
        paymentData: null,
      };
    }

    if (modo === 'anulado') {
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_ANULADO,
        amount: montoDecimal,
        currency: monedaBase,
        paymentData: null,
      };
    }

    if (modo === 'monto_distinto') {
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_PAGADO,
        amount: Number((montoDecimal + 10).toFixed(2)),
        currency: monedaBase,
        paymentData: {
          media: 'Flow Sandbox (Tarjeta)',
          amount: Number((montoDecimal + 10).toFixed(2)),
          currency: monedaBase,
        },
      };
    }

    if (modo === 'moneda_distinta') {
      return {
        flowOrder,
        commerceOrder,
        status: STATUS_PAGADO,
        amount: montoDecimal,
        currency: 'CLP',
        paymentData: {
          media: 'Flow Sandbox (Tarjeta)',
          amount: montoDecimal,
          currency: 'CLP',
        },
      };
    }

    if (modo === 'orden_distinta') {
      return {
        flowOrder,
        commerceOrder: `${commerceOrder}-ALTERADA`,
        status: STATUS_PAGADO,
        amount: montoDecimal,
        currency: monedaBase,
        paymentData: {
          media: 'Flow Sandbox (Tarjeta)',
          amount: montoDecimal,
          currency: monedaBase,
        },
      };
    }

    // Default en test (`pagado`)
    return {
      flowOrder,
      commerceOrder,
      status: STATUS_PAGADO,
      amount: montoDecimal,
      currency: monedaBase,
      paymentData: {
        date: '2026-12-02 20:50:00',
        media: 'Flow Sandbox (Yape/Tarjeta)',
        amount: montoDecimal,
        currency: monedaBase,
      },
    };
  }

  if (operacion === 'refund/create') {
    if (modo === 'no_disponible' || modo === 'reembolso_fallido') {
      throw {
        status: 503,
        codigo: 'FLOW_REEMBOLSO_FALLIDO',
        definitivo: modo === 'reembolso_fallido',
        mensaje: 'Flow no confirmó la creación de la solicitud de reembolso.',
      };
    }
    const digest = crypto.createHash('sha256').update(payload.refundCommerceOrder).digest();
    const flowRefundOrder = String(digest.readUIntBE(0, 6));
    const token = `RFL${flowRefundOrder}`;
    const reembolso = {
      token,
      flowRefundOrder,
      date: '2026-12-02 20:55:00',
      status: 'created',
      amount: String(payload.amount),
    };
    reembolsosSimulados.set(token, reembolso);
    return reembolso;
  }

  if (operacion === 'refund/getStatus') {
    if (modo === 'no_disponible') {
      throw {
        status: 503,
        codigo: 'FLOW_NO_DISPONIBLE',
        mensaje: 'No se pudo consultar el estado del reembolso en Flow.',
      };
    }
    const reembolso = reembolsosSimulados.get(payload.token);
    if (!reembolso) throw { status: 404, mensaje: 'Solicitud de reembolso desconocida en el simulador' };
    const estado = /^reembolso_(created|accepted|rejected|canceled|refunded)$/.exec(modo);
    return { ...reembolso, status: estado ? estado[1] : reembolso.status };
  }

  return null;
};

const obtenerCredencialesFlow = () => {
  const apiKey = typeof process.env.FLOW_API_KEY === 'string' ? process.env.FLOW_API_KEY.trim() : '';
  const secretKey = typeof process.env.FLOW_SECRET_KEY === 'string' ? process.env.FLOW_SECRET_KEY.trim() : '';
  if (!apiKey || !secretKey) {
    throw {
      status: 503,
      codigo: 'FLOW_NO_CONFIGURADO',
      definitivo: true,
      mensaje: 'La pasarela Flow no está configurada en este servidor.',
    };
  }
  return { apiKey, secretKey };
};

const ejecutarPeticionFlow = async ({ endpoint, method, params, timeoutMs }) => {
  const { apiKey, secretKey } = obtenerCredencialesFlow();
  const baseUrl = obtenerApiUrl();
  const firmados = construirParamsFirmadosFlow({ ...params, apiKey }, secretKey);
  const queryOForm = new URLSearchParams(firmados);

  const esGet = method === 'GET';
  const urlFinal = esGet ? `${baseUrl}/${endpoint}?${queryOForm.toString()}` : `${baseUrl}/${endpoint}`;

  let response;
  try {
    response = await fetch(urlFinal, {
      method,
      headers: esGet
        ? { Accept: 'application/json' }
        : {
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
      body: esGet ? undefined : queryOForm.toString(),
      signal: AbortSignal.timeout(obtenerTimeoutMs(timeoutMs)),
    });
  } catch (err) {
    console.error(`Error de red/timeout al comunicar con Flow (${endpoint}): ${err?.name || 'Error'}`);
    throw {
      status: 503,
      codigo: 'FLOW_NO_DISPONIBLE',
      mensaje: 'No se pudo conectar con la pasarela Flow. Intenta nuevamente en unos segundos.',
    };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    console.error(`Error HTTP de Flow (${endpoint}): status=${response.status}`);
    if (endpoint === 'refund/create' && [400, 401].includes(response.status) && data?.code != null) {
      throw {
        status: 400,
        codigo: 'FLOW_REEMBOLSO_RECHAZADO',
        definitivo: true,
        mensaje: 'Flow rechazó la solicitud de reembolso. Revisa la operación antes de reintentar.',
      };
    }
    if (response.status >= 400 && response.status < 500 && response.status !== 401 && response.status !== 403 && response.status !== 429) {
      const detalleFlow = typeof data?.message === 'string' ? data.message.trim() : '';
      throw {
        status: 400,
        codigo: 'FLOW_RECHAZADO',
        mensaje: detalleFlow ? `Flow rechazó la operación: ${detalleFlow}` : 'Flow rechazó la solicitud de pago.',
      };
    }
    throw {
      status: 503,
      codigo: 'FLOW_NO_DISPONIBLE',
      mensaje: 'La pasarela Flow no está disponible en este momento. Intenta nuevamente.',
    };
  }

  if (!data || typeof data !== 'object') {
    throw {
      status: 503,
      codigo: 'FLOW_NO_DISPONIBLE',
      mensaje: 'Respuesta inválida de la pasarela Flow.',
    };
  }

  return data;
};

const crearOrdenPago = async ({
  commerceOrder,
  subject,
  currency,
  amount,
  email,
  paymentMethod,
  urlConfirmation,
  urlReturn,
}, opciones = {}) => {
  const payload = {
    commerceOrder,
    subject,
    currency: currency || obtenerMonedaConfigurada(),
    amount,
    email,
    paymentMethod: paymentMethod ?? obtenerMetodoPagoConfigurado(),
    urlConfirmation: urlConfirmation || process.env.FLOW_URL_CONFIRMATION,
    urlReturn: urlReturn || process.env.FLOW_URL_RETURN,
  };

  const mock = await ejecutarMockSiTest('payment/create', payload, opciones);
  if (mock) {
    return mock;
  }

  if (!payload.urlConfirmation || !payload.urlReturn) {
    throw {
      status: 503,
      codigo: 'FLOW_NO_CONFIGURADO',
      mensaje: 'Faltan las URLs de retorno/confirmación de Flow en la configuración del servidor.',
    };
  }

  const data = await ejecutarPeticionFlow({
    endpoint: 'payment/create',
    method: 'POST',
    params: payload,
    timeoutMs: opciones.timeoutMs,
  });

  if (!data.url || !data.token || !data.flowOrder) {
    throw {
      status: 503,
      codigo: 'FLOW_NO_DISPONIBLE',
      mensaje: 'La pasarela Flow devolvió una orden incompleta.',
    };
  }

  return {
    url: String(data.url),
    token: String(data.token),
    flowOrder: Number(data.flowOrder),
  };
};

const obtenerEstadoPago = async (token, opciones = {}) => {
  const mock = await ejecutarMockSiTest('payment/getStatus', { token }, opciones);
  if (mock) {
    return mock;
  }

  return ejecutarPeticionFlow({
    endpoint: 'payment/getStatus',
    method: 'GET',
    params: { token },
    timeoutMs: opciones.timeoutMs,
  });
};

const crearReembolso = async ({
  refundCommerceOrder,
  receiverEmail,
  amount,
  urlCallBack,
  commerceTrxId,
  flowTrxId,
}, opciones = {}) => {
  const payload = {
    refundCommerceOrder,
    receiverEmail,
    amount,
    urlCallBack,
    ...(commerceTrxId ? { commerceTrxId } : {}),
    ...(flowTrxId ? { flowTrxId } : {}),
  };

  const mock = await ejecutarMockSiTest('refund/create', payload, opciones);
  if (mock) {
    return mock;
  }

  return ejecutarPeticionFlow({
    endpoint: 'refund/create',
    method: 'POST',
    params: payload,
    timeoutMs: opciones.timeoutMs,
  });
};

const obtenerEstadoReembolso = async (token, opciones = {}) => {
  const mock = await ejecutarMockSiTest('refund/getStatus', { token }, opciones);
  if (mock) {
    return mock;
  }

  return ejecutarPeticionFlow({
    endpoint: 'refund/getStatus',
    method: 'GET',
    params: { token },
    timeoutMs: opciones.timeoutMs,
  });
};

module.exports = {
  STATUS_PENDIENTE,
  STATUS_PAGADO,
  STATUS_RECHAZADO,
  STATUS_ANULADO,
  generarFirmaFlow,
  construirParamsFirmadosFlow,
  obtenerConfigPublicaFlow,
  obtenerMonedaConfigurada,
  obtenerMetodoPagoConfigurado,
  crearOrdenPago,
  obtenerEstadoPago,
  crearReembolso,
  obtenerEstadoReembolso,
  setFlowMockResolverForTest,
  resetFlowMockStateForTest,
};
