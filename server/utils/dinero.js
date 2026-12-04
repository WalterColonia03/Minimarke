/**
 * dinero.js
 * Utilidades puras para aritmética monetaria exacta en centavos enteros
 * y validación estricta de montos decimales (H-VEN-20 / DECIMAL(10, 2)).
 */

const MAX_DECIMAL_10_2 = 99999999.99;

/**
 * Convierte un monto (número o cadena numérica) a centavos enteros exactos,
 * evitando residuos binarios IEEE-754 (p. ej. 3 * 1.10 -> exactamente 330).
 */
function aCentavos(valor) {
  if (valor === null || valor === undefined || valor === '') {
    return 0;
  }

  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (limpio === '') return 0;

    const matchExacto = limpio.match(/^(-)?(\d+)(?:\.(\d{1,2}))?$/);
    if (matchExacto) {
      const negativo = Boolean(matchExacto[1]);
      const entero = Number(matchExacto[2]);
      const decimales = Number((matchExacto[3] || '').padEnd(2, '0'));
      const total = entero * 100 + decimales;
      if (!Number.isSafeInteger(total)) return NaN;
      return negativo && total !== 0 ? -total : total;
    }

    const num = Number(limpio);
    if (!Number.isFinite(num)) return NaN;
    const redondeado = Math.round(Number((num * 100).toPrecision(12)));
    return redondeado === 0 ? 0 : redondeado;
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return NaN;
    const texto = String(valor);
    const matchExacto = texto.match(/^(-)?(\d+)(?:\.(\d{1,2}))?$/);
    if (matchExacto) {
      const negativo = Boolean(matchExacto[1]);
      const entero = Number(matchExacto[2]);
      const decimales = Number((matchExacto[3] || '').padEnd(2, '0'));
      const total = entero * 100 + decimales;
      if (Number.isSafeInteger(total)) {
        return negativo && total !== 0 ? -total : total;
      }
    }
    const redondeado = Math.round(Number((valor * 100).toPrecision(12)));
    return redondeado === 0 ? 0 : redondeado;
  }

  return NaN;
}

/**
 * Convierte centavos enteros a número decimal exacto de hasta 2 decimales.
 */
function desdeCentavos(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) {
    return NaN;
  }
  const valor = Number((centavos / 100).toFixed(2));
  return valor === 0 ? 0 : valor;
}

/**
 * Formatea centavos enteros como cadena fija con 2 decimales (p. ej. "3.30").
 */
function centavosADecimalString(centavos) {
  return (centavos / 100).toFixed(2);
}

/**
 * Convierte una cadena decimal canónica válida a BigInt escalado por 10^escala.
 */
function aBigIntEscalado(negativo, enteroStr, fracStr, escala) {
  const factor = 10n ** BigInt(escala);
  const fracNormalizada = fracStr.padEnd(escala, '0').slice(0, escala);
  const magnitud = BigInt(enteroStr) * factor + BigInt(fracNormalizada || '0');
  return negativo ? -magnitud : magnitud;
}

/**
 * Valida y parsea un monto decimal de forma estricta.
 * Rechaza null, undefined, boolean, cadenas vacías/espacios, sufijos no numéricos
 * ("500abc"), NaN, Infinity, notación científica ("1e2"), valores fuera de rango
 * y más de `maxDecimales` decimales.
 */
function parsearMontoEstricto(
  valor,
  {
    min = 0,
    max = MAX_DECIMAL_10_2,
    permitirCero = true,
    maxDecimales = 2,
    soloMultiplosDiezCentimos = false,
  } = {}
) {
  const fallo = (error) => ({ ok: false, valor: null, centavos: null, error });

  if (valor === null || valor === undefined || typeof valor === 'boolean') {
    return fallo('Monto inválido');
  }

  let texto;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) {
      return fallo('Monto inválido');
    }
    texto = Object.is(valor, -0) ? '0' : String(valor);
    if (/[eE]/.test(texto)) {
      return fallo('No se permite notación científica en montos');
    }
  } else if (typeof valor === 'string') {
    texto = valor.trim();
    if (texto === '') {
      return fallo('Monto inválido');
    }
    if (/[eE]/.test(texto)) {
      return fallo('No se permite notación científica en montos');
    }
  } else {
    return fallo('Monto inválido');
  }

  const match = texto.match(/^(-)?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    return fallo('Monto inválido');
  }

  const negativo = Boolean(match[1]);
  const enteroStr = match[2];
  const fracStr = match[3] || '';

  if (fracStr.length > maxDecimales) {
    return fallo(`El monto admite como máximo ${maxDecimales} decimales`);
  }

  const escala = Math.max(2, maxDecimales);
  const valorEscalado = aBigIntEscalado(negativo, enteroStr, fracStr, escala);

  if (!permitirCero && valorEscalado === 0n) {
    return fallo('El monto debe ser mayor a 0');
  }

  const minTexto = Number.isFinite(min) ? min.toFixed(escala) : null;
  const maxTexto = Number.isFinite(max) ? max.toFixed(escala) : null;

  if (minTexto !== null) {
    const minMatch = minTexto.match(/^(-)?(\d+)(?:\.(\d+))?$/);
    const minEscalado = aBigIntEscalado(Boolean(minMatch[1]), minMatch[2], minMatch[3] || '', escala);
    if (valorEscalado < minEscalado) {
      return fallo(`El monto no puede ser menor a ${Number(min).toFixed(2)}`);
    }
  }

  if (maxTexto !== null) {
    const maxMatch = maxTexto.match(/^(-)?(\d+)(?:\.(\d+))?$/);
    const maxEscalado = aBigIntEscalado(Boolean(maxMatch[1]), maxMatch[2], maxMatch[3] || '', escala);
    if (valorEscalado > maxEscalado) {
      return fallo(`El monto no puede superar ${Number(max).toFixed(2)}`);
    }
  }

  let centavos;
  if (fracStr.length <= 2) {
    const centavosBig = aBigIntEscalado(negativo, enteroStr, fracStr, 2);
    const centavosNum = Number(centavosBig);
    if (!Number.isSafeInteger(centavosNum)) {
      return fallo('Monto fuera de rango');
    }
    centavos = centavosNum === 0 ? 0 : centavosNum;
  } else {
    const valorFloat = Number(texto);
    if (!Number.isFinite(valorFloat)) {
      return fallo('Monto fuera de rango');
    }
    centavos = aCentavos(valorFloat);
  }

  if (soloMultiplosDiezCentimos && centavos % 10 !== 0) {
    return fallo('El monto debe ser múltiplo de S/ 0.10 (no se permiten céntimos como .01 o .05)');
  }

  const valorNum = fracStr.length <= 2 ? desdeCentavos(centavos) : Number(texto);

  return {
    ok: true,
    valor: valorNum === 0 ? 0 : valorNum,
    centavos,
    error: null,
  };
}

module.exports = {
  MAX_DECIMAL_10_2,
  aCentavos,
  desdeCentavos,
  centavosADecimalString,
  parsearMontoEstricto,
};
