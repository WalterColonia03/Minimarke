const { esEnteroNoNegativo, leerMonto, REGLA_MONTO } = require('../utils/numeros');
const { Configuracion } = require('../models');

const DEFAULTS = {
  nombre_empresa: 'EMPRESA DE PRUEBA',
  ruc: '99999999999',
  direccion: 'Av. Prueba 000, Ciudad',
  telefono: '000-000000',
  igv: 18,
  serie_boleta: 'B001',
  serie_factura: 'F001',
};

const SERIE_REGEX = /^[A-Z]\d{3}$/;
// Celular peruano (9 + 8 dígitos) o fijo con código de área (0XX-XXXXXXX):
// antes solo se exigía no-vacío, así que cualquier patrón de dígitos pasaba
// (incluyendo números claramente inservibles como "111" o "0000000000").
const TELEFONO_REGEX = /^(9\d{8}|0\d{1,3}-?\d{6,7})$/;

const obtener = async (req, res) => {
  try {
    const [config] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: DEFAULTS });
    return res.json(config);
  } catch (err) {
    console.error('Error al obtener configuración:', err);
    return res.status(500).json({ mensaje: 'Error al obtener configuración' });
  }
};

const actualizar = async (req, res) => {
  try {
    const { nombre_empresa, ruc, direccion, telefono, igv, serie_boleta, serie_factura, monto_minimo_apertura } = req.body;

    if (!nombre_empresa?.trim()) return res.status(400).json({ mensaje: 'El nombre de empresa es requerido' });
    // RUC 20 (persona jurídica) o 10 (persona natural con negocio): un
    // comerciante, peruano o extranjero residente, puede operar con RUC 10.
    if (!/^(10|20)\d{9}$/.test(ruc)) return res.status(400).json({ mensaje: 'El RUC debe tener 11 dígitos y empezar con 10 o 20' });
    const minimoApertura = leerMonto(monto_minimo_apertura ?? 500);
    if (!Number.isFinite(minimoApertura) || minimoApertura < 0 || minimoApertura > 5000) {
      return res.status(400).json({ mensaje: `El monto mínimo de apertura debe estar entre S/ 0 y S/ 5000. ${REGLA_MONTO}` });
    }
    if (!direccion?.trim()) return res.status(400).json({ mensaje: 'La dirección es requerida' });
    if (!telefono?.trim()) return res.status(400).json({ mensaje: 'El teléfono es requerido' });
    if (!TELEFONO_REGEX.test(telefono.trim())) {
      return res.status(400).json({ mensaje: 'El teléfono debe ser un celular (9XXXXXXXX) o un fijo con código de área (ej. 044-123456)' });
    }
    const igvNum = Number(igv);
    if (!esEnteroNoNegativo(igv) || igvNum > 100) {
      return res.status(400).json({ mensaje: 'El IGV debe ser un número entero entre 0 y 100' });
    }
    const serieBoleta = (serie_boleta || DEFAULTS.serie_boleta).trim().toUpperCase();
    const serieFactura = (serie_factura || DEFAULTS.serie_factura).trim().toUpperCase();
    if (!SERIE_REGEX.test(serieBoleta)) {
      return res.status(400).json({ mensaje: 'La serie de boleta debe tener el formato: 1 letra + 3 dígitos (ej. B001)' });
    }
    if (!SERIE_REGEX.test(serieFactura)) {
      return res.status(400).json({ mensaje: 'La serie de factura debe tener el formato: 1 letra + 3 dígitos (ej. F001)' });
    }

    const [config] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: DEFAULTS });
    await config.update({
      nombre_empresa: nombre_empresa.trim(),
      ruc,
      direccion: direccion.trim(),
      telefono: telefono.trim(),
      igv: igvNum,
      serie_boleta: serieBoleta,
      serie_factura: serieFactura,
      monto_minimo_apertura: minimoApertura.toFixed(2),
    });

    return res.json(config);
  } catch (err) {
    console.error('Error al actualizar configuración:', err);
    return res.status(500).json({ mensaje: 'Error al actualizar configuración' });
  }
};

const actualizarQr = async (req, res) => {
  try {
    const { qr_pago } = req.body;
    if (typeof qr_pago !== 'string' || qr_pago.length > 90000 ||
        !/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(qr_pago)) {
      return res.status(400).json({ mensaje: 'Selecciona una imagen PNG o JPG válida para el QR.' });
    }
    const [config] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: DEFAULTS });
    await config.update({ qr_pago });
    return res.json({ qr_pago: config.qr_pago });
  } catch (err) {
    console.error('Error al guardar el QR de pago:', err);
    return res.status(500).json({ mensaje: 'No se pudo guardar el QR de pago' });
  }
};

module.exports = { obtener, actualizar, actualizarQr };
