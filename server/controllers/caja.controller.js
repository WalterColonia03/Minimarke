const { Op } = require('sequelize');
const { sequelize, Turno, MovimientoCaja, Configuracion, PagoFlow } = require('../models');
const { presentarTurno, presentarMovimiento } = require('../presenters/caja.presenter');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');
const { calcularResumenTurno, calcularEfectivoDisponibleCentavos } = require('../utils/caja');
const {
  MAX_DECIMAL_10_2,
  aCentavos,
  centavosADecimalString,
  parsearMontoEstricto,
} = require('../utils/dinero');
const { registrarAuditoria } = require('../services/auditoria.service');

// Respaldo por defecto (DEC-CAJ-01) cuando Configuracion.monto_minimo_apertura
// aún no ha sido definido o es nulo: S/ 100.00 en centavos enteros exactos.
const MONTO_MINIMO_APERTURA_DEFAULT = 100;
const MONTO_MINIMO_APERTURA_DEFAULT_CENTAVOS = aCentavos(MONTO_MINIMO_APERTURA_DEFAULT);

// Techo para movimientos manuales de caja chica (refuerzos/retiros de un turno).
const MONTO_MAXIMO_MOVIMIENTO = 5000;
const MONTO_MAXIMO_MOVIMIENTO_CENTAVOS = aCentavos(MONTO_MAXIMO_MOVIMIENTO);
const ESTADOS_TURNO_VALIDOS = ['Abierto', 'Cerrado'];
const MSG_SEGREGACION_TURNO =
  'No puedes aprobar ni forzar el cierre de tu propio turno; requiere otra persona autorizada.';

const esRolAdminCaja = (rol) => rol === 'Administrador' || rol === 'SuperAdmin';

const serializarTurno = (turno) => ({
  ...presentarTurno(turno),
  usuario_id: turno.usuario_id ?? turno.cajero?.id ?? null,
});

const esFechaIsoValida = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return false;
  }
  const [anio, mes, dia] = valor.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
};

const parsearIdPositivo = (valor) => {
  if (typeof valor === 'number') {
    return Number.isInteger(valor) && valor > 0 ? valor : null;
  }
  if (typeof valor === 'string' && /^\d+$/.test(valor.trim())) {
    const n = Number(valor.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
};

// `separate: true` garantiza que Sequelize ejecute ORDER BY real sobre
// `movimientos_caja` (sin `separate: true`, el `order` dentro de un include
// hasMany es ignorado). Nunca usar INCLUDE_TURNO junto con `lock: t.LOCK.UPDATE`.
const INCLUDE_TURNO = [
  { association: 'cajero',    attributes: ['id', 'nombre'] },
  { association: 'aprobador', attributes: ['id', 'nombre'] },
  { association: 'cerrador',  attributes: ['id', 'nombre'] },
  {
    association: 'movimientos',
    separate: true,
    include: [{ association: 'usuario', attributes: ['id', 'nombre'] }],
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
  },
];

// ─── Abrir turno ───────────────────────────────────────────────────────────────
const abrir = async (req, res) => {
  try {
    const { monto_apertura } = req.body;
    const parsedApertura = parsearMontoEstricto(monto_apertura, {
      min: 0,
      max: MAX_DECIMAL_10_2,
      permitirCero: true,
      maxDecimales: 2,
      soloMultiplosDiezCentimos: true,
    });

    if (!parsedApertura.ok) {
      return res.status(400).json({ mensaje: parsedApertura.error || 'Monto de apertura inválido' });
    }

    // DEC-CAJ-01: leer el mínimo configurable desde Configuracion (default S/ 100.00)
    // en centavos enteros exactos para evitar errores binarios (99.99 -> 400; 100.00 -> 201).
    const config = await Configuracion.findByPk(1);
    const rawMinimo = config?.monto_minimo_apertura;
    const parsedMinimo =
      rawMinimo !== undefined && rawMinimo !== null
        ? parsearMontoEstricto(rawMinimo, {
            min: 0,
            max: MAX_DECIMAL_10_2,
            permitirCero: true,
            maxDecimales: 2,
          })
        : { ok: false };
    const montoMinimoCentavos = parsedMinimo.ok
      ? parsedMinimo.centavos
      : MONTO_MINIMO_APERTURA_DEFAULT_CENTAVOS;

    if (parsedApertura.centavos < montoMinimoCentavos) {
      return res.status(400).json({
        mensaje: `El monto mínimo de apertura es S/ ${centavosADecimalString(montoMinimoCentavos)}, para poder dar vueltos durante el turno.`,
      });
    }

    const turnoAbierto = await Turno.findOne({
      where: { usuario_id: req.usuario.id, estado: 'Abierto' },
    });
    if (turnoAbierto) {
      return res.status(400).json({ mensaje: 'Ya tienes un turno abierto. Ciérralo antes de abrir uno nuevo.' });
    }

    const montoAperturaDecimal = centavosADecimalString(parsedApertura.centavos);
    let turnoCompleto;
    try {
      turnoCompleto = await sequelize.transaction(async (t) => {
        const nuevoTurno = await Turno.create({
          usuario_id:     req.usuario.id,
          monto_apertura: montoAperturaDecimal,
          estado:         'Abierto',
          fecha_apertura: new Date(),
        }, { transaction: t });

        await MovimientoCaja.create({
          turno_id:    nuevoTurno.id,
          tipo:        'Apertura',
          descripcion: 'Apertura de turno',
          metodo:      'Efectivo',
          monto:       montoAperturaDecimal,
          usuario_id:  req.usuario.id,
        }, { transaction: t });

        return Turno.findByPk(nuevoTurno.id, { include: INCLUDE_TURNO, transaction: t });
      });
    } catch (err) {
      if (err.name === 'SequelizeUniqueConstraintError') {
        return res.status(400).json({ mensaje: 'Ya tienes un turno abierto. Ciérralo antes de abrir uno nuevo.' });
      }
      throw err;
    }

    return res.status(201).json(serializarTurno(turnoCompleto));
  } catch (err) {
    console.error('Error al abrir turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// Valida los montos contados de forma estricta y aplica el cálculo de cierre
// (esperado, contado, diferencia) en centavos enteros sobre una instancia de
// Turno y su lista de movimientos ya consultada dentro de la misma transacción.
const aplicarCierre = (turno, movimientos, { monto_contado_efectivo, monto_contado_yape, observaciones }) => {
  const parsedEfectivo = parsearMontoEstricto(monto_contado_efectivo, {
    min: 0,
    max: MAX_DECIMAL_10_2,
    permitirCero: true,
    maxDecimales: 2,
    soloMultiplosDiezCentimos: true,
  });
  const parsedYape = parsearMontoEstricto(monto_contado_yape, {
    min: 0,
    max: MAX_DECIMAL_10_2,
    permitirCero: true,
    maxDecimales: 2,
    soloMultiplosDiezCentimos: true,
  });

  if (!parsedEfectivo.ok || !parsedYape.ok) {
    return 'Los montos contados deben ser números válidos en múltiplos de S/ 0.10 mayores o iguales a 0 (dentro del límite permitido)';
  }

  const resumen = calcularResumenTurno(movimientos);
  const esperadoEfectivoCentavos = resumen.esperado_efectivo_centavos;
  const esperadoYapeCentavos = resumen.esperado_yape_centavos;
  const diferenciaEfectivoCentavos = parsedEfectivo.centavos - esperadoEfectivoCentavos;
  const diferenciaYapeCentavos = parsedYape.centavos - esperadoYapeCentavos;

  turno.estado                  = 'Cerrado';
  turno.fecha_cierre            = new Date();
  turno.monto_esperado_efectivo = centavosADecimalString(esperadoEfectivoCentavos);
  turno.monto_esperado_yape     = centavosADecimalString(esperadoYapeCentavos);
  turno.monto_contado_efectivo  = centavosADecimalString(parsedEfectivo.centavos);
  turno.monto_contado_yape      = centavosADecimalString(parsedYape.centavos);
  turno.diferencia_efectivo     = centavosADecimalString(diferenciaEfectivoCentavos);
  turno.diferencia_yape         = centavosADecimalString(diferenciaYapeCentavos);
  turno.observaciones           = typeof observaciones === 'string' && observaciones.trim() ? observaciones.trim() : null;

  return null;
};

// ─── Cerrar turno ──────────────────────────────────────────────────────────────
async function comprobarOrdenesMercadoPago(turno, transaction) {
  const orden = await PagoFlow?.findOne({
    where: { turno_id: turno.id, proveedor_pago: 'MercadoPago',
      [Op.or]: [
        { estado: 'Pendiente', en_espera_desde: null },
        { estado: { [Op.in]: ['Conflicto', 'ReembolsoPendiente'] } },
      ] },
    transaction,
  });
  if (orden) throw { status: 409, mensaje: 'Resuelve el cobro o reembolso pendiente de Mercado Pago antes de cerrar el turno.' };
}

const cerrar = async (req, res) => {
  try {
    const { monto_contado_efectivo, monto_contado_yape, observaciones } = req.body;

    if (monto_contado_efectivo === undefined || monto_contado_yape === undefined) {
      return res.status(400).json({ mensaje: 'Debes ingresar el monto contado de efectivo y Yape' });
    }

    const turnoCompleto = await sequelize.transaction(async (t) => {
      // Lock exclusivo SOLO sobre Turno (sin include para evitar error PG 0A000
      // "FOR UPDATE cannot be applied to the nullable side of an outer join").
      const turno = await Turno.findOne({
        where: { usuario_id: req.usuario.id, estado: 'Abierto' },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 404, mensaje: 'No tienes un turno abierto' };
      }

      await comprobarOrdenesMercadoPago(turno, t);
      const movimientos = await MovimientoCaja.findAll({
        where: { turno_id: turno.id },
        order: [['createdAt', 'ASC'], ['id', 'ASC']],
        transaction: t,
      });

      const errorMontos = aplicarCierre(turno, movimientos, {
        monto_contado_efectivo,
        monto_contado_yape,
        observaciones,
      });
      if (errorMontos) {
        throw { status: 400, mensaje: errorMontos };
      }

      await turno.save({ transaction: t });

      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction: t });
    });

    return res.status(200).json(serializarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al cerrar turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Cerrar turno de otro usuario (Administrador/Gerente) ─────────────────────
// DEC-CAJ-03: segregación estricta — ningún usuario puede forzar el cierre de su
// propio turno; requiere otra persona autorizada.
const cerrarForzado = async (req, res) => {
  try {
    const turnoId = parsearIdPositivo(req.params.id);
    if (!turnoId) {
      return res.status(400).json({ mensaje: 'ID de turno inválido' });
    }

    const { monto_contado_efectivo, monto_contado_yape, motivo, observaciones } = req.body;

    if (typeof motivo !== 'string' || !motivo.trim()) {
      return res.status(400).json({ mensaje: 'El motivo del cierre forzado es obligatorio' });
    }
    const motivoLimpio = motivo.trim();
    if (motivoLimpio.length > 255) {
      return res.status(400).json({ mensaje: 'El motivo del cierre forzado no puede superar los 255 caracteres' });
    }
    if (monto_contado_efectivo === undefined || monto_contado_yape === undefined) {
      return res.status(400).json({ mensaje: 'Debes ingresar el monto contado de efectivo y Yape' });
    }

    const turnoCompleto = await sequelize.transaction(async (t) => {
      const turno = await Turno.findByPk(turnoId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 404, mensaje: 'Turno no encontrado' };
      }
      if (turno.usuario_id === req.usuario.id) {
        throw { status: 403, mensaje: MSG_SEGREGACION_TURNO };
      }
      if (turno.estado !== 'Abierto') {
        throw { status: 400, mensaje: 'Solo se pueden forzar cierres de turnos abiertos' };
      }

      await comprobarOrdenesMercadoPago(turno, t);
      const movimientos = await MovimientoCaja.findAll({
        where: { turno_id: turno.id },
        order: [['createdAt', 'ASC'], ['id', 'ASC']],
        transaction: t,
      });

      const errorMontos = aplicarCierre(turno, movimientos, {
        monto_contado_efectivo,
        monto_contado_yape,
        observaciones,
      });
      if (errorMontos) {
        throw { status: 400, mensaje: errorMontos };
      }
      turno.cerrado_por = req.usuario.id;
      turno.motivo_cierre_forzado = motivoLimpio;
      await turno.save({ transaction: t });

      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction: t });
    });

    await registrarAuditoria({
      accion: 'caja_cierre_forzado',
      entidad: 'Turno',
      registro_id: String(turnoCompleto.id),
      resultado: 'exito',
      req,
      ip: null,
    });

    return res.status(200).json(serializarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al forzar cierre de turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Obtener turno activo del usuario ─────────────────────────────────────────
const obtenerActivo = async (req, res) => {
  try {
    const turno = await Turno.findOne({
      where: { usuario_id: req.usuario.id, estado: 'Abierto' },
      include: INCLUDE_TURNO,
    });

    if (!turno) {
      return res.status(200).json(null);
    }

    return res.status(200).json(serializarTurno(turno));
  } catch (err) {
    console.error('Error al obtener turno activo:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Registrar movimiento manual (Ingreso / Egreso — DEC-CAJ-02) ──────────────
const registrarMovimiento = async (req, res) => {
  try {
    const { tipo, descripcion, motivo, monto, turno_id } = req.body;

    if (!['Ingreso', 'Egreso'].includes(tipo)) {
      return res.status(400).json({ mensaje: 'Tipo de movimiento inválido. Use Ingreso o Egreso' });
    }

    const esAdmin = esRolAdminCaja(req.usuario?.rol);

    // DEC-CAJ-02: Egreso restringido exclusivamente a Administrador o SuperAdmin.
    if (tipo === 'Egreso' && !esAdmin) {
      return res.status(403).json({
        mensaje: 'Solo un Administrador o SuperAdmin puede registrar egresos de caja.',
      });
    }

    const parsedMonto = parsearMontoEstricto(monto, {
      min: 0,
      max: MAX_DECIMAL_10_2,
      permitirCero: false,
      maxDecimales: 2,
      soloMultiplosDiezCentimos: true,
    });
    if (!parsedMonto.ok) {
      return res.status(400).json({ mensaje: parsedMonto.error || 'El monto debe ser mayor a 0' });
    }
    if (parsedMonto.centavos > MONTO_MAXIMO_MOVIMIENTO_CENTAVOS) {
      return res.status(400).json({
        mensaje: `El monto de un movimiento no puede superar S/ ${MONTO_MAXIMO_MOVIMIENTO.toFixed(2)}`,
      });
    }

    const textoMotivo =
      typeof descripcion === 'string' && descripcion.trim()
        ? descripcion
        : typeof motivo === 'string'
          ? motivo
          : '';
    const descripcionLimpia = textoMotivo.trim();
    if (!descripcionLimpia) {
      return res.status(400).json({ mensaje: 'La descripción o motivo del movimiento es obligatoria' });
    }
    if (descripcionLimpia.length > 255) {
      return res.status(400).json({ mensaje: 'La descripción no puede superar los 255 caracteres' });
    }

    const tieneTurnoId = turno_id !== undefined && turno_id !== null && turno_id !== '';
    let turnoIdSolicitado = null;
    if (tieneTurnoId) {
      turnoIdSolicitado = parsearIdPositivo(turno_id);
      if (!turnoIdSolicitado) {
        return res.status(400).json({ mensaje: 'ID de turno inválido' });
      }
    }

    const movConUsuario = await sequelize.transaction(async (t) => {
      let turno;
      if (turnoIdSolicitado) {
        turno = await Turno.findByPk(turnoIdSolicitado, {
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (!turno) {
          throw { status: 404, mensaje: 'Turno no encontrado' };
        }
        if (!esAdmin && turno.usuario_id !== req.usuario.id) {
          throw { status: 403, mensaje: 'No puedes registrar movimientos en el turno de otro cajero' };
        }
        if (turno.estado !== 'Abierto') {
          throw { status: 400, mensaje: 'Solo se pueden registrar movimientos en turnos abiertos' };
        }
      } else {
        turno = await Turno.findOne({
          where: { usuario_id: req.usuario.id, estado: 'Abierto' },
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (!turno) {
          throw { status: 404, mensaje: 'No tienes un turno abierto' };
        }
      }

      if (tipo === 'Egreso') {
        const movimientos = await MovimientoCaja.findAll({
          where: { turno_id: turno.id },
          transaction: t,
        });
        const efectivoDisponibleCentavos = calcularEfectivoDisponibleCentavos(movimientos);
        if (parsedMonto.centavos > efectivoDisponibleCentavos) {
          throw {
            status: 400,
            mensaje: `Efectivo insuficiente en caja para registrar este egreso. Efectivo disponible: S/ ${centavosADecimalString(Math.max(0, efectivoDisponibleCentavos))}, egreso solicitado: S/ ${centavosADecimalString(parsedMonto.centavos)}.`,
          };
        }
      }

      const movimiento = await MovimientoCaja.create({
        turno_id:    turno.id,
        tipo,
        descripcion: descripcionLimpia,
        // Un movimiento manual siempre es efectivo físico (reforzar/retirar de
        // la caja chica) — Yape solo se registra automáticamente desde las
        // ventas (venta.controller.js), nunca por esta vía manual.
        metodo:      'Efectivo',
        monto:       centavosADecimalString(parsedMonto.centavos),
        usuario_id:  req.usuario.id,
      }, { transaction: t });

      return MovimientoCaja.findByPk(movimiento.id, {
        include: [{ association: 'usuario', attributes: ['id', 'nombre'] }],
        transaction: t,
      });
    });

    if (tipo === 'Egreso') {
      await registrarAuditoria({
        accion: 'caja_egreso_manual',
        entidad: 'Turno',
        registro_id: String(movConUsuario.turno_id),
        resultado: 'exito',
        req,
        ip: null,
        detalle: `movimiento_id=${movConUsuario.id}`,
      });
    }

    return res.status(201).json(presentarMovimiento(movConUsuario));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al registrar movimiento:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Historial de turnos (Admin / Gerente) ────────────────────────────────────
const historial = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, usuario_id, estado } = req.query;
    const where = {};

    if (fecha_inicio && !esFechaIsoValida(fecha_inicio)) {
      return res.status(400).json({ mensaje: 'La fecha de inicio es inválida. Use formato YYYY-MM-DD' });
    }
    if (fecha_hasta && !esFechaIsoValida(fecha_hasta)) {
      return res.status(400).json({ mensaje: 'La fecha final es inválida. Use formato YYYY-MM-DD' });
    }
    if (fecha_inicio && fecha_hasta && fecha_inicio > fecha_hasta) {
      return res.status(400).json({ mensaje: 'La fecha de inicio no puede ser posterior a la fecha final' });
    }

    if (fecha_inicio && fecha_hasta) {
      where.fecha_apertura = {
        [Op.gte]: inicioDiaPeru(fecha_inicio),
        [Op.lt]: finDiaPeruExclusivo(fecha_hasta),
      };
    } else if (fecha_inicio) {
      where.fecha_apertura = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.fecha_apertura = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (usuario_id) {
      const uid = parsearIdPositivo(usuario_id);
      if (!uid) {
        return res.status(400).json({ mensaje: 'ID de usuario inválido' });
      }
      where.usuario_id = uid;
    }

    if (estado) {
      if (!ESTADOS_TURNO_VALIDOS.includes(estado)) {
        return res.status(400).json({ mensaje: 'Estado de turno inválido. Use Abierto o Cerrado' });
      }
      where.estado = estado;
    }

    const turnos = await Turno.findAll({
      where,
      include: [
        { association: 'cajero',    attributes: ['id', 'nombre'] },
        { association: 'aprobador', attributes: ['id', 'nombre'] },
      ],
      order: [['fecha_apertura', 'DESC']],
    });

    return res.status(200).json(turnos.map(serializarTurno));
  } catch (err) {
    console.error('Error al listar turnos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Obtener turno con movimientos (Admin / Gerente) ──────────────────────────
const obtenerTurno = async (req, res) => {
  try {
    const turnoId = parsearIdPositivo(req.params.id);
    if (!turnoId) {
      return res.status(400).json({ mensaje: 'ID de turno inválido' });
    }

    const turno = await Turno.findByPk(turnoId, { include: INCLUDE_TURNO });
    if (!turno) return res.status(404).json({ mensaje: 'Turno no encontrado' });
    return res.status(200).json(serializarTurno(turno));
  } catch (err) {
    console.error('Error al obtener turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Aprobar cierre de turno (DEC-CAJ-03) ─────────────────────────────────────
const aprobar = async (req, res) => {
  try {
    const turnoId = parsearIdPositivo(req.params.id);
    if (!turnoId) {
      return res.status(400).json({ mensaje: 'ID de turno inválido' });
    }

    const turnoCompleto = await sequelize.transaction(async (t) => {
      const turno = await Turno.findByPk(turnoId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 404, mensaje: 'Turno no encontrado' };
      }
      if (turno.usuario_id === req.usuario.id) {
        throw { status: 403, mensaje: MSG_SEGREGACION_TURNO };
      }
      if (turno.estado !== 'Cerrado') {
        throw { status: 400, mensaje: 'Solo se pueden aprobar turnos cerrados' };
      }
      if (turno.aprobado_por) {
        throw { status: 400, mensaje: 'Este turno ya fue aprobado' };
      }

      turno.aprobado_por = req.usuario.id;
      await turno.save({ transaction: t });

      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction: t });
    });

    return res.status(200).json(serializarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al aprobar turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { abrir, cerrar, cerrarForzado, obtenerActivo, registrarMovimiento, historial, obtenerTurno, aprobar };
