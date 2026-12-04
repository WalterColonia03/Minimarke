const { identidadVerificada, MENSAJE_VERIFICACION } = require('../services/identidadBoleta.service');
/**
 * server/controllers/flow.controller.js
 *
 * Controlador de pagos digitales vía Pasarela Flow Perú (web.flow.cl/es-pe/):
 * - Jamás confía en la redirección del navegador ni en parámetros enviados por el cliente
 *   para dar por pagada una venta; siempre verifica `payment/getStatus` server-to-server.
 * - Mantiene las mismas invariantes de inventario, turnos, Art. 8.3.10 SUNAT,
 *   RUC Módulo 11 (ACTIVO/HABIDO), snapshots inmutables y Ley N.° 29733 que Ventas.
 * - Soporta webhooks públicos idempotentes y manejo explícito de estado `Conflicto`
 *   con reembolso auditado cuando stock o turno cambian durante el checkout del cliente.
 */

const crypto = require('node:crypto');
const { Op } = require('sequelize');
const {
  sequelize,
  PagoFlow,
  Venta,
  DetalleVenta,
  Producto,
  Cliente,
  Turno,
  MovimientoCaja,
  Configuracion,
} = require('../models');
const flowService = require('../services/flow.service');
const mercadoPago = require('../services/mercadoPago.service');
const reembolsosMercadoPago = require('../services/reembolsoMercadoPago.service');
const { consumirStockFIFO, calcularStockVigente } = require('../services/inventario.service');
const { consultarRucSunat } = require('../services/consulta.service');
const { validarIdentificacionAdquirenteBoleta } = require('../utils/caja');
const { validarRucPeru } = require('../utils/ruc');
const {
  MAX_DECIMAL_10_2,
  aCentavos,
  centavosADecimalString,
} = require('../utils/dinero');
const { registrarAuditoria } = require('../services/auditoria.service');
const {
  INCLUDE_VENTA,
  TIPOS_COMPROBANTE_VALIDOS,
  MSG_SIN_TURNO,
  MSG_FACTURA_NO_HABILITADA,
  parsearIdPositivo,
  extraerIdempotencyKey,
  tieneValorTexto,
  serializarVenta,
} = require('./venta.controller');

const MAX_DECIMAL_10_2_CENTAVOS = aCentavos(MAX_DECIMAL_10_2);
const REGEX_TOKEN_FLOW = /^[A-Za-z0-9_-]{8,128}$/;
const reembolsos = require('../services/reembolsoFlow.service');

const esTokenFlowValido = (token) => typeof token === 'string' && REGEX_TOKEN_FLOW.test(token.trim());

const obtenerBaseUrlRequest = (req) => {
  const protoHeader = typeof req.headers?.['x-forwarded-proto'] === 'string'
    ? req.headers['x-forwarded-proto'].split(',')[0].trim()
    : '';
  const proto = protoHeader || req.protocol || 'http';
  const host = (typeof req.get === 'function' ? req.get('host') : null) || '127.0.0.1:3000';
  return `${proto}://${host}`;
};

const opcionesFlowDesdeRequest = (req) =>
  process.env.NODE_ENV === 'test'
    ? { mockMode: req?.get ? req.get('x-test-flow-mode') : undefined }
    : {};

const serializarPagoFlow = (pago) => ({
  id: pago.id,
  usuario_id: pago.usuario_id,
  turno_id: pago.turno_id,
  venta_id: pago.venta_id || null,
  en_espera_desde: pago.en_espera_desde,
  venta_alternativa_id: pago.venta_alternativa_id,
  commerce_order: pago.commerce_order,
  flow_token: pago.flow_token,
  flow_order: pago.flow_order || null,
  proveedor_pago: pago.proveedor_pago || 'Flow',
  checkout_url: pago.checkout_url,
  monto: parseFloat(pago.monto),
  moneda: pago.moneda,
  tipo_comprobante: pago.payload_venta?.tipo_comprobante || null,
  estado: pago.estado,
  flow_status: pago.flow_status ?? null,
  flow_medio_pago: pago.flow_medio_pago || null,
  motivo_conflicto: pago.motivo_conflicto || null,
  flow_reembolso_id: pago.flow_reembolso_id || null,
  flow_reembolso_estado: pago.flow_reembolso_estado || null,
  confirmado_en: pago.confirmado_en || null,
  createdAt: pago.createdAt,
  updatedAt: pago.updatedAt,
});

const mensajeCarritoDistinto = 'El carrito o los datos del comprobante cambiaron. Resuelve el cobro anterior antes de generar otro.';

function coincideCarritoMercadoPago(pago, body) {
  if (pago.proveedor_pago !== 'MercadoPago') return true;
  const itemsGuardados = pago.payload_venta?.items ?? [];
  const items = body?.items;
  const tipo = body?.tipo_comprobante || 'Boleta';
  const cantidades = new Map(itemsGuardados.map(item => [item.producto_id, item.cantidad]));
  const ids = new Set();
  const coincide = Array.isArray(items) && items.length === cantidades.size && items.every(item => {
    const id = parsearIdPositivo(item?.producto_id);
    if (!id || ids.has(id)) return false;
    ids.add(id);
    const cantidad = item?.cantidad;
    return (typeof cantidad === 'string' || typeof cantidad === 'number') &&
      cantidades.get(id) === Number(cantidad);
  });
  if (!coincide || tipo !== pago.payload_venta?.tipo_comprobante) return false;

  const texto = valor => typeof valor === 'string' ? valor.trim() : '';
  if (tipo === 'Factura') {
    return pago.payload_venta.factura_ruc === texto(body.cliente_ruc);
  }

  const identificacion = pago.payload_venta.identificacion_boleta;
  return (identificacion?.cliente_tipo_doc || '') === texto(body.cliente_tipo_doc) &&
    (identificacion?.cliente_doc || '') === (texto(body.cliente_doc) || texto(body.cliente_dni)) &&
    (identificacion?.cliente_nombres || '') === texto(body.cliente_nombres) &&
    (identificacion?.cliente_apellidos || '') === texto(body.cliente_apellidos) &&
    Boolean(identificacion?.identificacion_solicitada) === Boolean(body.identificacion_solicitada);
}

// ─── GET /api/pagos/flow/config ──────────────────────────────────────────────
const obtenerConfig = async (req, res) => {
  try {
    const cobrosHistoricos = req.app.locals.cobrosHistoricos;
    const usarMercadoPago = process.env.MP_CHECKOUT_ENABLED === 'true';
    const pendiente = await PagoFlow.findOne({
      where: { usuario_id: req.usuario.id, proveedor_pago: 'MercadoPago', en_espera_desde: null, estado: { [Op.in]: ['Pendiente', 'Conflicto'] } },
      order: [['id', 'DESC']],
    });
    const revision = {};
    if (req.query.revision === '1') {
      const supervisor = ['Administrador', 'Gerente', 'SuperAdmin'].includes(req.usuario.rol);
      const comunes = {
        proveedor_pago: 'MercadoPago',
        [Op.or]: [{ en_espera_desde: { [Op.ne]: null } }, { venta_alternativa_id: { [Op.ne]: null } }],
      };
      const atributos = ['id', 'usuario_id', 'turno_id', 'venta_id', 'venta_alternativa_id', 'estado',
        'monto', 'flow_token', 'motivo_conflicto', 'en_espera_desde', 'flow_reembolso_estado'];
      const abiertas = ['Pendiente', 'Conflicto', 'ReembolsoPendiente'];
      const buscar = (estado, limit) => PagoFlow.findAll({
        where: { ...comunes, estado }, attributes: atributos, order: [['id', 'DESC']], limit, raw: true,
      });
      const turnoPropio = await Turno.findOne({ where: { usuario_id: req.usuario.id, estado: 'Abierto' }, attributes: ['id'] });
      const activas = await buscar({ [Op.in]: abiertas });
      const recientes = await buscar({ [Op.notIn]: abiertas }, 50);
      revision.ordenes_en_espera = [...activas, ...recientes].map(({ flow_token, ...pago }) => ({
        ...pago,
        puede_cambiar_medio: pago.usuario_id === req.usuario.id && pago.turno_id === turnoPropio?.id &&
          !pago.venta_alternativa_id && ['Pendiente', 'Anulado'].includes(pago.estado),
        ...(supervisor || pago.usuario_id === req.usuario.id ? { flow_token } : {}),
      }));
    }
    if (req.query.revision === '1' && ['Administrador', 'Gerente', 'SuperAdmin'].includes(req.usuario.rol)) {
      revision.conflictos = await PagoFlow.findAll({
        where: { proveedor_pago: 'MercadoPago', estado: 'Conflicto', venta_id: null },
        attributes: ['id', 'turno_id', 'flow_token', 'monto', 'motivo_conflicto', 'flow_reembolso_estado'],
        order: [['id', 'ASC']],
      });
    }
    if (cobrosHistoricos && !pendiente && !usarMercadoPago) {
      return res.status(200).json({
        ...flowService.obtenerConfigPublicaFlow(opcionesFlowDesdeRequest(req)),
        cobros_historicos: true,
        ...revision,
      });
    }
    return res.status(200).json({
      habilitado: usarMercadoPago && mercadoPago.configurado(),
      cobros_historicos: cobrosHistoricos, moneda: 'PEN', proveedor_pago: 'MercadoPago',
      ambiente: process.env.MP_ENVIRONMENT === 'production' ? 'produccion' : 'sandbox',
      orden_abierta: pendiente ? serializarPagoFlow(pendiente) : null,
      ...revision,
    });
  } catch (err) {
    console.error('Error en obtenerConfig Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── POST /api/pagos/flow/crear ──────────────────────────────────────────────
const crearOrden = async (req, res) => {
  let idempotencyKey = null;
  const usarMercadoPago = process.env.MP_CHECKOUT_ENABLED === 'true';
  const cobrosHistoricos = req.app.locals.cobrosHistoricos;
  const emailEnviado = req.body?.email_pagador;
  const emailPagadorFinal = typeof emailEnviado === 'string' ? emailEnviado.trim().toLowerCase() || null : null;
  try {
    if ((emailEnviado != null && typeof emailEnviado !== 'string') ||
        (emailPagadorFinal && !reembolsos.correoValido(emailPagadorFinal))) {
      return res.status(400).json({ mensaje: 'Revisa el formato del correo del comprador.' });
    }

    const idemp = extraerIdempotencyKey(req);
    if (!idemp.ok) {
      return res.status(400).json({ mensaje: idemp.error });
    }
    idempotencyKey = idemp.key;

    if (idempotencyKey) {
      const existente = await PagoFlow.findOne({ where: { idempotency_key: idempotencyKey } });
      if (existente) {
        if (existente.usuario_id !== req.usuario.id) {
          return res.status(409).json({
            mensaje: 'La clave de idempotencia ya fue utilizada por otro usuario',
          });
        }
        if (existente.email_pagador !== emailPagadorFinal || existente.email_pagador_explicito !== Boolean(emailPagadorFinal)) {
          return res.status(409).json({ mensaje: 'La orden existente tiene otro destinatario. Genera una nueva orden.' });
        }
        if (!coincideCarritoMercadoPago(existente, req.body)) {
          return res.status(409).json({ mensaje: mensajeCarritoDistinto });
        }
        if (existente.proveedor_pago === 'MercadoPago' && !existente.mp_order_id && existente.estado === 'Pendiente') {
          return res.status(200).json(serializarPagoFlow(await enviarOrdenMercadoPago(existente)));
        }
        return res.status(200).json({
          ...serializarPagoFlow(existente),
          idempotente: true,
        });
      }
    }

    if (!usarMercadoPago && !cobrosHistoricos) {
      return res.status(503).json({ mensaje: 'Mercado Pago no está habilitado para cobros nuevos.' });
    }
    if (!usarMercadoPago && !emailPagadorFinal) {
      return res.status(400).json({ mensaje: 'Ingresa el correo del comprador para el cobro digital.' });
    }
    if (usarMercadoPago && !mercadoPago.configurado()) {
      return res.status(503).json({ mensaje: 'Mercado Pago aún no está configurado en el servidor.' });
    }

    const {
      items,
      tipo_comprobante,
      cliente_dni,
      cliente_nombre,
      cliente_tipo_doc,
      cliente_doc,
      cliente_apellidos,
      cliente_nombres,
      identificacion_solicitada,
      cliente_ruc,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ mensaje: 'La venta debe tener al menos un producto' });
    }

    const tipoComprobanteFinal =
      tipo_comprobante === undefined || tipo_comprobante === null || tipo_comprobante === ''
        ? 'Boleta'
        : tipo_comprobante;

    if (!TIPOS_COMPROBANTE_VALIDOS.includes(tipoComprobanteFinal)) {
      return res.status(400).json({ mensaje: 'El tipo de comprobante debe ser Boleta o Factura' });
    }

    if (tipoComprobanteFinal === 'Factura') {
      const configPre = await Configuracion.findByPk(1);
      if (configPre && configPre.emite_factura === false) {
        return res.status(400).json({ mensaje: MSG_FACTURA_NO_HABILITADA });
      }
    }

    const boletaIdPresente =
      tieneValorTexto(cliente_dni) ||
      tieneValorTexto(cliente_doc) ||
      tieneValorTexto(cliente_tipo_doc) ||
      tieneValorTexto(cliente_apellidos) ||
      tieneValorTexto(cliente_nombres);
    const rucPresente = tieneValorTexto(cliente_ruc);

    if (boletaIdPresente && rucPresente) {
      return res.status(400).json({ mensaje: 'No se puede combinar DNI/documento de boleta y RUC en el mismo comprobante' });
    }
    if (tipoComprobanteFinal === 'Factura' && boletaIdPresente) {
      return res.status(400).json({ mensaje: 'Una Factura no acepta DNI de cliente; envía únicamente un RUC válido' });
    }
    if (tipoComprobanteFinal === 'Boleta' && rucPresente) {
      return res.status(400).json({ mensaje: 'Una Boleta no acepta RUC de cliente; selecciona Factura o envía DNI/CE/Pasaporte' });
    }

    const turnoActivo = await Turno.findOne({
      where: { usuario_id: req.usuario.id, estado: 'Abierto' },
    });
    if (!turnoActivo) {
      return res.status(400).json({ mensaje: MSG_SIN_TURNO });
    }

    const productosVistos = new Set();
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ mensaje: 'Cada item debe tener un producto válido' });
      }
      const productoIdNum = parsearIdPositivo(item.producto_id);
      if (!productoIdNum) {
        return res.status(400).json({ mensaje: 'Cada item debe tener un producto válido' });
      }
      if (productosVistos.has(productoIdNum)) {
        return res.status(400).json({
          mensaje: 'No se permiten productos duplicados en la misma venta; agrupa las cantidades en una sola línea.',
        });
      }
      productosVistos.add(productoIdNum);
      const cantidadNum = Number(item.cantidad);
      if (typeof item.cantidad === 'boolean' || !Number.isInteger(cantidadNum) || cantidadNum < 1) {
        return res.status(400).json({ mensaje: 'La cantidad de cada item debe ser un número entero mayor a 0' });
      }
    }

    let montoTotalCentavos = 0;
    const itemsCongelados = [];
    const itemsOrdenados = [...items].sort((a, b) => Number(a.producto_id) - Number(b.producto_id));

    for (const item of itemsOrdenados) {
      const producto = await Producto.findByPk(item.producto_id);
      if (!producto || !producto.activo) {
        return res.status(400).json({ mensaje: 'Producto no encontrado o inactivo' });
      }
      const cantidadBase = Number(item.cantidad);
      if (producto.stock < cantidadBase) {
        return res.status(400).json({ mensaje: `Stock insuficiente para: ${producto.nombre}` });
      }
      const stockVigente = await calcularStockVigente(item.producto_id);
      if (stockVigente < cantidadBase) {
        return res.status(400).json({
          mensaje: `"${producto.nombre}" tiene stock vencido: solo hay ${stockVigente} unidad(es) vigente(s) disponible(s). Da de baja el lote vencido para continuar.`,
        });
      }
      const precioUnitarioCentavos = aCentavos(producto.precio);
      const subtotalCentavos = precioUnitarioCentavos * cantidadBase;
      montoTotalCentavos += subtotalCentavos;
      itemsCongelados.push({
        producto_id: Number(item.producto_id),
        cantidad: cantidadBase,
        precio_unitario_centavos: precioUnitarioCentavos,
        subtotal_centavos: subtotalCentavos,
        producto_nombre_snapshot: producto.nombre || null,
        producto_marca_snapshot: producto.marca || null,
      });
    }

    if (montoTotalCentavos <= 0 || montoTotalCentavos > MAX_DECIMAL_10_2_CENTAVOS) {
      return res.status(400).json({ mensaje: 'El monto total de la venta excede el límite permitido o es inválido' });
    }

    let identificacionBoleta = null;
    if (tipoComprobanteFinal === 'Boleta') {
      identificacionBoleta = validarIdentificacionAdquirenteBoleta({
        totalCentavos: montoTotalCentavos,
        identificacion_solicitada,
        cliente_tipo_doc,
        cliente_doc,
        cliente_dni,
        cliente_apellidos,
        cliente_nombres,
        cliente_nombre,
      });
      if (!identificacionBoleta.ok) {
        return res.status(400).json({ mensaje: identificacionBoleta.error });
      }
      if (!identidadVerificada(req, identificacionBoleta)) {
        return res.status(400).json({ mensaje: MENSAJE_VERIFICACION, codigo: 'IDENTIDAD_NO_VERIFICADA' });
      }
    }

    let razonSocialFinal = null;
    let direccionFinal = null;
    const rucLimpio = typeof cliente_ruc === 'string' ? cliente_ruc.trim() : '';

    if (tipoComprobanteFinal === 'Factura') {
      const validRuc = validarRucPeru(rucLimpio);
      if (!validRuc.ok) {
        return res.status(400).json({ mensaje: validRuc.error });
      }
      const opcionesSunat = process.env.NODE_ENV === 'test'
        ? { mockMode: req.get('x-test-sunat-mode') }
        : {};
      let datosRuc;
      try {
        datosRuc = await consultarRucSunat(rucLimpio, opcionesSunat);
      } catch (err) {
        return res.status(err.status || 502).json({ mensaje: err.mensaje || 'No se pudo verificar el RUC con SUNAT' });
      }
      const estadoSunat = typeof datosRuc?.estado === 'string' ? datosRuc.estado.trim().toUpperCase() : '';
      const condicionSunat = typeof datosRuc?.condicion === 'string' ? datosRuc.condicion.trim().toUpperCase() : '';
      if (estadoSunat !== 'ACTIVO') {
        return res.status(400).json({ mensaje: `RUC no habilitado en SUNAT (estado: ${datosRuc?.estado || 'SIN ESTADO'})` });
      }
      if (condicionSunat !== 'HABIDO') {
        return res.status(400).json({ mensaje: `RUC con domicilio no acreditado en SUNAT (condición: ${datosRuc?.condicion || 'SIN CONDICIÓN'})` });
      }
      razonSocialFinal = datosRuc.razon_social || null;
      direccionFinal = datosRuc.direccion || null;
    }

    const moneda = usarMercadoPago ? 'PEN' : flowService.obtenerMonedaConfigurada();
    const montoDecimal = centavosADecimalString(montoTotalCentavos);
    const commerceOrder = `MMK-${turnoActivo.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`.slice(0, 64);

    const baseUrl = obtenerBaseUrlRequest(req);
    const urlConfirmation =
      (typeof process.env.FLOW_URL_CONFIRMATION === 'string' && process.env.FLOW_URL_CONFIRMATION.trim()) ||
      `${baseUrl}/api/pagos/flow/confirmacion`;
    const urlReturn =
      (typeof process.env.FLOW_URL_RETURN === 'string' && process.env.FLOW_URL_RETURN.trim()) ||
      `${baseUrl}/api/pagos/flow/retorno`;

    const resumenProductos = itemsCongelados
      .map((i) => `${i.producto_nombre_snapshot || 'Prod'} x${i.cantidad}`)
      .join(', ')
      .slice(0, 120);

    const payloadVenta = {
      items: itemsCongelados,
      monto_total_centavos: montoTotalCentavos,
      tipo_comprobante: tipoComprobanteFinal,
      identificacion_boleta: identificacionBoleta?.tieneIdentificacion
        ? {
            identificacion_solicitada: Boolean(identificacionBoleta.identificacion_solicitada),
            cliente_tipo_doc: identificacionBoleta.cliente_tipo_doc,
            cliente_doc: identificacionBoleta.cliente_doc,
            cliente_apellidos: identificacionBoleta.cliente_apellidos,
            cliente_nombres: identificacionBoleta.cliente_nombres,
            cliente_nombre: identificacionBoleta.cliente_nombre,
          }
        : null,
      identificacion_solicitada: Boolean(identificacionBoleta?.identificacion_solicitada),
      factura_ruc: tipoComprobanteFinal === 'Factura' ? rucLimpio : null,
      factura_razon_social: razonSocialFinal,
      factura_direccion: direccionFinal,
    };

    const datosPago = {
      usuario_id: req.usuario.id,
      turno_id: turnoActivo.id,
      commerce_order: commerceOrder,
      monto: montoDecimal,
      moneda,
      email_pagador: emailPagadorFinal,
      email_pagador_explicito: Boolean(emailPagadorFinal),
      estado: 'Pendiente',
      flow_status: flowService.STATUS_PENDIENTE,
      idempotency_key: idempotencyKey,
      payload_venta: payloadVenta,
    };
    let pagoCreado;
    if (usarMercadoPago) {
      const reserva = await sequelize.transaction(async t => {
        const turno = await Turno.findByPk(turnoActivo.id, { transaction: t, lock: t.LOCK.UPDATE });
        if (turno?.estado !== 'Abierto') throw { status: 409, mensaje: 'Abre el turno antes de iniciar el cobro.' };
        const anterior = await PagoFlow.findOne({
          where: { turno_id: turno.id, en_espera_desde: null, estado: { [Op.in]: ['Pendiente', 'Conflicto'] } },
          transaction: t,
        });
        if (anterior) throw { status: 409, mensaje: 'Resuelve la orden digital abierta antes de generar otra.' };
        const referencia = crypto.randomUUID();
        return PagoFlow.create({
          ...datosPago, commerce_order: referencia, proveedor_pago: 'MercadoPago',
          flow_token: referencia, checkout_url: '',
        }, { transaction: t });
      });
      pagoCreado = await enviarOrdenMercadoPago(reserva);
    } else {
      const orden = await flowService.crearOrdenPago({
        commerceOrder, subject: `Minimarket - ${resumenProductos || 'Compra'}`,
        currency: moneda, amount: Number(montoDecimal), email: emailPagadorFinal, urlConfirmation, urlReturn,
      }, opcionesFlowDesdeRequest(req));
      pagoCreado = await PagoFlow.create({
        ...datosPago, flow_token: orden.token, flow_order: Number(orden.flowOrder) || null,
        checkout_url: `${orden.url}?token=${encodeURIComponent(orden.token)}`,
      });
    }

    await registrarAuditoria({
      accion: 'flow_pago_iniciado',
      entidad: 'PagoFlow',
      registro_id: String(pagoCreado.id),
      resultado: 'exito',
      req,
      ip: null,
      detalle: `estado=pendiente modulo=ventas`,
    });

    return res.status(201).json(serializarPagoFlow(pagoCreado));
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    if (
      idempotencyKey &&
      err?.name === 'SequelizeUniqueConstraintError'
    ) {
      const existente = await PagoFlow.findOne({ where: { idempotency_key: idempotencyKey } });
      if (existente) {
        if (existente.usuario_id !== req.usuario.id) {
          return res.status(409).json({
            mensaje: 'La clave de idempotencia ya fue utilizada por otro usuario',
          });
        }
        if (existente.email_pagador !== emailPagadorFinal || existente.email_pagador_explicito !== Boolean(emailPagadorFinal)) {
          return res.status(409).json({ mensaje: 'La orden existente tiene otro destinatario. Genera una nueva orden.' });
        }
        if (!coincideCarritoMercadoPago(existente, req.body)) {
          return res.status(409).json({ mensaje: mensajeCarritoDistinto });
        }
        return res.status(200).json({
          ...serializarPagoFlow(existente),
          idempotente: true,
        });
      }
    }
    console.error('Error en crearOrden Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

async function enviarOrdenMercadoPago(reserva) {
  let orden;
  try {
    orden = await mercadoPago.crearOrden({
      referencia: reserva.commerce_order, monto: String(reserva.monto), correo: reserva.email_pagador,
    });
  } catch (err) {
    if (err.definitivo) {
      await PagoFlow.update({ estado: 'Rechazado' }, { where: { id: reserva.id, mp_order_id: null } });
    }
    throw err;
  }
  return reserva.update({ mp_order_id: orden.id, checkout_url: orden.url });
}

// ─── Orquestador compartido server-side (webhook + botón confirmar/polling) ──
const confirmarPagoFlowPorToken = async (token, { req = null, origen = 'pos' } = {}) => {
  const pagoInicial = await PagoFlow.findOne({ where: { flow_token: token } });
  if (!pagoInicial) {
    return { status: 404, body: { mensaje: 'Orden de pago Flow no encontrada' } };
  }

  if (pagoInicial.estado === 'Pagado' && pagoInicial.venta_id) {
    const venta = await Venta.findByPk(pagoInicial.venta_id, { include: INCLUDE_VENTA });
    return {
      status: 200,
      body: {
        estado: 'Pagado',
        idempotente: true,
        pago: serializarPagoFlow(pagoInicial),
        venta: venta ? serializarVenta(venta) : null,
      },
    };
  }

  const revisarAvisoTardio = origen === 'webhook' && pagoInicial.proveedor_pago === 'MercadoPago' &&
    pagoInicial.estado === 'Anulado' && pagoInicial.mp_order_id;
  if (!revisarAvisoTardio && ['Rechazado', 'Anulado', ...reembolsos.estadosReembolso].includes(pagoInicial.estado)) {
    return {
      status: 200,
      body: {
        estado: pagoInicial.estado,
        idempotente: true,
        pago: serializarPagoFlow(pagoInicial),
        venta: null,
      },
    };
  }

  if (pagoInicial.estado === 'Conflicto') {
    return {
      status: 409,
      body: {
        estado: 'Conflicto',
        mensaje: pagoInicial.motivo_conflicto || 'Pago Flow cobrado con conflicto de inventario o turno.',
        pago: serializarPagoFlow(pagoInicial),
        venta: null,
      },
    };
  }

  // Consultar estado oficial directamente a Flow API antes de tomar decisión
  const flowStatus = pagoInicial.proveedor_pago === 'MercadoPago'
    ? mercadoPago.interpretarOrden(await mercadoPago.obtenerOrden(pagoInicial.mp_order_id), pagoInicial)
    : await flowService.obtenerEstadoPago(token, {
    ...opcionesFlowDesdeRequest(req),
    pagoMeta: {
      monto: pagoInicial.monto,
      moneda: pagoInicial.moneda,
      commerce_order: pagoInicial.commerce_order,
      flow_order: pagoInicial.flow_order,
    },
  });

  const txRes = await sequelize.transaction(async (t) => {
    const pago = await PagoFlow.findOne({
      where: { flow_token: token },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!pago) {
      return { status: 404, body: { mensaje: 'Orden de pago Flow no encontrada' } };
    }

    if (pago.estado === 'Pagado' && pago.venta_id) {
      const venta = await Venta.findByPk(pago.venta_id, { include: INCLUDE_VENTA, transaction: t });
      return {
        status: 200,
        body: {
          estado: 'Pagado',
          idempotente: true,
          pago: serializarPagoFlow(pago),
          venta: venta ? serializarVenta(venta) : null,
        },
      };
    }

    // La cancelación pudo confirmarse mientras otra petición consultaba al proveedor.
    if (pago.proveedor_pago === 'MercadoPago' && pago.estado === 'Anulado' &&
        flowStatus.status === flowService.STATUS_PAGADO && !pago.venta_id) {
      await pago.update({
        estado: 'Conflicto',
        flow_status: flowService.STATUS_PAGADO,
        flow_medio_pago: flowStatus.paymentData?.media || null,
        motivo_conflicto: 'Mercado Pago acreditó una orden anulada. Revisa el cobro y solicita el reembolso. No entregues más productos.',
      }, { transaction: t });
      return {
        status: 409,
        auditoria: { accion: 'flow_pago_conflicto', entidad: 'PagoFlow', registro_id: String(pago.id),
          usuario_id: pago.usuario_id, detalle: 'motivo=acreditacion_tardia' },
        body: { estado: 'Conflicto', mensaje: pago.motivo_conflicto, pago: serializarPagoFlow(pago), venta: null },
      };
    }
    if (['Rechazado', 'Anulado', ...reembolsos.estadosReembolso].includes(pago.estado)) {
      return {
        status: 200,
        body: {
          estado: pago.estado,
          idempotente: true,
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    if (pago.estado === 'Conflicto') {
      return {
        status: 409,
        body: {
          estado: 'Conflicto',
          mensaje: pago.motivo_conflicto || 'Pago Flow cobrado con conflicto operativo.',
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    const statusNum = Number(flowStatus?.status);
    const flowOrderNum = Number(flowStatus?.flowOrder) || pago.flow_order || null;
    const medioPagoFlow =
      (typeof flowStatus?.paymentData?.media === 'string' && flowStatus.paymentData.media.trim()) ||
      pago.flow_medio_pago ||
      null;

    if (statusNum === flowService.STATUS_PENDIENTE) {
      pago.flow_status = flowService.STATUS_PENDIENTE;
      if (flowOrderNum && !pago.flow_order) pago.flow_order = flowOrderNum;
      await pago.save({ transaction: t });
      return {
        status: 200,
        body: {
          estado: 'Pendiente',
          ...(flowStatus.esperaPago && {
            permite_espera: req?.app?.locals?.cobrosHistoricos === true,
            mensaje: 'Pago pendiente. El código de pago está generado. Espera la acreditación de Mercado Pago antes de entregar los productos.',
          }),
          ...(flowStatus.permiteReintento && {
            mensaje: 'Mercado Pago rechazó el intento. El cliente puede reintentar en el mismo QR o el vendedor puede cancelar la orden.',
          }),
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    if (statusNum === flowService.STATUS_RECHAZADO) {
      pago.estado = 'Rechazado';
      pago.flow_status = flowService.STATUS_RECHAZADO;
      if (flowOrderNum && !pago.flow_order) pago.flow_order = flowOrderNum;
      await pago.save({ transaction: t });
      return {
        status: 200,
        body: {
          estado: 'Rechazado',
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    if (statusNum === flowService.STATUS_ANULADO) {
      pago.estado = 'Anulado';
      pago.flow_status = flowService.STATUS_ANULADO;
      if (flowOrderNum && !pago.flow_order) pago.flow_order = flowOrderNum;
      await pago.save({ transaction: t });
      return {
        status: 200,
        body: {
          estado: 'Anulado',
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    if (statusNum !== flowService.STATUS_PAGADO) {
      return {
        status: 502,
        body: { mensaje: `Estado desconocido devuelto por pasarela Flow (${String(flowStatus?.status ?? 'null')}).` },
      };
    }

    // Verificación antifraude server-to-server obligatoria (monto, moneda, commerceOrder)
    const ordenCoincide =
      flowStatus?.commerceOrder === undefined ||
      String(flowStatus.commerceOrder) === String(pago.commerce_order);
    const montoRecibidoFlowCentavos = aCentavos(flowStatus?.amount ?? flowStatus?.paymentData?.amount);
    const montoEsperadoCentavos = aCentavos(pago.monto);
    const montoCoincide = montoRecibidoFlowCentavos === montoEsperadoCentavos;
    const monedaFlowRaw = flowStatus?.currency || flowStatus?.paymentData?.currency;
    const monedaCoincide =
      !monedaFlowRaw || String(monedaFlowRaw).trim().toUpperCase() === String(pago.moneda).toUpperCase();

    if (!ordenCoincide || !montoCoincide || !monedaCoincide) {
      const motivoDiscrepancia = !ordenCoincide
        ? 'La orden devuelta por Flow no coincide con el pago registrado'
        : !monedaCoincide
          ? `La moneda de Flow (${String(monedaFlowRaw)}) no coincide con ${pago.moneda}`
          : `El monto pagado en Flow (${centavosADecimalString(montoRecibidoFlowCentavos)}) no coincide con S/ ${centavosADecimalString(montoEsperadoCentavos)}`;

      pago.estado = 'Conflicto';
      pago.flow_status = flowService.STATUS_PAGADO;
      if (flowOrderNum) pago.flow_order = flowOrderNum;
      if (medioPagoFlow) pago.flow_medio_pago = medioPagoFlow.slice(0, 80);
      pago.motivo_conflicto = motivoDiscrepancia.slice(0, 255);
      await pago.save({ transaction: t });

      return {
        status: 409,
        auditoria: {
          accion: 'flow_pago_conflicto',
          entidad: 'PagoFlow',
          registro_id: String(pago.id),
          usuario_id: pago.usuario_id,
          detalle: `origen=${origen} motivo=discrepancia`,
        },
        body: {
          estado: 'Conflicto',
          mensaje: pago.motivo_conflicto,
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    // SAVEPOINT para que un fallo operativo de inventario/turno aborte SOLO la venta
    // y conserve la persistencia atómica de PagoFlow en estado 'Conflicto'.
    await sequelize.query('SAVEPOINT sp_flow_venta', { transaction: t });
    let ventaCompleta = null;
    let clienteAuditoriaId = null;

    try {
      const payloadVenta = pago.payload_venta || {};
      const itemsCongelados = Array.isArray(payloadVenta.items) ? payloadVenta.items : [];
      if (itemsCongelados.length === 0) {
        throw { status: 409, mensaje: 'La orden Flow no contiene ítems válidos para facturar' };
      }

      const turno = await Turno.findOne({
        where: { id: pago.turno_id, estado: 'Abierto' },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw {
          status: 409,
          mensaje: 'El turno de origen ya cerró. Devuelve el pago digital al cliente.',
        };
      }

      const itemsOrdenados = [...itemsCongelados].sort((a, b) => Number(a.producto_id) - Number(b.producto_id));
      const detallesData = [];
      let montoCalculadoCentavos = 0;

      for (const item of itemsOrdenados) {
        const producto = await Producto.findByPk(item.producto_id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!producto || !producto.activo) {
          throw { status: 409, mensaje: 'Uno de los productos fue desactivado durante el cobro en Flow.' };
        }
        const cantidadBase = Number(item.cantidad);
        if (producto.stock < cantidadBase) {
          throw {
            status: 409,
            mensaje: `Stock insuficiente para "${producto.nombre}" al confirmar el pago en Flow. Se requiere reembolsar al cliente.`,
          };
        }
        const precioCentavos = Number.isInteger(item.precio_unitario_centavos)
          ? item.precio_unitario_centavos
          : aCentavos(producto.precio);
        const subtotalCentavos = precioCentavos * cantidadBase;
        montoCalculadoCentavos += subtotalCentavos;

        detallesData.push({
          producto_id: Number(item.producto_id),
          cantidad: cantidadBase,
          precio_unitario: centavosADecimalString(precioCentavos),
          subtotal: centavosADecimalString(subtotalCentavos),
          producto_nombre_snapshot: item.producto_nombre_snapshot || producto.nombre || null,
          producto_marca_snapshot: item.producto_marca_snapshot ?? producto.marca ?? null,
        });
      }

      if (montoCalculadoCentavos !== montoEsperadoCentavos) {
        throw {
          status: 409,
          mensaje: 'Los precios del carrito no coinciden con el monto cobrado en Flow.',
        };
      }

      let config = await Configuracion.findByPk(1, { transaction: t, lock: t.LOCK.UPDATE });
      if (!config) {
        config = await Configuracion.create({ id: 1 }, { transaction: t });
      }
      const tipoComprobante = payloadVenta.tipo_comprobante === 'Factura' ? 'Factura' : 'Boleta';
      if (tipoComprobante === 'Factura' && config.emite_factura === false) {
        throw { status: 409, mensaje: MSG_FACTURA_NO_HABILITADA };
      }

      const campoCorrelativo = tipoComprobante === 'Factura' ? 'correlativo_factura' : 'correlativo_boleta';
      config[campoCorrelativo] = (config[campoCorrelativo] || 0) + 1;
      await config.save({ transaction: t });

      let clienteFinalId = null;
      const identBoleta = payloadVenta.identificacion_boleta || null;
      const datosClienteUpsert =
        tipoComprobante === 'Factura' && payloadVenta.factura_ruc
          ? {
              doc: payloadVenta.factura_ruc,
              tipo_documento: 'RUC',
              nombre: payloadVenta.factura_razon_social || `RUC ${payloadVenta.factura_ruc}`,
              apellidos: null,
              nombres: null,
            }
          : identBoleta
            ? {
                doc: identBoleta.cliente_doc,
                tipo_documento: identBoleta.cliente_tipo_doc,
                nombre: identBoleta.cliente_nombre,
                apellidos: identBoleta.cliente_apellidos,
                nombres: identBoleta.cliente_nombres,
              }
            : null;

      if (datosClienteUpsert) {
        const soportaDocExtendido = Boolean(Cliente?.rawAttributes?.tipo_documento);
        if (soportaDocExtendido || /^\d{8}$/.test(datosClienteUpsert.doc)) {
          const defaultsCliente = soportaDocExtendido
            ? {
                nombre: datosClienteUpsert.nombre,
                tipo_documento: datosClienteUpsert.tipo_documento,
                apellidos: datosClienteUpsert.apellidos,
                nombres: datosClienteUpsert.nombres,
              }
            : { nombre: datosClienteUpsert.nombre };

          const [clienteRow, creado] = await Cliente.findOrCreate({
            where: { dni: datosClienteUpsert.doc },
            defaults: defaultsCliente,
            transaction: t,
          });
          let requiereGuardar = false;
          if (!creado && soportaDocExtendido) {
            if (!clienteRow.tipo_documento && datosClienteUpsert.tipo_documento) {
              clienteRow.tipo_documento = datosClienteUpsert.tipo_documento;
              requiereGuardar = true;
            }
            if (datosClienteUpsert.apellidos && !clienteRow.apellidos) {
              clienteRow.apellidos = datosClienteUpsert.apellidos;
              requiereGuardar = true;
            }
            if (datosClienteUpsert.nombres && !clienteRow.nombres) {
              clienteRow.nombres = datosClienteUpsert.nombres;
              requiereGuardar = true;
            }
            if (
              datosClienteUpsert.tipo_documento === 'RUC' &&
              datosClienteUpsert.nombre &&
              clienteRow.nombre !== datosClienteUpsert.nombre
            ) {
              clienteRow.nombre = datosClienteUpsert.nombre;
              requiereGuardar = true;
            }
            if (requiereGuardar) {
              await clienteRow.save({ transaction: t });
            }
          }
          clienteFinalId = clienteRow.id;
          if (creado || requiereGuardar) {
            clienteAuditoriaId = clienteRow.id;
          }
        }
      }

      const montoTotalDecimal = centavosADecimalString(montoCalculadoCentavos);
      const nuevaVenta = await Venta.create({
        usuario_id:                pago.usuario_id,
        cliente_id:                clienteFinalId,
        turno_id:                  turno.id,
        metodo_pago:               'Flow',
        proveedor_pago:            pago.proveedor_pago,
        monto_total:               montoTotalDecimal,
        monto_recibido:            null,
        monto_yape:                null,
        monto_efectivo:            null,
        vuelto:                    null,
        tipo_comprobante:          tipoComprobante,
        numero_comprobante:        config[campoCorrelativo],
        serie_comprobante:         tipoComprobante === 'Factura' ? config.serie_factura : config.serie_boleta,
        cliente_tipo_doc:          tipoComprobante === 'Factura' ? 'RUC' : (identBoleta?.cliente_tipo_doc || null),
        cliente_doc:               tipoComprobante === 'Factura' ? payloadVenta.factura_ruc : (identBoleta?.cliente_doc || null),
        cliente_dni:               tipoComprobante === 'Boleta' ? (identBoleta?.cliente_doc || null) : null,
        cliente_apellidos:         tipoComprobante === 'Boleta' ? (identBoleta?.cliente_apellidos || null) : null,
        cliente_nombres:           tipoComprobante === 'Boleta' ? (identBoleta?.cliente_nombres || null) : null,
        identificacion_solicitada: tipoComprobante === 'Boleta' ? Boolean(payloadVenta.identificacion_solicitada) : false,
        cliente_ruc:               tipoComprobante === 'Factura' ? payloadVenta.factura_ruc : null,
        cliente_razon_social:      tipoComprobante === 'Factura' ? (payloadVenta.factura_razon_social || null) : null,
        cliente_direccion:         tipoComprobante === 'Factura' ? (payloadVenta.factura_direccion || null) : null,
        yape_verificado:           false,
        referencia_pago:           null,
        flow_order:                flowOrderNum,
        flow_commerce_order:       pago.commerce_order,
        flow_medio_pago:           medioPagoFlow ? medioPagoFlow.slice(0, 80) : null,
        emisor_nombre_snapshot:    config.nombre_empresa || null,
        emisor_ruc_snapshot:       config.ruc || null,
        emisor_direccion_snapshot: config.direccion || null,
        emisor_telefono_snapshot:  config.telefono || null,
        igv_porcentaje_snapshot:   config.igv != null ? Number(config.igv) : 18,
        idempotency_key:           pago.idempotency_key ? `flow:${pago.idempotency_key}`.slice(0, 100) : null,
      }, { transaction: t });

      const detalles = await DetalleVenta.bulkCreate(
        detallesData.map((d) => ({ ...d, venta_id: nuevaVenta.id })),
        { transaction: t, returning: true }
      );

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
        descripcion: `Venta #${nuevaVenta.id} (${pago.proveedor_pago === 'MercadoPago' ? 'Mercado Pago' : 'Flow'})`,
        metodo:      'Flow',
        monto:       montoTotalDecimal,
        venta_id:    nuevaVenta.id,
        usuario_id:  pago.usuario_id,
      }, { transaction: t });

      await sequelize.query('RELEASE SAVEPOINT sp_flow_venta', { transaction: t });

      ventaCompleta = await Venta.findByPk(nuevaVenta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    } catch (ventaErr) {
      await sequelize.query('ROLLBACK TO SAVEPOINT sp_flow_venta', { transaction: t });
      const motivoOperativo = ventaErr?.mensaje || 'Stock o turno no disponible al confirmar pago en Flow.';

      pago.estado = 'Conflicto';
      pago.flow_status = flowService.STATUS_PAGADO;
      if (flowOrderNum) pago.flow_order = flowOrderNum;
      if (medioPagoFlow) pago.flow_medio_pago = medioPagoFlow.slice(0, 80);
      pago.motivo_conflicto = motivoOperativo.slice(0, 255);
      await pago.save({ transaction: t });

      return {
        status: 409,
        auditoria: {
          accion: 'flow_pago_conflicto',
          entidad: 'PagoFlow',
          registro_id: String(pago.id),
          usuario_id: pago.usuario_id,
          detalle: `origen=${origen} estado=conflicto`,
        },
        body: {
          estado: 'Conflicto',
          mensaje: pago.motivo_conflicto,
          pago: serializarPagoFlow(pago),
          venta: null,
        },
      };
    }

    pago.estado = 'Pagado';
    pago.venta_id = ventaCompleta.id;
    pago.flow_status = flowService.STATUS_PAGADO;
    if (flowOrderNum) pago.flow_order = flowOrderNum;
    if (medioPagoFlow) pago.flow_medio_pago = medioPagoFlow.slice(0, 80);
    pago.confirmado_en = new Date();
    await pago.save({ transaction: t });

    return {
      status: 200,
      clienteAuditoriaId,
      auditoria: {
        accion: 'flow_pago_confirmado',
        entidad: 'Venta',
        registro_id: String(ventaCompleta.id),
        usuario_id: pago.usuario_id,
        detalle: `origen=${origen}`,
      },
      body: {
        estado: 'Pagado',
        idempotente: false,
        pago: serializarPagoFlow(pago),
        venta: serializarVenta(ventaCompleta),
      },
    };
  });

  if (txRes.clienteAuditoriaId) {
    await registrarAuditoria({
      accion: 'datos_personales_modificacion',
      entidad: 'Cliente',
      registro_id: String(txRes.clienteAuditoriaId),
      resultado: 'exito',
      usuario_id: txRes.auditoria?.usuario_id,
      req,
      detalle: 'origen=venta_flow',
    });
  }

  if (txRes.auditoria) {
    await registrarAuditoria({
      accion: txRes.auditoria.accion,
      entidad: txRes.auditoria.entidad,
      registro_id: txRes.auditoria.registro_id,
      resultado: txRes.auditoria.accion === 'flow_pago_conflicto' ? 'fallo' : 'exito',
      usuario_id: txRes.auditoria.usuario_id,
      req,
      ip: null,
      detalle: txRes.auditoria.detalle,
    });
  }

  return { status: txRes.status, body: txRes.body };
};

// ─── POST /api/pagos/flow/confirmacion (Webhook Flow server-to-server) ───────
const webhookConfirmacion = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!esTokenFlowValido(token)) {
      return res.status(400).json({ mensaje: 'Token de confirmación Flow inválido o ausente' });
    }

    const resultado = await confirmarPagoFlowPorToken(token, { req, origen: 'webhook' });
    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en webhookConfirmacion Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── GET/POST /api/pagos/flow/retorno (Retorno del navegador del pagador) ────
const retornoNavegador = (req, res) => {
  const tokenRaw = req.body?.token ?? req.query?.token;
  const token = typeof tokenRaw === 'string' ? tokenRaw.trim() : '';
  if (!esTokenFlowValido(token)) {
    return res.redirect(302, '/ventas?flow_error=token_invalido');
  }
  return res.redirect(302, `/ventas?flow_token=${encodeURIComponent(token)}`);
};

// ─── POST /api/pagos/flow/:token/confirmar (Confirmación desde POS) ─────────
const confirmarPago = async (req, res) => {
  try {
    const token = typeof req.params?.token === 'string' ? req.params.token.trim() : '';
    if (!esTokenFlowValido(token)) {
      return res.status(400).json({ mensaje: 'Token Flow inválido' });
    }

    const pagoPre = await PagoFlow.findOne({ where: { flow_token: token } });
    if (!pagoPre) {
      return res.status(404).json({ mensaje: 'Orden de pago Flow no encontrada' });
    }
    if (req.usuario.rol === 'Vendedor' && pagoPre.usuario_id !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes acceso a esta orden de pago Flow' });
    }

    if (pagoPre.proveedor_pago === 'MercadoPago' && pagoPre.estado === 'Pendiente' && !pagoPre.mp_order_id) {
      await enviarOrdenMercadoPago(pagoPre);
    }
    const resultado = await confirmarPagoFlowPorToken(token, { req, origen: 'pos' });
    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en confirmarPago Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── GET /api/pagos/flow/:token/estado ───────────────────────────────────────
const consultarEstado = async (req, res) => {
  try {
    const token = typeof req.params?.token === 'string' ? req.params.token.trim() : '';
    if (!esTokenFlowValido(token)) {
      return res.status(400).json({ mensaje: 'Token Flow inválido' });
    }

    const pago = await PagoFlow.findOne({ where: { flow_token: token } });
    if (!pago) {
      return res.status(404).json({ mensaje: 'Orden de pago Flow no encontrada' });
    }
    if (req.usuario.rol === 'Vendedor' && pago.usuario_id !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'No tienes acceso a esta orden de pago Flow' });
    }

    if (req.query?.refrescar === '1' && pago.estado === 'Pendiente') {
      const resultado = await confirmarPagoFlowPorToken(token, { req, origen: 'polling' });
      return res.status(resultado.status).json(resultado.body);
    }

    const venta = pago.venta_id
      ? await Venta.findByPk(pago.venta_id, { include: INCLUDE_VENTA })
      : null;

    return res.status(200).json({
      estado: pago.estado,
      pago: serializarPagoFlow(pago),
      venta: venta ? serializarVenta(venta) : null,
    });
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en consultarEstado Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── POST /api/pagos/flow/:token/reembolsar (Admin/Gerente ante Conflicto) ───
const reembolsarConflicto = async (req, res) => {
  try {
    const token = typeof req.params?.token === 'string' ? req.params.token.trim() : '';
    if (!esTokenFlowValido(token)) {
      return res.status(400).json({ mensaje: 'Token Flow inválido' });
    }

    const pago = await PagoFlow.findOne({ where: { flow_token: token } });
    if (pago?.proveedor_pago === 'MercadoPago') {
      const confirmado = await reembolsosMercadoPago.devolverConflicto(pago);
      if (!confirmado) {
        return res.status(202).json({ estado: 'Conflicto', mensaje: 'El reembolso sigue pendiente de confirmación.' });
      }
      return res.status(200).json({ estado: pago.estado, pago: serializarPagoFlow(pago) });
    }
    const reserva = await reembolsos.reservar({ flow_token: token }, 'Conflicto');
    if (!reserva.nueva) {
      return res.status(200).json({ estado: reserva.pago.estado, pago: serializarPagoFlow(reserva.pago), idempotente: true });
    }
    let actualizado;
    try {
      const id = await reembolsos.enviar(reserva, req);
      actualizado = await sequelize.transaction(t => reembolsos.registrarSolicitud(reserva.pago.id, id, t));
    } catch (err) {
      await reembolsos.liberarSiNoEnviada(reserva);
      throw err;
    }

    await registrarAuditoria({
      accion: 'flow_reembolso_solicitado',
      entidad: 'PagoFlow',
      registro_id: String(actualizado.id),
      resultado: 'exito',
      req,
      ip: null,
      detalle: `estado=${actualizado.flow_reembolso_estado || 'created'}`,
    });

    return res.status(200).json({
      estado: actualizado.estado,
      pago: serializarPagoFlow(actualizado),
    });
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en reembolsarConflicto Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

async function dejarEnEspera(req, res) {
  if (!req.app.locals.cobrosHistoricos) {
    return res.status(409).json({ mensaje: 'Resuelve la compra actual antes de atender a otro cliente.' });
  }
  try {
    const pago = await PagoFlow.findOne({
      where: { flow_token: req.params.token, usuario_id: req.usuario.id, proveedor_pago: 'MercadoPago' },
    });
    if (!pago) return res.status(404).json({ mensaje: 'Orden no encontrada.' });
    if (pago.en_espera_desde) return res.json(serializarPagoFlow(pago));
    if (pago.estado !== 'Pendiente' || !pago.mp_order_id) {
      return res.status(409).json({ mensaje: 'Verifica el estado de la orden antes de continuar.' });
    }
    const orden = await mercadoPago.obtenerOrden(pago.mp_order_id);
    if (!mercadoPago.interpretarOrden(orden, pago).esperaPago) {
      return res.status(409).json({ mensaje: 'Verifica primero el pago. Solo se puede apartar un código pendiente.' });
    }
    const [cantidad] = await PagoFlow.update({ en_espera_desde: new Date() }, {
      where: { id: pago.id, estado: 'Pendiente', en_espera_desde: null },
    });
    await pago.reload();
    if (!cantidad && !pago.en_espera_desde) {
      return res.status(409).json({ mensaje: 'La orden cambió. Verifica el resultado antes de continuar.' });
    }
    return res.json(serializarPagoFlow(pago));
  } catch (err) {
    return res.status(err.status || 500).json({ mensaje: err.mensaje || 'No se pudo dejar la orden en espera.' });
  }
}

async function cancelarMercadoPago(req, res) {
  try {
    const pago = await PagoFlow.findOne({ where: { proveedor_pago: 'MercadoPago', flow_token: req.params.token, usuario_id: req.usuario.id } });
    if (!pago) return res.status(404).json({ mensaje: 'Orden de Mercado Pago no encontrada.' });
    if (pago.estado === 'Anulado' && !pago.venta_alternativa_id) {
      return res.status(200).json({ estado: pago.estado, pago: serializarPagoFlow(pago) });
    }
    if (pago.estado !== 'Pendiente') return res.status(409).json({ mensaje: 'La orden ya no admite cancelación. Verifica su estado.' });
    if (!pago.mp_order_id) await enviarOrdenMercadoPago(pago);
    const orden = await mercadoPago.obtenerOrden(pago.mp_order_id);
    if (mercadoPago.interpretarOrden(orden, pago).status !== 4) {
      if (!['created', 'action_required'].includes(orden.status)) {
        return res.status(409).json({ mensaje: 'El pago ya se está procesando. Verifica su estado en Mercado Pago.' });
      }
      await mercadoPago.cancelarOrden(pago.mp_order_id, `cancel-${pago.commerce_order}`);
    }
    const resultado = await confirmarPagoFlowPorToken(pago.flow_token, { req, origen: 'pos' });
    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    return res.status(err.status || 500).json({ mensaje: err.mensaje || 'No se pudo cancelar la orden.' });
  }
}

async function notificarMercadoPago(req, res) {
  const id = req.query['data.id'];
  if (typeof id !== 'string' || !mercadoPago.verificarNotificacion(req, id)) return res.sendStatus(401);
  // El simulador del panel usa este ID numérico, fuera del espacio de órdenes ORD.
  if (id === '123456') return res.sendStatus(200);
  try {
    const pago = await PagoFlow.findOne({ where: { proveedor_pago: 'MercadoPago', mp_order_id: id } });
    if (!pago) return res.sendStatus(503);
    if (pago.estado === 'ReembolsoPendiente' && pago.venta_id) {
      await reembolsosMercadoPago.conciliar(pago);
      return res.sendStatus(200);
    }
    const resultado = await confirmarPagoFlowPorToken(pago.flow_token, { req, origen: 'webhook' });
    return resultado.status === 200 || resultado.body?.estado === 'Conflicto' ? res.sendStatus(200) : res.sendStatus(503);
  } catch {
    return res.sendStatus(503);
  }
}

// ─── POST /api/pagos/flow/reembolso-callback ─────────────────────────────────
const callbackReembolso = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!esTokenFlowValido(token)) {
      return res.status(400).json({ mensaje: 'Token de reembolso Flow inválido' });
    }

    const resultado = await reembolsos.conciliar(token, req.query.solicitud, req);
    return res.status(200).json(resultado);
  } catch (err) {
    if (err?.status && err?.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en callbackReembolso Flow:', err?.message || 'ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  dejarEnEspera,
  cancelarMercadoPago,
  notificarMercadoPago,
  obtenerConfig,
  crearOrden,
  webhookConfirmacion,
  retornoNavegador,
  confirmarPago,
  consultarEstado,
  reembolsarConflicto,
  callbackReembolso,
  confirmarPagoFlowPorToken,
};
