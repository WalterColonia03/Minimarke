const { consultarDniReniec, consultarRucSunat } = require('../services/consulta.service');
const { consultarCeVerifik, leerPasaporteVerifik } = require('../services/verifik.service');
const { cromaConfigurado, consultarCeCroma } = require('../services/croma.service');
const { registrarAuditoria } = require('../services/auditoria.service');
const { emitirPruebaIdentidad, confirmarPruebaIdentidad, MENSAJE_VERIFICACION } = require('../services/identidadBoleta.service');
const { validarRucPeru } = require('../utils/ruc');

const manejarError = (res, err, mensajePorDefecto) => {
  if (err.status && err.mensaje) {
    const payload = { mensaje: err.mensaje };
    if (err.codigo) {
      payload.codigo = err.codigo;
    }
    return res.status(err.status).json(payload);
  }
  console.error(mensajePorDefecto, err?.name || 'Error');
  return res.status(503).json({ mensaje: mensajePorDefecto, codigo: 'SUNAT_NO_DISPONIBLE' });
};

const consultarDni = async (req, res) => {
  try {
    const { dni } = req.params;
    if (!/^\d{8}$/.test(dni)) {
      return res.status(400).json({ mensaje: 'El DNI debe tener 8 dígitos' });
    }

    const data = await consultarDniReniec(dni);
    const nombres = typeof data.nombres === 'string' ? data.nombres.trim() : '';
    const apellidos = [data.apellido_paterno, data.apellido_materno]
      .filter(valor => typeof valor === 'string' && valor.trim()).map(valor => valor.trim()).join(' ');
    if (!nombres || !apellidos || nombres.length > 150 || apellidos.length > 150 || nombres.length + apellidos.length + 1 > 255) {
      return res.status(422).json({ mensaje: MENSAJE_VERIFICACION });
    }
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      ...data, nombres, apellidos,
      prueba_identidad: emitirPruebaIdentidad(req, 'DNI', dni, nombres, apellidos, 'consultada'),
    });
  } catch (err) {
    return manejarError(res, err, 'Servicio de consulta de DNI no disponible');
  }
};

const consultarRuc = async (req, res) => {
  try {
    const { ruc } = req.params;
    const validRuc = validarRucPeru(ruc);
    if (!validRuc.ok) {
      return res.status(400).json({ mensaje: validRuc.error });
    }

    const paraVenta = req.query.uso === 'venta';
    if (paraVenta && !['Vendedor', 'Administrador', 'SuperAdmin'].includes(req.usuario.rol)) {
      return res.status(403).json({ mensaje: 'Acceso no autorizado' });
    }
    const opciones = { paraVenta };
    if (process.env.NODE_ENV === 'test') opciones.mockMode = req.get('x-test-sunat-mode');
    const data = await consultarRucSunat(validRuc.ruc, opciones);
    if (!paraVenta) return res.status(200).json(data);

    if (String(data.estado || '').trim().toUpperCase() !== 'ACTIVO') {
      return res.status(400).json({ mensaje: 'RUC no habilitado en SUNAT (estado: ' + (data.estado || 'SIN ESTADO') + ').' });
    }
    if (String(data.condicion || '').trim().toUpperCase() !== 'HABIDO') {
      return res.status(400).json({ mensaje: 'RUC con domicilio no acreditado en SUNAT (condición: ' + (data.condicion || 'SIN CONDICIÓN') + ').' });
    }
    const razon = typeof data.razon_social === 'string' ? data.razon_social.trim() : '';
    const direccion = typeof data.direccion === 'string' ? data.direccion.trim() : '';
    if (data.ruc !== validRuc.ruc || !razon || razon.length > 255 || direccion.length > 255) {
      return res.status(422).json({ mensaje: 'La ficha tributaria no es utilizable. Revisa el RUC y vuelve a consultar.' });
    }
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      ...data, razon_social: razon, direccion,
      prueba_identidad: emitirPruebaIdentidad(req, 'RUC', validRuc.ruc, razon, direccion, 'consultada'),
    });
  } catch (err) {
    return manejarError(res, err, 'No se pudo conectar con el servicio de SUNAT. Intenta nuevamente en unos minutos.');
  }
};

async function responderConsultaDocumento(req, res, consulta, tipo, origen = 'verifik') {
  res.set('Cache-Control', 'no-store');
  let status = 200;
  let cuerpo;
  try {
    cuerpo = await consulta(req.body);
    const numero = tipo === 'CE' ? req.body.numero : cuerpo.numero;
    cuerpo.prueba_identidad = emitirPruebaIdentidad(req, tipo, numero, cuerpo.nombres, cuerpo.apellidos, 'consultada');
  } catch (err) {
    status = err.status || 503;
    cuerpo = { mensaje: err.mensaje || 'No se pudo consultar el documento. Reintenta antes de emitir la boleta identificada.' };
  }
  await registrarAuditoria({
    accion: 'datos_personales_consulta',
    entidad: 'Cliente',
    resultado: status === 200 ? 'exito' : 'fallo',
    detalle: 'origen=' + origen + ' tipo=' + tipo,
    req,
  });
  return res.status(status).json(cuerpo);
}

const consultarCe = (req, res) => {
  if (cromaConfigurado() && typeof req.body?.numero === 'string' && /^\d{8}$/.test(req.body.numero)) {
    return responderConsultaDocumento(req, res, consultarCeCroma, 'CE', 'croma');
  }
  return responderConsultaDocumento(req, res, consultarCeVerifik, 'CE');
};
const leerPasaporte = (req, res) => responderConsultaDocumento(req, res, leerPasaporteVerifik, 'Pasaporte');

async function confirmarIdentidad(req, res) {
  res.set('Cache-Control', 'no-store');
  const prueba = confirmarPruebaIdentidad(req);
  if (!prueba) return res.status(400).json({ mensaje: MENSAJE_VERIFICACION, codigo: 'IDENTIDAD_NO_VERIFICADA' });
  await registrarAuditoria({
    accion: 'datos_personales_consulta',
    entidad: 'Cliente',
    detalle: 'origen=ventas estado=cotejado tipo=' + req.body.tipo,
    req,
  });
  return res.json({ prueba_identidad: prueba });
}

module.exports = { consultarDni, consultarRuc, consultarCe, leerPasaporte, confirmarIdentidad };
