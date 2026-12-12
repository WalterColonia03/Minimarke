const verificarOperador = require('../services/operadorCaja');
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
const { grupoLote, crearLotes, crearLote, consumirStockFIFO, buscarSolicitudAbierta } = require('../services/inventario.service');
const { inicioDiaPeru, finDiaPeruExclusivo, hoyPeru } = require('../utils/fechas');
const { leerMonto, REGLA_MONTO } = require('../utils/numeros');

const AÑOS_MAXIMOS_VENCIMIENTO = 15;
const MAX_CANTIDAD = 2147483647;

const leerEnteroNoNegativo = (valor) => {
  if (!['number', 'string'].includes(typeof valor) || !/^\d+$/.test(String(valor))) return null;
  const numero = Number(valor);
  return numero <= MAX_CANTIDAD ? numero : null;
};

const leerEnteroPositivo = (valor) => leerEnteroNoNegativo(valor) || null;

const esFechaISO = (fecha) => {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const utc = new Date(fecha + 'T00:00:00Z');
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === fecha;
};

const leerMotivo = (texto, etiqueta) => {
  const motivo = typeof texto === 'string' ? texto.trim() : '';
  if (!motivo || motivo.length > 255) throw { status: 400, mensaje: `${etiqueta} es obligatorio y debe tener hasta 255 caracteres` };
  return motivo;
};

const leerCostoUnitario = (valor) => {
  if (valor == null || valor === '') return null;
  const costo = leerMonto(valor);
  if (!Number.isFinite(costo)) {
    throw { status: 400, mensaje: `Ingresa un costo unitario válido. ${REGLA_MONTO}` };
  }
  if (costo <= 0) {
    throw { status: 400, mensaje: 'El costo unitario debe estar entre S/ 0,1 y S/ 99 999 999,9' };
  }
  return costo;
};

const leerCodigoLote = (valor) => {
  if (valor == null || valor === '') return null;
  if (typeof valor !== 'string' || valor.length > 100 || !valor.trim() || /[\p{Cc}\p{Cf}]/u.test(valor)) {
    throw { status: 400, mensaje: 'El código de lote debe ser texto de hasta 100 caracteres' };
  }
  return valor.trim() || null;
};

const validarFechaVencimiento = (fecha, manejaVencimiento) => {
  if (!manejaVencimiento) return null;
  if (!fecha) return 'La fecha de vencimiento es obligatoria para este producto';
  if (!esFechaISO(fecha)) return 'Fecha de vencimiento inválida';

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
      await verificarOperador(req.usuario, t);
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
            // Si el operador no proporcionó código, el servidor generó el del lote original.
            || costoAnterior !== costo || anterior.codigo_lote !== codigo) {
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

      const entradaPrevia = await EntradaMercaderia.findOne({
        attributes: ['id'], where: { producto_id: productoId }, transaction: t,
      });
      if (entradaPrevia || producto.stock > 0 || await buscarSolicitudAbierta(productoId, t)) {
        throw { status: 409, mensaje: 'Para reponer este producto, recibe una solicitud aprobada. La entrada directa solo admite la primera carga sin pedidos abiertos.' };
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
    const { fecha_inicio, fecha_hasta, producto_id, solicitud_id } = req.query;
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

    if (solicitud_id !== undefined) {
      const id = leerEnteroPositivo(solicitud_id);
      if (!id) return res.status(400).json({ mensaje: 'Solicitud inválida' });
      where.solicitud_id = id;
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
    const { producto_id, cantidad, motivo, motivo_detalle, entrada_id, stock_esperado, version_esperada } = req.body;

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
      await verificarOperador(req.usuario, t);
      const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      if ((stock_esperado != null && producto.stock !== leerEnteroNoNegativo(stock_esperado)) ||
          (version_esperada != null && producto.updatedAt.getTime() !== version_esperada)) {
        throw { status: 409, mensaje: 'El inventario cambió. Revisa las bajas y el saldo del lote antes de volver a registrar.' };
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
    const { producto_id, cantidad_contada, stock_esperado, version_esperada, observaciones } = req.body;
    const productoId = leerEnteroPositivo(producto_id);
    const cantidadContada = leerEnteroNoNegativo(cantidad_contada);
    const stockEsperado = leerEnteroNoNegativo(stock_esperado);
    if (!productoId || cantidadContada === null || stockEsperado === null) {
      return res.status(400).json({ mensaje: 'Indica un producto, el stock al iniciar y un conteo entero mayor o igual a cero' });
    }
    const motivo = leerMotivo(observaciones, 'El motivo del ajuste');

    const ajuste = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const producto = await Producto.findByPk(productoId, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto?.activo) throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      if (stockEsperado !== producto.stock || (version_esperada != null && version_esperada !== producto.updatedAt.getTime())) {
        throw { status: 409, mensaje: 'El inventario cambió mientras contabas. Actualiza el saldo y vuelve a confirmar el conteo.' };
      }

      const cantidadSistema = producto.stock;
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
        if (await buscarSolicitudAbierta(producto.id, t)) {
          throw { status: 409, mensaje: 'Resuelve las solicitudes abiertas antes de registrar un sobrante. Las reposiciones se reciben desde Solicitudes.' };
        }
        const entradaPrevia = await EntradaMercaderia.findOne({
          attributes: ['id'], where: { producto_id: producto.id }, transaction: t,
        });
        if (!entradaPrevia) {
          throw { status: 409, mensaje: 'Registra el primer lote en Entradas o recibe la solicitud aprobada.' };
        }
        const errorFecha = validarFechaVencimiento(req.body.fecha_vencimiento, producto.maneja_vencimiento);
        if (errorFecha) throw { status: 400, mensaje: errorFecha };
        fechaVencimientoAjuste = producto.maneja_vencimiento ? req.body.fecha_vencimiento : null;
      }

      const ajusteCreado = await AjusteInventario.create({
        producto_id: producto.id,
        cantidad_sistema: cantidadSistema,
        cantidad_contada: cantidadContada,
        diferencia,
        observaciones: motivo,
        usuario_id: req.usuario.id,
      }, { transaction: t });

      if (diferencia > 0) {
        await crearLote({
          producto,
          proveedor_id: null,
          cantidad: diferencia,
          fecha_vencimiento: fechaVencimientoAjuste,
          codigo_lote: leerCodigoLote(req.body.codigo_lote),
          usuario_id: req.usuario.id,
          ajuste_id: ajusteCreado.id,
        }, t);
      } else {
        await consumirStockFIFO({
          producto_id: producto.id,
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
  { association: 'producto', attributes: ['id', 'nombre', 'marca', 'activo', 'maneja_vencimiento', 'codigo_barras'] },
  { association: 'proveedor', attributes: ['id', 'nombre', 'activo'] },
  { association: 'solicitante', attributes: ['id', 'nombre'] },
  { association: 'aprobador', attributes: ['id', 'nombre'] },
  { association: 'cancelador', attributes: ['id', 'nombre'] },
  { association: 'entradas', attributes: ['id', 'cantidad', 'codigo_lote'], separate: true },
];

const cargarSolicitud = (id, transaction) => SolicitudReposicion.findByPk(id, { include: INCLUDE_SOLICITUD, transaction });

const leerProveedor = (valor) => {
  if (valor == null || valor === '') return null;
  const id = leerEnteroPositivo(valor);
  if (!id) throw { status: 400, mensaje: 'Proveedor inválido' };
  return id;
};

const responderErrorSolicitud = (operacion, err, res) => {
  if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
  console.error(operacion, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

const crearSolicitud = async (req, res) => {
  try {
    const productoId = leerEnteroPositivo(req.body.producto_id);
    const cantidad = leerEnteroPositivo(req.body.cantidad);
    const proveedorId = leerProveedor(req.body.proveedor_id);
    if (!productoId || !cantidad) throw { status: 400, mensaje: 'Indica un producto y una cantidad entera mayor a 0' };

    const solicitud = await sequelize.transaction(async (transaction) => {
      await verificarOperador(req.usuario, transaction);
      const producto = await Producto.findByPk(productoId, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
      if (!producto?.activo) throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      await obtenerProveedorActivo(proveedorId, transaction);
      // Serializar por producto también cuando dos empleados abren el mismo pedido.
      // La confirmación solo vale para la última coincidencia que vio el operador.
      const anterior = await SolicitudReposicion.findOne({
        attributes: ['id', 'estado'],
        where: {
          producto_id: productoId, cantidad, proveedor_id: proveedorId,
          estado: ['Pendiente', 'Aprobada'],
        },
        order: [['id', 'DESC']], transaction,
      });
      if (anterior && req.body.confirmado_sobre_id !== anterior.id) {
        throw {
          status: 409, solicitud_abierta_id: anterior.id,
          mensaje: `Ya existe la solicitud #${anterior.id} (${anterior.estado}) con el mismo producto, cantidad y proveedor. Revisa si necesitas otras ${cantidad} unidades.`,
        };
      }
      if (!anterior && req.body.confirmado_sobre_id != null) {
        throw { status: 409, mensaje: 'El pedido anterior cambió. Actualiza la lista y revisa el stock antes de continuar.' };
      }
      return SolicitudReposicion.create({
        producto_id: productoId, cantidad, proveedor_id: proveedorId,
        estado: 'Pendiente', usuario_solicitante_id: req.usuario.id,
      }, { transaction });
    });

    return res.status(201).json(presentarSolicitud(await cargarSolicitud(solicitud.id)));
  } catch (err) {
    if (err.solicitud_abierta_id) {
      return res.status(409).json({ mensaje: err.mensaje, solicitud_abierta_id: err.solicitud_abierta_id });
    }
    return responderErrorSolicitud('Error al crear solicitud:', err, res);
  }
};

const listarSolicitudes = async (req, res) => {
  try {
    const { estado } = req.query;
    const solicitudes = await SolicitudReposicion.findAll({
      where: estado ? { estado } : {},
      include: INCLUDE_SOLICITUD,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
    });
    return res.status(200).json(solicitudes.map(presentarSolicitud));
  } catch (err) {
    return responderErrorSolicitud('Error al listar solicitudes:', err, res);
  }
};

const decidirSolicitud = (estados, resolver) => async (req, res) => {
  try {
    const id = leerEnteroPositivo(req.params.id);
    if (!id) throw { status: 400, mensaje: 'Solicitud inválida' };
    await sequelize.transaction(async (transaction) => {
      await verificarOperador(req.usuario, transaction);
      const solicitud = await SolicitudReposicion.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!solicitud) throw { status: 404, mensaje: 'Solicitud no encontrada' };
      if (!estados.includes(solicitud.estado)) throw { status: 409, mensaje: 'La solicitud cambió de estado. Actualiza la lista.' };
      const cambios = await resolver(solicitud, req, transaction);
      await solicitud.update(cambios, { transaction });
    });
    return res.status(200).json(presentarSolicitud(await cargarSolicitud(id)));
  } catch (err) {
    return responderErrorSolicitud('Error al decidir solicitud:', err, res);
  }
};

const aprobarSolicitud = decidirSolicitud(['Pendiente'], async (solicitud, req, transaction) => {
  const producto = await Producto.findByPk(solicitud.producto_id, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
  if (!producto?.activo) throw { status: 409, mensaje: 'Reactiva el producto antes de aprobar la solicitud' };
  if (solicitud.usuario_solicitante_id === req.usuario.id) {
    throw { status: 403, mensaje: 'Otra persona autorizada debe aprobar esta solicitud' };
  }
  const fecha = req.body.fecha_estimada;
  if (!esFechaISO(fecha) || fecha < hoyPeru()) {
    throw { status: 400, mensaje: 'Indica una fecha estimada válida a partir de hoy' };
  }
  const proveedor = req.body.proveedor_id === undefined ? solicitud.proveedor_id : leerProveedor(req.body.proveedor_id);
  await obtenerProveedorActivo(proveedor, transaction);
  return { estado: 'Aprobada', usuario_aprobador_id: req.usuario.id, fecha_estimada: fecha, proveedor_id: proveedor };
});

const rechazarSolicitud = decidirSolicitud(['Pendiente'], (solicitud, req) => ({
  estado: 'Rechazada',
  motivo_rechazo: leerMotivo(req.body.motivo_rechazo, 'El motivo del rechazo'),
  usuario_aprobador_id: req.usuario.id,
}));

const cancelarSolicitud = decidirSolicitud(['Pendiente', 'Aprobada'], (solicitud, req) => ({
  estado: 'Cancelada',
  motivo_cancelacion: leerMotivo(req.body.motivo_cancelacion, 'El motivo de la cancelación'),
  usuario_cancelador_id: req.usuario.id,
  fecha_cancelacion: new Date(),
}));

const completarSolicitud = async (req, res) => {
  try {
    const solicitudId = leerEnteroPositivo(req.params.id);
    if (!solicitudId) throw { status: 400, mensaje: 'La solicitud indicada no es válida' };
    const cuerpo = req.body;
    if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) {
      throw { status: 400, mensaje: 'Recepción inválida' };
    }
    const multiple = Object.hasOwn(cuerpo, 'lotes');
    if (!multiple && cuerpo.cantidad_recibida === undefined && !cuerpo.fecha_vencimiento) {
      throw { status: 400, mensaje: 'Indica la cantidad recibida.' };
    }
    const filas = multiple ? cuerpo.lotes : [cuerpo];
    if (!Array.isArray(filas) || !filas.length || filas.length > 50 ||
        (multiple && Object.keys(cuerpo).length !== 1)) {
      throw { status: 400, mensaje: 'Indica entre 1 y 50 lotes por recepción.' };
    }
    const codigos = new Set();
    const lotes = filas.map(fila => {
      if (!fila || typeof fila !== 'object' || Array.isArray(fila)) throw { status: 400, mensaje: 'Lote inválido' };
      if (multiple && Object.keys(fila).some(k => !['codigo_lote', 'cantidad_recibida', 'fecha_vencimiento', 'costo_unitario'].includes(k))) {
        throw { status: 400, mensaje: 'La recepción contiene campos de lote desconocidos.' };
      }
      const codigo_lote = leerCodigoLote(fila.codigo_lote);
      if (codigo_lote && codigos.has(codigo_lote)) throw { status: 400, mensaje: 'Agrupa las unidades del mismo lote en una fila.' };
      codigos.add(codigo_lote);
      const cantidad = !multiple && fila.cantidad_recibida === undefined ? undefined : leerEnteroPositivo(fila.cantidad_recibida);
      if (cantidad === null) throw { status: 400, mensaje: 'Cada lote debe tener una cantidad entera positiva.' };
      return { cantidad, codigo_lote, costo_unitario: leerCostoUnitario(fila.costo_unitario), fecha_vencimiento: fila.fecha_vencimiento };
    });

    const respuesta = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const solicitud = await SolicitudReposicion.findByPk(solicitudId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!solicitud) throw { status: 404, mensaje: 'Solicitud no encontrada' };
      if (solicitud.estado === 'Completada') {
        throw { status: 409, mensaje: 'Esta solicitud ya se recibió. Revisa el historial de entradas.' };
      }
      if (solicitud.estado !== 'Aprobada') {
        throw { status: 400, mensaje: 'Solo se pueden completar solicitudes aprobadas' };
      }

      const cantidad = lotes.reduce((total, fila) => total + (fila.cantidad ?? solicitud.cantidad), 0);
      if (cantidad > solicitud.cantidad) {
        throw { status: 400, mensaje: 'La suma de los lotes supera la cantidad aprobada.' };
      }
      const producto = await Producto.findByPk(solicitud.producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      if (!producto?.activo) throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      await obtenerProveedorActivo(solicitud.proveedor_id, t);
      const filasValidadas = lotes.map(lote => {
        if (!producto.maneja_vencimiento && lote.fecha_vencimiento != null && lote.fecha_vencimiento !== '') {
          throw { status: 400, mensaje: 'El producto no tiene activado el control de vencimiento.' };
        }
        const errorFecha = validarFechaVencimiento(lote.fecha_vencimiento, producto.maneja_vencimiento);
        if (errorFecha) throw { status: 400, mensaje: errorFecha };
        return {
          ...lote, proveedor_id: solicitud.proveedor_id,
          cantidad: lote.cantidad ?? solicitud.cantidad,
          fecha_vencimiento: producto.maneja_vencimiento ? lote.fecha_vencimiento : null,
          usuario_id: req.usuario.id, solicitud_id: solicitud.id,
        };
      });
      await crearLotes(producto, filasValidadas, t);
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
          usuario_solicitante_id: solicitud.usuario_solicitante_id,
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

const cambiarBloqueo = async (req, res) => {
  try {
    const { bloqueado, version, motivo } = req.body ?? {};
    if (typeof bloqueado !== 'boolean' || !Number.isSafeInteger(version) || version < 0 ||
        typeof motivo !== 'string' || motivo.length > 255 || !/(?:\p{L}.*){3}/su.test(motivo)) {
      throw { status: 400, mensaje: 'Revisa la acción y describe el motivo con al menos tres letras.' };
    }
    if (!bloqueado && !['Administrador', 'SuperAdmin'].includes(req.usuario.rol)) {
      throw { status: 403, mensaje: 'Solo un administrador puede liberar el lote.' };
    }
    const resultado = await sequelize.transaction(async t => {
      await verificarOperador(req.usuario, t);
      const entrada = await EntradaMercaderia.findByPk(req.params.id, { transaction: t });
      if (!entrada) throw { status: 404, mensaje: 'Entrada no encontrada.' };
      await Producto.findByPk(entrada.producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
      const grupo = await EntradaMercaderia.findAll({
        where: grupoLote(entrada), transaction: t, lock: t.LOCK.UPDATE,
      });
      const actual = grupo.find(e => e.id === entrada.id);
      if (!actual || actual.historial_bloqueo.length !== version || actual.bloqueado === bloqueado) {
        throw { status: 409, mensaje: 'El estado del lote cambió. Revisa las entradas.' };
      }
      const evento = { bloqueado, motivo: motivo.trim(), usuario_id: req.usuario.id,
        responsable: req.usuario.nombre, fecha: new Date().toISOString() };
      for (const e of grupo) {
        await e.update({ bloqueado, historial_bloqueo: [...e.historial_bloqueo, evento] }, { transaction: t });
      }
      return { entradas: grupo.length, bloqueado };
    });
    res.json(resultado);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en cambiarBloqueo:', err);
    res.status(500).json({ mensaje: 'No se pudo cambiar el estado del lote.' });
  }
};

// Reconstruir la venta desde los consumos aún vigentes y las unidades ya
// devueltas. No exponer datos personales ni importes al personal de almacén.
const ventasLote = async (req, res) => {
  try {
    const entrada = await EntradaMercaderia.findByPk(req.params.id);
    if (!entrada) return res.status(404).json({ mensaje: 'Entrada no encontrada.' });
    const grupo = await EntradaMercaderia.findAll({ where: grupoLote(entrada), attributes: ['id'] });
    const ventas = await sequelize.query(`
      WITH movimientos AS (
        SELECT d.venta_id, c.cantidad, 0 AS devuelta
        FROM consumos_lote c JOIN detalle_ventas d ON d.id = c.detalle_venta_id
        WHERE c.tipo = 'Venta' AND c.entrada_id IN (:ids)
        UNION ALL
        SELECT v.id, 0, (l->>'cantidad')::integer
        FROM ventas v
        CROSS JOIN LATERAL jsonb_array_elements(v.emision #> '{devolucion,operaciones}') op
        CROSS JOIN LATERAL jsonb_array_elements(op->'lineas') fila
        CROSS JOIN LATERAL jsonb_array_elements(fila->'lotes') l
        WHERE (l->>'entrada_id')::integer IN (:ids)
      )
      SELECT v.id, v."createdAt", SUM(m.cantidad)::int AS pendiente, SUM(m.devuelta)::int AS devuelta
      FROM movimientos m JOIN ventas v ON v.id = m.venta_id
      GROUP BY v.id ORDER BY v.id DESC
    `, { replacements: { ids: grupo.map(e => e.id) }, type: sequelize.QueryTypes.SELECT });
    return res.json(ventas);
  } catch (err) {
    console.error('Error en ventasLote:', err);
    res.status(500).json({ mensaje: 'No se pudo consultar el historial del lote.' });
  }
};

module.exports = {
  ventasLote,
  cambiarBloqueo,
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
  cancelarSolicitud,
  completarSolicitud,
};
