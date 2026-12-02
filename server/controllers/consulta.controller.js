const { consultarDniReniec, consultarRucSunat } = require('../services/consulta.service');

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
    return res.status(200).json(data);
  } catch (err) {
    return manejarError(res, err, 'Servicio de consulta de DNI no disponible');
  }
};

const consultarRuc = async (req, res) => {
  try {
    const { ruc } = req.params;
    if (!/^\d{11}$/.test(ruc)) {
      return res.status(400).json({ mensaje: 'El RUC debe tener 11 dígitos' });
    }

    const opciones = process.env.NODE_ENV === 'test'
      ? { mockMode: req.get('x-test-sunat-mode') }
      : {};
    const data = await consultarRucSunat(ruc, opciones);
    return res.status(200).json(data);
  } catch (err) {
    return manejarError(res, err, 'No se pudo conectar con el servicio de SUNAT. Intenta nuevamente en unos minutos.');
  }
};

module.exports = { consultarDni, consultarRuc };
