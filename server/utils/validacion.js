/**
 * validacion.js
 * Utilidades puras de validación estricta para inventario y solicitudes
 * (DEC-INV-01, DEC-INV-21, DEC-INV-22, DEC-CAT-20, DEC-SOL-20).
 */

const { hoyPeru, esFechaIsoValida } = require('./fechas');
const { MAX_DECIMAL_10_2, parsearMontoEstricto } = require('./dinero');

const ANIOS_MAXIMOS_VENCIMIENTO = 15;
const MAX_CODIGO_LOTE_LEN = 100;

/**
 * Parsea un entero de forma estricta.
 * - Distingue explícitamente 0 / "0" (válidos cuando min <= 0) de vacíos/inválidos.
 * - Rechaza "", "   ", null, undefined, booleanos, decimales (6.5 / "6.5"),
 *   notación científica ("1e2"), sufijos no numéricos ("abc", "10abc"),
 *   NaN, Infinity, negativos si min >= 0 o valores fuera de [min, max].
 */
function parsearEnteroEstricto(valor, { min = 0, max = 1000000 } = {}) {
  const fallo = (error) => ({ ok: false, valor: null, error });

  if (valor === null || valor === undefined || typeof valor === 'boolean') {
    return fallo('Debe ingresar un número entero válido');
  }

  let numero;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || !Number.isSafeInteger(valor)) {
      return fallo('Debe ingresar un número entero válido');
    }
    numero = Object.is(valor, -0) ? 0 : valor;
  } else if (typeof valor === 'string') {
    const texto = valor.trim();
    if (texto === '') {
      return fallo('Debe ingresar un número entero válido');
    }
    if (!/^-?\d+$/.test(texto) || /^-0+$/.test(texto)) {
      return fallo('Debe ingresar un número entero válido');
    }
    numero = Number(texto);
    if (!Number.isSafeInteger(numero)) {
      return fallo('El número entero está fuera del rango permitido');
    }
  } else {
    return fallo('Debe ingresar un número entero válido');
  }

  if (min !== null && min !== undefined && numero < min) {
    return fallo(`El valor debe ser mayor o igual a ${min}`);
  }

  if (max !== null && max !== undefined && numero > max) {
    return fallo(`El valor no puede superar ${max}`);
  }

  return { ok: true, valor: numero, error: null };
}

/**
 * Regla unificada DEC-INV-01 (hora oficial America/Lima):
 * un lote con fecha_vencimiento <= hoyPeru() está VENCIDO (fuera de venta).
 * Un lote sin fecha (producto no perecible) nunca vence.
 */
function esLoteVencidoPeru(fechaVencimiento, hoy = hoyPeru()) {
  if (!fechaVencimiento || typeof fechaVencimiento !== 'string') {
    return false;
  }
  const fecha = fechaVencimiento.trim();
  if (!esFechaIsoValida(fecha)) {
    return false;
  }
  return fecha <= hoy;
}

/**
 * Valida la fecha de vencimiento al ingresar mercadería (DEC-INV-01):
 * debe ser una fecha calendario real YYYY-MM-DD y estrictamente mayor a hoy
 * en America/Lima (mañana o posterior, hasta +15 años).
 */
function validarFechaVencimientoIngresoPeru(fechaVencimiento, hoy = hoyPeru()) {
  if (
    fechaVencimiento === null ||
    fechaVencimiento === undefined ||
    (typeof fechaVencimiento === 'string' && fechaVencimiento.trim() === '')
  ) {
    return {
      ok: false,
      valor: null,
      error: 'La fecha de vencimiento es obligatoria para este producto',
    };
  }

  if (typeof fechaVencimiento !== 'string') {
    return {
      ok: false,
      valor: null,
      error: 'Fecha de vencimiento inválida. Use formato YYYY-MM-DD',
    };
  }

  const fecha = fechaVencimiento.trim();
  if (!esFechaIsoValida(fecha)) {
    return {
      ok: false,
      valor: null,
      error: 'Fecha de vencimiento inválida. Use formato YYYY-MM-DD',
    };
  }

  if (fecha < hoy) {
    return {
      ok: false,
      valor: null,
      error: 'La fecha de vencimiento no puede ser anterior a hoy',
    };
  }

  if (fecha === hoy) {
    return {
      ok: false,
      valor: null,
      error: 'No se puede ingresar un lote que vence hoy; la fecha de vencimiento debe ser a partir de mañana',
    };
  }

  const [anioHoy, mesHoy, diaHoy] = hoy.split('-');
  const fechaMaxima = `${Number(anioHoy) + ANIOS_MAXIMOS_VENCIMIENTO}-${mesHoy}-${diaHoy}`;
  if (fecha > fechaMaxima) {
    return {
      ok: false,
      valor: null,
      error: `La fecha de vencimiento no puede ser mayor a ${ANIOS_MAXIMOS_VENCIMIENTO} años a partir de hoy`,
    };
  }

  return { ok: true, valor: fecha, error: null };
}

/**
 * Normaliza un código de lote editable (DEC-INV-22):
 * aplica trim, permite vacío/null (para autogenerar en el servicio)
 * y rechaza códigos con más de 100 caracteres o tipos no texto.
 */
function normalizarCodigoLote(codigoLote, { maxLen = MAX_CODIGO_LOTE_LEN } = {}) {
  if (codigoLote === undefined || codigoLote === null) {
    return { ok: true, valor: null, error: null };
  }
  if (typeof codigoLote !== 'string') {
    return { ok: false, valor: null, error: 'El código de lote debe ser un texto válido' };
  }
  const limpio = codigoLote.trim();
  if (limpio.length === 0) {
    return { ok: true, valor: null, error: null };
  }
  if (limpio.length > maxLen) {
    return {
      ok: false,
      valor: null,
      error: `El código de lote no puede superar los ${maxLen} caracteres`,
    };
  }
  return { ok: true, valor: limpio, error: null };
}

/**
 * Valida costo_unitario opcional (DEC-INV-21):
 * - undefined, null o cadena vacía/espacios -> null (costo desconocido).
 * - Caso contrario exige decimal estricto >= 0 y <= 99999999.99 (máx. 2 decimales).
 */
function parsearCostoUnitarioOpcional(valor) {
  if (
    valor === undefined ||
    valor === null ||
    (typeof valor === 'string' && valor.trim() === '')
  ) {
    return { ok: true, valor: null, error: null };
  }

  const parsed = parsearMontoEstricto(valor, {
    min: 0,
    max: MAX_DECIMAL_10_2,
    permitirCero: true,
    maxDecimales: 2,
    soloMultiplosDiezCentimos: true,
  });

  if (!parsed.ok) {
    return {
      ok: false,
      valor: null,
      error: 'El costo unitario debe ser un monto decimal mayor o igual a 0 en múltiplos de S/ 0.10',
    };
  }

  return { ok: true, valor: parsed.valor, error: null };
}

module.exports = {
  ANIOS_MAXIMOS_VENCIMIENTO,
  MAX_CODIGO_LOTE_LEN,
  parsearEnteroEstricto,
  esLoteVencidoPeru,
  validarFechaVencimientoIngresoPeru,
  normalizarCodigoLote,
  parsearCostoUnitarioOpcional,
};
