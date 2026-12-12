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

// Si el producto maneja vencimiento, la fecha es obligatoria: un lote sin
// fecha de vencimiento se trata como vigente para siempre (nunca se bloquea
// su venta aunque pase el tiempo), así que dejarla vacía anularía en la
// práctica el control de "no vender vencido". Si el producto NO maneja
// vencimiento (Encendedor, cepillos, productos no perecederos, etc.) el campo no aplica y no se valida.
// No se exige un mínimo de días desde hoy: hay productos de vida corta
// legítimos (pan del día, lácteos) que vencen mañana mismo — ese caso se
// advierte en el frontend, no se bloquea aquí. Sí se pone un tope superior
// para atrapar errores de tipeo obvios (ej. poner "2099" sin querer).
//
// Comparación fecha-contra-fecha (strings 'YYYY-MM-DD', vía hoyPeru()), no
// fecha-contra-instante: comparar contra `new Date()` sin más se rompe si el
// proceso corre en una zona horaria distinta a Perú (ej. UTC en el server).
// Por la noche en Perú, UTC ya rodó al día siguiente, así que "hoy" quedaba
// adelantado un día y el sistema rechazaba como "anterior a hoy" una fecha
// que en Perú sí era hoy mismo.
const validarFechaVencimiento = (fechaStr, manejaVencimiento = true) => {
  if (!manejaVencimiento) return null;
  if (!fechaStr) return 'La fecha de vencimiento es obligatoria para este producto';
  if (isNaN(new Date(`${fechaStr}T00:00:00`).getTime())) return 'Fecha de vencimiento inválida';

  const hoy = hoyPeru();
  if (fechaStr < hoy) return 'La fecha de vencimiento no puede ser anterior a hoy';

  const [anioHoy, mesHoy, diaHoy] = hoy.split('-');
  const fechaMaxima = `${Number(anioHoy) + AÑOS_MAXIMOS_VENCIMIENTO}-${mesHoy}-${diaHoy}`;
  if (fechaStr > fechaMaxima) return `La fecha de vencimiento no puede ser mayor a ${AÑOS_MAXIMOS_VENCIMIENTO} años a partir de hoy`;

  return null;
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
    const { producto_id, proveedor_id, cantidad, fecha_vencimiento, costo_unitario, codigo_lote } = req.body;

    if (!Number.isInteger(Number(cantidad)) || Number(cantidad) < 1) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    if (costo_unitario != null && (isNaN(Number(costo_unitario)) || Number(costo_unitario) <= 0)) {
      return res.status(400).json({ mensaje: 'El costo unitario debe ser mayor a 0' });
    }

    if (codigo_lote != null && String(codigo_lote).length > 100) {
      return res.status(400).json({ mensaje: 'El código de lote no puede superar los 100 caracteres' });
    }

    const entrada = await sequelize.transaction(async (t) => {
      const producto = await Producto.findByPk(producto_id, { transaction: t });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      const errorFecha = validarFechaVencimiento(fecha_vencimiento, producto.maneja_vencimiento);
      if (errorFecha) throw { status: 400, mensaje: errorFecha };

      // El Almacenero solo puede registrar la primera carga de stock de un
      // producto (nunca tuvo ninguna entrada) directo desde acá. A partir de
      // la segunda entrada en adelante es una reposición, y esa debe pasar
      // por una solicitud aprobada (Solicitudes → completar), no por este
      // formulario libre — si no, cualquiera podía "reponer" cualquier
      // cantidad sin que nadie la haya pedido. El Administrador no tiene
      // esta restricción.
      if (req.usuario.rol === 'Almacenero') {
        const tieneEntradasPrevias = await EntradaMercaderia.count({ where: { producto_id }, transaction: t });
        if (tieneEntradasPrevias > 0) {
          throw { status: 403, mensaje: 'Este producto ya tiene stock registrado. Para reponerlo, crea una solicitud de reposición desde el módulo de Solicitudes.' };
        }
      }

      // Proveedor opcional: hay compras informales (mercado mayorista, sin
      // proveedor formal) que no deberían bloquear registrar la entrada. Si
      // se manda uno, sí se valida que exista y esté activo.
      let proveedorIdValidado = null;
      if (proveedor_id) {
        const proveedor = await Proveedor.findByPk(proveedor_id, { transaction: t });
        if (!proveedor || !proveedor.activo) {
          throw { status: 404, mensaje: 'Proveedor no encontrado o inactivo' };
        }
        proveedorIdValidado = proveedor.id;
      }

      return crearLote({
        producto_id,
        proveedor_id: proveedorIdValidado,
        cantidad: Number(cantidad),
        fecha_vencimiento: producto.maneja_vencimiento ? (fecha_vencimiento || null) : null,
        usuario_id: req.usuario.id,
        costo_unitario: costo_unitario != null ? Number(costo_unitario) : null,
        codigo_lote,
      }, t);
    });

    const entradaCompleta = await EntradaMercaderia.findByPk(entrada.id, {
      include: INCLUDES_ENTRADA,
    });

    return res.status(201).json(presentarEntrada(entradaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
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
      const producto = await Producto.findByPk(producto_id, { transaction: t });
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
      const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.UPDATE });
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
          producto_id,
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

    const [actualizadas] = await SolicitudReposicion.update({
      estado: 'Aprobada',
      usuario_aprobador_id: req.usuario.id,
      ...(fecha_estimada ? { fecha_estimada } : {}),
      ...(proveedor_id ? { proveedor_id } : {}),
    }, { where: { id: solicitud.id, estado: 'Pendiente' } });
    if (!actualizadas) {
      return res.status(409).json({ mensaje: 'La solicitud ya fue procesada' });
    }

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
    if (!actualizadas) {
      return res.status(409).json({ mensaje: 'La solicitud ya fue procesada' });
    }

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
    const solicitud = await SolicitudReposicion.findByPk(req.params.id, {
      include: [{ association: 'producto', attributes: ['id', 'nombre', 'marca', 'stock', 'maneja_vencimiento'] }],
    });
    if (!solicitud) {
      return res.status(404).json({ mensaje: 'Solicitud no encontrada' });
    }

    if (solicitud.estado !== 'Aprobada') {
      return res.status(400).json({ mensaje: 'Solo se pueden completar solicitudes aprobadas' });
    }

    const cantidadRecibida = Number(req.body.cantidad_recibida ?? solicitud.cantidad);
    if (!Number.isSafeInteger(cantidadRecibida) || cantidadRecibida <= 0) {
      return res.status(400).json({ mensaje: 'La cantidad recibida debe ser un entero mayor a 0' });
    }
    const fechaVencimiento = req.body.fecha_vencimiento || null;

    const errorFecha = validarFechaVencimiento(fechaVencimiento, solicitud.producto.maneja_vencimiento);
    if (errorFecha) return res.status(400).json({ mensaje: errorFecha });

    const costoUnitario = req.body.costo_unitario;
    if (costoUnitario != null && (isNaN(Number(costoUnitario)) || Number(costoUnitario) <= 0)) {
      return res.status(400).json({ mensaje: 'El costo unitario debe ser mayor a 0' });
    }

    // Si llega menos de lo pedido, el restante no debe perderse silenciosamente:
    // se genera una nueva solicitud "Pendiente" por la diferencia, vinculada a
    // esta como origen — la original queda como registro fiel de lo que
    // realmente llegó, y el faltante sigue visible para gestionarlo aparte.
    const cantidadRestante = solicitud.cantidad - cantidadRecibida;

    const seguimientoId = await sequelize.transaction(async (t) => {
      const [actualizadas] = await SolicitudReposicion.update({ estado: 'Completada' }, {
        where: { id: solicitud.id, estado: 'Aprobada' },
        transaction: t,
      });
      if (!actualizadas) {
        throw { status: 409, mensaje: 'La solicitud ya fue procesada' };
      }

      await crearLote({
        producto_id: solicitud.producto_id,
        proveedor_id: solicitud.proveedor_id,
        cantidad: cantidadRecibida,
        fecha_vencimiento: solicitud.producto.maneja_vencimiento ? fechaVencimiento : null,
        usuario_id: req.usuario.id,
        solicitud_id: solicitud.id,
        codigo_lote: req.body.codigo_lote,
        costo_unitario: costoUnitario != null ? Number(costoUnitario) : null,
      }, t);

      if (cantidadRestante > 0) {
        const seguimiento = await SolicitudReposicion.create({
          producto_id: solicitud.producto_id,
          cantidad: cantidadRestante,
          proveedor_id: solicitud.proveedor_id,
          estado: 'Pendiente',
          usuario_solicitante_id: req.usuario.id,
          solicitud_origen_id: solicitud.id,
        }, { transaction: t });
        return seguimiento.id;
      }
      return null;
    });

    const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
      include: INCLUDE_SOLICITUD,
    });

    const respuesta = presentarSolicitud(solicitudCompleta);
    if (seguimientoId) {
      const seguimientoCompleto = await SolicitudReposicion.findByPk(seguimientoId, {
        include: INCLUDE_SOLICITUD,
      });
      respuesta.solicitud_seguimiento = presentarSolicitud(seguimientoCompleto);
    }

    return res.status(200).json(respuesta);
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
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
