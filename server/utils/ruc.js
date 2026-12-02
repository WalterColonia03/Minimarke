/**
 * ruc.js
 * Utilidades puras para validación de RUC peruano (prefijos 10 y 20 +
 * dígito verificador SUNAT Módulo 11) y escape seguro de comodines LIKE/ILIKE.
 */

const FACTORES_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PREFIJOS_RUC_PERMITIDOS = new Set(['10', '20']);

/**
 * Calcula el dígito verificador oficial SUNAT (Módulo 11) para los 10 primeros
 * dígitos de un RUC peruano.
 * Regla SUNAT:
 *   suma = Σ (digito[i] * factor[i]) con factores [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]
 *   complemento = 11 - (suma % 11)
 *   si complemento === 10 → 0; si complemento === 11 → 1; sino complemento.
 *
 * @param {string} primeros10
 * @returns {number|null}
 */
function calcularDigitoVerificadorRuc(primeros10) {
  if (typeof primeros10 !== 'string' || !/^\d{10}$/.test(primeros10)) {
    return null;
  }

  let suma = 0;
  for (let i = 0; i < 10; i += 1) {
    suma += Number(primeros10[i]) * FACTORES_RUC[i];
  }

  const complemento = 11 - (suma % 11);
  if (complemento === 10) return 0;
  if (complemento === 11) return 1;
  return complemento;
}

/**
 * Valida un RUC peruano para proveedores (11 dígitos, prefijo 10 o 20 y
 * dígito verificador SUNAT Módulo 11 exacto).
 *
 * @param {unknown} ruc
 * @returns {{ ok: boolean, ruc: string|null, prefijo: string|null, tipo: string|null, error: string|null }}
 */
function validarRucPeru(ruc) {
  if (typeof ruc !== 'string') {
    return {
      ok: false,
      ruc: null,
      prefijo: null,
      tipo: null,
      error: 'El RUC debe tener exactamente 11 dígitos numéricos',
    };
  }

  const valor = ruc.trim();
  if (!/^\d{11}$/.test(valor)) {
    return {
      ok: false,
      ruc: null,
      prefijo: null,
      tipo: null,
      error: 'El RUC debe tener exactamente 11 dígitos numéricos',
    };
  }

  const prefijo = valor.slice(0, 2);
  if (!PREFIJOS_RUC_PERMITIDOS.has(prefijo)) {
    return {
      ok: false,
      ruc: null,
      prefijo,
      tipo: null,
      error: 'El RUC debe iniciar con 10 (persona natural) o 20 (persona jurídica)',
    };
  }

  const digitoEsperado = calcularDigitoVerificadorRuc(valor.slice(0, 10));
  const digitoActual = Number(valor[10]);
  if (digitoActual !== digitoEsperado) {
    return {
      ok: false,
      ruc: null,
      prefijo,
      tipo: null,
      error: 'El RUC no es válido (dígito verificador SUNAT incorrecto)',
    };
  }

  return {
    ok: true,
    ruc: valor,
    prefijo,
    tipo: prefijo === '10' ? 'persona_natural' : 'persona_juridica',
    error: null,
  };
}

/**
 * Devuelve true únicamente si el RUC cumple todas las reglas de validarRucPeru.
 *
 * @param {unknown} ruc
 * @returns {boolean}
 */
function esRucPeruValido(ruc) {
  return validarRucPeru(ruc).ok;
}

/**
 * Escapa los caracteres especiales de LIKE/ILIKE en PostgreSQL (\, %, _)
 * para que las búsquedas o comparaciones insensibles a mayúsculas no traten
 * la entrada del usuario como comodín (H-CAT-20).
 *
 * @param {unknown} texto
 * @returns {string}
 */
function escaparLike(texto) {
  if (texto === null || texto === undefined) {
    return '';
  }
  return String(texto).replace(/[\\%_]/g, '\\$&');
}

module.exports = {
  FACTORES_RUC,
  calcularDigitoVerificadorRuc,
  validarRucPeru,
  esRucPeruValido,
  escaparLike,
};
