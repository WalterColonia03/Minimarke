const { consultarDniReniec, consultarRucSunat } = require('../services/consulta.service');
const { consultarCeVerifik, leerPasaporteVerifik } = require('../services/verifik.service');
const { registrarAuditoria } = require('../services/auditoria.service');
const { emitirPruebaIdentidad, MENSAJE_VERIFICACION } = require('../services/identidadBoleta.service');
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
    if (!nombres || !apellidos || nombres.length > 150 || apellidos.length > 150) {
      return res.status(422).json({ mensaje: MENSAJE_VERIFICACION });
    }
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      ...data, nombres, apellidos,
      prueba_identidad: emitirPruebaIdentidad(req, 'DNI', dni, nombres, apellidos),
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

    const opciones = process.env.NODE_ENV === 'test'
      ? { mockMode: req.get('x-test-sunat-mode') }
      : {};
    const data = await consultarRucSunat(validRuc.ruc, opciones);
    return res.status(200).json(data);
  } catch (err) {
    return manejarError(res, err, 'No se pudo conectar con el servicio de SUNAT. Intenta nuevamente en unos minutos.');
  }
};

async function responderVerifik(req, res, consulta, tipo) {
  res.set('Cache-Control', 'no-store');
  let status = 200;
  let cuerpo;
  try {
    cuerpo = await consulta(req.body);
    const numero = tipo === 'CE' ? req.body.numero : cuerpo.numero;
    cuerpo.prueba_identidad = emitirPruebaIdentidad(req, tipo, numero, cuerpo.nombres, cuerpo.apellidos);
  } catch (err) {
    status = err.status || 503;
    cuerpo = { mensaje: err.mensaje || 'No se pudo consultar Verifik. Reintenta antes de emitir la boleta identificada.' };
  }
  await registrarAuditoria({
    accion: 'datos_personales_consulta',
    entidad: 'Cliente',
    resultado: status === 200 ? 'exito' : 'fallo',
    detalle: 'origen=verifik tipo=' + tipo,
    req,
  });
  return res.status(status).json(cuerpo);
}

const consultarCe = (req, res) => responderVerifik(req, res, consultarCeVerifik, 'CE');
const leerPasaporte = (req, res) => responderVerifik(req, res, leerPasaporteVerifik, 'Pasaporte');

module.exports = { consultarDni, consultarRuc, consultarCe, leerPasaporte };
