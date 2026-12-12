const { rucValido } = require('../utils/documentos');
const { leerMonto, REGLA_MONTO } = require('../utils/numeros');
const { Configuracion } = require('../models');

const DEFAULTS = {
  nombre_empresa: 'EMPRESA DE PRUEBA',
  ruc: '20999999981',
  direccion: 'Av. Prueba 000, Ciudad',
  telefono: '000-000000',
  igv: 18,
  serie_boleta: 'B001',
  serie_factura: 'F001',
};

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

    if (typeof nombre_empresa !== 'string' || !/\p{L}/u.test(nombre_empresa) || nombre_empresa.length > 255) return res.status(400).json({ mensaje: 'El nombre de empresa es requerido' });
    // RUC 20 (persona jurídica) o 10 (persona natural con negocio): un
    // comerciante, peruano o extranjero residente, puede operar con RUC 10.
    if (!rucValido(ruc) || !/^(10|20)/.test(ruc)) return res.status(400).json({ mensaje: 'Revisa el RUC del emisor y su dígito de control.' });
    const minimoApertura = leerMonto(monto_minimo_apertura ?? 500);
    if (!Number.isFinite(minimoApertura) || minimoApertura < 0 || minimoApertura > 5000) {
      return res.status(400).json({ mensaje: `El monto mínimo de apertura debe estar entre S/ 0 y S/ 5000. ${REGLA_MONTO}` });
    }
    if (typeof direccion !== 'string' || !/\p{L}/u.test(direccion) || direccion.trim().length < 3 || direccion.length > 255) return res.status(400).json({ mensaje: 'La dirección es requerida' });
    if (typeof telefono !== 'string' || !telefono.trim()) return res.status(400).json({ mensaje: 'El teléfono es requerido' });
    if (!TELEFONO_REGEX.test(telefono.trim())) {
      return res.status(400).json({ mensaje: 'El teléfono debe ser un celular (9XXXXXXXX) o un fijo con código de área (ej. 044-123456)' });
    }
    const igvNum = Number(igv);
    if (![18, '18'].includes(igv)) return res.status(400).json({ mensaje: 'La simulación aplica el 18 % a productos gravados.' });
    if (typeof serie_boleta !== 'string' || typeof serie_factura !== 'string') return res.status(400).json({ mensaje: 'Revisa las series.' });
    const serieBoleta = String(serie_boleta ?? '').trim().toUpperCase();
    const serieFactura = String(serie_factura ?? '').trim().toUpperCase();
    if (!/^B[A-Z0-9]{3}$/.test(serieBoleta) || !/^F[A-Z0-9]{3}$/.test(serieFactura)) {
      return res.status(400).json({ mensaje: 'Usa B para boletas y F para facturas, seguidas de tres letras o dígitos.' });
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
