const { Op } = require('sequelize');
const { sequelize, Venta, DetalleVenta, Producto, Usuario, Cliente, Turno, MovimientoCaja, Configuracion, BajaInventario } = require('../models');
const { presentarVenta, presentarLista } = require('../presenters/venta.presenter');
const { consumirStockFIFO, revertirConsumo, calcularStockVigente } = require('../services/inventario.service');
const { consultarRucSunat } = require('../services/consulta.service');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');
const {
  MAX_DECIMAL_10_2,
  aCentavos,
  centavosADecimalString,
  parsearMontoEstricto,
} = require('../utils/dinero');

// Mismo catálogo que MOTIVOS_BAJA en inventario.controller.js (sin config
// compartida cliente/servidor ni entre controllers en este proyecto) — una
// devolución que no repone stock a un producto es, en el fondo, una baja.
const MOTIVOS_PERDIDA_DEVOLUCION = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];
const TIPOS_COMPROBANTE_VALIDOS = ['Boleta', 'Factura'];
const METODOS_PAGO_VALIDOS = ['Efectivo', 'Yape'];
const ESTADOS_VENTA_VALIDOS = ['Completada', 'Anulada'];
const MAX_DECIMAL_10_2_CENTAVOS = aCentavos(MAX_DECIMAL_10_2);
const MAX_MONTO_RECIBIDO = 999999.99;
const MAX_IDEMPOTENCY_KEY_LEN = 100;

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

const extraerIdempotencyKey = (req) => {
  const tieneHeader = Object.prototype.hasOwnProperty.call(req.headers, 'idempotency-key');
  const rawHeader = req.headers['idempotency-key'];
  const rawBody = req.body?.idempotency_key;
  const tieneBody = rawBody !== undefined && rawBody !== null;

  let headerLimpio = null;
  if (tieneHeader) {
    if (typeof rawHeader !== 'string') {
      return { ok: false, key: null, error: 'La clave de idempotencia (Idempotency-Key) es inválida' };
    }
    headerLimpio = rawHeader.trim();
    if (headerLimpio.length === 0 || headerLimpio.length > MAX_IDEMPOTENCY_KEY_LEN) {
      return {
        ok: false,
        key: null,
        error: `La clave de idempotencia (Idempotency-Key) debe tener entre 1 y ${MAX_IDEMPOTENCY_KEY_LEN} caracteres`,
      };
    }
  }

  let bodyLimpio = null;
  if (tieneBody) {
    if (typeof rawBody !== 'string') {
      return { ok: false, key: null, error: 'La clave de idempotencia (idempotency_key) es inválida' };
    }
    bodyLimpio = rawBody.trim();
    if (bodyLimpio.length === 0 || bodyLimpio.length > MAX_IDEMPOTENCY_KEY_LEN) {
      return {
        ok: false,
        key: null,
        error: `La clave de idempotencia (idempotency_key) debe tener entre 1 y ${MAX_IDEMPOTENCY_KEY_LEN} caracteres`,
      };
    }
  }

  if (headerLimpio && bodyLimpio && headerLimpio !== bodyLimpio) {
    return {
      ok: false,
      key: null,
      error: 'La clave de idempotencia del encabezado no coincide con la del cuerpo',
    };
  }

  return { ok: true, key: headerLimpio || bodyLimpio || null, error: null };
};

const esErrorUniqueIdempotency = (err) =>
  err?.name === 'SequelizeUniqueConstraintError' &&
  (Boolean(err.fields?.idempotency_key) ||
    err.parent?.constraint === 'ventas_idempotency_key_unique' ||
    err.original?.constraint === 'ventas_idempotency_key_unique' ||
    (Array.isArray(err.errors) && err.errors.some((e) => e.path === 'idempotency_key')));

const esErrorUniqueReferencia = (err) =>
  err?.name === 'SequelizeUniqueConstraintError' &&
  (Boolean(err.fields?.referencia_pago) ||
    err.parent?.constraint === 'ventas_referencia_pago_key' ||
    err.original?.constraint === 'ventas_referencia_pago_key' ||
    (Array.isArray(err.errors) && err.errors.some((e) => e.path === 'referencia_pago')));

// Efectivo realmente disponible en el turno para dar vuelto, en centavos
// enteros exactos: apertura + ingresos/ventas en efectivo - egresos/anulaciones.
const efectivoDisponibleEnTurnoCentavos = async (turnoId, transaction) => {
  const movimientos = await MovimientoCaja.findAll({ where: { turno_id: turnoId }, transaction });
  let efectivoCentavos = 0;
  for (const m of movimientos) {
    if (m.metodo !== 'Efectivo') continue;
    const montoCentavos = aCentavos(m.monto);
    if (m.tipo === 'Egreso' || m.tipo === 'Anulacion') {
      efectivoCentavos -= montoCentavos;
    } else {
      efectivoCentavos += montoCentavos;
    }
  }
  return efectivoCentavos;
};

const INCLUDE_VENTA = [
  { association: 'usuario', attributes: ['id', 'nombre'] },
  { association: 'cliente', attributes: ['id', 'nombre', 'dni'] },
  { association: 'anulador', attributes: ['id', 'nombre'] },
  {
    association: 'detalles',
    include: [{ association: 'producto', attributes: ['id', 'nombre', 'marca', 'codigo_barras'] }],
  },
];

// Único mensaje para "no hay turno utilizable": la consulta que lo produce
// siempre está acotada a { usuario_id: req.usuario.id, estado: 'Abierto' },
// así que un turno inexistente, uno cerrado o uno de otro vendedor son, desde
// la perspectiva de este endpoint, exactamente el mismo caso — nunca se
// aceptó ni se acepta un turno_id enviado por el cliente, por lo que no hay
// forma de que una venta quede asociada al turno de otro usuario.
const MSG_SIN_TURNO = 'No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.';

const registrar = async (req, res) => {
  let idempotencyKey = null;
  try {
    const idemp = extraerIdempotencyKey(req);
    if (!idemp.ok) {
      return res.status(400).json({ mensaje: idemp.error });
    }
    idempotencyKey = idemp.key;

    if (idempotencyKey) {
      const ventaExistente = await Venta.findOne({
        where: { idempotency_key: idempotencyKey },
        include: INCLUDE_VENTA,
      });
      if (ventaExistente) {
        if (ventaExistente.usuario_id !== req.usuario.id) {
          return res.status(409).json({
            mensaje: 'La clave de idempotencia ya fue utilizada por otro usuario',
          });
        }
        return res.status(200).json({
          ...presentarVenta(ventaExistente),
          idempotente: true,
        });
      }
    }

    const {
      metodo_pago,
      monto_recibido,
      items,
      tipo_comprobante,
      cliente_dni,
      cliente_nombre,
      cliente_ruc,
      yape_verificado,
      referencia_pago,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ mensaje: 'La venta debe tener al menos un producto' });
    }

    if (!METODOS_PAGO_VALIDOS.includes(metodo_pago)) {
      return res.status(400).json({ mensaje: 'El método de pago debe ser Efectivo o Yape' });
    }

    const tipoComprobanteFinal =
      tipo_comprobante === undefined || tipo_comprobante === null || tipo_comprobante === ''
        ? 'Boleta'
        : tipo_comprobante;

    if (!TIPOS_COMPROBANTE_VALIDOS.includes(tipoComprobanteFinal)) {
      return res.status(400).json({ mensaje: 'El tipo de comprobante debe ser Boleta o Factura' });
    }

    const dniPresente = cliente_dni !== undefined && cliente_dni !== null && String(cliente_dni).trim() !== '';
    const rucPresente = cliente_ruc !== undefined && cliente_ruc !== null && String(cliente_ruc).trim() !== '';

    if (dniPresente && rucPresente) {
      return res.status(400).json({ mensaje: 'No se puede combinar DNI y RUC en el mismo comprobante' });
    }
    if (tipoComprobanteFinal === 'Factura' && dniPresente) {
      return res.status(400).json({ mensaje: 'Una Factura no acepta DNI de cliente; envía únicamente un RUC válido' });
    }
    if (tipoComprobanteFinal === 'Boleta' && rucPresente) {
      return res.status(400).json({ mensaje: 'Una Boleta no acepta RUC de cliente; selecciona Factura o envía DNI' });
    }

    // El frontend ya bloquea el botón "Pago confirmado" sin este dato, pero
    // eso es solo UI — se revalida acá porque es el único campo que permite
    // ubicar el pago en IziPay/Yape si hay que conciliarlo o reclamarlo.
    if (metodo_pago === 'Yape' && (typeof referencia_pago !== 'string' || !/^\d{6}$/.test(referencia_pago))) {
      return res.status(400).json({ mensaje: 'El N° de autorización es obligatorio y debe tener 6 dígitos numéricos' });
    }

    // Un N° de autorización corresponde a un único pago real en IziPay: si ya
    // quedó registrado en otra venta, no puede reutilizarse — eso rompería la
    // trazabilidad (dos ventas distintas "respaldadas" por el mismo pago).
    if (metodo_pago === 'Yape') {
      const yaRegistrado = await Venta.findOne({ where: { referencia_pago } });
      if (yaRegistrado) {
        return res.status(400).json({ mensaje: `El N° de autorización ${referencia_pago} ya fue registrado en otra venta (#${yaRegistrado.id})` });
      }
    }

    // ─── Turno de caja obligatorio ─────────────────────────────────────────
    // Validación de negocio (no solo de UI): sin un turno abierto del propio
    // vendedor autenticado, la venta ni siquiera llega a tocar stock/BD.
    const turnoActivo = await Turno.findOne({
      where: { usuario_id: req.usuario.id, estado: 'Abierto' },
    });
    if (!turnoActivo) {
      return res.status(400).json({ mensaje: MSG_SIN_TURNO });
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ mensaje: 'Cada item debe tener un producto válido' });
      }
      const productoIdNum = parsearIdPositivo(item.producto_id);
      if (!productoIdNum) {
        return res.status(400).json({ mensaje: 'Cada item debe tener un producto válido' });
      }
      const cantidadNum = Number(item.cantidad);
      if (typeof item.cantidad === 'boolean' || !Number.isInteger(cantidadNum) || cantidadNum < 1) {
        return res.status(400).json({ mensaje: 'La cantidad de cada item debe ser un número entero mayor a 0' });
      }
    }

    // Se llenan solo si es Factura, con lo que devuelve la propia consulta a
    // SUNAT de acá abajo — nunca con cliente_razon_social/cliente_direccion
    // del body.
    let razonSocialFinal = null;
    let direccionFinal = null;

    if (tipoComprobanteFinal === 'Factura') {
      if (typeof cliente_ruc !== 'string' || !/^\d{11}$/.test(cliente_ruc)) {
        return res.status(400).json({ mensaje: 'Para emitir factura se requiere un RUC válido de 11 dígitos' });
      }
      let datosRuc;
      try {
        datosRuc = await consultarRucSunat(cliente_ruc);
      } catch (err) {
        return res.status(err.status || 502).json({ mensaje: err.mensaje || 'No se pudo verificar el RUC con SUNAT' });
      }
      if (datosRuc.estado && datosRuc.estado.toUpperCase() !== 'ACTIVO') {
        return res.status(400).json({ mensaje: `RUC dado de baja en SUNAT (estado: ${datosRuc.estado})` });
      }
      if (datosRuc.condicion && datosRuc.condicion.toUpperCase() !== 'HABIDO') {
        return res.status(400).json({ mensaje: `RUC con domicilio no habido en SUNAT (condición: ${datosRuc.condicion})` });
      }
      razonSocialFinal = datosRuc.razon_social || null;
      direccionFinal = datosRuc.direccion || null;
    }

    if (dniPresente) {
      if (typeof cliente_dni !== 'string' || !/^\d{8}$/.test(cliente_dni)) {
        return res.status(400).json({ mensaje: 'Para boleta con DNI se requiere un DNI válido de 8 dígitos' });
      }
      if (typeof cliente_nombre !== 'string' || !cliente_nombre.trim()) {
        return res.status(400).json({ mensaje: 'El DNI debe verificarse (consulta RENIEC) antes de registrar la venta' });
      }
    }

    // ─── Validaciones previas (fuera de transacción, en centavos exactos) ────
    let montoTotalPrevCentavos = 0;
    for (const item of items) {
      const producto = await Producto.findByPk(item.producto_id);
      if (!producto || !producto.activo) {
        return res.status(400).json({ mensaje: 'Producto no encontrado o inactivo' });
      }

      const cantidadBase = Number(item.cantidad);

      if (producto.stock < cantidadBase) {
        return res.status(400).json({ mensaje: `Stock insuficiente para: ${producto.nombre}` });
      }
      // Es ilegal vender producto vencido: el stock "vigente" excluye lotes
      // ya vencidos, aunque el stock total del producto los siga contando.
      const stockVigente = await calcularStockVigente(item.producto_id);
      if (stockVigente < cantidadBase) {
        return res.status(400).json({ mensaje: `"${producto.nombre}" tiene stock vencido: solo hay ${stockVigente} unidad(es) vigente(s) disponible(s). Da de baja el lote vencido para continuar.` });
      }
      const precioUnitarioCentavos = aCentavos(producto.precio);
      montoTotalPrevCentavos += precioUnitarioCentavos * cantidadBase;
    }

    if (montoTotalPrevCentavos > MAX_DECIMAL_10_2_CENTAVOS) {
      return res.status(400).json({ mensaje: 'El monto total de la venta excede el límite permitido' });
    }

    let montoRecibidoCentavos = null;
    if (metodo_pago === 'Efectivo') {
      const parsedRecibido = parsearMontoEstricto(monto_recibido, {
        min: 0,
        max: MAX_MONTO_RECIBIDO,
        permitirCero: true,
        maxDecimales: 2,
      });
      if (!parsedRecibido.ok) {
        return res.status(400).json({ mensaje: 'Monto recibido inválido' });
      }
      montoRecibidoCentavos = parsedRecibido.centavos;

      if (montoRecibidoCentavos < montoTotalPrevCentavos) {
        return res.status(400).json({ mensaje: 'Monto recibido insuficiente' });
      }

      const vueltoPrevCentavos = montoRecibidoCentavos - montoTotalPrevCentavos;
      if (vueltoPrevCentavos > 0) {
        const disponiblePrevCentavos = await efectivoDisponibleEnTurnoCentavos(turnoActivo.id);
        if (disponiblePrevCentavos < vueltoPrevCentavos) {
          return res.status(400).json({
            mensaje: `Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/ ${centavosADecimalString(disponiblePrevCentavos)}, vuelto necesario: S/ ${centavosADecimalString(vueltoPrevCentavos)}. Registra un ingreso en Caja antes de continuar.`,
          });
        }
      }
    }

    const ventaCompleta = await sequelize.transaction(async (t) => {
      // Re-verifica el turno con bloqueo de fila dentro de la transacción:
      // cubre la ventana entre la validación previa (arriba) y este punto,
      // por si el mismo vendedor cerró su turno desde otra pestaña/petición
      // justo en el medio (evita una venta "huérfana" sin turno real).
      const turno = await Turno.findOne({
        where: { id: turnoActivo.id, usuario_id: req.usuario.id, estado: 'Abierto' },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 400, mensaje: MSG_SIN_TURNO };
      }

      let montoTotalCentavos = 0;
      const detallesData = [];

      const itemsOrdenados = [...items].sort((a, b) => Number(a.producto_id) - Number(b.producto_id));
      for (const item of itemsOrdenados) {
        const producto = await Producto.findByPk(item.producto_id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!producto || !producto.activo) throw { status: 400, mensaje: 'Producto no encontrado o inactivo' };

        const cantidadBase = Number(item.cantidad);

        if (producto.stock < cantidadBase) throw { status: 400, mensaje: `Stock insuficiente para: ${producto.nombre}` };
        const precioUnitarioCentavos = aCentavos(producto.precio);
        const subtotalCentavos = precioUnitarioCentavos * cantidadBase;
        montoTotalCentavos += subtotalCentavos;

        detallesData.push({
          producto_id:     Number(item.producto_id),
          cantidad:        cantidadBase,
          precio_unitario: centavosADecimalString(precioUnitarioCentavos),
          subtotal:        centavosADecimalString(subtotalCentavos),
        });
      }

      if (montoTotalCentavos > MAX_DECIMAL_10_2_CENTAVOS) {
        throw { status: 400, mensaje: 'El monto total de la venta excede el límite permitido' };
      }

      if (metodo_pago === 'Efectivo' && montoRecibidoCentavos < montoTotalCentavos) {
        throw { status: 400, mensaje: 'Monto recibido insuficiente' };
      }

      const vueltoCentavos = metodo_pago === 'Efectivo'
        ? montoRecibidoCentavos - montoTotalCentavos
        : null;

      // Reverifica el efectivo disponible ya con el turno bloqueado (cubre la
      // ventana entre el pre-chequeo de arriba y este punto, por si otra
      // venta en efectivo del mismo turno se coló en el medio).
      if (metodo_pago === 'Efectivo' && vueltoCentavos > 0) {
        const disponibleCentavos = await efectivoDisponibleEnTurnoCentavos(turno.id, t);
        if (disponibleCentavos < vueltoCentavos) {
          throw {
            status: 400,
            mensaje: `Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/ ${centavosADecimalString(disponibleCentavos)}, vuelto necesario: S/ ${centavosADecimalString(vueltoCentavos)}. Registra un ingreso en Caja antes de continuar.`,
          };
        }
      }

      const esYapeVerificado = metodo_pago === 'Yape' && yape_verificado === true;

      // Correlativo real por serie: cada tipo de comprobante lleva su propio
      // contador atómico en Configuracion, incrementado bajo lock dentro de
      // esta misma transacción.
      let config = await Configuracion.findByPk(1, { transaction: t, lock: t.LOCK.UPDATE });
      if (!config) {
        config = await Configuracion.create({ id: 1 }, { transaction: t });
      }
      const campoCorrelativo = tipoComprobanteFinal === 'Factura' ? 'correlativo_factura' : 'correlativo_boleta';
      config[campoCorrelativo] = (config[campoCorrelativo] || 0) + 1;
      await config.save({ transaction: t });

      let clienteFinalId = null;
      if (dniPresente) {
        const [clienteRow] = await Cliente.findOrCreate({
          where: { dni: cliente_dni },
          defaults: { nombre: cliente_nombre.trim() },
          transaction: t,
        });
        clienteFinalId = clienteRow.id;
      }

      const montoTotalDecimal = centavosADecimalString(montoTotalCentavos);
      const nuevaVenta = await Venta.create({
        usuario_id:           req.usuario.id,
        cliente_id:           clienteFinalId,
        turno_id:             turno.id,
        metodo_pago,
        monto_total:          montoTotalDecimal,
        monto_recibido:       metodo_pago === 'Efectivo' ? centavosADecimalString(montoRecibidoCentavos) : null,
        monto_yape:           metodo_pago === 'Yape' ? montoTotalDecimal : null,
        vuelto:               metodo_pago === 'Efectivo' ? centavosADecimalString(vueltoCentavos) : null,
        tipo_comprobante:     tipoComprobanteFinal,
        numero_comprobante:   config[campoCorrelativo],
        serie_comprobante:    tipoComprobanteFinal === 'Factura' ? config.serie_factura : config.serie_boleta,
        cliente_dni:          dniPresente ? cliente_dni : null,
        cliente_ruc:          tipoComprobanteFinal === 'Factura' ? cliente_ruc : null,
        cliente_razon_social: razonSocialFinal,
        cliente_direccion:    direccionFinal,
        yape_verificado:      esYapeVerificado,
        yape_verificado_por:  esYapeVerificado ? req.usuario.id : null,
        yape_verificado_en:   esYapeVerificado ? new Date() : null,
        referencia_pago:      metodo_pago === 'Yape' ? (referencia_pago || null) : null,
        idempotency_key:      idempotencyKey,
      }, { transaction: t });

      const detalles = await DetalleVenta.bulkCreate(
        detallesData.map((d) => ({ ...d, venta_id: nuevaVenta.id })),
        { transaction: t, returning: true }
      );

      // Descontar stock de los lotes en orden FEFO (primero vence, primero sale).
      for (const detalle of detalles) {
        await consumirStockFIFO({
          producto_id: detalle.producto_id,
          cantidad:    detalle.cantidad,
          tipo:        'Venta',
          referencia:  { detalle_venta_id: detalle.id },
          soloVigente: true,
        }, t);
      }

      await MovimientoCaja.create({
        turno_id:    turno.id,
        tipo:        'Venta',
        descripcion: `Venta #${nuevaVenta.id}`,
        metodo:      metodo_pago === 'Efectivo' ? 'Efectivo' : 'Yape',
        monto:       montoTotalDecimal,
        venta_id:    nuevaVenta.id,
        usuario_id:  req.usuario.id,
      }, { transaction: t });

      // Lectura final dentro de la transacción (antes del commit) para evitar
      // responder 500 cuando el cobro y el stock ya quedaron confirmados (H-VEN-01).
      return Venta.findByPk(nuevaVenta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    });

    return res.status(201).json(presentarVenta(ventaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    if (idempotencyKey && esErrorUniqueIdempotency(err)) {
      const ventaExistente = await Venta.findOne({
        where: { idempotency_key: idempotencyKey },
        include: INCLUDE_VENTA,
      });
      if (ventaExistente) {
        if (ventaExistente.usuario_id !== req.usuario.id) {
          return res.status(409).json({
            mensaje: 'La clave de idempotencia ya fue utilizada por otro usuario',
          });
        }
        return res.status(200).json({
          ...presentarVenta(ventaExistente),
          idempotente: true,
        });
      }
      return res.status(409).json({
        mensaje: 'La clave de idempotencia ya fue utilizada',
      });
    }
    // Cubre la ventana de carrera entre el pre-chequeo de arriba y el commit
    // de la transacción (dos ventas con el mismo N° de autorización enviadas
    // casi al mismo tiempo).
    if (esErrorUniqueReferencia(err)) {
      return res.status(400).json({ mensaje: 'El N° de autorización ya fue registrado en otra venta' });
    }
    console.error('Error en registrar venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listar = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, metodo_pago, estado, pagina, limite } = req.query;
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
      where.createdAt = {
        [Op.gte]: inicioDiaPeru(fecha_inicio),
        [Op.lt]: finDiaPeruExclusivo(fecha_hasta),
      };
    } else if (fecha_inicio) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.createdAt = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (metodo_pago) {
      if (!METODOS_PAGO_VALIDOS.includes(metodo_pago)) {
        return res.status(400).json({ mensaje: 'El método de pago debe ser Efectivo o Yape' });
      }
      where.metodo_pago = metodo_pago;
    }

    if (estado) {
      if (!ESTADOS_VENTA_VALIDOS.includes(estado)) {
        return res.status(400).json({ mensaje: 'El estado debe ser Completada o Anulada' });
      }
      where.estado = estado;
    }

    // Un Vendedor solo ve sus propias ventas; Administrador/Gerente ven todas.
    if (req.usuario.rol === 'Vendedor') {
      where.usuario_id = req.usuario.id;
    }

    const page = Math.max(1, parseInt(pagina, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(limite, 10) || 25));
    const offset = (page - 1) * limit;

    const { count, rows } = await Venta.findAndCountAll({
      where,
      include: INCLUDE_VENTA,
      distinct: true,
      order: [['createdAt', 'DESC']],
      limit,
      offset,
    });

    return res.status(200).json({
      data: presentarLista(rows),
      pagination: {
        total: count,
        pagina: page,
        limite: limit,
        totalPaginas: Math.ceil(count / limit),
      },
    });
  } catch (err) {
    console.error('Error en listar ventas:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const obtener = async (req, res) => {
  try {
    const ventaId = parsearIdPositivo(req.params.id);
    if (!ventaId) {
      return res.status(400).json({ mensaje: 'ID de venta inválido' });
    }

    const venta = await Venta.findByPk(ventaId, {
      include: INCLUDE_VENTA,
    });

    if (!venta) {
      return res.status(404).json({ mensaje: 'Venta no encontrada' });
    }

    if (req.usuario.rol === 'Vendedor' && venta.usuario_id !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes acceso a esta venta' });
    }

    return res.status(200).json(presentarVenta(venta));
  } catch (err) {
    console.error('Error en obtener venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const verificarYape = async (req, res) => {
  try {
    const ventaId = parsearIdPositivo(req.params.id);
    if (!ventaId) {
      return res.status(400).json({ mensaje: 'ID de venta inválido' });
    }

    const venta = await Venta.findByPk(ventaId);

    if (!venta) {
      return res.status(404).json({ mensaje: 'Venta no encontrada' });
    }

    if (venta.metodo_pago !== 'Yape') {
      return res.status(400).json({ mensaje: 'La venta no es de tipo Yape' });
    }

    if (venta.yape_verificado) {
      return res.status(400).json({ mensaje: 'El Yape ya fue verificado anteriormente' });
    }

    venta.yape_verificado = true;
    venta.yape_verificado_por = req.usuario.id;
    venta.yape_verificado_en = new Date();
    await venta.save();

    const ventaCompleta = await Venta.findByPk(venta.id, {
      include: INCLUDE_VENTA,
    });

    return res.status(200).json(presentarVenta(ventaCompleta));
  } catch (err) {
    console.error('Error en verificarYape:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const anular = async (req, res) => {
  try {
    const ventaId = parsearIdPositivo(req.params.id);
    if (!ventaId) {
      return res.status(400).json({ mensaje: 'ID de venta inválido' });
    }

    const { motivo, detalles: decisiones } = req.body;

    if (typeof motivo !== 'string' || !motivo.trim()) {
      return res.status(400).json({ mensaje: 'El motivo de anulación es obligatorio' });
    }
    const motivoLimpio = motivo.trim();
    if (motivoLimpio.length > 255) {
      return res.status(400).json({ mensaje: 'El motivo de anulación no puede superar los 255 caracteres' });
    }

    const venta = await Venta.findByPk(ventaId, {
      include: [{ association: 'detalles' }],
    });
    if (!venta) {
      return res.status(404).json({ mensaje: 'Venta no encontrada' });
    }
    if (venta.estado === 'Anulada') {
      return res.status(400).json({ mensaje: 'La venta ya fue anulada' });
    }

    // Anular también sirve como devolución de cliente: por cada producto de
    // la venta hay que decidir si vuelve a stock vendible (ej. error de
    // cobro) o no (ej. dañado/vencido) — en ese último caso se exige un
    // motivo del catálogo de Bajas de Inventario, porque se va a generar una
    // baja real para que la pérdida aparezca en reportes de mermas.
    if (!Array.isArray(decisiones)) {
      return res.status(400).json({ mensaje: 'Debes indicar si cada producto de la venta vuelve a stock' });
    }
    const decisionPorDetalle = new Map(decisiones.map((d) => [Number(d.id), d]));
    for (const detalle of venta.detalles) {
      const decision = decisionPorDetalle.get(detalle.id);
      if (!decision) {
        return res.status(400).json({ mensaje: `Falta indicar si el producto de la línea #${detalle.id} vuelve a stock` });
      }
      if (decision.reponer_stock === false && !MOTIVOS_PERDIDA_DEVOLUCION.includes(decision.motivo_perdida)) {
        return res.status(400).json({ mensaje: 'El motivo de la pérdida no es válido para un producto que no vuelve a stock' });
      }
    }

    const movimientoVenta = await MovimientoCaja.findOne({ where: { venta_id: venta.id, tipo: 'Venta' } });
    if (!movimientoVenta) {
      return res.status(400).json({ mensaje: 'No se puede anular: la venta no tiene un turno de caja asociado' });
    }

    const descripcionAnulacion = `Anulación venta #${venta.id}: ${motivoLimpio}`.slice(0, 255);

    const ventaCompleta = await sequelize.transaction(async (t) => {
      // Bloqueo de fila sobre Turno primero (mismo orden que registrar/cerrar
      // para evitar deadlocks) y antes de verificar estado o insertar el
      // movimiento de anulación (CHG-05).
      const turnoLock = await Turno.findByPk(movimientoVenta.turno_id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turnoLock || turnoLock.estado !== 'Abierto') {
        throw { status: 400, mensaje: 'Solo se pueden anular ventas del turno de caja actualmente abierto' };
      }

      // Relee y bloquea la venta dentro de la transacción: cubre la ventana
      // entre el chequeo de arriba y este punto, por si otra anulación de la
      // misma venta se coló en el medio.
      const ventaLock = await Venta.findByPk(venta.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!ventaLock) {
        throw { status: 404, mensaje: 'Venta no encontrada' };
      }
      if (ventaLock.estado === 'Anulada') {
        throw { status: 400, mensaje: 'La venta ya fue anulada' };
      }

      for (const detalle of venta.detalles) {
        const decision = decisionPorDetalle.get(detalle.id);
        if (decision.reponer_stock === false) {
          const bajaCreada = await BajaInventario.create({
            producto_id: detalle.producto_id,
            cantidad: detalle.cantidad,
            motivo: decision.motivo_perdida,
            motivo_detalle: decision.motivo_perdida_detalle?.trim() || null,
            usuario_id: req.usuario.id,
            venta_id: venta.id,
          }, { transaction: t });
          await revertirConsumo({ tipo: 'Venta', referencia_id: detalle.id, reponerStock: false, bajaId: bajaCreada.id }, t);
        } else {
          await revertirConsumo({ tipo: 'Venta', referencia_id: detalle.id }, t);
        }
      }

      ventaLock.estado = 'Anulada';
      ventaLock.motivo_anulacion = motivoLimpio;
      ventaLock.anulado_por = req.usuario.id;
      ventaLock.anulado_en = new Date();
      await ventaLock.save({ transaction: t });

      await MovimientoCaja.create({
        turno_id:    turnoLock.id,
        tipo:        'Anulacion',
        descripcion: descripcionAnulacion,
        metodo:      movimientoVenta.metodo,
        monto:       movimientoVenta.monto,
        venta_id:    venta.id,
        usuario_id:  req.usuario.id,
      }, { transaction: t });

      // Lectura final dentro de la transacción antes del commit (H-VEN-01).
      return Venta.findByPk(venta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    });

    return res.status(200).json(presentarVenta(ventaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al anular venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { registrar, listar, obtener, verificarYape, anular };
