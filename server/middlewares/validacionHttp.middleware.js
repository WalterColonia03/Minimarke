/**
 * validacionHttp.middleware.js
 * Hardening HTTP global contra payloads hostiles de QA:
 *  - validarBodyJsonObjeto: exige objeto JSON plano en POST/PUT/PATCH con cuerpo
 *    y elimina recursivamente claves de contaminación de prototipo en body y query.
 *  - validarParametrosNumericos: valida enteros positivos de 32 bits (PostgreSQL INT4)
 *    en parámetros `:id` de rutas de entidad sin restringir `:codigo`, `:dni` ni `:ruc`.
 *  - validarQueryEnterosComunes: bloquea HTTP Parameter Pollution (arrays), no enteros
 *    y desbordamientos INT4 en parámetros numéricos de consulta (respetando `umbral=0`).
 *  - manejarErroresHttp: traduce errores de body-parser y Sequelize/PostgreSQL a
 *    400/409/413 y asegura fallback 500 sin fugas de stack, SQL ni PII.
 */

const MAX_INT_PG = 2147483647;
const MAX_DIAS_CONSULTA = 3650;
const MAX_PROFUNDIDAD_SANITIZACION = 64;

const METODOS_CON_CUERPO = new Set(['POST', 'PUT', 'PATCH']);
const CLAVES_PROTOTIPO_PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);

const QUERY_ENTEROS_POSITIVOS = Object.freeze([
  'pagina',
  'limite',
  'categoria_id',
  'proveedor_id',
  'producto_id',
  'usuario_id',
  'turno_id',
  'entrada_id',
]);

const QUERY_ENTEROS_NO_NEGATIVOS = Object.freeze(['umbral']);

const QUERY_ENTEROS_ACOTADOS = Object.freeze({
  dias: Object.freeze({ min: 1, max: MAX_DIAS_CONSULTA }),
});

const CODIGOS_PG_ENTRADA_INVALIDA = new Set(['22P02', '22003', '22001', '22007', '22008']);

const MSG_BODY_OBJETO = 'El cuerpo de la petición debe ser un objeto JSON válido.';
const MSG_ID_INVALIDO = 'Identificador numérico inválido.';
const MSG_QUERY_INVALIDO = 'Parámetro numérico de consulta inválido.';
const MSG_JSON_MALFORMADO = 'JSON malformado en el cuerpo de la petición.';
const MSG_PAYLOAD_GRANDE = 'El cuerpo de la petición excede el tamaño permitido.';
const MSG_PG_DATOS_INVALIDOS = 'Datos con formato o longitud inválidos.';
const MSG_VALIDACION_DEFECTO = 'Datos de entrada inválidos.';
const MSG_CONFLICTO_UNICO = 'Ya existe un registro con los mismos datos únicos.';
const MSG_FK_INVALIDA = 'Referencia inválida o registro relacionado inexistente.';
const MSG_ERROR_INTERNO = 'Error interno del servidor';

/**
 * Mapa exacto de rutas API que reciben un identificador numérico `:id` (INT4 > 0),
 * auditado contra todos los archivos de `server/routes/*.js`.
 * Nunca coincide con `:codigo`, `:dni`, `:ruc` ni rutas estáticas literales
 * (`/api/productos/activos`, `/api/productos/vencer`, `/api/usuarios/me/password`,
 * `/api/caja/activo`, `/api/caja/historial`, `/api/caja/abrir`, etc.).
 */
const RUTAS_CON_ID_NUMERICO = Object.freeze([
  // /api/usuarios
  { methods: new Set(['GET', 'HEAD', 'PUT']), regex: /^\/api\/usuarios\/([^/]+)$/i },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/usuarios\/([^/]+)\/(?:forzar-cierre-sesion|desactivar|reactivar)$/i,
  },
  // /api/categorias
  { methods: new Set(['PUT', 'DELETE']), regex: /^\/api\/categorias\/([^/]+)$/i },
  // /api/productos
  {
    methods: new Set(['GET', 'HEAD']),
    regex: /^\/api\/productos\/([^/]+)$/i,
    excluir: new Set(['activos', 'vencer']),
  },
  { methods: new Set(['PUT']), regex: /^\/api\/productos\/([^/]+)$/i },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/productos\/([^/]+)\/(?:desactivar|reactivar)$/i,
  },
  // /api/proveedores
  { methods: new Set(['GET', 'HEAD', 'PUT']), regex: /^\/api\/proveedores\/([^/]+)$/i },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/proveedores\/([^/]+)\/(?:desactivar|reactivar)$/i,
  },
  // /api/ventas
  { methods: new Set(['GET', 'HEAD']), regex: /^\/api\/ventas\/([^/]+)$/i },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/ventas\/([^/]+)\/(?:verificar-yape|anular)$/i,
  },
  // /api/clientes
  { methods: new Set(['PUT']), regex: /^\/api\/clientes\/([^/]+)$/i },
  // /api/inventario
  { methods: new Set(['PATCH']), regex: /^\/api\/inventario\/entradas\/([^/]+)\/costo$/i },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/inventario\/solicitudes\/([^/]+)\/(?:aprobar|rechazar|completar)$/i,
  },
  // /api/caja
  {
    methods: new Set(['GET', 'HEAD']),
    regex: /^\/api\/caja\/([^/]+)$/i,
    excluir: new Set(['activo', 'historial']),
  },
  {
    methods: new Set(['PATCH']),
    regex: /^\/api\/caja\/([^/]+)\/(?:aprobar|cerrar-forzado)$/i,
  },
]);

/**
 * Valida estrictamente un entero positivo de 32 bits para PostgreSQL (`1 .. 2147483647`).
 * @param {unknown} valor
 * @returns {boolean}
 */
const esEnteroPositivoPg = (valor) => {
  if (typeof valor !== 'string' && typeof valor !== 'number') {
    return false;
  }
  const texto = String(valor);
  if (!/^[1-9]\d*$/.test(texto)) {
    return false;
  }
  const num = Number(texto);
  return Number.isSafeInteger(num) && num >= 1 && num <= MAX_INT_PG;
};

/**
 * Valida estrictamente un entero no negativo de 32 bits para PostgreSQL (`0 .. 2147483647`).
 * @param {unknown} valor
 * @returns {boolean}
 */
const esEnteroNoNegativoPg = (valor) => {
  if (typeof valor !== 'string' && typeof valor !== 'number') {
    return false;
  }
  const texto = String(valor);
  if (!/^(?:0|[1-9]\d*)$/.test(texto)) {
    return false;
  }
  const num = Number(texto);
  return Number.isSafeInteger(num) && num >= 0 && num <= MAX_INT_PG;
};

/**
 * Elimina recursivamente claves peligrosas (`__proto__`, `constructor`, `prototype`)
 * de objetos y arreglos en memoria, evitando ciclos y profundidad excesiva.
 * @param {unknown} valor
 * @param {WeakSet<object>} [vistos]
 * @param {number} [profundidad]
 * @returns {unknown}
 */
const sanitizarObjeto = (valor, vistos = new WeakSet(), profundidad = 0) => {
  if (valor === null || typeof valor !== 'object') {
    return valor;
  }
  if (profundidad > MAX_PROFUNDIDAD_SANITIZACION || vistos.has(valor)) {
    return valor;
  }
  vistos.add(valor);

  if (Array.isArray(valor)) {
    for (let i = 0; i < valor.length; i += 1) {
      sanitizarObjeto(valor[i], vistos, profundidad + 1);
    }
    return valor;
  }

  for (const clavePeligrosa of CLAVES_PROTOTIPO_PROHIBIDAS) {
    if (Object.prototype.hasOwnProperty.call(valor, clavePeligrosa)) {
      delete valor[clavePeligrosa];
    }
  }

  for (const clave of Object.keys(valor)) {
    if (CLAVES_PROTOTIPO_PROHIBIDAS.has(clave)) {
      delete valor[clave];
      continue;
    }
    sanitizarObjeto(valor[clave], vistos, profundidad + 1);
  }

  return valor;
};

/**
 * Sanitiza `req.query` de forma compatible con Express 5 (donde `req.query` es un getter
 * sobre el prototipo que re-parsea la querystring en cada acceso).
 * @param {import('express').Request} req
 */
const sanitizarQueryRequest = (req) => {
  const queryOriginal = req?.query;
  if (!queryOriginal || typeof queryOriginal !== 'object') {
    return;
  }

  const queryLimpia = Object.create(null);
  for (const clave of Object.keys(queryOriginal)) {
    if (CLAVES_PROTOTIPO_PROHIBIDAS.has(clave)) {
      continue;
    }
    const valor = queryOriginal[clave];
    queryLimpia[clave] =
      valor && typeof valor === 'object' ? sanitizarObjeto(valor) : valor;
  }

  Object.defineProperty(req, 'query', {
    value: queryLimpia,
    writable: true,
    enumerable: true,
    configurable: true,
  });
};

/**
 * Middleware:
 * 1) Sanitiza `req.query` eliminando claves de prototype pollution.
 * 2) En peticiones `POST`, `PUT`, `PATCH`:
 *    - Si no se envió cuerpo (`req.body === undefined`), normaliza a `{}` para permitir
 *      endpoints sin payload (`/api/auth/logout`, `/desactivar`, `/aprobar`) sin TypeError.
 *    - Si `req.body` es `null`, arreglo (`[]`) o primitivo (`"hola"`, `123`, `true`),
 *      rechaza con HTTP 400.
 *    - Si es un objeto JSON válido, sanitiza recursivamente sus claves.
 */
const validarBodyJsonObjeto = (req, res, next) => {
  sanitizarQueryRequest(req);

  const metodo = typeof req.method === 'string' ? req.method.toUpperCase() : '';
  if (METODOS_CON_CUERPO.has(metodo)) {
    if (req.body === undefined) {
      req.body = {};
      return next();
    }

    if (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ mensaje: MSG_BODY_OBJETO });
    }

    sanitizarObjeto(req.body);
    return next();
  }

  if (req.body && typeof req.body === 'object') {
    sanitizarObjeto(req.body);
  }

  return next();
};

/**
 * Middleware:
 * Valida que los identificadores `:id` de rutas de entidad sean enteros positivos
 * válidos de 32 bits (`1 .. 2147483647`).
 * Funciona tanto montado globalmente en `/api` como a nivel de ruta (`req.params.id`).
 */
const validarParametrosNumericos = (req, res, next) => {
  if (req.params && Object.prototype.hasOwnProperty.call(req.params, 'id')) {
    if (!esEnteroPositivoPg(req.params.id)) {
      return res.status(400).json({ mensaje: MSG_ID_INVALIDO });
    }
    return next();
  }

  const metodo = typeof req.method === 'string' ? req.method.toUpperCase() : '';
  const rutaBruta = `${req.baseUrl || ''}${req.path || ''}`;
  const rutaNormalizada = rutaBruta.length > 1 ? rutaBruta.replace(/\/+$/, '') : rutaBruta;

  for (const regla of RUTAS_CON_ID_NUMERICO) {
    if (!regla.methods.has(metodo)) {
      continue;
    }
    const coincidencia = rutaNormalizada.match(regla.regex);
    if (!coincidencia) {
      continue;
    }

    let segmentoId;
    try {
      segmentoId = decodeURIComponent(coincidencia[1]);
    } catch {
      return res.status(400).json({ mensaje: MSG_ID_INVALIDO });
    }

    if (regla.excluir && regla.excluir.has(segmentoId.toLowerCase())) {
      return next();
    }

    if (!esEnteroPositivoPg(segmentoId)) {
      return res.status(400).json({ mensaje: MSG_ID_INVALIDO });
    }

    return next();
  }

  return next();
};

/**
 * Middleware:
 * Valida parámetros enteros comunes en `req.query` para prevenir HTTP Parameter Pollution
 * (valores duplicados como array) y errores 500 por casteo/overflow INT4 en PostgreSQL.
 * Permite ausencia o cadena vacía `""`, y respeta `umbral=0`.
 */
const validarQueryEnterosComunes = (req, res, next) => {
  const query = req?.query;
  if (!query || typeof query !== 'object') {
    return next();
  }

  for (const clave of QUERY_ENTEROS_POSITIVOS) {
    if (!Object.prototype.hasOwnProperty.call(query, clave)) {
      continue;
    }
    const valor = query[clave];
    if (valor === undefined || valor === '') {
      continue;
    }
    if (Array.isArray(valor) || !esEnteroPositivoPg(valor)) {
      return res.status(400).json({ mensaje: MSG_QUERY_INVALIDO });
    }
  }

  for (const clave of QUERY_ENTEROS_NO_NEGATIVOS) {
    if (!Object.prototype.hasOwnProperty.call(query, clave)) {
      continue;
    }
    const valor = query[clave];
    if (valor === undefined || valor === '') {
      continue;
    }
    if (Array.isArray(valor) || !esEnteroNoNegativoPg(valor)) {
      return res.status(400).json({ mensaje: MSG_QUERY_INVALIDO });
    }
  }

  for (const [clave, rango] of Object.entries(QUERY_ENTEROS_ACOTADOS)) {
    if (!Object.prototype.hasOwnProperty.call(query, clave)) {
      continue;
    }
    const valor = query[clave];
    if (valor === undefined || valor === '') {
      continue;
    }
    if (Array.isArray(valor) || !esEnteroPositivoPg(valor)) {
      return res.status(400).json({ mensaje: MSG_QUERY_INVALIDO });
    }
    const num = Number(valor);
    if (num < rango.min || num > rango.max) {
      return res.status(400).json({ mensaje: MSG_QUERY_INVALIDO });
    }
  }

  return next();
};

/**
 * Middleware manejador de errores Express (4 argumentos).
 * Traduce errores de parseo JSON, tamaño de payload y errores de Sequelize/PostgreSQL
 * a respuestas controladas sin filtrar stack traces, SQL ni PII.
 */
const manejarErroresHttp = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (
    err?.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err)
  ) {
    return res.status(400).json({ mensaje: MSG_JSON_MALFORMADO });
  }

  if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
    return res.status(413).json({ mensaje: MSG_PAYLOAD_GRANDE });
  }

  if (err instanceof URIError || err?.name === 'URIError') {
    return res.status(400).json({ mensaje: MSG_ID_INVALIDO });
  }

  const pgCode = err?.parent?.code || err?.original?.code;
  if (err?.name === 'SequelizeDatabaseError' && CODIGOS_PG_ENTRADA_INVALIDA.has(pgCode)) {
    return res.status(400).json({ mensaje: MSG_PG_DATOS_INVALIDOS });
  }

  if (err?.name === 'SequelizeValidationError') {
    return res.status(400).json({
      mensaje: err.errors?.[0]?.message || MSG_VALIDACION_DEFECTO,
    });
  }

  if (err?.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ mensaje: MSG_CONFLICTO_UNICO });
  }

  if (err?.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(400).json({ mensaje: MSG_FK_INVALIDA });
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error(
      'Error HTTP no manejado:',
      err?.name || 'Error',
      pgCode ? `(PG ${pgCode})` : ''
    );
  }

  return res.status(500).json({ mensaje: MSG_ERROR_INTERNO });
};

module.exports = {
  MAX_INT_PG,
  MAX_DIAS_CONSULTA,
  QUERY_ENTEROS_POSITIVOS,
  QUERY_ENTEROS_NO_NEGATIVOS,
  QUERY_ENTEROS_ACOTADOS,
  RUTAS_CON_ID_NUMERICO,
  esEnteroPositivoPg,
  esEnteroNoNegativoPg,
  sanitizarObjeto,
  validarBodyJsonObjeto,
  validarParametrosNumericos,
  validarQueryEnterosComunes,
  manejarErroresHttp,
};
