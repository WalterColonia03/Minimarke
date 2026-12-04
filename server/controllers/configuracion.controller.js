const { Configuracion, Venta } = require('../models');
const { validarRucPeru } = require('../utils/ruc');
const { parsearEnteroEstricto } = require('../utils/validacion');
const { parsearMontoEstricto, MAX_DECIMAL_10_2 } = require('../utils/dinero');
const { registrarAuditoria } = require('../services/auditoria.service');

const REGIMENES_TRIBUTARIOS_VALIDOS = ['NRUS', 'RER', 'RMT', 'Régimen General'];

const DEFAULTS = {
  nombre_empresa: 'EMPRESA DE PRUEBA',
  ruc: '99999999999',
  direccion: 'Av. Prueba 000, Ciudad',
  telefono: '000-000000',
  igv: 18,
  serie_boleta: 'B001',
  serie_factura: 'F001',
  monto_minimo_apertura: 100.00,
  emite_factura: true,
  regimen_tributario: 'Régimen General',
};

const SERIE_BOLETA_REGEX = /^B\d{3}$/;
const SERIE_FACTURA_REGEX = /^F\d{3}$/;
// Celular peruano (9 + 8 dígitos) o fijo con código de área (0XX-XXXXXXX)
const TELEFONO_REGEX = /^(9\d{8}|0\d{1,3}-?\d{6,7})$/;

/**
 * Valida y normaliza el payload de actualización de Datos del Negocio
 * (DEC-CFG-01 + DEC-CAJ-01).
 */
const validarPayloadConfiguracion = (rawBody, actual = null) => {
  const body = rawBody && typeof rawBody === 'object' ? rawBody : {};

  const nombreEmpresa = typeof body.nombre_empresa === 'string' ? body.nombre_empresa.trim() : '';
  if (!nombreEmpresa) {
    return { ok: false, error: 'El nombre de empresa es requerido', datos: null };
  }

  // DEC-CFG-01: admite RUC 10 (persona natural con negocio) y RUC 20 (persona jurídica)
  // verificados con dígito verificador SUNAT Módulo 11.
  const validacionRuc = validarRucPeru(body.ruc);
  if (!validacionRuc.ok) {
    return { ok: false, error: validacionRuc.error, datos: null };
  }

  const direccion = typeof body.direccion === 'string' ? body.direccion.trim() : '';
  if (!direccion) {
    return { ok: false, error: 'La dirección es requerida', datos: null };
  }

  const telefono = typeof body.telefono === 'string' ? body.telefono.trim() : '';
  if (!telefono) {
    return { ok: false, error: 'El teléfono es requerido', datos: null };
  }
  if (!TELEFONO_REGEX.test(telefono)) {
    return {
      ok: false,
      error: 'El teléfono debe ser un celular (9XXXXXXXX) o un fijo con código de área (ej. 044-123456)',
      datos: null,
    };
  }

  // IGV entero estricto en [0..100] (evita 500 por decimal en columna INTEGER)
  const igvParsed = parsearEnteroEstricto(body.igv, { min: 0, max: 100 });
  if (!igvParsed.ok) {
    return {
      ok: false,
      error: 'El IGV debe ser un número entero entre 0 y 100',
      datos: null,
    };
  }

  // DEC-CAJ-01: fondo mínimo de apertura configurable (>= 0.00, por defecto S/ 100.00)
  let montoMinimoApertura;
  if (body.monto_minimo_apertura === undefined) {
    montoMinimoApertura = Number(actual?.monto_minimo_apertura ?? DEFAULTS.monto_minimo_apertura);
  } else {
    const montoParsed = parsearMontoEstricto(body.monto_minimo_apertura, {
      min: 0,
      max: MAX_DECIMAL_10_2,
      permitirCero: true,
      maxDecimales: 2,
      soloMultiplosDiezCentimos: true,
    });
    if (!montoParsed.ok) {
      return {
        ok: false,
        error: 'El fondo mínimo de apertura debe ser un monto válido mayor o igual a S/ 0.00 en múltiplos de S/ 0.10',
        datos: null,
      };
    }
    montoMinimoApertura = montoParsed.valor;
  }

  // Régimen tributario (DEC-CFG-01)
  let regimenTributario;
  if (body.regimen_tributario === undefined) {
    regimenTributario = actual?.regimen_tributario || DEFAULTS.regimen_tributario;
  } else {
    if (typeof body.regimen_tributario !== 'string') {
      return {
        ok: false,
        error: `Régimen tributario inválido. Valores permitidos: ${REGIMENES_TRIBUTARIOS_VALIDOS.join(', ')}`,
        datos: null,
      };
    }
    const regimenLimpio = body.regimen_tributario.trim();
    if (!REGIMENES_TRIBUTARIOS_VALIDOS.includes(regimenLimpio)) {
      return {
        ok: false,
        error: `Régimen tributario inválido. Valores permitidos: ${REGIMENES_TRIBUTARIOS_VALIDOS.join(', ')}`,
        datos: null,
      };
    }
    regimenTributario = regimenLimpio;
  }

  // Emisión de Facturas (DEC-CFG-01): NRUS no puede emitir Facturas
  let emiteFactura;
  if (body.emite_factura === undefined) {
    emiteFactura =
      regimenTributario === 'NRUS'
        ? false
        : (actual?.emite_factura ?? DEFAULTS.emite_factura);
  } else {
    if (typeof body.emite_factura !== 'boolean') {
      return {
        ok: false,
        error: 'La habilitación de emisión de facturas debe ser un valor booleano',
        datos: null,
      };
    }
    emiteFactura = body.emite_factura;
  }

  if (regimenTributario === 'NRUS' && emiteFactura === true) {
    return {
      ok: false,
      error: 'El Nuevo RUS (NRUS) no permite emitir Facturas; desactive la emisión de Facturas o cambie de régimen tributario',
      datos: null,
    };
  }

  // Series SUNAT: Boleta (^B\d{3}$) y Factura (^F\d{3}$)
  const rawSerieBoleta = body.serie_boleta !== undefined
    ? body.serie_boleta
    : (actual?.serie_boleta || DEFAULTS.serie_boleta);
  const rawSerieFactura = body.serie_factura !== undefined
    ? body.serie_factura
    : (actual?.serie_factura || DEFAULTS.serie_factura);

  if (typeof rawSerieBoleta !== 'string' || !SERIE_BOLETA_REGEX.test(rawSerieBoleta.trim().toUpperCase())) {
    return {
      ok: false,
      error: 'La serie de boleta debe tener el formato B seguido de 3 dígitos (ej. B001)',
      datos: null,
    };
  }
  if (typeof rawSerieFactura !== 'string' || !SERIE_FACTURA_REGEX.test(rawSerieFactura.trim().toUpperCase())) {
    return {
      ok: false,
      error: 'La serie de factura debe tener el formato F seguido de 3 dígitos (ej. F001)',
      datos: null,
    };
  }

  return {
    ok: true,
    error: null,
    datos: {
      nombre_empresa: nombreEmpresa,
      ruc: validacionRuc.ruc,
      direccion,
      telefono,
      igv: igvParsed.valor,
      serie_boleta: rawSerieBoleta.trim().toUpperCase(),
      serie_factura: rawSerieFactura.trim().toUpperCase(),
      monto_minimo_apertura: montoMinimoApertura,
      emite_factura: emiteFactura,
      regimen_tributario: regimenTributario,
    },
  };
};

const obtener = async (req, res) => {
  try {
    const [config] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: DEFAULTS });
    return res.status(200).json(config);
  } catch (err) {
    console.error('Error al obtener configuración:', err?.name || 'Error');
    return res.status(500).json({ mensaje: 'Error al obtener configuración' });
  }
};

const actualizar = async (req, res) => {
  try {
    // Validación preliminar para rechazar entradas claramente inválidas sin tocar BD
    const preliminar = validarPayloadConfiguracion(req.body, null);
    if (!preliminar.ok) {
      return res.status(400).json({ mensaje: preliminar.error });
    }

    const [config] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: DEFAULTS });

    // Revalidar con el estado actual en BD (p. ej. NRUS actual + emite_factura=true en actualización parcial)
    const validacion = validarPayloadConfiguracion(req.body, config);
    if (!validacion.ok) {
      return res.status(400).json({ mensaje: validacion.error });
    }

    const { datos } = validacion;

    // DEC-CFG-01: impedir cambio de serie cuando ya existen ventas emitidas con la serie actual
    if (datos.serie_boleta !== config.serie_boleta) {
      const ventasBoleta = await Venta.count({
        where: { serie_comprobante: config.serie_boleta },
      });
      if (ventasBoleta > 0) {
        return res.status(400).json({
          mensaje: `No se puede cambiar la serie de boleta (${config.serie_boleta}) porque ya existen ${ventasBoleta} venta${ventasBoleta === 1 ? '' : 's'} emitida${ventasBoleta === 1 ? '' : 's'} con esa serie`,
        });
      }
    }

    if (datos.serie_factura !== config.serie_factura) {
      const ventasFactura = await Venta.count({
        where: { serie_comprobante: config.serie_factura },
      });
      if (ventasFactura > 0) {
        return res.status(400).json({
          mensaje: `No se puede cambiar la serie de factura (${config.serie_factura}) porque ya existen ${ventasFactura} venta${ventasFactura === 1 ? '' : 's'} emitida${ventasFactura === 1 ? '' : 's'} con esa serie`,
        });
      }
    }

    const camposAuditables = [
      'nombre_empresa',
      'ruc',
      'direccion',
      'telefono',
      'igv',
      'serie_boleta',
      'serie_factura',
      'monto_minimo_apertura',
      'emite_factura',
      'regimen_tributario',
    ];
    const camposModificados = camposAuditables.filter((campo) => {
      const anterior = config[campo];
      const nuevo = datos[campo];
      if (campo === 'igv' || campo === 'monto_minimo_apertura') {
        return Number(anterior) !== Number(nuevo);
      }
      if (campo === 'emite_factura') {
        return Boolean(anterior) !== Boolean(nuevo);
      }
      return String(anterior ?? '') !== String(nuevo ?? '');
    });

    await config.update(datos);

    await registrarAuditoria({
      accion: 'configuracion_actualizada',
      entidad: 'Configuracion',
      registro_id: '1',
      resultado: 'exito',
      req,
      detalle: camposModificados.length > 0
        ? `campos=${camposModificados.join(',')}`
        : 'campos=sin_cambios',
    });

    return res.status(200).json(config);
  } catch (err) {
    console.error('Error al actualizar configuración:', err?.name || 'Error');
    return res.status(500).json({ mensaje: 'Error al actualizar configuración' });
  }
};

module.exports = {
  DEFAULTS,
  REGIMENES_TRIBUTARIOS_VALIDOS,
  SERIE_BOLETA_REGEX,
  SERIE_FACTURA_REGEX,
  TELEFONO_REGEX,
  validarPayloadConfiguracion,
  obtener,
  actualizar,
};
