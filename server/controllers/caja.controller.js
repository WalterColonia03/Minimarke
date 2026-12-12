const verificarOperador = require('../services/operadorCaja');
const crypto = require('node:crypto');
const { leerMonto, REGLA_MONTO, esUuid } = require('../utils/numeros');
const { Op } = require('sequelize');
const { sequelize, Turno, MovimientoCaja, Configuracion, Venta } = require('../models');
const { presentarTurno, presentarMovimiento } = require('../presenters/caja.presenter');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');
const { calcularEsperados, METODOS_DIGITALES, ultimoMovimientoId } = require('../services/caja.service');

// Mínimo para abrir un turno: debe alcanzar para dar vueltos desde la primera
// venta. Es configurable (Configuración > monto mínimo de apertura); este valor
// solo se usa si la configuración aún no existe.
const MONTO_MINIMO_APERTURA_DEFECTO = 500;

const obtenerMontoMinimoApertura = async () => {
  const config = await Configuracion.findByPk(1);
  const valor = Number(config?.monto_minimo_apertura);
  return Number.isFinite(valor) && valor >= 0 ? valor : MONTO_MINIMO_APERTURA_DEFECTO;
};

// Techo para movimientos manuales de caja chica (refuerzos/correcciones de un
// turno) — duplicado a propósito en client/src/modules/caja/CajaPage.jsx.
const MONTO_MAXIMO_MOVIMIENTO = 5000;
const REFERENCIA_PAGO = /^[A-Z0-9]{6,30}$/;
const normalizarReferencia = (valor) => typeof valor === 'string' ? valor.trim().toUpperCase().replace(/[\s-]/g, '') : '';
const MSG_REINTENTO_DISTINTO = 'Este identificador ya corresponde a otra devolución. Verifica los movimientos antes de iniciar un reintento nuevo.';

const INCLUDE_TURNO = [
  { association: 'cajero',    attributes: ['id', 'nombre'] },
  { association: 'aprobador', attributes: ['id', 'nombre'] },
  { association: 'cerrador',  attributes: ['id', 'nombre'] },
  {
    association: 'movimientos',
    include: [{ association: 'usuario', attributes: ['id', 'nombre'] }],
  },
];

// ─── Abrir turno ───────────────────────────────────────────────────────────────
const abrir = async (req, res) => {
  try {
    const { monto_apertura } = req.body;
    const montoAperturaNum = leerMonto(monto_apertura);

    if (Number.isNaN(montoAperturaNum)) return res.status(400).json({ mensaje: REGLA_MONTO });
    const minimoApertura = await obtenerMontoMinimoApertura();
    if (montoAperturaNum < minimoApertura) {
      return res.status(400).json({
        mensaje: `El monto mínimo de apertura es S/ ${minimoApertura.toFixed(2)}, para poder dar vueltos durante el turno.`,
      });
    }

    const turnoAbierto = await Turno.findOne({
      where: { usuario_id: req.usuario.id, estado: 'Abierto' },
    });
    if (turnoAbierto) {
      return res.status(400).json({ codigo: 'TURNO_ABIERTO', mensaje: 'Ya tienes un turno abierto. Ciérralo antes de abrir uno nuevo.' });
    }

    let turno;
    try {
      turno = await sequelize.transaction(async (t) => {
        await verificarOperador(req.usuario, t);
        const nuevoTurno = await Turno.create({
          usuario_id:     req.usuario.id,
          monto_apertura: montoAperturaNum,
          estado:         'Abierto',
          fecha_apertura: new Date(),
        }, { transaction: t });

        await MovimientoCaja.create({
          turno_id:    nuevoTurno.id,
          tipo:        'Apertura',
          descripcion: 'Apertura de turno',
          metodo:      'Efectivo',
          monto:       montoAperturaNum,
          usuario_id:  req.usuario.id,
        }, { transaction: t });

        return nuevoTurno;
      });
    } catch (err) {
      if (err.name === 'SequelizeUniqueConstraintError') {
        return res.status(400).json({ codigo: 'TURNO_ABIERTO', mensaje: 'Ya tienes un turno abierto. Ciérralo antes de abrir uno nuevo.' });
      }
      throw err;
    }

    const turnoCompleto = await Turno.findByPk(turno.id, { include: INCLUDE_TURNO });
    return res.status(201).json(presentarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error al abrir turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

function verificarTurno(turno, turnoId) {
  if (!Number.isSafeInteger(turnoId) || turnoId < 1) {
    throw { status: 400, mensaje: 'Falta identificar el turno. Actualiza la página de caja.' };
  }
  if (turno.id !== turnoId) {
    throw { status: 409, codigo: 'TURNO_CAMBIADO', mensaje: 'El turno cambió. Revisa la caja actual antes de continuar.' };
  }
}

// Bajo el bloqueo del turno, verificar que el arqueo sigue reflejando el
// último movimiento que el usuario tenía a la vista cuando empezó a contar.
async function prepararCierre(turno, datos, transaction) {
  const ultimo = datos.ultimo_movimiento_id;
  if (!Number.isSafeInteger(ultimo) || ultimo < 0) {
    throw { status: 400, mensaje: 'Actualiza la página de caja antes de cerrar el turno.' };
  }
  turno.movimientos = await MovimientoCaja.findAll({ where: { turno_id: turno.id }, transaction });
  if (ultimoMovimientoId(turno.movimientos) !== ultimo) {
    throw { status: 409, mensaje: 'El turno tiene nuevos movimientos. Revisa los importes y repite el conteo.' };
  }
  const errorMontos = aplicarCierre(turno, datos);
  if (errorMontos) throw { status: 400, mensaje: errorMontos };
}

// Valida los montos contados y aplica el cálculo de cierre (esperado,
// contado, diferencia) sobre una instancia de Turno ya cargada con sus
// movimientos — no guarda ni valida nada más allá de eso, lo comparten
// `cerrar` (el propio cajero) y `cerrarForzado` (Administrador/Gerente).
const aplicarCierre = (turno, { monto_contado_efectivo, monto_contado_yape, monto_contado_plin, observaciones }) => {
  if (observaciones != null && (typeof observaciones !== 'string' || observaciones.length > 1000)) {
    return 'Las observaciones admiten hasta 1000 caracteres.';
  }
  const efectivoNum = leerMonto(monto_contado_efectivo);
  const yapeNum = leerMonto(monto_contado_yape);
  const plinNum = leerMonto(monto_contado_plin ?? 0);
  if (!Number.isFinite(plinNum) || !Number.isFinite(efectivoNum) || efectivoNum < 0 || !Number.isFinite(yapeNum) || yapeNum < 0) {
    return REGLA_MONTO;
  }

  const { monto_esperado_efectivo, monto_esperado_yape, monto_esperado_plin } = calcularEsperados(turno.movimientos);
  if (monto_contado_plin == null && monto_esperado_plin !== 0) return 'Ingresa el monto de Plin verificado en el turno.';

  turno.estado                  = 'Cerrado';
  turno.fecha_cierre            = new Date();
  turno.monto_esperado_efectivo = monto_esperado_efectivo;
  turno.monto_esperado_yape     = monto_esperado_yape;
  turno.monto_contado_efectivo  = efectivoNum;
  turno.monto_contado_yape      = yapeNum;
  turno.diferencia_efectivo     = parseFloat((efectivoNum - monto_esperado_efectivo).toFixed(2));
  turno.diferencia_yape         = parseFloat((yapeNum     - monto_esperado_yape).toFixed(2));
  turno.monto_esperado_plin = monto_esperado_plin;
  turno.monto_contado_plin = plinNum;
  turno.diferencia_plin = Number((plinNum - monto_esperado_plin).toFixed(2));
  turno.observaciones           = observaciones?.trim() || null;

  const hayDiferencia = [turno.diferencia_efectivo, turno.diferencia_yape, turno.diferencia_plin].some((d) => d !== 0);
  if (hayDiferencia && (typeof observaciones !== 'string' || observaciones.trim().length < 5)) {
    return 'El conteo no coincide con lo esperado. Explica la diferencia en observaciones para poder cerrar.';
  }

  return null;
};

// ─── Cerrar turno ──────────────────────────────────────────────────────────────
const cerrar = async (req, res) => {
  try {
    const { monto_contado_efectivo, monto_contado_yape } = req.body;

    if (monto_contado_efectivo === undefined || monto_contado_yape === undefined) {
      return res.status(400).json({ mensaje: 'Debes ingresar el monto contado de efectivo y Yape' });
    }

    const turnoCompleto = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const turno = await Turno.findOne({
        where: { usuario_id: req.usuario.id, estado: 'Abierto' },
        transaction: t, lock: t.LOCK.UPDATE,
      });
      if (!turno) throw { status: 404, mensaje: 'No tienes un turno abierto' };

      verificarTurno(turno, req.body.turno_id);
      await prepararCierre(turno, req.body, t);
      await turno.save({ transaction: t });
      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction: t });
    });
    return res.status(200).json(presentarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error al cerrar turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Cerrar turno de otro usuario (Administrador/Gerente) ─────────────────────
// Para cuando un cajero se olvida de cerrar su turno (o ya no está
// disponible) y por eso queda "Abierto" indefinidamente, bloqueando que
// vuelva a abrir uno nuevo. Exige el mismo conteo físico real que un cierre
// normal — nunca se cierra "a ciegas" con montos en blanco — más un motivo
// obligatorio que deja rastro de quién y por qué lo forzó.
const cerrarForzado = async (req, res) => {
  try {
    const { monto_contado_efectivo, monto_contado_yape, motivo } = req.body;

    if (typeof motivo !== 'string' || !motivo.trim() || motivo.trim().length > 255) {
      return res.status(400).json({ mensaje: 'Ingresa un motivo de cierre de hasta 255 caracteres.' });
    }
    if (monto_contado_efectivo === undefined || monto_contado_yape === undefined) {
      return res.status(400).json({ mensaje: 'Debes ingresar el monto contado de efectivo y Yape' });
    }

    // Lock de fila: dos administradores forzando el cierre del mismo turno
    // olvidado casi al mismo tiempo (o un doble clic que se coló antes de
    // que el botón se deshabilitara) no deben poder pisarse los montos —
    // el segundo, tras esperar el lock, encuentra el turno ya cerrado y
    // sale con el mismo error que un intento normal fuera de tiempo.
    const turnoCompleto = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const turno = await Turno.findByPk(req.params.id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 404, mensaje: 'Turno no encontrado' };
      }
      if (turno.estado !== 'Abierto') {
        throw { status: 409, mensaje: 'El turno ya se cerró. Actualiza el historial.' };
      }

      await prepararCierre(turno, req.body, t);
      turno.cerrado_por = req.usuario.id;
      turno.motivo_cierre_forzado = motivo.trim();
      await turno.save({ transaction: t });

      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction: t });
    });

    return res.status(200).json(presentarTurno(turnoCompleto));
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

    return res.status(200).json(presentarTurno(turno));
  } catch (err) {
    console.error('Error al obtener turno activo:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Registrar movimiento manual (Ingreso / Egreso) ───────────────────────────
const registrarMovimiento = async (req, res) => {
  try {
    const { tipo, descripcion, monto, metodo, verificado, operacion_id, referencia_pago } = req.body;

    const esDevolucion = tipo === 'DevolucionTransferencia';
    if (!['Ingreso', 'Egreso', 'DevolucionTransferencia'].includes(tipo)) {
      return res.status(400).json({ mensaje: 'Tipo de movimiento inválido' });
    }
    if (esDevolucion && (!METODOS_DIGITALES.includes(metodo) || verificado !== true || !esUuid(operacion_id))) {
      return res.status(400).json({ mensaje: 'Indica Yape o Plin y confirma el depósito recibido.' });
    }
    const referencia = esDevolucion ? normalizarReferencia(referencia_pago) : '';
    if (esDevolucion && !REFERENCIA_PAGO.test(referencia)) {
      return res.status(400).json({ mensaje: 'Ingresa el número de operación del depósito (6 a 30 letras o dígitos).' });
    }
    const montoNum = leerMonto(monto);
    if (Number.isNaN(montoNum)) return res.status(400).json({ mensaje: REGLA_MONTO });
    if (montoNum <= 0) {
      return res.status(400).json({ mensaje: 'El monto debe ser mayor a 0' });
    }
    if (!esDevolucion && montoNum > MONTO_MAXIMO_MOVIMIENTO) {
      return res.status(400).json({ mensaje: `El monto de un movimiento no puede superar S/ ${MONTO_MAXIMO_MOVIMIENTO.toFixed(2)}` });
    }
    if (typeof descripcion !== 'string' || !descripcion.trim() || descripcion.trim().length > 255) {
      return res.status(400).json({ mensaje: 'La descripción es obligatoria' });
    }

    const solicitudHash = esDevolucion ? crypto.createHash('sha256').update(JSON.stringify({
      metodo, monto: montoNum, descripcion: descripcion.trim(), referencia,
    })).digest('hex') : null;
    const validarReintento = (movimiento) => {
      if (movimiento) verificarTurno({ id: movimiento.turno_id }, req.body.turno_id);
      if (movimiento && movimiento.solicitud_hash !== solicitudHash) {
        throw { status: 409, mensaje: MSG_REINTENTO_DISTINTO };
      }
      return movimiento;
    };

    const buscarDevolucion = (transaction) => esDevolucion
      ? MovimientoCaja.findOne({ where: { usuario_id: req.usuario.id, operacion_id }, transaction })
      : null;
    const procesada = validarReintento(await buscarDevolucion());
    if (procesada) return res.status(201).json(presentarMovimiento(procesada));

    const movimiento = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const turno = await Turno.findOne({
        where: { usuario_id: req.usuario.id, estado: 'Abierto' },
        transaction: t, lock: t.LOCK.UPDATE,
      });
      if (!turno) throw { status: 404, mensaje: 'No tienes un turno abierto' };

      verificarTurno(turno, req.body.turno_id);
      const repetida = await buscarDevolucion(t);
      if (repetida) return validarReintento(repetida);

      if (esDevolucion) {
        const usada = await MovimientoCaja.findOne({
          where: { tipo: { [Op.in]: ['Venta', 'Ingreso'] }, metodo: { [Op.in]: METODOS_DIGITALES }, referencia_pago: referencia },
          transaction: t,
        });
        const usadaHistorica = usada || await Venta.findOne({ where: { referencia_pago: referencia }, transaction: t });
        if (usadaHistorica) throw { status: 409, mensaje: 'Ese número de operación ya fue registrado.' };
      }

      if (tipo !== 'Ingreso') {
        const previos = await MovimientoCaja.findAll({ where: { turno_id: turno.id }, transaction: t });
        if (calcularEsperados(previos).monto_esperado_efectivo < montoNum) {
          throw { status: 400, mensaje: 'Efectivo insuficiente en caja para registrar la salida.' };
        }
      }

      const datos = {
        turno_id: turno.id, usuario_id: req.usuario.id,
        descripcion: descripcion.trim(), monto: montoNum,
      };
      if (esDevolucion) {
        await MovimientoCaja.create({
          ...datos, tipo: 'Ingreso', metodo, referencia_pago: referencia,
        }, { transaction: t });
      }
      return MovimientoCaja.create({
        ...datos, tipo, metodo: 'Efectivo', referencia_pago: referencia || null,
        operacion_id: esDevolucion ? operacion_id : null,
        solicitud_hash: esDevolucion ? solicitudHash : null,
      }, { transaction: t });
    });

    return res.status(201).json(presentarMovimiento(movimiento));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ codigo: err.codigo, mensaje: err.mensaje });
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ mensaje: 'Ese identificador o número de operación ya fue registrado.' });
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

    if (fecha_inicio && fecha_hasta && new Date(fecha_inicio) > new Date(fecha_hasta)) {
      return res.status(400).json({ mensaje: 'La fecha de inicio no puede ser posterior a la fecha final' });
    }

    if (fecha_inicio && fecha_hasta) {
      where.fecha_apertura = { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    } else if (fecha_inicio) {
      where.fecha_apertura = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.fecha_apertura = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (usuario_id) where.usuario_id = usuario_id;
    if (estado)     where.estado = estado;

    const turnos = await Turno.findAll({
      where,
      include: [
        { association: 'cajero',    attributes: ['id', 'nombre'] },
        { association: 'aprobador', attributes: ['id', 'nombre'] },
        { association: 'cerrador', attributes: ['id', 'nombre'] },
      ],
      order: [['fecha_apertura', 'DESC']],
    });

    return res.status(200).json(turnos.map(presentarTurno));
  } catch (err) {
    console.error('Error al listar turnos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Obtener turno con movimientos (Admin / Gerente) ──────────────────────────
const obtenerTurno = async (req, res) => {
  try {
    const turno = await Turno.findByPk(req.params.id, { include: INCLUDE_TURNO });
    if (!turno) return res.status(404).json({ mensaje: 'Turno no encontrado' });
    return res.status(200).json(presentarTurno(turno));
  } catch (err) {
    console.error('Error al obtener turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Aprobar cierre de turno ──────────────────────────────────────────────────
const aprobar = async (req, res) => {
  try {
    const turnoCompleto = await sequelize.transaction(async (transaction) => {
      await verificarOperador(req.usuario, transaction);
      const turno = await Turno.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!turno) throw { status: 404, mensaje: 'Turno no encontrado' };
      if (turno.estado !== 'Cerrado') throw { status: 400, mensaje: 'Solo se pueden aprobar turnos cerrados' };
      if (turno.aprobado_por) throw { status: 409, mensaje: 'Este turno ya fue aprobado.' };
      if (turno.usuario_id === req.usuario.id || turno.cerrado_por === req.usuario.id) {
        throw { status: 403, mensaje: 'No puedes aprobar un turno que tú manejaste o cerraste' };
      }
      await turno.update({ aprobado_por: req.usuario.id }, { transaction });
      return Turno.findByPk(turno.id, { include: INCLUDE_TURNO, transaction });
    });
    return res.status(200).json(presentarTurno(turnoCompleto));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error al aprobar turno:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { obtenerMontoMinimoApertura, abrir, cerrar, cerrarForzado, obtenerActivo, registrarMovimiento, historial, obtenerTurno, aprobar };
