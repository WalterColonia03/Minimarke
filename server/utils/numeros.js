// Límite de los campos de dinero DECIMAL(10, 2).
const MONTO_MAXIMO = 99999999.9;
const REGLA_MONTO = 'Usa soles enteros o un solo decimal (ej. 10.1).';

function leerMonto(valor, maximo = MONTO_MAXIMO) {
  if (typeof valor !== 'number' && typeof valor !== 'string') return NaN;
  const texto = String(valor);
  if (!/^\d+(?:[.,]\d)?$/.test(texto)) return NaN;
  const monto = Number(texto.replace(',', '.'));
  return monto <= maximo ? monto : NaN;
}

function esEnteroNoNegativo(valor) {
  return (typeof valor === 'number' || typeof valor === 'string')
    && /^\d+$/.test(String(valor))
    && Number(valor) <= 2147483647;
}

function esUuid(valor) {
  return typeof valor === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valor);
}

module.exports = { leerMonto, REGLA_MONTO, esEnteroNoNegativo, MONTO_MAXIMO, esUuid };
