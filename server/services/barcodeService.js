const USER_AGENT = 'MinimarketPOS/1.0 (contacto@minimarket.com)';
const TIMEOUT_MS = 8000;

const FUENTES = [
  'https://world.openfoodfacts.org',
  'https://world.openproductsfacts.org',
  'https://world.openbeautyfacts.org',
];

const headers = () => ({
  'User-Agent': USER_AGENT,
  Accept: 'application/json',
});

const normalizar = (product) => ({
  nombre: product.product_name ? product.product_name.trim() : null,
  marca: product.brands ? product.brands.split(',')[0].trim() : null,
  categorias_texto: product.categories || null,
  imagen_url: product.image_url || null,
});

// Clasifica la respuesta de una fuente externa en 3 estados (DEC-QA-01 / CHG-11):
// - 'encontrado': producto hallado y normalizado
// - 'no_encontrado': fuente respondió sin error confirmando ausencia (404 o status !== 1)
// - 'error': timeout, fallo de red, HTTP 5xx/429/408 o JSON inválido
const consultarFuente = async (baseUrl, codigo, { fetchImpl, timeoutMs = TIMEOUT_MS } = {}) => {
  const fetcher = fetchImpl || globalThis.fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${baseUrl}/api/v2/product/${codigo}.json?fields=product_name,brands,categories,image_url,status`;
    const response = await fetcher(url, { headers: headers(), signal: controller.signal });

    if (response.status === 404) {
      return { estado: 'no_encontrado', fuente: baseUrl };
    }

    if (response.status >= 500 || response.status === 429 || response.status === 408 || !response.ok) {
      return { estado: 'error', fuente: baseUrl, motivo: `HTTP ${response.status}` };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return { estado: 'error', fuente: baseUrl, motivo: 'JSON_INVALIDO' };
    }

    if (data && data.status === 1 && data.product) {
      return { estado: 'encontrado', fuente: baseUrl, datos: normalizar(data.product) };
    }

    return { estado: 'no_encontrado', fuente: baseUrl };
  } catch (err) {
    const motivo = err?.name === 'AbortError' ? 'TIMEOUT' : (err?.message || 'NETWORK_ERROR');
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[barcodeService] Error consultando ${baseUrl}:`, motivo);
    }
    return { estado: 'error', fuente: baseUrl, motivo };
  } finally {
    clearTimeout(timeoutId);
  }
};

// Recorre las fuentes externas y distingue explícitamente:
// - 'encontrado': hallado en alguna fuente
// - 'no_encontrado': al menos 1 fuente respondió sin error confirmando ausencia
// - 'servicio_no_disponible': TODAS las fuentes fallaron por red/timeout/5xx
const buscarEnApisExternas = async (codigoBarras, opciones = {}) => {
  const fuentes = Array.isArray(opciones.fuentes) && opciones.fuentes.length > 0
    ? opciones.fuentes
    : FUENTES;
  const fuentesFallidas = [];
  let fuentesRespondieron = 0;

  for (const baseUrl of fuentes) {
    const resultado = await consultarFuente(baseUrl, codigoBarras, opciones);
    if (resultado.estado === 'encontrado') {
      return {
        estado: 'encontrado',
        encontrado: true,
        datos: resultado.datos,
        data: resultado.datos,
        fuente: baseUrl,
        fuentesFallidas,
      };
    }
    if (resultado.estado === 'no_encontrado') {
      fuentesRespondieron += 1;
    } else {
      fuentesFallidas.push(baseUrl);
    }
  }

  if (fuentesRespondieron > 0) {
    return {
      estado: 'no_encontrado',
      encontrado: false,
      datos: null,
      data: null,
      fuentesFallidas,
    };
  }

  return {
    estado: 'servicio_no_disponible',
    encontrado: false,
    datos: null,
    data: null,
    fuentesFallidas,
  };
};

module.exports = {
  FUENTES,
  consultarFuente,
  buscarEnApisExternas,
};
