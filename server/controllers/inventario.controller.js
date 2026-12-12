const { Op } = require('sequelize');
const {
  sequelize,
  Producto,
  Proveedor,
  EntradaMercaderia,
  BajaInventario,
  SolicitudReposicion,
  Usuario,
  AjusteInventario,
} = require('../models');
const { presentarEntrada, presentarBaja, presentarSolicitud, presentarAjuste } = require('../presenters/inventario.presenter');
const { crearLote, consumirStockFIFO } = require('../services/inventario.service');
const { inicioDiaPeru, finDiaPeruExclusivo, hoyPeru } = require('../utils/fechas');

const AÑOS_MAXIMOS_VENCIMIENTO = 15;
const MAX_CANTIDAD = 2147483647;

const leerEnteroPositivo = (valor) => {
  if (!['number', 'string'].includes(typeof valor) || !/^\d+$/.test(String(valor))) return null;
  const numero = Number(valor);
  return numero > 0 && numero <= MAX_CANTIDAD ? numero : null;
};

const leerCostoUnitario = (valor) => {
  if (valor == null || valor === '') return null;
  if (!['number', 'string'].includes(typeof valor) || !/^\d+(?:[.,]\d)?$/.test(String(valor))) {
    throw { status: 400, mensaje: 'Ingresa un costo unitario positivo con hasta un decimal' };
  }
  const costo = Number(String(valor).replace(',', '.'));
  if (costo <= 0 || costo > 99999999.9) {
    throw { status: 400, mensaje: 'El costo unitario debe estar entre S/ 0,1 y S/ 99 999 999,9' };
  }
  return costo;
};

const leerCodigoLote = (valor) => {
  if (valor == null) return null;
  if (typeof valor !== 'string' || valor.length > 100) {
    throw { status: 400, mensaje: 'El código de lote debe ser texto de hasta 100 caracteres' };
  }
  return valor.trim() || null;
};

const validarFechaVencimiento = (fecha, manejaVencimiento) => {
  if (!manejaVencimiento) return null;
  if (!fecha) return 'La fecha de vencimiento es obligatoria para este producto';
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return 'Fecha de vencimiento inválida';
  }
  const fechaUTC = new Date(fecha + 'T00:00:00Z');
  if (!Number.isFinite(fechaUTC.getTime()) || fechaUTC.toISOString().slice(0, 10) !== fecha) {
    return 'Fecha de vencimiento inválida';
  }

  const hoy = hoyPeru();
  if (fecha <= hoy) return 'La fecha de vencimiento debe ser posterior a hoy';

  const [anioHoy, mesHoy, diaHoy] = hoy.split('-');
  const fechaMaxima = [Number(anioHoy) + AÑOS_MAXIMOS_VENCIMIENTO, mesHoy, diaHoy].join('-');
  if (fecha > fechaMaxima) return 'La fecha de vencimiento no puede ser mayor a 15 años a partir de hoy';
  return null;
};

const obtenerProveedorActivo = async (id, transaction) => {
  if (id == null) return null;
  const proveedor = await Proveedor.findByPk(id, { transaction, lock: transaction.LOCK.SHARE });
  if (!proveedor?.activo) throw { status: 404, mensaje: 'Proveedor no encontrado o inactivo' };
  return proveedor.id;
};

const INCLUDES_ENTRADA = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
  { association: 'proveedor', attributes: ['id', 'nombre'] },
  { association: 'usuario', attributes: ['id', 'nombre'] },
  { association: 'solicitud', attributes: ['id'] },
  { association: 'ajuste', attributes: ['id'] },
];

// ─── Entradas ─────────────────────────────────────────────────────────────────

const registrarEntrada = async (req, res) => {
  try {
    const { producto_id, proveedor_id, fecha_vencimiento, costo_unitario, codigo_lote, clave_recepcion, cantidad: cantidadSolicitada } = req.body ?? {};
    const productoId = leerEnteroPositivo(producto_id);
    const proveedorId = proveedor_id == null || proveedor_id === '' ? null : leerEnteroPositivo(proveedor_id);
    const cantidad = leerEnteroPositivo(cantidadSolicitada);
    if (!productoId || (proveedor_id != null && proveedor_id !== '' && !proveedorId)) {
      throw { status: 400, mensaje: 'El producto o proveedor indicado no es válido' };
    }
    if (!cantidad) throw { status: 400, mensaje: 'La cantidad debe ser un número entero mayor a 0' };
    const costo = leerCostoUnitario(costo_unitario);
    const codigo = leerCodigoLote(codigo_lote);
    if (clave_recepcion != null && (typeof clave_recepcion !== 'string'
      || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clave_recepcion))) {
      throw { status: 400, mensaje: 'La clave de recepción no es válida' };
    }

    const { entrada, creada } = await sequelize.transaction(async (t) => {
      // El chequeo de primera carga y el alta del lote usan el mismo bloqueo.
      const producto = await Producto.findByPk(productoId, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      const fecha = producto?.maneja_vencimiento ? (fecha_vencimiento || null) : null;

      if (clave_recepcion) {
        const anterior = await EntradaMercaderia.findOne({
          where: { usuario_id: req.usuario.id, clave_recepcion },
          include: INCLUDES_ENTRADA,
          transaction: t,
        });
        if (anterior) {
          const costoAnterior = anterior.costo_unitario == null ? null : Number(anterior.costo_unitario);
          if (anterior.producto_id !== productoId || anterior.proveedor_id !== proveedorId
            || anterior.cantidad !== cantidad || anterior.fecha_vencimiento !== fecha
            || costoAnterior !== costo || (codigo && anterior.codigo_lote !== codigo)) {
            throw { status: 409, mensaje: 'Esta recepción ya se registró con otros datos. Revisa el historial de entradas.' };
          }
          return { entrada: presentarEntrada(anterior), creada: false };
        }
      }

      if (!producto?.activo) throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      const errorFecha = validarFechaVencimiento(fecha, producto.maneja_vencimiento);
      if (errorFecha) throw { status: 400, mensaje: errorFecha };

      // Compatibilidad con envíos anteriores que identificaban la entrada solo con su código.
      if (!clave_recepcion && codigo) {
        const anterior = await EntradaMercaderia.findOne({
          where: {
            producto_id: productoId, proveedor_id: proveedorId, usuario_id: req.usuario.id,
            cantidad, fecha_vencimiento: fecha, costo_unitario: costo, codigo_lote: codigo,
            clave_recepcion: null, solicitud_id: null, ajuste_id: null,
          },
          include: INCLUDES_ENTRADA,
          transaction: t,
        });
        if (anterior) return { entrada: presentarEntrada(anterior), creada: false };
      }

      if (req.usuario.rol === 'Almacenero') {
        const entradaPrevia = await EntradaMercaderia.findOne({
          attributes: ['id'],
          where: { producto_id: productoId },
          transaction: t,
        });
        if (entradaPrevia) {
          throw { status: 403, mensaje: 'Este producto ya tiene una entrada. Usa una solicitud de reposición para agregar stock.' };
        }
      }

      await obtenerProveedorActivo(proveedorId, t);
      const lote = await crearLote({
        producto,
        proveedor_id: proveedorId,
        cantidad,
        fecha_vencimiento: fecha,
        usuario_id: req.usuario.id,
        costo_unitario: costo,
        codigo_lote: codigo,
        clave_recepcion,
      }, t);
      const completa = await EntradaMercaderia.findByPk(lote.id, { include: INCLUDES_ENTRADA, transaction: t });
      return { entrada: presentarEntrada(completa), creada: true };
    });

    return res.status(creada ? 201 : 200).json(entrada);
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    if (err.parent?.constraint === 'entradas_usuario_clave_recepcion') {
      return res.status(409).json({ mensaje: 'Esta recepción ya se registró con otros datos. Revisa el historial de entradas.' });
    }
    console.error('Error en registrarEntrada:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listarEntradas = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, producto_id } = req.query;
    const where = {};

    if (fecha_inicio && fecha_hasta) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    } else if (fecha_inicio) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.createdAt = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (producto_id) {
      where.producto_id = producto_id;
    }

    const entradas = await EntradaMercaderia.findAll({
      where,
      include: INCLUDES_ENTRADA,
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json(entradas.map(presentarEntrada));
  } catch (err) {
    console.error('Error en listarEntradas:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Bajas ────────────────────────────────────────────────────────────────────

const MOTIVOS_BAJA = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];

// Incluye los ConsumoLote de cada baja (con su lote de origen) para poder
// mostrar de qué lote(s) exacto salió cada baja — así queda vinculado con lo
// que se ve en Productos → Ver lotes.
const INCLUDE_BAJA = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
  { association: 'usuario', attributes: ['id', 'nombre'] },
  {
    association: 'consumos',
    include: [{ association: 'lote', attributes: ['id', 'codigo_lote', 'fecha_vencimiento'] }],
  },
];

const registrarBaja = async (req, res) => {
  try {
    const { producto_id, cantidad, motivo, motivo_detalle, entrada_id } = req.body;

    if (!Number.isInteger(Number(cantidad)) || Number(cantidad) < 1) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    if (!motivo || !MOTIVOS_BAJA.includes(motivo)) {
      return res.status(400).json({ mensaje: 'El motivo de baja no es válido' });
    }

    // Un producto dañado es un lote físico puntual, no "todo lo vencido" ni
    // un promedio general: forzar a elegir el lote exacto evita que el
    // sistema descuente por FEFO de un lote sano en vez del realmente dañado.
    if (motivo === 'Dañado' && !entrada_id) {
      return res.status(400).json({ mensaje: 'Para dar de baja un producto dañado debes indicar el lote específico afectado' });
    }

    const baja = await sequelize.transaction(async (t) => {
      const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      if (producto.stock < cantidad) {
        throw { status: 400, mensaje: 'Stock insuficiente para realizar la baja' };
      }

      // Lote específico opcional: si se indica, la baja se descuenta SOLO de
      // ese lote (ej. un lote puntual dañado), en vez de dejar que el
      // sistema elija automáticamente por FEFO.
      let entradaIdValidado = null;
      if (entrada_id) {
        const lote = await EntradaMercaderia.findByPk(entrada_id, { transaction: t });
        if (!lote || lote.producto_id !== Number(producto_id)) {
          throw { status: 404, mensaje: 'El lote seleccionado no existe o no pertenece a este producto' };
        }
        // "Vencido" es el único motivo que puede tocar stock vencido: un
        // lote ya vencido no puede darse de baja con otro motivo (Dañado,
        // Robo, etc.) porque su causa real y verificable ya es el
        // vencimiento, y mezclar motivos ensuciaría cualquier reporte que
        // dependa de esta clasificación.
        const loteVencido = !!(lote.fecha_vencimiento && lote.fecha_vencimiento <= hoyPeru());
        if (motivo === 'Vencido' && !loteVencido) {
          throw { status: 400, mensaje: 'El lote seleccionado no está vencido. Elige otro motivo o selecciona un lote vencido.' };
        }
        if (motivo !== 'Vencido' && loteVencido) {
          throw { status: 400, mensaje: 'El lote seleccionado ya está vencido. Usa el motivo "Vencido" para darlo de baja.' };
        }
        entradaIdValidado = lote.id;
      }

      const bajaCreada = await BajaInventario.create({
        producto_id,
        cantidad,
        motivo,
        motivo_detalle: motivo_detalle || null,
        usuario_id: req.usuario.id,
      }, { transaction: t });

      await consumirStockFIFO({
        producto_id,
        cantidad,
        tipo: 'Baja',
        referencia: { baja_id: bajaCreada.id },
        entrada_id: entradaIdValidado,
        // Sin lote elegido a mano: "Vencido" solo puede tomar de lotes
        // realmente vencidos; cualquier otro motivo solo puede tomar de
        // stock vigente (nunca de lo ya vencido, que se da de baja aparte
        // con motivo "Vencido"). Si la cantidad pedida no alcanza dentro de
        // ese subconjunto, consumirStockFIFO corta con un mensaje claro y la
        // transacción entera se revierte, sin dejar stock a medio consumir.
        soloVencido: motivo === 'Vencido' && !entradaIdValidado,
        soloVigente: motivo !== 'Vencido' && !entradaIdValidado,
      }, t);

      return bajaCreada;
    });

    const bajaCompleta = await BajaInventario.findByPk(baja.id, {
      include: INCLUDE_BAJA,
    });

    return res.status(201).json(presentarBaja(bajaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en registrarBaja:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listarBajas = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, producto_id } = req.query;
    const where = {};

    if (fecha_inicio && fecha_hasta) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    } else if (fecha_inicio) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.createdAt = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (producto_id) {
      where.producto_id = producto_id;
    }

    const bajas = await BajaInventario.findAll({
      where,
      include: INCLUDE_BAJA,
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json(bajas.map(presentarBaja));
  } catch (err) {
    console.error('Error en listarBajas:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Ajustes (conteo físico) ────────────────────────────────────────────────────

const registrarAjuste = async (req, res) => {
  try {
    const { producto_id, cantidad_contada, observaciones } = req.body;

    if (!Number.isInteger(Number(cantidad_contada)) || Number(cantidad_contada) < 0) {
      return res.status(400).json({ mensaje: 'La cantidad contada debe ser un número entero mayor o igual a 0' });
    }

    const ajuste = await sequelize.transaction(async (t) => {
      const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      const cantidadSistema = producto.stock;
      const cantidadContada = Number(cantidad_contada);
      const diferencia = cantidadContada - cantidadSistema;

      if (diferencia === 0) {
        throw { status: 400, mensaje: 'El conteo coincide con el stock del sistema; no se requiere ajuste' };
      }

      // Un ajuste positivo crea un lote nuevo (ver crearLote más abajo), así
      // que si el producto maneja vencimiento necesita la misma fecha que
      // cualquier otro lote — de lo contrario quedaba un lote "fantasma" que
      // el sistema FEFO nunca trata como vencido.
      let fechaVencimientoAjuste = null;
      if (diferencia > 0) {
        const errorFecha = validarFechaVencimiento(req.body.fecha_vencimiento, producto.maneja_vencimiento);
        if (errorFecha) throw { status: 400, mensaje: errorFecha };
        fechaVencimientoAjuste = producto.maneja_vencimiento ? req.body.fecha_vencimiento : null;
      }

      const ajusteCreado = await AjusteInventario.create({
        producto_id,
        cantidad_sistema: cantidadSistema,
        cantidad_contada: cantidadContada,
        diferencia,
        observaciones: observaciones || null,
        usuario_id: req.usuario.id,
      }, { transaction: t });

      if (diferencia > 0) {
        await crearLote({
          producto,
          proveedor_id: null,
          cantidad: diferencia,
          fecha_vencimiento: fechaVencimientoAjuste,
          usuario_id: req.usuario.id,
          ajuste_id: ajusteCreado.id,
        }, t);
      } else {
        await consumirStockFIFO({
          producto_id,
          cantidad: Math.abs(diferencia),
          tipo: 'Ajuste',
          referencia: { ajuste_id: ajusteCreado.id },
        }, t);
      }

      return ajusteCreado;
    });

    const ajusteCompleto = await AjusteInventario.findByPk(ajuste.id, {
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
        { association: 'usuario', attributes: ['id', 'nombre'] },
      ],
    });

    return res.status(201).json(presentarAjuste(ajusteCompleto));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en registrarAjuste:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listarAjustes = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, producto_id } = req.query;
    const where = {};

    if (fecha_inicio && fecha_hasta) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    } else if (fecha_inicio) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.createdAt = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (producto_id) {
      where.producto_id = producto_id;
    }

    const ajustes = await AjusteInventario.findAll({
      where,
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
        { association: 'usuario', attributes: ['id', 'nombre'] },
      ],
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json(ajustes.map(presentarAjuste));
  } catch (err) {
    console.error('Error en listarAjustes:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Solicitudes ──────────────────────────────────────────────────────────────

const INCLUDE_SOLICITUD = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca', 'maneja_vencimiento'] },
  { association: 'proveedor', attributes: ['id', 'nombre'] },
  { association: 'solicitante', attributes: ['id', 'nombre'] },
  { association: 'aprobador', attributes: ['id', 'nombre'] },
];

const crearSolicitud = async (req, res) => {
  try {
    const { producto_id, cantidad, proveedor_id } = req.body;

    if (!Number.isInteger(Number(cantidad)) || Number(cantidad) <= 0) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    const producto = await Producto.findByPk(producto_id);
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }

    const solicitud = await SolicitudReposicion.create({
      producto_id,
      cantidad,
      proveedor_id: proveedor_id || null,
      estado: 'Pendiente',
      usuario_solicitante_id: req.usuario.id,
    });

    const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
      include: INCLUDE_SOLICITUD,
    });

    return res.status(201).json(presentarSolicitud(solicitudCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en crearSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listarSolicitudes = async (req, res) => {
  try {
    const { estado } = req.query;
    const where = {};

    if (estado) {
      where.estado = estado;
    }

    const solicitudes = await SolicitudReposicion.findAll({
      where,
      include: INCLUDE_SOLICITUD,
      order: [['createdAt', 'DESC']],
    });

    return res.status(200).json(solicitudes.map(presentarSolicitud));
  } catch (err) {
    console.error('Error en listarSolicitudes:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const aprobarSolicitud = async (req, res) => {
  try {
    const { fecha_estimada, proveedor_id } = req.body;

    const solicitud = await SolicitudReposicion.findByPk(req.params.id);
    if (!solicitud) {
      return res.status(404).json({ mensaje: 'Solicitud no encontrada' });
    }

    if (solicitud.estado !== 'Pendiente') {
      return res.status(400).json({ mensaje: 'Solo se pueden aprobar solicitudes pendientes' });
    }

    if (fecha_estimada && fecha_estimada < hoyPeru()) {
      return res.status(400).json({ mensaje: 'La fecha estimada no puede ser anterior a hoy' });
    }

    const cambios = { estado: 'Aprobada', usuario_aprobador_id: req.usuario.id };
    if (fecha_estimada) cambios.fecha_estimada = fecha_estimada;
    if (proveedor_id) cambios.proveedor_id = proveedor_id;
    const [actualizadas] = await SolicitudReposicion.update(cambios, {
      where: { id: solicitud.id, estado: 'Pendiente' },
    });
    if (!actualizadas) return res.status(409).json({ mensaje: 'La solicitud ya fue procesada' });

    const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
        { association: 'proveedor', attributes: ['id', 'nombre'] },
        { association: 'solicitante', attributes: ['id', 'nombre'] },
        { association: 'aprobador', attributes: ['id', 'nombre'] },
      ],
    });

    return res.status(200).json(presentarSolicitud(solicitudCompleta));
  } catch (err) {
    console.error('Error en aprobarSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const rechazarSolicitud = async (req, res) => {
  try {
    const { motivo_rechazo } = req.body;

    const solicitud = await SolicitudReposicion.findByPk(req.params.id);
    if (!solicitud) {
      return res.status(404).json({ mensaje: 'Solicitud no encontrada' });
    }

    if (solicitud.estado !== 'Pendiente') {
      return res.status(400).json({ mensaje: 'Solo se pueden rechazar solicitudes pendientes' });
    }

    const [actualizadas] = await SolicitudReposicion.update({
      estado: 'Rechazada',
      motivo_rechazo,
      usuario_aprobador_id: req.usuario.id,
    }, { where: { id: solicitud.id, estado: 'Pendiente' } });
    if (!actualizadas) return res.status(409).json({ mensaje: 'La solicitud ya fue procesada' });

    const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
        { association: 'proveedor', attributes: ['id', 'nombre'] },
        { association: 'solicitante', attributes: ['id', 'nombre'] },
        { association: 'aprobador', attributes: ['id', 'nombre'] },
      ],
    });

    return res.status(200).json(presentarSolicitud(solicitudCompleta));
  } catch (err) {
    console.error('Error en rechazarSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const completarSolicitud = async (req, res) => {
  try {
    const solicitudId = leerEnteroPositivo(req.params.id);
    if (!solicitudId) throw { status: 400, mensaje: 'La solicitud indicada no es válida' };
    const { cantidad_recibida, fecha_vencimiento, costo_unitario, codigo_lote } = req.body ?? {};
    const costo = leerCostoUnitario(costo_unitario);
    const codigo = leerCodigoLote(codigo_lote);

    const respuesta = await sequelize.transaction(async (t) => {
      const solicitud = await SolicitudReposicion.findByPk(solicitudId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!solicitud) throw { status: 404, mensaje: 'Solicitud no encontrada' };
      if (solicitud.estado === 'Completada') {
        throw { status: 409, mensaje: 'Esta solicitud ya se recibió. Revisa el historial de entradas.' };
      }
      if (solicitud.estado !== 'Aprobada') {
        throw { status: 400, mensaje: 'Solo se pueden completar solicitudes aprobadas' };
      }

      const cantidad = leerEnteroPositivo(cantidad_recibida ?? solicitud.cantidad);
      if (!cantidad || cantidad > solicitud.cantidad) {
        throw { status: 400, mensaje: 'La cantidad recibida debe ser un entero entre 1 y la cantidad aprobada' };
      }

      const producto = await Producto.findByPk(solicitud.producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto?.activo) throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      const errorFecha = validarFechaVencimiento(fecha_vencimiento, producto.maneja_vencimiento);
      if (errorFecha) throw { status: 400, mensaje: errorFecha };
      await obtenerProveedorActivo(solicitud.proveedor_id, t);

      await crearLote({
        producto,
        proveedor_id: solicitud.proveedor_id,
        cantidad,
        fecha_vencimiento: producto.maneja_vencimiento ? fecha_vencimiento : null,
        usuario_id: req.usuario.id,
        solicitud_id: solicitud.id,
        codigo_lote: codigo,
        costo_unitario: costo,
      }, t);
      await solicitud.update({ estado: 'Completada' }, { transaction: t });

      const consulta = { include: INCLUDE_SOLICITUD, transaction: t };
      const resultado = presentarSolicitud(await SolicitudReposicion.findByPk(solicitud.id, consulta));
      const cantidadRestante = solicitud.cantidad - cantidad;
      if (cantidadRestante > 0) {
        const seguimiento = await SolicitudReposicion.create({
          producto_id: producto.id,
          cantidad: cantidadRestante,
          proveedor_id: solicitud.proveedor_id,
          estado: 'Pendiente',
          usuario_solicitante_id: req.usuario.id,
          solicitud_origen_id: solicitud.id,
        }, { transaction: t });
        resultado.solicitud_seguimiento = presentarSolicitud(await SolicitudReposicion.findByPk(seguimiento.id, consulta));
      }
      return resultado;
    });

    return res.status(200).json(respuesta);
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en completarSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  registrarEntrada,
  listarEntradas,
  registrarBaja,
  listarBajas,
  registrarAjuste,
  listarAjustes,
  crearSolicitud,
  listarSolicitudes,
  aprobarSolicitud,
  rechazarSolicitud,
  completarSolicitud,
};
