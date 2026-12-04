const { createHmac, timingSafeEqual } = require('node:crypto');
const { getJwtSecret } = require('../middlewares/auth.middleware');

const VIGENCIA_MS = 15 * 60 * 1000;
const FORMATO_PRUEBA = /^(\d{13})\.([A-Za-z0-9_-]{43})$/;
const MENSAJE_VERIFICACION = 'Consulta el documento de nuevo antes de cobrar. Los datos del comprador deben venir del proveedor.';

function firmaIdentidad(req, datos, vence) {
  const sesion = req.get('Authorization')?.trim().split(/\s+/)[1];
  const contenido = JSON.stringify([
    'identidad-boleta-v1', req.usuario.id, sesion, vence,
    datos.cliente_tipo_doc, datos.cliente_doc, datos.cliente_nombres, datos.cliente_apellidos,
  ]);
  return createHmac('sha256', getJwtSecret()).update(contenido).digest();
}

function emitirPruebaIdentidad(req, tipo, numero, nombres, apellidos) {
  const vence = Date.now() + VIGENCIA_MS;
  const datos = {
    cliente_tipo_doc: tipo,
    cliente_doc: numero,
    cliente_nombres: nombres,
    cliente_apellidos: apellidos,
  };
  return vence + '.' + firmaIdentidad(req, datos, vence).toString('base64url');
}

function identidadVerificada(req, datos) {
  if (!datos.tieneIdentificacion) return true;
  const prueba = req.body?.prueba_identidad;
  if (typeof prueba !== 'string') return false;
  const partes = FORMATO_PRUEBA.exec(prueba);
  if (!partes) return false;
  const vence = Number(partes[1]);
  const ahora = Date.now();
  if (vence <= ahora || vence > ahora + VIGENCIA_MS) return false;
  const firma = Buffer.from(partes[2], 'base64url');
  return firma.length === 32 && timingSafeEqual(firma, firmaIdentidad(req, datos, vence));
}

module.exports = { emitirPruebaIdentidad, identidadVerificada, MENSAJE_VERIFICACION };
