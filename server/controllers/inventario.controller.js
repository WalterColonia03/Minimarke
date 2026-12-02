const { Op } = require('sequelize');
const {
  sequelize,
  Producto,
  Proveedor,
  EntradaMercaderia,
  BajaInventario,
  SolicitudReposicion,
  AjusteInventario,
} = require('../models');
const { presentarEntrada, presentarBaja, presentarSolicitud, presentarAjuste } = require('../presenters/inventario.presenter');
const { crearLote, consumirStockFIFO } = require('../services/inventario.service');
const { construirFiltroFechaPeru, hoyPeru, esFechaIsoValida } = require('../utils/fechas');
const {
  parsearEnteroEstricto,
  esLoteVencidoPeru,
  validarFechaVencimientoIngresoPeru,
  normalizarCodigoLote,
  parsearCostoUnitarioOpcional,
} = require('../utils/validacion');

// Regla unificada DEC-INV-01 (hora oficial America/Lima):
// si el producto maneja vencimiento, la fecha es obligatoria, válida en el
// calendario YYYY-MM-DD y estrictamente mayor a hoy (a partir de mañana).
const validarFechaVencimiento = (fechaStr, manejaVencimiento = true) => {
  if (!manejaVencimiento) return null;
  const resultado = validarFechaVencimientoIngresoPeru(fechaStr);
  return resultado.ok ? null : resultado.error;
};

const INCLUDES_ENTRADA = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
  { association: 'proveedor', attributes: ['id', 'nombre'] },
  { association: 'usuario', attributes: ['id', 'nombre'] },
  { association: 'solicitud', attributes: ['id'] },
  { association: 'ajuste', attributes: ['id'] },
];

const MOTIVOS_BAJA = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];

const INCLUDE_BAJA = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
  { association: 'usuario', attributes: ['id', 'nombre'] },
  {
    association: 'consumos',
    include: [{ association: 'lote', attributes: ['id', 'codigo_lote', 'fecha_vencimiento'] }],
  },
];

const ESTADOS_SOLICITUD = ['Pendiente', 'Aprobada', 'Rechazada', 'Completada'];

const INCLUDE_SOLICITUD = [
  { association: 'producto', attributes: ['id', 'nombre', 'marca', 'maneja_vencimiento'] },
  { association: 'proveedor', attributes: ['id', 'nombre'] },
  { association: 'solicitante', attributes: ['id', 'nombre'] },
  { association: 'aprobador', attributes: ['id', 'nombre'] },
  { association: 'entradas', attributes: ['id', 'cantidad', 'codigo_lote', 'costo_unitario'] },
];

const presentarSolicitudEnriquecida = (solicitud) => {
  const base = presentarSolicitud(solicitud);
  const entradas = Array.isArray(solicitud.entradas) ? solicitud.entradas : [];
  const cantidadRecibida = entradas.length > 0
    ? entradas.reduce((suma, e) => suma + Number(e.cantidad || 0), 0)
    : null;
  return {
    ...base,
    cantidad_recibida: cantidadRecibida,
  };
};

// ─── Entradas ─────────────────────────────────────────────────────────────────

const registrarEntrada = async (req, res) => {
  try {
    const { producto_id, proveedor_id, cantidad, fecha_vencimiento, costo_unitario, codigo_lote } = req.body || {};

    const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
    if (!prodIdRes.ok) {
      return res.status(400).json({ mensaje: 'El producto seleccionado no es válido' });
    }

    const cantidadRes = parsearEnteroEstricto(cantidad, { min: 1 });
    if (!cantidadRes.ok) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    const costoRes = parsearCostoUnitarioOpcional(costo_unitario);
    if (!costoRes.ok) {
      return res.status(400).json({ mensaje: costoRes.error });
    }

    const loteRes = normalizarCodigoLote(codigo_lote);
    if (!loteRes.ok) {
      return res.status(400).json({ mensaje: loteRes.error });
    }

    let proveedorIdParam = null;
    if (proveedor_id !== undefined && proveedor_id !== null && proveedor_id !== '') {
      const provIdRes = parsearEnteroEstricto(proveedor_id, { min: 1 });
      if (!provIdRes.ok) {
        return res.status(400).json({ mensaje: 'El proveedor seleccionado no es válido' });
      }
      proveedorIdParam = provIdRes.valor;
    }

    const entradaCompleta = await sequelize.transaction(async (t) => {
      // Orden canónico anti-deadlock (H-INV-04 / H-INV-22 / DEC-INV-20):
      // bloquear Producto (FOR UPDATE) ANTES de contar entradas históricas o crear lotes.
      const producto = await Producto.findByPk(prodIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      const errorFecha = validarFechaVencimiento(fecha_vencimiento, producto.maneja_vencimiento);
      if (errorFecha) throw { status: 400, mensaje: errorFecha };

      // DEC-INV-20: primera carga única histórica para Almacenero.
      // Bajo el lock FOR UPDATE sobre Producto, un segundo intento concurrente o
      // posterior (aunque producto.stock haya vuelto a 0) siempre devuelve 403.
      if (req.usuario.rol === 'Almacenero') {
        const tieneEntradasPrevias = await EntradaMercaderia.count({
          where: { producto_id: prodIdRes.valor },
          transaction: t,
        });
        if (tieneEntradasPrevias > 0) {
          throw {
            status: 403,
            mensaje: 'Este producto ya tiene historial de entradas. La primera carga es única; para reponerlo, crea una solicitud de reposición desde el módulo de Solicitudes.',
          };
        }
      }

      let proveedorIdValidado = null;
      if (proveedorIdParam !== null) {
        const proveedor = await Proveedor.findByPk(proveedorIdParam, { transaction: t });
        if (!proveedor || !proveedor.activo) {
          throw { status: 404, mensaje: 'Proveedor no encontrado o inactivo' };
        }
        proveedorIdValidado = proveedor.id;
      }

      const entradaCreada = await crearLote({
        producto_id: prodIdRes.valor,
        proveedor_id: proveedorIdValidado,
        cantidad: cantidadRes.valor,
        fecha_vencimiento: producto.maneja_vencimiento ? fecha_vencimiento.trim() : null,
        usuario_id: req.usuario.id,
        costo_unitario: costoRes.valor,
        codigo_lote: loteRes.valor,
      }, t);

      return EntradaMercaderia.findByPk(entradaCreada.id, {
        include: INCLUDES_ENTRADA,
        transaction: t,
      });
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

// DEC-INV-21: completar o actualizar el costo_unitario de una entrada existente
// (exclusivo para Administrador, Gerente y SuperAdmin).
const actualizarCostoEntrada = async (req, res) => {
  try {
    const entradaIdRes = parsearEnteroEstricto(req.params.id, { min: 1 });
    if (!entradaIdRes.ok) {
      return res.status(400).json({ mensaje: 'ID de entrada inválido' });
    }

    if (!req.body || !Object.prototype.hasOwnProperty.call(req.body, 'costo_unitario')) {
      return res.status(400).json({ mensaje: 'Debes indicar el campo costo_unitario' });
    }

    const costoRes = parsearCostoUnitarioOpcional(req.body.costo_unitario);
    if (!costoRes.ok) {
      return res.status(400).json({ mensaje: costoRes.error });
    }

    const entradaCompleta = await sequelize.transaction(async (t) => {
      const entradaMeta = await EntradaMercaderia.findByPk(entradaIdRes.valor, {
        attributes: ['id', 'producto_id'],
        transaction: t,
      });
      if (!entradaMeta) {
        throw { status: 404, mensaje: 'Entrada de mercadería no encontrada' };
      }

      // Orden canónico anti-deadlock (H-INV-22): Producto primero, luego EntradaMercaderia.
      const producto = await Producto.findByPk(entradaMeta.producto_id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      const entrada = await EntradaMercaderia.findByPk(entradaIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!entrada) {
        throw { status: 404, mensaje: 'Entrada de mercadería no encontrada' };
      }

      entrada.costo_unitario = costoRes.valor;
      await entrada.save({ transaction: t });

      if (producto) {
        const lotesRestantesConCosto = await EntradaMercaderia.findAll({
          where: {
            producto_id: producto.id,
            cantidad_restante: { [Op.gt]: 0 },
            costo_unitario: { [Op.ne]: null },
          },
          attributes: ['cantidad_restante', 'costo_unitario'],
          transaction: t,
        });

        const totalUnidades = lotesRestantesConCosto.reduce((acc, l) => acc + Number(l.cantidad_restante), 0);
        if (totalUnidades > 0) {
          const sumaCostos = lotesRestantesConCosto.reduce(
            (acc, l) => acc + Number(l.cantidad_restante) * parseFloat(l.costo_unitario),
            0
          );
          producto.costo_promedio = parseFloat((sumaCostos / totalUnidades).toFixed(4));
          await producto.save({ transaction: t });
        } else if (costoRes.valor !== null && producto.costo_promedio == null) {
          producto.costo_promedio = parseFloat(costoRes.valor);
          await producto.save({ transaction: t });
        }
      }

      return EntradaMercaderia.findByPk(entrada.id, {
        include: INCLUDES_ENTRADA,
        transaction: t,
      });
    });

    return res.status(200).json(presentarEntrada(entradaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en actualizarCostoEntrada:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listarEntradas = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, producto_id } = req.query;
    const where = {};

    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) {
      return res.status(400).json({ mensaje: filtroFecha.error });
    }
    if (filtroFecha.where) {
      where.createdAt = filtroFecha.where;
    }

    if (producto_id !== undefined && producto_id !== '') {
      const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
      if (!prodIdRes.ok) {
        return res.status(400).json({ mensaje: 'ID de producto inválido' });
      }
      where.producto_id = prodIdRes.valor;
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

const registrarBaja = async (req, res) => {
  try {
    const { producto_id, cantidad, motivo, motivo_detalle, observacion, entrada_id } = req.body || {};

    const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
    if (!prodIdRes.ok) {
      return res.status(400).json({ mensaje: 'El producto seleccionado no es válido' });
    }

    const cantidadRes = parsearEnteroEstricto(cantidad, { min: 1 });
    if (!cantidadRes.ok) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    if (!motivo || !MOTIVOS_BAJA.includes(motivo)) {
      return res.status(400).json({ mensaje: 'El motivo de baja no es válido' });
    }

    const rawDetalle = motivo_detalle !== undefined ? motivo_detalle : observacion;
    if (rawDetalle !== undefined && rawDetalle !== null && typeof rawDetalle !== 'string') {
      return res.status(400).json({ mensaje: 'El detalle u observación de baja debe ser texto' });
    }
    const detalleLimpio = typeof rawDetalle === 'string' && rawDetalle.trim() ? rawDetalle.trim() : null;

    if (motivo === 'Dañado' && (entrada_id === undefined || entrada_id === null || entrada_id === '')) {
      return res.status(400).json({ mensaje: 'Para dar de baja un producto dañado debes indicar el lote específico afectado' });
    }

    let entradaIdParam = null;
    if (entrada_id !== undefined && entrada_id !== null && entrada_id !== '') {
      const entIdRes = parsearEnteroEstricto(entrada_id, { min: 1 });
      if (!entIdRes.ok) {
        return res.status(400).json({ mensaje: 'El lote seleccionado no es válido' });
      }
      entradaIdParam = entIdRes.valor;
    }

    const bajaCompleta = await sequelize.transaction(async (t) => {
      // Orden canónico anti-deadlock (H-INV-22): bloquear Producto (FOR UPDATE)
      // ANTES de bloquear EntradaMercaderia.
      const producto = await Producto.findByPk(prodIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      if (producto.stock < cantidadRes.valor) {
        throw { status: 400, mensaje: 'Stock insuficiente para realizar la baja' };
      }

      let entradaIdValidado = null;
      if (entradaIdParam !== null) {
        const lote = await EntradaMercaderia.findByPk(entradaIdParam, {
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
        if (!lote || lote.producto_id !== prodIdRes.valor) {
          throw { status: 404, mensaje: 'El lote seleccionado no existe o no pertenece a este producto' };
        }
        // DEC-INV-01: fecha_vencimiento <= hoyPeru() es VENCIDO.
        // "Vencido" solo toca lotes vencidos; los otros motivos solo tocan lotes vigentes.
        const loteVencido = esLoteVencidoPeru(lote.fecha_vencimiento);
        if (motivo === 'Vencido' && !loteVencido) {
          throw { status: 400, mensaje: 'El lote seleccionado no está vencido. Elige otro motivo o selecciona un lote vencido.' };
        }
        if (motivo !== 'Vencido' && loteVencido) {
          throw { status: 400, mensaje: 'El lote seleccionado ya está vencido. Usa el motivo "Vencido" para darlo de baja.' };
        }
        entradaIdValidado = lote.id;
      }

      const bajaCreada = await BajaInventario.create({
        producto_id: prodIdRes.valor,
        cantidad: cantidadRes.valor,
        motivo,
        motivo_detalle: detalleLimpio,
        usuario_id: req.usuario.id,
      }, { transaction: t });

      await consumirStockFIFO({
        producto_id: prodIdRes.valor,
        cantidad: cantidadRes.valor,
        tipo: 'Baja',
        referencia: { baja_id: bajaCreada.id },
        entrada_id: entradaIdValidado,
        soloVencido: motivo === 'Vencido' && !entradaIdValidado,
        soloVigente: motivo !== 'Vencido' && !entradaIdValidado,
      }, t);

      return BajaInventario.findByPk(bajaCreada.id, {
        include: INCLUDE_BAJA,
        transaction: t,
      });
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

    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) {
      return res.status(400).json({ mensaje: filtroFecha.error });
    }
    if (filtroFecha.where) {
      where.createdAt = filtroFecha.where;
    }

    if (producto_id !== undefined && producto_id !== '') {
      const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
      if (!prodIdRes.ok) {
        return res.status(400).json({ mensaje: 'ID de producto inválido' });
      }
      where.producto_id = prodIdRes.valor;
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
    const body = req.body || {};
    const { producto_id, observaciones } = body;

    const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
    if (!prodIdRes.ok) {
      return res.status(400).json({ mensaje: 'El producto seleccionado no es válido' });
    }

    // H-INV-20 / DEC-CAT-20: validación estricta del conteo (acepta explícito 0 / "0",
    // rechaza "", "   ", null, undefined, booleanos, decimales y texto no numérico).
    const rawCantidadContada = Object.prototype.hasOwnProperty.call(body, 'cantidad_contada')
      ? body.cantidad_contada
      : body.stock_nuevo;

    const contadaRes = parsearEnteroEstricto(rawCantidadContada, { min: 0 });
    if (!contadaRes.ok) {
      return res.status(400).json({ mensaje: 'La cantidad contada debe ser un número entero mayor o igual a 0' });
    }

    const costoRes = parsearCostoUnitarioOpcional(body.costo_unitario);
    if (!costoRes.ok) {
      return res.status(400).json({ mensaje: costoRes.error });
    }

    const loteRes = normalizarCodigoLote(body.codigo_lote);
    if (!loteRes.ok) {
      return res.status(400).json({ mensaje: loteRes.error });
    }

    const ajusteCompleto = await sequelize.transaction(async (t) => {
      // Orden canónico anti-deadlock (H-INV-22): bloquear Producto (FOR UPDATE) PRIMERO.
      const producto = await Producto.findByPk(prodIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto || !producto.activo) {
        throw { status: 404, mensaje: 'Producto no encontrado o inactivo' };
      }

      const cantidadSistema = producto.stock;
      const cantidadContada = contadaRes.valor;
      const diferencia = cantidadContada - cantidadSistema;

      if (diferencia === 0) {
        throw { status: 400, mensaje: 'El conteo coincide con el stock del sistema; no se requiere ajuste' };
      }

      let fechaVencimientoAjuste = null;
      if (diferencia > 0) {
        const errorFecha = validarFechaVencimiento(body.fecha_vencimiento, producto.maneja_vencimiento);
        if (errorFecha) throw { status: 400, mensaje: errorFecha };
        fechaVencimientoAjuste = producto.maneja_vencimiento ? body.fecha_vencimiento.trim() : null;
      }

      const ajusteCreado = await AjusteInventario.create({
        producto_id: prodIdRes.valor,
        cantidad_sistema: cantidadSistema,
        cantidad_contada: cantidadContada,
        diferencia,
        observaciones: typeof observaciones === 'string' && observaciones.trim() ? observaciones.trim() : null,
        usuario_id: req.usuario.id,
      }, { transaction: t });

      if (diferencia > 0) {
        await crearLote({
          producto_id: prodIdRes.valor,
          proveedor_id: null,
          cantidad: diferencia,
          fecha_vencimiento: fechaVencimientoAjuste,
          usuario_id: req.usuario.id,
          ajuste_id: ajusteCreado.id,
          costo_unitario: costoRes.valor,
          codigo_lote: loteRes.valor,
        }, t);
      } else {
        await consumirStockFIFO({
          producto_id: prodIdRes.valor,
          cantidad: Math.abs(diferencia),
          tipo: 'Ajuste',
          referencia: { ajuste_id: ajusteCreado.id },
        }, t);
      }

      return AjusteInventario.findByPk(ajusteCreado.id, {
        include: [
          { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
          { association: 'usuario', attributes: ['id', 'nombre'] },
        ],
        transaction: t,
      });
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

    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) {
      return res.status(400).json({ mensaje: filtroFecha.error });
    }
    if (filtroFecha.where) {
      where.createdAt = filtroFecha.where;
    }

    if (producto_id !== undefined && producto_id !== '') {
      const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
      if (!prodIdRes.ok) {
        return res.status(400).json({ mensaje: 'ID de producto inválido' });
      }
      where.producto_id = prodIdRes.valor;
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

const crearSolicitud = async (req, res) => {
  try {
    const { producto_id, cantidad, proveedor_id } = req.body || {};

    const prodIdRes = parsearEnteroEstricto(producto_id, { min: 1 });
    if (!prodIdRes.ok) {
      return res.status(400).json({ mensaje: 'El producto seleccionado no es válido' });
    }

    const cantidadRes = parsearEnteroEstricto(cantidad, { min: 1 });
    if (!cantidadRes.ok) {
      return res.status(400).json({ mensaje: 'La cantidad debe ser un número entero mayor a 0' });
    }

    let proveedorIdValidado = null;
    if (proveedor_id !== undefined && proveedor_id !== null && proveedor_id !== '') {
      const provIdRes = parsearEnteroEstricto(proveedor_id, { min: 1 });
      if (!provIdRes.ok) {
        return res.status(400).json({ mensaje: 'El proveedor seleccionado no es válido' });
      }
      const proveedor = await Proveedor.findByPk(provIdRes.valor);
      if (!proveedor || !proveedor.activo) {
        return res.status(400).json({ mensaje: 'El proveedor seleccionado no existe o está inactivo' });
      }
      proveedorIdValidado = proveedor.id;
    }

    const producto = await Producto.findByPk(prodIdRes.valor);
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }
    if (!producto.activo) {
      return res.status(400).json({ mensaje: 'No se puede crear una solicitud para un producto inactivo' });
    }

    const solicitud = await SolicitudReposicion.create({
      producto_id: prodIdRes.valor,
      cantidad: cantidadRes.valor,
      proveedor_id: proveedorIdValidado,
      estado: 'Pendiente',
      usuario_solicitante_id: req.usuario.id,
    });

    const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
      include: INCLUDE_SOLICITUD,
    });

    return res.status(201).json(presentarSolicitudEnriquecida(solicitudCompleta));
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

    if (estado !== undefined && estado !== '') {
      if (!ESTADOS_SOLICITUD.includes(estado)) {
        return res.status(400).json({ mensaje: 'El estado de solicitud no es válido' });
      }
      where.estado = estado;
    }

    const solicitudes = await SolicitudReposicion.findAll({
      where,
      include: INCLUDE_SOLICITUD,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
    });

    return res.status(200).json(solicitudes.map(presentarSolicitudEnriquecida));
  } catch (err) {
    console.error('Error en listarSolicitudes:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const aprobarSolicitud = async (req, res) => {
  try {
    const solIdRes = parsearEnteroEstricto(req.params.id, { min: 1 });
    if (!solIdRes.ok) {
      return res.status(400).json({ mensaje: 'ID de solicitud inválido' });
    }

    const { fecha_estimada, proveedor_id } = req.body || {};

    if (fecha_estimada !== undefined && fecha_estimada !== null && fecha_estimada !== '') {
      if (typeof fecha_estimada !== 'string' || !esFechaIsoValida(fecha_estimada.trim())) {
        return res.status(400).json({ mensaje: 'La fecha estimada es inválida. Use formato YYYY-MM-DD' });
      }
      if (fecha_estimada.trim() < hoyPeru()) {
        return res.status(400).json({ mensaje: 'La fecha estimada no puede ser anterior a hoy' });
      }
    }

    let proveedorIdParam = undefined;
    if (proveedor_id !== undefined) {
      if (proveedor_id === null || proveedor_id === '') {
        proveedorIdParam = null;
      } else {
        const provIdRes = parsearEnteroEstricto(proveedor_id, { min: 1 });
        if (!provIdRes.ok) {
          return res.status(400).json({ mensaje: 'El proveedor seleccionado no es válido' });
        }
        proveedorIdParam = provIdRes.valor;
      }
    }

    const solicitudCompleta = await sequelize.transaction(async (t) => {
      // H-INV-04: lock FOR UPDATE sin include (evita PG 0A000 en LEFT OUTER JOIN).
      const solicitud = await SolicitudReposicion.findByPk(solIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!solicitud) {
        throw { status: 404, mensaje: 'Solicitud no encontrada' };
      }
      if (solicitud.estado !== 'Pendiente') {
        throw { status: 400, mensaje: 'Solo se pueden aprobar solicitudes pendientes' };
      }

      if (proveedorIdParam !== undefined) {
        if (proveedorIdParam !== null) {
          const proveedor = await Proveedor.findByPk(proveedorIdParam, { transaction: t });
          if (!proveedor || !proveedor.activo) {
            throw { status: 400, mensaje: 'El proveedor seleccionado no existe o está inactivo' };
          }
          solicitud.proveedor_id = proveedor.id;
        } else {
          solicitud.proveedor_id = null;
        }
      }

      solicitud.estado = 'Aprobada';
      solicitud.usuario_aprobador_id = req.usuario.id;
      if (fecha_estimada) solicitud.fecha_estimada = fecha_estimada.trim();
      await solicitud.save({ transaction: t });

      return SolicitudReposicion.findByPk(solicitud.id, {
        include: INCLUDE_SOLICITUD,
        transaction: t,
      });
    });

    return res.status(200).json(presentarSolicitudEnriquecida(solicitudCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en aprobarSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const rechazarSolicitud = async (req, res) => {
  try {
    const solIdRes = parsearEnteroEstricto(req.params.id, { min: 1 });
    if (!solIdRes.ok) {
      return res.status(400).json({ mensaje: 'ID de solicitud inválido' });
    }

    const body = req.body || {};
    const rawMotivo = body.motivo_rechazo !== undefined ? body.motivo_rechazo : body.motivo;
    if (typeof rawMotivo !== 'string' || rawMotivo.trim().length === 0) {
      return res.status(400).json({ mensaje: 'El motivo de rechazo es obligatorio' });
    }
    const motivoLimpio = rawMotivo.trim();
    if (motivoLimpio.length > 255) {
      return res.status(400).json({ mensaje: 'El motivo de rechazo no puede superar los 255 caracteres' });
    }

    const solicitudCompleta = await sequelize.transaction(async (t) => {
      // H-INV-04: lock FOR UPDATE sin include.
      const solicitud = await SolicitudReposicion.findByPk(solIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!solicitud) {
        throw { status: 404, mensaje: 'Solicitud no encontrada' };
      }
      if (solicitud.estado !== 'Pendiente') {
        throw { status: 400, mensaje: 'Solo se pueden rechazar solicitudes pendientes' };
      }

      solicitud.estado = 'Rechazada';
      solicitud.motivo_rechazo = motivoLimpio;
      solicitud.usuario_aprobador_id = req.usuario.id;
      await solicitud.save({ transaction: t });

      return SolicitudReposicion.findByPk(solicitud.id, {
        include: INCLUDE_SOLICITUD,
        transaction: t,
      });
    });

    return res.status(200).json(presentarSolicitudEnriquecida(solicitudCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en rechazarSolicitud:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const completarSolicitud = async (req, res) => {
  try {
    const solIdRes = parsearEnteroEstricto(req.params.id, { min: 1 });
    if (!solIdRes.ok) {
      return res.status(400).json({ mensaje: 'ID de solicitud inválido' });
    }

    const body = req.body || {};

    // DEC-SOL-20: cantidad_recibida solo usa default (solicitud.cantidad) si
    // se omite por completo (undefined). Nunca para 0, "", null, false, 6.5 o "abc".
    let cantidadRecibidaExplicita = null;
    if (body.cantidad_recibida !== undefined) {
      const cantRes = parsearEnteroEstricto(body.cantidad_recibida, { min: 1 });
      if (!cantRes.ok) {
        return res.status(400).json({ mensaje: 'La cantidad recibida debe ser un número entero mayor a 0' });
      }
      cantidadRecibidaExplicita = cantRes.valor;
    }

    const costoRes = parsearCostoUnitarioOpcional(body.costo_unitario);
    if (!costoRes.ok) {
      return res.status(400).json({ mensaje: costoRes.error });
    }

    const loteRes = normalizarCodigoLote(body.codigo_lote);
    if (!loteRes.ok) {
      return res.status(400).json({ mensaje: loteRes.error });
    }

    const resultado = await sequelize.transaction(async (t) => {
      // H-INV-04: lock FOR UPDATE sobre SolicitudReposicion SIN include (evita PG 0A000).
      // Garantiza que un doble clic concurrente falle limpiamente con 400 en la 2.ª llamada.
      const solicitud = await SolicitudReposicion.findByPk(solIdRes.valor, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!solicitud) {
        throw { status: 404, mensaje: 'Solicitud no encontrada' };
      }
      if (solicitud.estado !== 'Aprobada') {
        throw { status: 400, mensaje: 'Solo se pueden completar solicitudes aprobadas' };
      }

      const cantidadRecibida = cantidadRecibidaExplicita !== null
        ? cantidadRecibidaExplicita
        : solicitud.cantidad;

      // DEC-SOL-20: rechazar sobreentregas estrictamente.
      if (cantidadRecibida > solicitud.cantidad) {
        throw {
          status: 400,
          mensaje: `La cantidad recibida (${cantidadRecibida}) no puede superar la cantidad aprobada (${solicitud.cantidad})`,
        };
      }

      // Orden canónico anti-deadlock (H-INV-22): SolicitudReposicion -> Producto -> EntradaMercaderia.
      const producto = await Producto.findByPk(solicitud.producto_id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto || !producto.activo) {
        throw { status: 400, mensaje: 'El producto asociado no existe o está inactivo' };
      }

      const fechaVencimiento = body.fecha_vencimiento || null;
      const errorFecha = validarFechaVencimiento(fechaVencimiento, producto.maneja_vencimiento);
      if (errorFecha) {
        throw { status: 400, mensaje: errorFecha };
      }

      solicitud.estado = 'Completada';
      await solicitud.save({ transaction: t });

      const entradaCreada = await crearLote({
        producto_id: solicitud.producto_id,
        proveedor_id: solicitud.proveedor_id,
        cantidad: cantidadRecibida,
        fecha_vencimiento: producto.maneja_vencimiento ? fechaVencimiento.trim() : null,
        usuario_id: req.usuario.id,
        solicitud_id: solicitud.id,
        codigo_lote: loteRes.valor,
        costo_unitario: costoRes.valor,
      }, t);

      // Si llega menos de lo aprobado, crear UNA solicitud hija Pendiente por
      // el saldo restante vinculada por solicitud_origen_id (DEC-SOL-20).
      const cantidadRestante = solicitud.cantidad - cantidadRecibida;
      let seguimientoId = null;
      if (cantidadRestante > 0) {
        const seguimiento = await SolicitudReposicion.create({
          producto_id: solicitud.producto_id,
          cantidad: cantidadRestante,
          proveedor_id: solicitud.proveedor_id,
          estado: 'Pendiente',
          usuario_solicitante_id: solicitud.usuario_solicitante_id || req.usuario.id,
          solicitud_origen_id: solicitud.id,
        }, { transaction: t });
        seguimientoId = seguimiento.id;
      }

      const solicitudCompleta = await SolicitudReposicion.findByPk(solicitud.id, {
        include: INCLUDE_SOLICITUD,
        transaction: t,
      });
      const seguimientoCompleto = seguimientoId
        ? await SolicitudReposicion.findByPk(seguimientoId, {
            include: INCLUDE_SOLICITUD,
            transaction: t,
          })
        : null;
      const entradaCompleta = await EntradaMercaderia.findByPk(entradaCreada.id, {
        include: INCLUDES_ENTRADA,
        transaction: t,
      });

      return { solicitudCompleta, seguimientoCompleto, entradaCompleta };
    });

    const solicitudPresentada = presentarSolicitudEnriquecida(resultado.solicitudCompleta);
    const seguimientoPresentado = resultado.seguimientoCompleto
      ? presentarSolicitudEnriquecida(resultado.seguimientoCompleto)
      : null;
    const entradaPresentada = presentarEntrada(resultado.entradaCompleta);

    return res.status(200).json({
      ...solicitudPresentada,
      solicitud: solicitudPresentada,
      solicitud_seguimiento: seguimientoPresentado,
      solicitud_hija: seguimientoPresentado,
      entrada: entradaPresentada,
    });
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
  actualizarCostoEntrada,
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
