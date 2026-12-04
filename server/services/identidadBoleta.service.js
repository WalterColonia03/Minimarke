const { createHmac, timingSafeEqual } = require('node:crypto');
const { getJwtSecret } = require('../middlewares/auth.middleware');

const VIGENCIA_MS = 15 * 60 * 1000;
const FORMATO_PRUEBA = /^(\d{13})\.([A-Za-z0-9_-]{43})$/;
const MENSAJE_VERIFICACION = 'Consulta el documento y confirma los datos con el cliente antes de cobrar.';

function datosIdentidad(tipo, numero, nombres, apellidos) {
  return {
    cliente_tipo_doc: tipo,
    cliente_doc: numero,
    cliente_nombres: nombres,
    cliente_apellidos: apellidos,
    tieneIdentificacion: true,
  };
}

function firmaIdentidad(req, datos, vence, etapa) {
  const sesion = req.get('Authorization')?.trim().split(/\s+/)[1];
  const contenido = JSON.stringify([
    'identidad-venta-v2', etapa, req.usuario.id, sesion, vence,
    datos.cliente_tipo_doc, datos.cliente_doc, datos.cliente_nombres, datos.cliente_apellidos,
  ]);
  return createHmac('sha256', getJwtSecret()).update(contenido).digest();
}

function firmar(req, datos, vence, etapa) {
  return vence + '.' + firmaIdentidad(req, datos, vence, etapa).toString('base64url');
}

function emitirPruebaIdentidad(req, tipo, numero, nombres, apellidos, etapa = 'confirmada') {
  return firmar(req, datosIdentidad(tipo, numero, nombres, apellidos), Date.now() + VIGENCIA_MS, etapa);
}

function vencimientoValidado(req, datos, etapa) {
  const prueba = req.body?.prueba_identidad;
  if (typeof prueba !== 'string') return null;
  const partes = FORMATO_PRUEBA.exec(prueba);
  if (!partes) return null;
  const vence = Number(partes[1]);
  const ahora = Date.now();
  if (vence <= ahora || vence > ahora + VIGENCIA_MS) return null;
  const firma = Buffer.from(partes[2], 'base64url');
  return firma.length === 32 && timingSafeEqual(firma, firmaIdentidad(req, datos, vence, etapa)) ? vence : null;
}

function identidadVerificada(req, datos) {
  return !datos.tieneIdentificacion || Boolean(vencimientoValidado(req, datos, 'confirmada'));
}

function confirmarPruebaIdentidad(req) {
  const { tipo, numero, nombres, apellidos } = req.body;
  if (!['DNI', 'CE', 'Pasaporte', 'RUC'].includes(tipo) ||
      typeof numero !== 'string' || numero.length > 15 ||
      typeof nombres !== 'string' || !nombres || nombres.length > 255 ||
      typeof apellidos !== 'string' || apellidos.length > 255) return null;
  const datos = datosIdentidad(tipo, numero, nombres, apellidos);
  const vence = vencimientoValidado(req, datos, 'consultada');
  return vence ? firmar(req, datos, vence, 'confirmada') : null;
}

module.exports = { datosIdentidad, emitirPruebaIdentidad, confirmarPruebaIdentidad, identidadVerificada, MENSAJE_VERIFICACION };
