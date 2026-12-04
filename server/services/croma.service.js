const { esFechaIsoValida, hoyPeru } = require('../utils/fechas');
const { setTimeout: esperar } = require('node:timers/promises');

const ORIGEN = 'https://api.croma.run';
const texto = valor => typeof valor === 'string' ? valor.trim() : '';
const tokenCroma = () => process.env.CROMA_API_KEY?.trim();
const cromaConfigurado = () => Boolean(tokenCroma());

function errorConsulta(status, mensaje) {
  return Object.assign(new Error('Consulta Croma'), { status, mensaje });
}

async function esperarConsulta(job, opciones, signal) {
  const url = new URL(job?.status_url, ORIGEN);
  if (url.origin !== ORIGEN || url.username || url.password || !/^\/jobs\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Referencia de consulta Croma inválida');
  }
  while (!signal.aborted) {
    const respuesta = await fetch(url, opciones);
    if (respuesta.status !== 200) throw new Error('No se pudo revisar la consulta Croma');
    const contenido = await respuesta.json();
    const estado = contenido?.job?.status;
    if (estado === 'completed') return contenido.data;
    if (!['queued', 'pending', 'running'].includes(estado)) throw new Error('La consulta Croma terminó sin datos');
    const reintento = Number(respuesta.headers.get('Retry-After') || 2);
    const pausa = Number.isFinite(reintento) ? Math.min(5, Math.max(1, reintento)) : 2;
    await esperar(pausa * 1000, undefined, { signal });
  }
  return null;
}

async function consultarCroma(ruta, campos, timeoutMs = 40000) {
  const token = tokenCroma();
  const noDisponible = () => errorConsulta(503, 'Croma no está disponible para esta consulta. Vuelve a intentarlo.');
  if (!token) throw noDisponible();

  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
  const signal = AbortSignal.timeout(timeoutMs);
  const opciones = { headers, redirect: 'error', signal };
  let datos;
  try {
    const respuesta = await fetch(new URL(ruta, ORIGEN), {
      ...opciones,
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'wait=5' },
      body: JSON.stringify(campos),
    });
    if (respuesta.status === 200) {
      datos = (await respuesta.json())?.data;
    } else if (respuesta.status === 202) {
      datos = await esperarConsulta((await respuesta.json())?.job, opciones, signal);
    }
  } catch {
    if (signal.aborted) throw errorConsulta(503, 'Croma tardó en responder. Espera unos segundos antes de volver a consultar.');
    throw noDisponible();
  }
  if (typeof datos?.found !== 'boolean') throw noDisponible();
  return datos;
}

async function consultarRucCroma(ruc, timeoutMs) {
  const datos = await consultarCroma('/pe/sunat/ruc/v1', { ruc }, timeoutMs);
  if (!datos.found) throw errorConsulta(404, 'RUC no encontrado en SUNAT mediante Croma.');
  const razonSocial = texto(datos.name);
  if (texto(datos.ruc) !== ruc || !razonSocial) {
    throw errorConsulta(422, 'La ficha de Croma no coincide con el RUC consultado o está incompleta.');
  }
  return {
    ruc,
    razon_social: razonSocial,
    nombre: razonSocial,
    estado: texto(datos.status),
    condicion: texto(datos.condition),
    direccion: texto(datos.fiscal_address),
    proveedor: 'Croma',
  };
}

async function consultarCeCroma({ numero, fecha_nacimiento: fechaNacimiento }) {
  if (!esFechaIsoValida(fechaNacimiento) || fechaNacimiento > hoyPeru()) {
    throw errorConsulta(400, 'Ingresa una fecha de nacimiento válida.');
  }
  // La fecha se coteja aquí y solo se envía el número a Croma.
  const datos = await consultarCroma('/pe/rree/foreigner-cards/v1', { document_number: numero });
  if (!datos.found) throw errorConsulta(404, 'Croma no encontró el carné en el registro de Relaciones Exteriores.');
  const nombres = texto(datos.first_name);
  const apellidos = texto(datos.last_name);
  if (texto(datos.card_number) !== numero || datos.birth_date !== fechaNacimiento ||
      !nombres || !apellidos || nombres.length > 150 || apellidos.length > 150 || nombres.length + apellidos.length + 1 > 255) {
    throw errorConsulta(422, 'La ficha de Croma no coincide con los datos del carné o está incompleta. Revisa el documento físico.');
  }
  const vencimiento = datos.expiration_date;
  const vigencia = esFechaIsoValida(vencimiento) ? (vencimiento < hoyPeru() ? 'vencido' : 'vigente') : 'sin_dato';
  return { nombres, apellidos, resultado: 'encontrado', vigencia, proveedor: 'Croma' };
}

module.exports = { cromaConfigurado, consultarCeCroma, consultarRucCroma };
