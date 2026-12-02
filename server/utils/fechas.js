/**
 * fechas.js
 * Helpers para convertir filtros de fecha (YYYY-MM-DD, sin hora) enviados
 * desde el frontend en límites de rango correctos en hora de Perú.
 *
 * Perú es UTC-5 todo el año (sin horario de verano). Sin esto, `new
 * Date('2026-07-13')` se interpreta como medianoche UTC, que en Lima ya es
 * "12/07 7:00 p.m." — un filtro "Desde 13 Hasta 13" terminaba mostrando
 * registros del 12 hechos en la noche.
 */

const OFFSET_PERU = '-05:00';
const REGEX_FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

// Valida formato estricto YYYY-MM-DD y existencia real en el calendario
// (rechaza p. ej. '2026-02-30', '2026-13-01', 'abc', arrays o no-strings).
function esFechaIsoValida(valor) {
  if (typeof valor !== 'string') return false;
  const match = REGEX_FECHA_ISO.exec(valor);
  if (!match) return false;

  const anio = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;

  const fechaUtc = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fechaUtc.getUTCFullYear() === anio &&
    fechaUtc.getUTCMonth() === mes - 1 &&
    fechaUtc.getUTCDate() === dia
  );
}

// 00:00:00 hora Perú del día indicado, como instante UTC real.
function inicioDiaPeru(fechaStr) {
  return new Date(`${fechaStr}T00:00:00.000${OFFSET_PERU}`);
}

// 00:00:00 hora Perú del día SIGUIENTE — límite superior exclusivo, para que
// un filtro "Hasta" cubra el día completo en hora local, no en hora UTC.
function finDiaPeruExclusivo(fechaStr) {
  const inicio = inicioDiaPeru(fechaStr);
  return new Date(inicio.getTime() + 24 * 60 * 60 * 1000);
}

// Valida un rango [desde, hasta] en formato YYYY-MM-DD y construye un filtro
// semiabierto [inicioDiaPeru(desde), finDiaPeruExclusivo(hasta)) con
// [Op.gte, Op.lt] (NUNCA Op.between, que incluiría 00:00:00.000-05:00 de D+1).
function construirFiltroFechaPeru(desde, hasta, Op) {
  const tieneDesde = desde !== undefined && desde !== null && desde !== '';
  const tieneHasta = hasta !== undefined && hasta !== null && hasta !== '';

  if (tieneDesde && !esFechaIsoValida(desde)) {
    return {
      ok: false,
      where: null,
      error: 'Fecha "desde" inválida. Use formato YYYY-MM-DD.',
    };
  }

  if (tieneHasta && !esFechaIsoValida(hasta)) {
    return {
      ok: false,
      where: null,
      error: 'Fecha "hasta" inválida. Use formato YYYY-MM-DD.',
    };
  }

  if (tieneDesde && tieneHasta && desde > hasta) {
    return {
      ok: false,
      where: null,
      error: 'La fecha "desde" no puede ser mayor que "hasta".',
    };
  }

  if (!tieneDesde && !tieneHasta) {
    return { ok: true, where: null, inicio: null, finExclusivo: null };
  }

  const ops = Op || require('sequelize').Op;
  const inicio = tieneDesde ? inicioDiaPeru(desde) : null;
  const finExclusivo = tieneHasta ? finDiaPeruExclusivo(hasta) : null;

  const rango = {};
  if (inicio) rango[ops.gte] = inicio;
  if (finExclusivo) rango[ops.lt] = finExclusivo;

  return { ok: true, where: rango, inicio, finExclusivo };
}

// Fecha de HOY en Perú como string 'YYYY-MM-DD' (no como instante). Para
// comparar contra columnas DATEONLY (ej. fecha_vencimiento) hay que comparar
// fecha contra fecha, no fecha contra un instante UTC — si no, el servidor
// (que corre en UTC) puede pensar que "hoy" ya es mañana o que todavía es
// ayer según la hora del día, y el corte de vencimiento queda corrido.
function hoyPeru() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}

module.exports = {
  inicioDiaPeru,
  finDiaPeruExclusivo,
  hoyPeru,
  esFechaIsoValida,
  construirFiltroFechaPeru,
};
