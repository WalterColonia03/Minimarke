const { identidadVerificada, MENSAJE_VERIFICACION } = require('../services/identidadBoleta.service');
const { Op } = require('sequelize');
const { sequelize, Venta, DetalleVenta, Producto, Usuario, Cliente, Turno, MovimientoCaja, Configuracion, BajaInventario, PagoFlow } = require('../models');
const { presentarVenta } = require('../presenters/venta.presenter');
const { consumirStockFIFO, revertirConsumo, calcularStockVigente } = require('../services/inventario.service');
const { consultarRucSunat } = require('../services/consulta.service');
const reembolsos = require('../services/reembolsoFlow.service');
const reembolsosMercadoPago = require('../services/reembolsoMercadoPago.service');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');
const {
  calcularEfectivoDisponibleCentavos,
  validarIdentificacionAdquirenteBoleta,
} = require('../utils/caja');
const { validarRucPeru } = require('../utils/ruc');
const {
  MAX_DECIMAL_10_2,
  aCentavos,
  centavosADecimalString,
  parsearMontoEstricto,
} = require('../utils/dinero');
const { registrarAuditoria } = require('../services/auditoria.service');

// Mismo catálogo que MOTIVOS_BAJA en inventario.controller.js — una devolución
// que no repone stock a un producto genera una baja real para mermas.
const MOTIVOS_PERDIDA_DEVOLUCION = ['Vencido', 'Dañado', 'Robo o faltante', 'Consumo interno', 'Error de registro', 'Otro'];
const TIPOS_COMPROBANTE_VALIDOS = ['Boleta', 'Factura'];
const METODOS_PAGO_REGISTRO_DIRECTO = ['Efectivo', 'Yape'];
const METODOS_PAGO_VALIDOS = ['Efectivo', 'Yape', 'Flow'];
const ESTADOS_VENTA_VALIDOS = ['Completada', 'Anulada'];
const METODOS_DEVOLUCION_YAPE = ['Efectivo', 'Extorno_Yape', 'Reutilizar_Abono'];
const METODOS_DEVOLUCION_FLOW = ['Reembolso_Flow', 'Efectivo'];
const MAX_DECIMAL_10_2_CENTAVOS = aCentavos(MAX_DECIMAL_10_2);
const MAX_MONTO_RECIBIDO = 999999.99;
const MAX_IDEMPOTENCY_KEY_LEN = 100;
const MSG_FACTURA_NO_HABILITADA = 'La configuración tributaria actual no habilita la emisión de Facturas.';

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
    err.parent?.constraint === 'ventas_referencia_pago_completada_unique' ||
    err.original?.constraint === 'ventas_referencia_pago_completada_unique' ||
    err.parent?.constraint === 'ventas_referencia_pago_key' ||
    err.original?.constraint === 'ventas_referencia_pago_key' ||
    (Array.isArray(err.errors) && err.errors.some((e) => e.path === 'referencia_pago')));

// Efectivo realmente disponible en el turno en centavos enteros exactos:
// apertura + ingresos/ventas en efectivo - egresos/anulaciones en efectivo.
const efectivoDisponibleEnTurnoCentavos = async (turnoId, transaction) => {
  const movimientos = await MovimientoCaja.findAll({ where: { turno_id: turnoId }, transaction });
  return calcularEfectivoDisponibleCentavos(movimientos);
};

const INCLUDE_VENTA = [
  { association: 'usuario', attributes: ['id', 'nombre'] },
  { association: 'cliente', attributes: ['id', 'nombre', 'dni'] },
  { association: 'anulador', attributes: ['id', 'nombre'] },
  { association: 'verificadorYape', attributes: ['id', 'nombre'] },
  { association: 'ventaReemplazada', attributes: ['id', 'numero_comprobante', 'serie_comprobante', 'referencia_pago'] },
  { association: 'ventaReemplazo', attributes: ['id', 'numero_comprobante', 'serie_comprobante'] },
  {
    association: 'detalles',
    include: [{ association: 'producto', attributes: ['id', 'nombre', 'marca', 'codigo_barras'] }],
  },
];

// Enriquecemos presentarVenta con los campos del Bloque 3 (Yape conciliación,
// trazabilidad de reemplazo, snapshots inmutables y Art. 8.3.10) sin alterar
// los campos históricos existentes.
const serializarVenta = (venta) => {
  const base = presentarVenta(venta);
  const detallesOrig = Array.isArray(venta.detalles) ? venta.detalles : [];
  return {
    ...base,
    referencia_pago:           venta.referencia_pago || null,
    proveedor_pago:            venta.proveedor_pago || (venta.metodo_pago === 'Flow' ? 'Flow' : null),
    flow_order:                venta.flow_order || null,
    flow_commerce_order:       venta.flow_commerce_order || null,
    flow_medio_pago:           venta.flow_medio_pago || null,
    flow_reembolso_id:         venta.flow_reembolso_id || null,
    flow_reembolso_estado:     venta.flow_reembolso_estado || null,
    estado_abono_yape:         venta.estado_abono_yape || null,
    metodo_devolucion:         venta.metodo_devolucion || null,
    venta_reemplazada_id:      venta.venta_reemplazada_id || null,
    verificadorYape:           venta.verificadorYape
      ? { id: venta.verificadorYape.id, nombre: venta.verificadorYape.nombre }
      : null,
    ventaReemplazada:          venta.ventaReemplazada
      ? {
          id:                 venta.ventaReemplazada.id,
          numero_comprobante: venta.ventaReemplazada.numero_comprobante || null,
          serie_comprobante:  venta.ventaReemplazada.serie_comprobante || null,
          serie:              venta.ventaReemplazada.serie_comprobante || null,
          referencia_pago:    venta.ventaReemplazada.referencia_pago || null,
        }
      : null,
    ventaReemplazo:            venta.ventaReemplazo
      ? {
          id:                 venta.ventaReemplazo.id,
          numero_comprobante: venta.ventaReemplazo.numero_comprobante || null,
          serie_comprobante:  venta.ventaReemplazo.serie_comprobante || null,
          serie:              venta.ventaReemplazo.serie_comprobante || null,
        }
      : null,
    emisor_nombre_snapshot:    venta.emisor_nombre_snapshot || null,
    emisor_ruc_snapshot:       venta.emisor_ruc_snapshot || null,
    emisor_direccion_snapshot: venta.emisor_direccion_snapshot || null,
    emisor_telefono_snapshot:  venta.emisor_telefono_snapshot || null,
    igv_porcentaje_snapshot:   venta.igv_porcentaje_snapshot ?? null,
    cliente_tipo_doc:          venta.cliente_tipo_doc || null,
    cliente_doc:               venta.cliente_doc || venta.cliente_dni || venta.cliente_ruc || null,
    cliente_apellidos:         venta.cliente_apellidos || null,
    cliente_nombres:           venta.cliente_nombres || null,
    identificacion_solicitada: Boolean(venta.identificacion_solicitada),
    detalles: base.detalles.map((d, idx) => ({
      ...d,
      producto_nombre_snapshot: detallesOrig[idx]?.producto_nombre_snapshot || null,
      producto_marca_snapshot:  detallesOrig[idx]?.producto_marca_snapshot || null,
    })),
  };
};

const serializarListaVentas = (ventas) => ventas.map(serializarVenta);

const MSG_SIN_TURNO = 'No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.';

const tieneValorTexto = (v) => v !== undefined && v !== null && String(v).trim() !== '';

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
          ...serializarVenta(ventaExistente),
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
      cliente_tipo_doc,
      cliente_doc,
      cliente_apellidos,
      cliente_nombres,
      identificacion_solicitada,
      cliente_ruc,
      referencia_pago,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ mensaje: 'La venta debe tener al menos un producto' });
    }

    if (req.body.pagos !== undefined || req.body.metodos_pago !== undefined ||
        (metodo_pago === 'Efectivo' && Number(req.body.monto_yape) > 0) ||
        (metodo_pago === 'Yape' && Number(req.body.monto_efectivo) > 0)) {
      return res.status(400).json({ mensaje: 'La caja admite un solo medio por venta. Revisa los abonos antes de cobrar.' });
    }

    if (metodo_pago === 'Yape' && req.app?.locals?.cobrosHistoricos !== true) {
      return res.status(400).json({ mensaje: 'Para un cobro digital nuevo usa Mercado Pago desde Ventas.' });
    }

    if (metodo_pago === 'Flow') {
      return res.status(400).json({
        mensaje: 'Los cobros digitales deben iniciarse y confirmarse mediante el checkout de Mercado Pago.',
      });
    }

    if (!METODOS_PAGO_REGISTRO_DIRECTO.includes(metodo_pago)) {
      return res.status(400).json({ mensaje: 'Registra efectivo en caja o inicia el cobro digital desde el checkout de Mercado Pago.' });
    }

    const tipoComprobanteFinal =
      tipo_comprobante === undefined || tipo_comprobante === null || tipo_comprobante === ''
        ? 'Boleta'
        : tipo_comprobante;

    if (!TIPOS_COMPROBANTE_VALIDOS.includes(tipoComprobanteFinal)) {
      return res.status(400).json({ mensaje: 'El tipo de comprobante debe ser Boleta o Factura' });
    }

    // DEC-CFG-01: pre-chequeo antes de llamar a SUNAT cuando Factura está deshabilitada
    // (se re-verifica bajo LOCK.UPDATE dentro de la transacción).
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

    // Conserva la referencia como texto, incluidos los ceros iniciales.
    const refPagoOriginal = typeof referencia_pago === 'string' ? referencia_pago.trim() : '';
    if (metodo_pago === 'Yape' && !/^[A-Z0-9][A-Z0-9-]{0,31}$/i.test(refPagoOriginal)) {
      return res.status(400).json({ mensaje: 'Ingresa la referencia del abono con hasta 32 letras, números y guiones.' });
    }

    const refPagoLimpia = refPagoOriginal.toUpperCase();

    // ─── Turno de caja obligatorio ─────────────────────────────────────────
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

    // Validación previa de stock, vigencia y monto total en centavos exactos.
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

    // DEC-VEN-02 (Art. 8.3.10 R.S. 007-99/SUNAT): validar identificación del adquirente en Boleta.
    if (tipoComprobanteFinal === 'Boleta') {
      const validBoletaPrev = validarIdentificacionAdquirenteBoleta({
        totalCentavos: montoTotalPrevCentavos,
        identificacion_solicitada,
        cliente_tipo_doc,
        cliente_doc,
        cliente_dni,
        cliente_apellidos,
        cliente_nombres,
        cliente_nombre,
      });
      if (!validBoletaPrev.ok) {
        return res.status(400).json({ mensaje: validBoletaPrev.error });
      }
      if (!identidadVerificada(req, validBoletaPrev)) {
        return res.status(400).json({ mensaje: MENSAJE_VERIFICACION, codigo: 'IDENTIDAD_NO_VERIFICADA' });
      }
    }

    // Se llenan solo si es Factura, con lo que devuelve SUNAT.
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

    let clienteAuditoriaId = null;
    const ventaCompleta = await sequelize.transaction(async (t) => {
      const turno = await Turno.findOne({
        where: { id: turnoActivo.id, usuario_id: req.usuario.id, estado: 'Abierto' },
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turno) {
        throw { status: 400, mensaje: MSG_SIN_TURNO };
      }

      if (await PagoFlow?.findOne({
        where: { turno_id: turno.id, proveedor_pago: 'MercadoPago', en_espera_desde: null, estado: { [Op.in]: ['Pendiente', 'Conflicto'] } },
        transaction: t,
      })) {
        throw { status: 409, mensaje: 'Resuelve la orden pendiente de Mercado Pago antes de cobrar otra venta.' };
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
          producto_id:              Number(item.producto_id),
          cantidad:                 cantidadBase,
          precio_unitario:          centavosADecimalString(precioUnitarioCentavos),
          subtotal:                 centavosADecimalString(subtotalCentavos),
          producto_nombre_snapshot: producto.nombre || null,
          producto_marca_snapshot:  producto.marca || null,
        });
      }

      if (montoTotalCentavos > MAX_DECIMAL_10_2_CENTAVOS) {
        throw { status: 400, mensaje: 'El monto total de la venta excede el límite permitido' };
      }

      // Re-valida Art. 8.3.10 con el total autoritativo bajo lock.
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
          throw { status: 400, mensaje: identificacionBoleta.error };
        }
      }

      let ordenCancelada;
      if (req.body.orden_mp_cancelada_id !== undefined) {
        const id = parsearIdPositivo(req.body.orden_mp_cancelada_id);
        ordenCancelada = id && await PagoFlow.findOne({
          where: { id, turno_id: turno.id, usuario_id: req.usuario.id, proveedor_pago: 'MercadoPago',
            estado: 'Anulado', venta_alternativa_id: null },
          transaction: t, lock: t.LOCK.UPDATE,
        });
        const original = ordenCancelada?.payload_venta;
        if (!original || original.monto_total_centavos !== montoTotalCentavos ||
            original.tipo_comprobante !== tipoComprobanteFinal ||
            original.factura_ruc !== (tipoComprobanteFinal === 'Factura' ? rucLimpio : null) ||
            (original.identificacion_boleta?.cliente_doc || null) !== (identificacionBoleta?.cliente_doc || null) ||
            original.items.length !== items.length ||
            !original.items.every(ant => items.some(item =>
              Number(item.producto_id) === ant.producto_id && Number(item.cantidad) === ant.cantidad))) {
          throw { status: 409, mensaje: 'El cambio de medio requiere la misma compra y una orden cancelada sin usar.' };
        }
      }

      if (metodo_pago === 'Efectivo' && montoRecibidoCentavos < montoTotalCentavos) {
        throw { status: 400, mensaje: 'Monto recibido insuficiente' };
      }

      const vueltoCentavos = metodo_pago === 'Efectivo'
        ? montoRecibidoCentavos - montoTotalCentavos
        : null;

      if (metodo_pago === 'Efectivo' && vueltoCentavos > 0) {
        const disponibleCentavos = await efectivoDisponibleEnTurnoCentavos(turno.id, t);
        if (disponibleCentavos < vueltoCentavos) {
          throw {
            status: 400,
            mensaje: `Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/ ${centavosADecimalString(disponibleCentavos)}, vuelto necesario: S/ ${centavosADecimalString(vueltoCentavos)}. Registra un ingreso en Caja antes de continuar.`,
          };
        }
      }

      // DEC-VEN-03: bloqueo sobre posibles ventas previas con la misma referencia Yape.
      // Solo se permite reutilizar si no existe ninguna venta 'Completada' activa Y
      // la última venta anulada mantiene estado_abono_yape === 'vigente' (Reutilizar_Abono).
      let ventaReemplazadaId = null;
      if (metodo_pago === 'Yape') {
        const ventasPrevias = await Venta.findAll({
          where: { referencia_pago: refPagoLimpia },
          order: [['id', 'DESC']],
          transaction: t,
          lock: t.LOCK.UPDATE,
        });

        if (ventasPrevias.some((v) => v.estado === 'Completada')) {
          throw {
            status: 400,
            mensaje: 'Este código de operación Yape ya fue registrado en una venta activa.',
          };
        }

        if (ventasPrevias.length > 0) {
          const ventaPrevia = ventasPrevias[0];
          if (ventaPrevia.estado_abono_yape !== 'vigente') {
            throw {
              status: 400,
              mensaje: 'No se puede reutilizar esta referencia: el abono original ya fue devuelto o reutilizado.',
            };
          }
          const montoPrevioCentavos = aCentavos(ventaPrevia.monto_total);
          if (montoPrevioCentavos !== montoTotalCentavos) {
            throw {
              status: 400,
              mensaje: `No se puede reutilizar el abono Yape: el importe de la nueva venta (S/ ${centavosADecimalString(montoTotalCentavos)}) debe coincidir exactamente con el abono original (S/ ${centavosADecimalString(montoPrevioCentavos)}).`,
            };
          }
          if (ventaPrevia.turno_id && ventaPrevia.turno_id !== turno.id) {
            throw {
              status: 400,
              mensaje: 'No se puede reutilizar un abono Yape perteneciente a otro turno de caja.',
            };
          }
          ventaReemplazadaId = ventaPrevia.id;
          ventaPrevia.estado_abono_yape = 'reutilizado';
          await ventaPrevia.save({ transaction: t });
        }
      }

      // Correlativo real por serie + verificación tributaria (DEC-CFG-01) + snapshot emisor (DEC-DOC-01).
      let config = await Configuracion.findByPk(1, { transaction: t, lock: t.LOCK.UPDATE });
      if (!config) {
        config = await Configuracion.create({ id: 1 }, { transaction: t });
      }
      if (tipoComprobanteFinal === 'Factura' && config.emite_factura === false) {
        throw { status: 400, mensaje: MSG_FACTURA_NO_HABILITADA };
      }

      const campoCorrelativo = tipoComprobanteFinal === 'Factura' ? 'correlativo_factura' : 'correlativo_boleta';
      config[campoCorrelativo] = (config[campoCorrelativo] || 0) + 1;
      await config.save({ transaction: t });

      // Upsert atómico de Cliente para Boleta con identificación (DNI/CE/Pasaporte) Y Factura (RUC).
      let clienteFinalId = null;
      const datosClienteUpsert =
        tipoComprobanteFinal === 'Factura'
          ? {
              doc: rucLimpio,
              tipo_documento: 'RUC',
              nombre: razonSocialFinal || `RUC ${rucLimpio}`,
              apellidos: null,
              nombres: null,
            }
          : identificacionBoleta?.tieneIdentificacion
            ? {
                doc: identificacionBoleta.cliente_doc,
                tipo_documento: identificacionBoleta.cliente_tipo_doc,
                nombre: identificacionBoleta.cliente_nombre,
                apellidos: identificacionBoleta.cliente_apellidos,
                nombres: identificacionBoleta.cliente_nombres,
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

      const montoTotalDecimal = centavosADecimalString(montoTotalCentavos);
      const nuevaVenta = await Venta.create({
        usuario_id:                req.usuario.id,
        cliente_id:                clienteFinalId,
        turno_id:                  turno.id,
        metodo_pago,
        monto_total:               montoTotalDecimal,
        monto_recibido:            metodo_pago === 'Efectivo' ? centavosADecimalString(montoRecibidoCentavos) : null,
        monto_yape:                metodo_pago === 'Yape' ? montoTotalDecimal : null,
        vuelto:                    metodo_pago === 'Efectivo' ? centavosADecimalString(vueltoCentavos) : null,
        tipo_comprobante:          tipoComprobanteFinal,
        numero_comprobante:        config[campoCorrelativo],
        serie_comprobante:         tipoComprobanteFinal === 'Factura' ? config.serie_factura : config.serie_boleta,
        cliente_tipo_doc:          tipoComprobanteFinal === 'Factura' ? 'RUC' : (identificacionBoleta?.cliente_tipo_doc || null),
        cliente_doc:               tipoComprobanteFinal === 'Factura' ? rucLimpio : (identificacionBoleta?.cliente_doc || null),
        cliente_dni:               tipoComprobanteFinal === 'Boleta' ? (identificacionBoleta?.cliente_doc || null) : null,
        cliente_apellidos:         tipoComprobanteFinal === 'Boleta' ? (identificacionBoleta?.cliente_apellidos || null) : null,
        cliente_nombres:           tipoComprobanteFinal === 'Boleta' ? (identificacionBoleta?.cliente_nombres || null) : null,
        identificacion_solicitada: tipoComprobanteFinal === 'Boleta' ? Boolean(identificacionBoleta?.identificacion_solicitada) : false,
        cliente_ruc:               tipoComprobanteFinal === 'Factura' ? rucLimpio : null,
        cliente_razon_social:      razonSocialFinal,
        cliente_direccion:         direccionFinal,
        // DEC-VEN-01: toda venta Yape nace SIN conciliar; solo un supervisor
        // (SuperAdmin/Administrador/Gerente) la concilia vía PATCH /:id/verificar-yape.
        yape_verificado:           false,
        yape_verificado_por:       null,
        yape_verificado_en:        null,
        referencia_pago:           metodo_pago === 'Yape' ? refPagoLimpia : null,
        estado_abono_yape:         metodo_pago === 'Yape' ? 'vigente' : null,
        metodo_devolucion:         null,
        venta_reemplazada_id:      ventaReemplazadaId,
        emisor_nombre_snapshot:    config.nombre_empresa || null,
        emisor_ruc_snapshot:       config.ruc || null,
        emisor_direccion_snapshot: config.direccion || null,
        emisor_telefono_snapshot:  config.telefono || null,
        igv_porcentaje_snapshot:   config.igv != null ? Number(config.igv) : 18,
        idempotency_key:           idempotencyKey,
      }, { transaction: t });

      if (ordenCancelada) {
        await ordenCancelada.update({ venta_alternativa_id: nuevaVenta.id }, { transaction: t });
      }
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
        descripcion: `Venta #${nuevaVenta.id}`,
        metodo:      metodo_pago === 'Efectivo' ? 'Efectivo' : 'Yape',
        monto:       montoTotalDecimal,
        venta_id:    nuevaVenta.id,
        usuario_id:  req.usuario.id,
      }, { transaction: t });

      return Venta.findByPk(nuevaVenta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    });

    if (clienteAuditoriaId) {
      await registrarAuditoria({
        accion: 'datos_personales_modificacion',
        entidad: 'Cliente',
        registro_id: String(clienteAuditoriaId),
        resultado: 'exito',
        req,
        detalle: 'origen=venta',
      });
    }

    return res.status(201).json(serializarVenta(ventaCompleta));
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
          ...serializarVenta(ventaExistente),
          idempotente: true,
        });
      }
      return res.status(409).json({
        mensaje: 'La clave de idempotencia ya fue utilizada',
      });
    }
    if (esErrorUniqueReferencia(err)) {
      return res.status(400).json({
        mensaje: 'Este código de operación Yape ya fue registrado en una venta activa.',
      });
    }
    console.error('Error en registrar venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listar = async (req, res) => {
  try {
    if (req.headers['idempotency-key'] !== undefined) {
      const intento = extraerIdempotencyKey(req);
      if (!intento.ok) return res.status(400).json({ mensaje: intento.error });
      const venta = await Venta.findOne({
        where: { usuario_id: req.usuario.id, idempotency_key: intento.key }, include: INCLUDE_VENTA,
      });
      return res.set('Cache-Control', 'no-store').json({ venta: venta ? serializarVenta(venta) : null });
    }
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
        return res.status(400).json({ mensaje: 'El método de pago debe ser Efectivo, Yape o Flow' });
      }
      where.metodo_pago = metodo_pago;
    }

    if (estado) {
      if (!ESTADOS_VENTA_VALIDOS.includes(estado)) {
        return res.status(400).json({ mensaje: 'El estado debe ser Completada o Anulada' });
      }
      where.estado = estado;
    }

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
      data: serializarListaVentas(rows),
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

    return res.status(200).json(serializarVenta(venta));
  } catch (err) {
    console.error('Error en obtener venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Conciliar pago Yape (SuperAdmin / Administrador / Gerente — DEC-VEN-01) ─
const verificarYape = async (req, res) => {
  try {
    const ventaId = parsearIdPositivo(req.params.id);
    if (!ventaId) {
      return res.status(400).json({ mensaje: 'ID de venta inválido' });
    }

    const ventaCompleta = await sequelize.transaction(async (t) => {
      const venta = await Venta.findByPk(ventaId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });

      if (!venta) {
        throw { status: 404, mensaje: 'Venta no encontrada' };
      }
      if (venta.estado !== 'Completada') {
        throw { status: 400, mensaje: 'Solo se puede verificar el pago Yape de una venta completada' };
      }
      if (venta.metodo_pago !== 'Yape') {
        throw { status: 400, mensaje: 'La venta no es de tipo Yape' };
      }
      if (venta.yape_verificado) {
        throw { status: 400, mensaje: 'El pago Yape ya fue conciliado anteriormente' };
      }

      venta.yape_verificado = true;
      venta.yape_verificado_por = req.usuario.id;
      venta.yape_verificado_en = new Date();
      await venta.save({ transaction: t });

      return Venta.findByPk(venta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    });

    await registrarAuditoria({
      accion: 'yape_conciliado',
      entidad: 'Venta',
      registro_id: String(ventaCompleta.id),
      resultado: 'exito',
      req,
      ip: null,
    });

    return res.status(200).json(serializarVenta(ventaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error en verificarYape:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Anular venta / devolución (DEC-VEN-03) ──────────────────────────────────
const anular = async (req, res) => {
  let reserva;
  try {
    const ventaId = parsearIdPositivo(req.params.id);
    if (!ventaId) {
      return res.status(400).json({ mensaje: 'ID de venta inválido' });
    }

    const { motivo, detalles: decisiones, metodo_devolucion } = req.body;
    const camposLinea = ['id', 'reponer_stock', 'motivo_perdida', 'motivo_perdida_detalle'];
    if (Object.keys(req.body).some(campo => !['motivo', 'detalles', 'metodo_devolucion'].includes(campo)) ||
        (Array.isArray(decisiones) && decisiones.some(d => !d || Object.keys(d).some(campo => !camposLinea.includes(campo))))) {
      return res.status(400).json({ mensaje: 'Solo se admite anulación total. Cada decisión afecta a toda la línea.' });
    }
    const venta = await Venta.findByPk(ventaId, { include: [{ association: 'detalles' }] });
    if (!venta) return res.status(404).json({ mensaje: 'Venta no encontrada' });
    const esMercadoPago = venta.proveedor_pago === 'MercadoPago';
    if (esMercadoPago && venta.estado === 'Anulada' && venta.metodo_devolucion === 'Reembolso_Flow') {
      const pago = await PagoFlow.findOne({ where: { venta_id: venta.id, proveedor_pago: 'MercadoPago' } });
      if (!pago) return res.status(409).json({ mensaje: 'La venta carece de una orden vinculada.' });
      await reembolsosMercadoPago.conciliar(pago, { solicitar: true }).catch(() => {});
      return res.status(200).json(serializarVenta(await Venta.findByPk(venta.id, { include: INCLUDE_VENTA })));
    }

    if (typeof motivo !== 'string' || !motivo.trim()) {
      return res.status(400).json({ mensaje: 'El motivo de anulación es obligatorio' });
    }
    const motivoLimpio = motivo.trim();
    if (motivoLimpio.length > 255) {
      return res.status(400).json({ mensaje: 'El motivo de anulación no puede superar los 255 caracteres' });
    }

    if (venta.estado === 'Anulada') {
      return res.status(400).json({ mensaje: 'La venta ya fue anulada' });
    }


    // Validación estricta de metodo_devolucion (DEC-VEN-03 / Flow Perú).
    const tieneMetodoDevolucion =
      metodo_devolucion !== undefined && metodo_devolucion !== null && metodo_devolucion !== '';
    let metodoDevolucionFinal;
    if (esMercadoPago) {
      if (tieneMetodoDevolucion && metodo_devolucion !== 'Reembolso_Flow') {
        return res.status(400).json({ mensaje: 'La venta requiere un reembolso digital a través de Mercado Pago.' });
      }
      metodoDevolucionFinal = 'Reembolso_Flow';
    } else if (venta.metodo_pago === 'Yape') {
      if (tieneMetodoDevolucion) {
        if (!METODOS_DEVOLUCION_YAPE.includes(metodo_devolucion)) {
          return res.status(400).json({
            mensaje: 'Método de devolución Yape inválido. Use Efectivo, Extorno_Yape o Reutilizar_Abono',
          });
        }
        metodoDevolucionFinal = metodo_devolucion;
      } else {
        metodoDevolucionFinal = 'Extorno_Yape';
      }
    } else if (venta.metodo_pago === 'Flow') {
      if (tieneMetodoDevolucion) {
        if (!METODOS_DEVOLUCION_FLOW.includes(metodo_devolucion)) {
          return res.status(400).json({
            mensaje: 'Método de devolución Flow inválido. Use Reembolso_Flow o Efectivo',
          });
        }
        metodoDevolucionFinal = metodo_devolucion;
      } else {
        metodoDevolucionFinal = 'Reembolso_Flow';
      }
    } else {
      if (tieneMetodoDevolucion && metodo_devolucion !== 'Efectivo') {
        return res.status(400).json({
          mensaje: 'Una venta en efectivo solo puede devolverse en Efectivo',
        });
      }
      metodoDevolucionFinal = 'Efectivo';
    }

    if (!Array.isArray(decisiones)) {
      return res.status(400).json({ mensaje: 'Debes indicar si cada producto de la venta vuelve a stock' });
    }
    if (decisiones.length !== venta.detalles.length) {
      return res.status(400).json({ mensaje: 'Indica una decisión por cada línea de la venta completa.' });
    }
    const decisionPorDetalle = new Map();
    for (const d of decisiones) {
      if (d && typeof d === 'object') {
        decisionPorDetalle.set(Number(d.id), d);
      }
    }
    for (const detalle of venta.detalles) {
      const decision = decisionPorDetalle.get(detalle.id);
      if (!decision) {
        return res.status(400).json({ mensaje: `Falta indicar si el producto de la línea #${detalle.id} vuelve a stock` });
      }
      if (typeof decision.reponer_stock !== 'boolean') {
        return res.status(400).json({
          mensaje: `El campo reponer_stock de la línea #${detalle.id} debe ser booleano (true o false)`,
        });
      }
      if (decision.reponer_stock === false && !MOTIVOS_PERDIDA_DEVOLUCION.includes(decision.motivo_perdida)) {
        return res.status(400).json({ mensaje: 'El motivo de la pérdida no es válido para un producto que no vuelve a stock' });
      }
    }

    const movimientoVenta = await MovimientoCaja.findOne({ where: { venta_id: venta.id, tipo: 'Venta' } });
    if (!movimientoVenta) {
      return res.status(400).json({ mensaje: 'No se puede anular: la venta no tiene un turno de caja asociado' });
    }

    // Reservar antes de tomar los bloqueos de inventario evita pedir una segunda
    // conexión al pool mientras hay operadores esperando por el mismo turno.
    if (esMercadoPago) {
      const pago = await PagoFlow.findOne({ where: { venta_id: venta.id, proveedor_pago: 'MercadoPago' } });
      await reembolsosMercadoPago.verificarInicio(pago);
    } else if (metodoDevolucionFinal === 'Reembolso_Flow') {
      reserva = await reembolsos.reservar({ venta_id: venta.id }, 'Pagado', venta.monto_total);
      if (!reserva.nueva && !reserva.pago.flow_reembolso_id) {
        return res.status(409).json({ mensaje: 'Ya hay una solicitud Flow en curso o pendiente de conciliación.' });
      }
    }

    const descripcionAnulacion = `Anulación venta #${venta.id}: ${motivoLimpio}`.slice(0, 255);

    const ventaCompleta = await sequelize.transaction(async (t) => {
      const turnoLock = await Turno.findByPk(movimientoVenta.turno_id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!turnoLock || turnoLock.estado !== 'Abierto') {
        throw { status: 400, mensaje: 'Solo se pueden anular ventas del turno de caja actualmente abierto' };
      }

      const ventaLock = await Venta.findByPk(venta.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!ventaLock) {
        throw { status: 404, mensaje: 'Venta no encontrada' };
      }
      if (ventaLock.estado === 'Anulada') {
        throw { status: 400, mensaje: 'La venta ya fue anulada' };
      }

      let metodoMovimientoAnulacion = 'Efectivo';
      if (ventaLock.metodo_pago === 'Yape') {
        if (metodoDevolucionFinal === 'Efectivo') {
          metodoMovimientoAnulacion = 'Efectivo';
          ventaLock.estado_abono_yape = 'devuelto';
          ventaLock.metodo_devolucion = 'Efectivo';
        } else if (metodoDevolucionFinal === 'Extorno_Yape') {
          metodoMovimientoAnulacion = 'Yape';
          ventaLock.estado_abono_yape = 'devuelto';
          ventaLock.metodo_devolucion = 'Extorno_Yape';
        } else {
          // 'Reutilizar_Abono': anula la venta errónea, deja el abono 'vigente'
          // para su vinculación exacta en la venta de reemplazo.
          metodoMovimientoAnulacion = 'Yape';
          ventaLock.estado_abono_yape = 'vigente';
          ventaLock.metodo_devolucion = 'Reutilizar_Abono';
        }
      } else if (ventaLock.metodo_pago === 'Flow') {
        if (metodoDevolucionFinal === 'Efectivo') {
          const pago = await PagoFlow.findOne({ where: { venta_id: venta.id }, transaction: t, lock: t.LOCK.UPDATE });
          if (pago && reembolsos.estadosReembolso.includes(pago.estado)) {
            throw { status: 409, mensaje: 'Esta venta ya tiene una solicitud de devolución en Flow.' };
          }
          metodoMovimientoAnulacion = 'Efectivo';
          ventaLock.metodo_devolucion = 'Efectivo';
        } else {
          metodoMovimientoAnulacion = 'Flow';
          ventaLock.metodo_devolucion = 'Reembolso_Flow';
        }
        ventaLock.estado_abono_yape = null;
      } else {
        metodoMovimientoAnulacion = 'Efectivo';
        ventaLock.metodo_devolucion = 'Efectivo';
        ventaLock.estado_abono_yape = null;
      }

      // Hueco #2: TODA devolución en Efectivo (venta Efectivo, Yape o Flow) verifica
      // saldo físico disponible en la gaveta del turno para impedir saldo negativo.
      if (metodoMovimientoAnulacion === 'Efectivo') {
        const montoCentavos = aCentavos(movimientoVenta.monto);
        const efectivoDisponibleCentavos = await efectivoDisponibleEnTurnoCentavos(turnoLock.id, t);
        if (efectivoDisponibleCentavos < montoCentavos) {
          throw {
            status: 400,
            mensaje: `Efectivo insuficiente en caja para devolver esta venta en efectivo. Efectivo disponible: S/ ${centavosADecimalString(Math.max(0, efectivoDisponibleCentavos))}, monto a devolver: S/ ${centavosADecimalString(montoCentavos)}.`,
          };
        }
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
          await revertirConsumo({
            tipo: 'Venta',
            referencia_id: detalle.id,
            rechazarSiLoteVencido: true,
          }, t);
        }
      }

      ventaLock.estado = 'Anulada';
      ventaLock.motivo_anulacion = motivoLimpio;
      ventaLock.anulado_por = req.usuario.id;
      ventaLock.anulado_en = new Date();
      await ventaLock.save({ transaction: t });

      if (esMercadoPago) {
        const pago = await PagoFlow.findOne({
          where: { venta_id: venta.id, proveedor_pago: 'MercadoPago' }, transaction: t, lock: t.LOCK.UPDATE,
        });
        if (pago?.estado !== 'Pagado' || !pago.mp_order_id || aCentavos(pago.monto) !== aCentavos(ventaLock.monto_total)) {
          throw { status: 409, mensaje: 'La venta requiere una orden de Mercado Pago acreditada por el mismo importe.' };
        }
        await pago.update({ estado: 'ReembolsoPendiente', flow_reembolso_estado: 'por_conciliar' }, { transaction: t });
        await ventaLock.update({ flow_reembolso_estado: 'por_conciliar' }, { transaction: t });
      } else if (metodoMovimientoAnulacion === 'Flow') {
        // Solo contactar con Flow después de validar el turno y todos los lotes.
        const id = reserva.nueva ? await reembolsos.enviar(reserva, req) : reserva.pago.flow_reembolso_id;
        const pago = await reembolsos.registrarSolicitud(reserva.pago.id, id, t);
        await ventaLock.update({
          flow_reembolso_id: pago.flow_reembolso_id,
          flow_reembolso_estado: pago.flow_reembolso_estado,
        }, { transaction: t });
        await reembolsos.registrarMovimientoConfirmado(ventaLock, pago, t);
      } else {
        await MovimientoCaja.create({
          turno_id: turnoLock.id,
          tipo: 'Anulacion',
          descripcion: descripcionAnulacion,
          metodo: metodoMovimientoAnulacion,
          monto: movimientoVenta.monto,
          venta_id: venta.id,
          usuario_id: req.usuario.id,
        }, { transaction: t });
      }

      return Venta.findByPk(venta.id, {
        include: INCLUDE_VENTA,
        transaction: t,
      });
    });

    await registrarAuditoria({
      accion: 'venta_anulada',
      entidad: 'Venta',
      registro_id: String(ventaCompleta.id),
      resultado: 'exito',
      req,
      ip: null,
      detalle: `metodo_devolucion=${metodoDevolucionFinal}`,
    });

    if (ventaCompleta.metodo_pago === 'Flow' && metodoDevolucionFinal === 'Reembolso_Flow') {
      await registrarAuditoria({
        accion: 'flow_reembolso_solicitado',
        entidad: 'Venta',
        registro_id: String(ventaCompleta.id),
        resultado: 'exito',
        req,
        ip: null,
        detalle: `estado=${ventaCompleta.flow_reembolso_estado || 'created'}`,
      });
    }

    if (esMercadoPago) {
      const pago = await PagoFlow.findOne({ where: { venta_id: venta.id, proveedor_pago: 'MercadoPago' } });
      await reembolsosMercadoPago.conciliar(pago, { solicitar: true }).catch(() => {});
      return res.status(200).json(serializarVenta(await Venta.findByPk(venta.id, { include: INCLUDE_VENTA })));
    }
    return res.status(200).json(serializarVenta(ventaCompleta));
  } catch (err) {
    await reembolsos.liberarSiNoEnviada(reserva);
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    console.error('Error al anular venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  registrar,
  listar,
  obtener,
  verificarYape,
  anular,
  // Helpers reutilizados por flow.controller.js para mantener reglas idénticas
  INCLUDE_VENTA,
  TIPOS_COMPROBANTE_VALIDOS,
  MSG_SIN_TURNO,
  MSG_FACTURA_NO_HABILITADA,
  parsearIdPositivo,
  extraerIdempotencyKey,
  tieneValorTexto,
  serializarVenta,
};
