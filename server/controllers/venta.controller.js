const { acumulado, seleccionar, distribuir, registrarDevolucion } = require('../services/devolucion');
const verificarOperador = require('../services/operadorCaja');
const { fichaVenta } = require('../utils/fichaVenta');
const { leerMonto, REGLA_MONTO, esEnteroNoNegativo, MONTO_MAXIMO, esUuid } = require('../utils/numeros');
const crypto = require('node:crypto');
const { Op, QueryTypes } = require('sequelize');
const { sequelize, Venta, DetalleVenta, Producto, Usuario, Cliente, Turno, MovimientoCaja, Configuracion, BajaInventario } = require('../models');
const { presentarVenta, presentarLista } = require('../presenters/venta.presenter');
const { consumirStockFIFO, revertirConsumo, calcularStockVigente } = require('../services/inventario.service');
const { calcularEsperados, planReembolso, METODOS_DIGITALES } = require('../services/caja.service');
const { consultarDniReniec, consultarRucSunat, consultarCeVerifik, fechaNacimientoValida } = require('../services/consulta.service');
const {
  rucValido, razonSocialValida,
  UMBRAL_IDENTIFICACION, NOMBRE_VALIDO, normalizarNumeroDocumento, normalizarNombre, validarDocumento, exigeIdentificacion,
} = require('../utils/documentos');
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');

// Mismo catálogo que MOTIVOS_BAJA en inventario.controller.js (sin config
// compartida cliente/servidor ni entre controllers en este proyecto) — una
// devolución que no repone stock a un producto es, en el fondo, una baja.
// Solo motivos que describen un producto devuelto por el cliente: "Robo o
// faltante" y "Consumo interno" permitirían encubrir una salida de mercadería
// como si fuera una devolución.
const MOTIVOS_PERDIDA_DEVOLUCION = ['Vencido', 'Dañado', 'Otro'];

// Un turno que lleva más de este tiempo abierto es casi seguro un olvido de
// cierre; seguir vendiendo en él mezclaría días distintos en un mismo arqueo.
const HORAS_MAXIMAS_TURNO = 24;

const REFERENCIA_PAGO = /^[A-Z0-9]{6,30}$/;
const leerReferencia = (valor) => (typeof valor === 'string' ? valor.trim().toUpperCase().replace(/[\s-]/g, '') : '');
const MSG_REINTENTO_DISTINTO = 'Este identificador ya corresponde a una solicitud de venta con otros datos. Verifica el historial antes de iniciar un cobro nuevo.';

function hashSolicitudVenta({ turno_id, metodo_pago, montoRecibido, totalEsperado, items, tipo_comprobante, cliente_ruc,
  cliente_tipo_documento, cliente_numero_documento, cliente_dni, cliente_nombre, cliente_fecha_nacimiento, esDigital, montosDigitales,
  referencias, depositos, efectivo, devolucion, razonSocialFinal, direccionFinal }) {
  const normalizado = {
    turno_id,
    metodo_pago,
    monto_recibido: montoRecibido,
    total_esperado: totalEsperado,
    items: items.map(({ producto_id, cantidad, ficha_venta }) => [Number(producto_id), Number(cantidad), ficha_venta])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    tipo_comprobante: tipo_comprobante || 'Boleta',
    cliente_ruc: typeof cliente_ruc === 'string' ? cliente_ruc.trim() : null,
    cliente_tipo_documento: cliente_tipo_documento || (cliente_dni ? 'DNI' : null),
    cliente_numero_documento: normalizarNumeroDocumento(cliente_numero_documento || cliente_dni || ''),
    cliente_nombre: normalizarNombre(cliente_nombre || ''),
    ...(cliente_tipo_documento === 'CE' && { cliente_fecha_nacimiento }),
    ...(tipo_comprobante === 'Factura' && { cliente_razon_social: razonSocialFinal, cliente_direccion: direccionFinal }),
    pagos_digitales: esDigital ? {
      depositos: depositos.map((deposito, i) => ({
        monto: montosDigitales[i],
        referencia: referencias[i],
        verificado: deposito?.verificado === true,
      })),
      efectivo,
      devolucion,
    } : null,
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalizado)).digest('hex');
}

const MSG_IDENTIFICACION = `Las compras mayores a S/ ${UMBRAL_IDENTIFICACION.toFixed(2)} requieren identificar al cliente con un DNI o carné de extranjería validado, o emitir factura con RUC.`;

// Efectivo realmente disponible en el turno para dar vuelto: apertura +
// movimientos en efectivo (ventas, ingresos manuales) - egresos/anulaciones.
// Sin este chequeo, el sistema aceptaba una venta en efectivo aunque la caja
// físicamente no tuviera cómo dar el cambio (ej. abren con S/20 y alguien
// paga con un billete de S/100 la primera venta del día).
const efectivoDisponibleEnTurno = async (turnoId, transaction) => {
  const movimientos = await MovimientoCaja.findAll({ where: { turno_id: turnoId }, transaction });
  return calcularEsperados(movimientos).monto_esperado_efectivo;
};

const INCLUDE_VENTA = [
  { association: 'usuario', attributes: ['id', 'nombre'] },
  { association: 'cliente', attributes: ['id', 'nombre', 'dni'] },
  { association: 'anulador', attributes: ['id', 'nombre'] },
  {
    association: 'detalles',
    include: [
      { association: 'producto', attributes: ['id', 'nombre', 'marca', 'codigo_barras'] },
      { association: 'consumos', separate: true, order: [['id', 'ASC']],
        include: [{ association: 'lote', attributes: ['id', 'codigo_lote', 'fecha_vencimiento', 'bloqueado', 'origen_registrado'] }] },
    ],
  },
];

const INCLUDE_VENTA_CON_DEPOSITOS = [
  ...INCLUDE_VENTA,
  {
    association: 'movimientos_caja',
    attributes: ['id', 'venta_id', 'monto', 'referencia_pago'],
    where: { tipo: 'Venta', metodo: { [Op.in]: METODOS_DIGITALES } },
    separate: true,
    order: [['id', 'ASC']],
  },
];

// El turno indicado por el punto de venta debe coincidir con el turno abierto
// obtenido para el usuario autenticado. El cliente no decide a qué caja abonar.
const MSG_SIN_TURNO = 'No puedes realizar ventas porque no tienes un turno de caja abierto. Abre un turno para continuar.';

function precioEnDecimos(producto) {
  // PostgreSQL devuelve DECIMAL con ceros finales, por ejemplo "10.10".
  const precio = leerMonto(Number(producto.precio));
  if (!Number.isFinite(precio) || precio <= 0) {
    throw { status: 400, mensaje: `Corrige el precio de "${producto.nombre}" antes de cobrar. ${REGLA_MONTO}` };
  }
  return Math.round(precio * 10);
}

const registrar = async (req, res) => {
  let hashSolicitud = null;
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ mensaje: 'Faltan los datos de la venta.' });
    }
    const { metodo_pago, monto_recibido, total_esperado, items, tipo_comprobante, cliente_dni, cliente_nombre, cliente_ruc, pago_digital_verificado, monto_digital, monto_efectivo, devolucion_transferencia, operacion_id, depositos_yape, referencia_digital, cliente_tipo_documento, cliente_numero_documento } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ mensaje: 'La venta debe tener al menos un producto' });
    }

    const esDigital = METODOS_DIGITALES.includes(metodo_pago);
    if (metodo_pago !== 'Efectivo' && !esDigital) {
      return res.status(400).json({ mensaje: 'El método de pago debe ser Efectivo, Yape o Plin' });
    }
    if (!esUuid(operacion_id)) {
      return res.status(400).json({ mensaje: 'Identificador de cobro inválido' });
    }
    const buscarOperacion = (transaction) => operacion_id
      ? Venta.findOne({ where: { operacion_id, usuario_id: req.usuario.id }, transaction, include: INCLUDE_VENTA_CON_DEPOSITOS })
      : null;
    const montoRecibido = metodo_pago === 'Efectivo' ? leerMonto(monto_recibido, 999999.9) : null;
    if (Number.isNaN(montoRecibido)) return res.status(400).json({ mensaje: `Monto recibido inválido. ${REGLA_MONTO}` });
    const recibidoDecimos = montoRecibido === null ? null : Math.round(montoRecibido * 10);
    const totalEsperado = total_esperado === undefined ? null : leerMonto(total_esperado);
    if (Number.isNaN(totalEsperado)) return res.status(400).json({ mensaje: `Total esperado inválido. ${REGLA_MONTO}` });

    if ((!esDigital && [monto_digital, monto_efectivo, devolucion_transferencia, referencia_digital, pago_digital_verificado].some(v => v != null)) ||
        (esDigital && monto_recibido != null) ||
        (depositos_yape !== undefined && (referencia_digital != null || pago_digital_verificado != null))) {
      return res.status(400).json({ mensaje: 'Los importes y referencias deben corresponder al método de pago seleccionado.' });
    }
    const yapeDividido = depositos_yape !== undefined;
    if (yapeDividido && (
      metodo_pago !== 'Yape' || monto_digital != null ||
      !Array.isArray(depositos_yape) || depositos_yape.length !== 2
    )) {
      return res.status(400).json({ mensaje: 'El cobro desde dos celulares requiere exactamente dos depósitos Yape.' });
    }

    const depositos = yapeDividido
      ? depositos_yape
      : esDigital ? [{ monto: monto_digital, verificado: pago_digital_verificado, referencia: referencia_digital }] : [];
    const referencias = depositos.map((deposito) => leerReferencia(deposito?.referencia));
    const montosDigitales = depositos.map((deposito) => leerMonto(deposito?.monto));
    const digitalDecimos = montosDigitales.reduce((suma, monto) => suma + Math.round(monto * 10), 0);
    const efectivo = esDigital ? leerMonto(monto_efectivo ?? 0) : 0;
    const devolucion = esDigital ? leerMonto(devolucion_transferencia ?? 0) : 0;
    const devolucionDecimos = Math.round(devolucion * 10);
    if (montosDigitales.some((monto) => !Number.isFinite(monto) || monto <= 0) ||
        digitalDecimos > Math.round(MONTO_MAXIMO * 10) || !Number.isFinite(efectivo) || !Number.isFinite(devolucion)) {
      return res.status(400).json({ mensaje: `Ingresa importes válidos y positivos para cada depósito. ${REGLA_MONTO}` });
    }
    if (depositos.some((deposito) => deposito?.verificado !== true)) {
      return res.status(400).json({ mensaje: 'Confirma cada depósito recibido en la cuenta del negocio.' });
    }
    if (referencias.some((ref) => !REFERENCIA_PAGO.test(ref)) || new Set(referencias).size !== referencias.length) {
      return res.status(400).json({ mensaje: 'Ingresa el número de operación de cada depósito (6 a 30 letras o dígitos, distinto en cada depósito).' });
    }
    if (esDigital && devolucionDecimos >= digitalDecimos) {
      return res.status(400).json({ mensaje: 'La devolución debe ser menor que el total depositado.' });
    }
    const digitalNetoDecimos = digitalDecimos - devolucionDecimos;
    const efectivoDecimos = Math.round(efectivo * 10);

    const { turno_id } = req.body;
    if (!Number.isSafeInteger(turno_id) || turno_id < 1) {
      return res.status(409).json({ mensaje: 'Actualiza la página para confirmar el turno de caja antes de vender.' });
    }
    const ids = new Set();
    for (const item of items) {
      if (!esEnteroNoNegativo(item?.producto_id) || Number(item.producto_id) < 1) {
        return res.status(400).json({ mensaje: 'Cada item debe tener un producto válido' });
      }
      if (ids.has(Number(item.producto_id))) {
        return res.status(400).json({ mensaje: 'Cada producto debe figurar una sola vez en el carrito.' });
      }
      ids.add(Number(item.producto_id));
      if (typeof item.ficha_venta !== 'string' || !/^[a-f0-9]{64}$/.test(item.ficha_venta)) {
        return res.status(409).json({ mensaje: 'Actualiza el carrito para verificar la ficha de cada producto.' });
      }
      if (!esEnteroNoNegativo(item?.cantidad) || Number(item.cantidad) < 1) {
        return res.status(400).json({ mensaje: 'La cantidad de cada item debe ser un número entero mayor a 0' });
      }
    }

    // El nombre, la razón social y la dirección enviados por el navegador no
    // son evidencia de identidad: el servidor los reemplaza con la consulta.
    const { cliente_razon_social, cliente_direccion, cliente_fecha_nacimiento } = req.body;
    const esFactura = tipo_comprobante === 'Factura';
    const datosBoleta = [cliente_tipo_documento, cliente_numero_documento, cliente_dni, cliente_nombre, cliente_fecha_nacimiento];
    const datosFactura = [cliente_ruc, cliente_razon_social, cliente_direccion];
    if (tipo_comprobante !== undefined && !['Boleta', 'Factura'].includes(tipo_comprobante)) {
      return res.status(400).json({ mensaje: 'El comprobante debe ser boleta o factura.' });
    }
    const presente = valor => valor != null && valor !== '';
    if ([...datosBoleta, ...datosFactura].some(valor => presente(valor) && typeof valor !== 'string') ||
        (esFactura ? datosBoleta : datosFactura).some(presente)) {
      return res.status(400).json({ mensaje: 'Los datos del comprador no corresponden al comprobante seleccionado.' });
    }

    let razonSocialFinal = null;
    let direccionFinal = null;
    let tipoDocFinal = null;
    let numeroDocFinal = null;
    let nombreFinal = null;
    if (esFactura) {
      if (!rucValido(cliente_ruc)) {
        return res.status(400).json({ mensaje: 'Revisa los 11 dígitos del RUC, incluido el dígito verificador.' });
      }
    } else if (datosBoleta.some(presente)) {
      tipoDocFinal = cliente_tipo_documento || (cliente_dni ? 'DNI' : null);
      numeroDocFinal = normalizarNumeroDocumento(cliente_numero_documento || cliente_dni);
      if (cliente_dni && (tipoDocFinal !== 'DNI' || cliente_dni.trim() !== numeroDocFinal)) {
        return res.status(400).json({ mensaje: 'El DNI no coincide con el documento del comprador.' });
      }
      const errorDocumento = validarDocumento(tipoDocFinal, cliente_numero_documento || cliente_dni);
      if (errorDocumento) return res.status(400).json({ mensaje: errorDocumento });
      if (tipoDocFinal === 'CE' && !fechaNacimientoValida(cliente_fecha_nacimiento)) {
        return res.status(400).json({ mensaje: 'Ingresa una fecha de nacimiento válida para consultar el carné de extranjería.' });
      }
      if (tipoDocFinal === 'DNI' && presente(cliente_fecha_nacimiento)) {
        return res.status(400).json({ mensaje: 'La fecha de nacimiento solo se usa para consultar el carné de extranjería.' });
      }
    }
    const sinIdentificar = !esFactura && !numeroDocFinal;

    hashSolicitud = hashSolicitudVenta({
      turno_id,
      razonSocialFinal: normalizarNombre(cliente_razon_social), direccionFinal: normalizarNombre(cliente_direccion) || null,
      metodo_pago, montoRecibido, totalEsperado, items, tipo_comprobante, cliente_ruc,
      cliente_tipo_documento, cliente_numero_documento, cliente_dni, cliente_nombre, cliente_fecha_nacimiento,
      esDigital, montosDigitales, referencias, depositos, efectivo, devolucion,
    });
    const ventaRegistrada = await buscarOperacion();
    if (ventaRegistrada) {
      if (ventaRegistrada.solicitud_hash !== hashSolicitud) {
        return res.status(409).json({ mensaje: MSG_REINTENTO_DISTINTO });
      }
      return res.status(200).json(presentarVenta(ventaRegistrada));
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
    if (turnoActivo.id !== turno_id) {
      return res.status(409).json({ mensaje: 'El turno de caja cambió. Revisa el carrito antes de volver a cobrar.' });
    }
    if (Date.now() - new Date(turnoActivo.fecha_apertura).getTime() > HORAS_MAXIMAS_TURNO * 3600000) {
      return res.status(400).json({ mensaje: `Tu turno lleva más de ${HORAS_MAXIMAS_TURNO} horas abierto. Ciérralo y abre uno nuevo para seguir vendiendo.` });
    }

    // La identidad guardada procede de la segunda consulta.
    if (esFactura) {
      const identidad = await consultarRucSunat(cliente_ruc);
      razonSocialFinal = normalizarNombre(identidad.razon_social);
      direccionFinal = normalizarNombre(identidad.direccion) || null;
      if (!razonSocialValida(razonSocialFinal)) {
        return res.status(502).json({ mensaje: 'La consulta SUNAT no devolvió una razón social verificable para ese RUC.' });
      }
    } else if (numeroDocFinal) {
      const identidad = tipoDocFinal === 'DNI'
        ? await consultarDniReniec(numeroDocFinal)
        : await consultarCeVerifik(numeroDocFinal, cliente_fecha_nacimiento);
      nombreFinal = normalizarNombre(identidad.nombre_completo);
      if (!NOMBRE_VALIDO.test(nombreFinal)) {
        return res.status(502).json({ mensaje: 'La consulta no devolvió nombres y apellidos verificables para ese documento.' });
      }
    }

    const cambio = (recibido, actual) => recibido !== undefined && normalizarNombre(recibido) !== normalizarNombre(actual);
    if (cambio(cliente_nombre, nombreFinal) || cambio(cliente_razon_social, razonSocialFinal) || cambio(cliente_direccion, direccionFinal)) {
      return res.status(409).json({ codigo: 'IDENTIDAD_CAMBIO', mensaje: 'Los datos cambiaron. Vuelve a consultar el documento antes de cobrar.' });
    }

    // ─── Validaciones previas (fuera de transacción) ──────────────────────────
    let totalPrevioDecimos = 0;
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
        return res.status(400).json({ mensaje: `"${producto.nombre}" solo tiene ${stockVigente} unidades disponibles. Revisa los lotes vencidos o inmovilizados.` });
      }
      totalPrevioDecimos += cantidadBase * precioEnDecimos(producto);
    }
    if (sinIdentificar && exigeIdentificacion(totalPrevioDecimos / 10)) {
      return res.status(400).json({ mensaje: MSG_IDENTIFICACION });
    }

    if (metodo_pago === 'Efectivo') {
      if (recibidoDecimos < totalPrevioDecimos) {
        return res.status(400).json({ mensaje: 'Monto recibido insuficiente' });
      }

      const vueltoPrev = (recibidoDecimos - totalPrevioDecimos) / 10;
      if (vueltoPrev > 0) {
        const disponiblePrev = await efectivoDisponibleEnTurno(turnoActivo.id);
        if (disponiblePrev < vueltoPrev) {
          return res.status(400).json({
            mensaje: `Monto en caja insuficiente para dar el vuelto. Efectivo disponible: S/ ${disponiblePrev.toFixed(2)}, vuelto necesario: S/ ${vueltoPrev.toFixed(2)}. Registra un ingreso en Caja antes de continuar.`,
          });
        }
      }
    }

    const venta = await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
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

      const repetida = await buscarOperacion(t);
      if (repetida) {
        if (repetida.solicitud_hash !== hashSolicitud) throw { status: 409, mensaje: MSG_REINTENTO_DISTINTO };
        return repetida.id;
      }

      let totalDecimos = 0;
      const detallesData = [];

      const itemsOrdenados = [...items].sort((a, b) => a.producto_id - b.producto_id);
      for (const item of itemsOrdenados) {
        const producto = await Producto.findByPk(item.producto_id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!producto || !producto.activo) throw { status: 400, mensaje: 'Producto no encontrado o inactivo' };

        if (item.ficha_venta !== fichaVenta(producto)) {
          throw { status: 409, mensaje: 'Cambió la ficha de ' + producto.nombre + '. Revisa el carrito antes de cobrar.' };
        }
        const cantidadBase = Number(item.cantidad);

        if (producto.stock < cantidadBase) throw { status: 400, mensaje: `Stock insuficiente para: ${producto.nombre}` };
        const subtotalDecimos = cantidadBase * precioEnDecimos(producto);
        totalDecimos += subtotalDecimos;

        detallesData.push({
          producto_id:      item.producto_id,
          producto_original: {
            nombre: producto.nombre,
            marca: producto.marca,
            codigo_barras: producto.codigo_barras ?? null,
            tributo: { codigo: producto.afectacion_igv },
          },
          cantidad:         cantidadBase,
          precio_unitario:  producto.precio,
          subtotal:         subtotalDecimos / 10,
        });
      }

      const monto_total = totalDecimos / 10;
      if (monto_total > MONTO_MAXIMO) {
        throw { status: 400, mensaje: 'El total excede el importe máximo de una venta' };
      }
      if (sinIdentificar && exigeIdentificacion(monto_total)) {
        throw { status: 400, mensaje: MSG_IDENTIFICACION };
      }
      if (totalEsperado !== null && totalEsperado !== monto_total) {
        throw { status: 409, mensaje: 'El precio del carrito cambió. Revisa el importe cobrado y vuelve a cargar los productos antes de registrar la venta.' };
      }
      if (metodo_pago === 'Efectivo' && recibidoDecimos < totalDecimos) {
        throw { status: 400, mensaje: 'Monto recibido insuficiente' };
      }

      const vuelto = metodo_pago === 'Efectivo'
        ? (recibidoDecimos - totalDecimos) / 10
        : null;

      if (esDigital && digitalNetoDecimos + efectivoDecimos !== totalDecimos) {
        throw { status: 400, mensaje: 'El efectivo y el pago digital aplicado deben sumar exactamente el total de la venta.' };
      }

      const salidaEfectivo = esDigital ? devolucion - efectivo : vuelto;
      if (salidaEfectivo > 0) {
        const disponible = await efectivoDisponibleEnTurno(turno.id, t);
        if (Math.round(disponible * 100) < Math.round(salidaEfectivo * 100)) {
          throw { status: 400, mensaje: 'Efectivo insuficiente en caja para entregar el cambio o la devolución.' };
        }
      }

      const tipoComprobanteFinal = tipo_comprobante || 'Boleta';
      let config = await Configuracion.findByPk(1, { transaction: t, lock: t.LOCK.UPDATE });
      if (!config) {
        // Dos primeras ventas pueden no encontrar todavía la fila a bloquear.
        // El segundo INSERT espera al primero y conserva su correlativo.
        await Configuracion.bulkCreate([{ id: 1 }], { transaction: t, ignoreDuplicates: true });
        config = await Configuracion.findByPk(1, { transaction: t, lock: t.LOCK.UPDATE });
      }
      if (esDigital && !config.qr_pago) {
        throw { status: 400, mensaje: 'Configura el QR de cobro del negocio antes de registrar pagos digitales.' };
      }
      if (esDigital) {
        const usada = await MovimientoCaja.findOne({
          where: { tipo: { [Op.in]: ['Venta', 'Ingreso'] }, metodo: { [Op.in]: METODOS_DIGITALES }, referencia_pago: { [Op.in]: referencias } },
          transaction: t,
        });
        const usadaHistorica = usada || await Venta.findOne({
          where: { referencia_pago: { [Op.in]: referencias } },
          transaction: t,
        });
        if (usadaHistorica) {
          throw { status: 409, mensaje: `El número de operación ${usadaHistorica.referencia_pago} ya fue usado en otra operación.` };
        }
      }
      const serie = esFactura ? config.serie_factura : config.serie_boleta;
      if (!(esFactura ? /^F[A-Z0-9]{3}$/ : /^B[A-Z0-9]{3}$/).test(serie)) {
        throw { status: 409, mensaje: 'Configura una serie válida para este tipo de comprobante.' };
      }
      // La fila de configuración está bloqueada hasta el commit. Incluimos
      // anuladas para que volver a una serie no recicle sus números.
      const ultimo = await Venta.max('numero_comprobante', { where: { serie_comprobante: serie }, transaction: t });
      if (ultimo >= 99999999) throw { status: 409, mensaje: 'Serie agotada. Configura una nueva serie de comprobantes.' };
      const campoCorrelativo = esFactura ? 'correlativo_factura' : 'correlativo_boleta';
      config[campoCorrelativo] = Number(ultimo || 0) + 1;
      await config.save({ transaction: t });

      // El documento y el nombre obtenido de la API se vinculan en la misma
      // transacción que el cobro. Actualiza clientes antiguos que se guardaron
      // con datos manuales para mantener el nombre oficial del documento.
      let clienteFinalId = null;
      if (!sinIdentificar) {
        const tipo = esFactura ? 'RUC' : tipoDocFinal;
        const numero = esFactura ? cliente_ruc : numeroDocFinal;
        const nombre = esFactura ? razonSocialFinal : nombreFinal;
        const documento = { tipo_documento: tipo, numero_documento: numero };
        const [clienteRow] = await Cliente.findOrCreate({
          where: tipo === 'DNI' ? { dni: numero } : documento,
          defaults: { ...documento, nombre, dni: tipo === 'DNI' ? numero : null },
          transaction: t,
        });
        // Las ventas anteriores pueden depender del nombre de la ficha.
        clienteFinalId = clienteRow.id;
      }

      // Conservar la configuración bloqueada para este cobro. El impuesto se
      // obtiene por diferencia para que las dos partidas siempre sumen el total.
      const totalCentimos = totalDecimos * 10;
      let baseCentimos = 0;
      for (const detalle of detallesData) {
        const original = detalle.producto_original;
        const { codigo } = original.tributo;
        if (!['10', '20', '30'].includes(codigo)) {
          throw { status: 409, mensaje: 'Revisa la afectación de IGV del producto ' + original.nombre };
        }
        const porcentaje = codigo === '10' ? config.igv : 0;
        const importe = Math.round(detalle.subtotal * 100);
        const base = Math.round(importe * 100 / (100 + porcentaje));
        original.tributo = { codigo, porcentaje, base_centimos: base, igv_centimos: importe - base };
        baseCentimos += base;
      }
      const nuevaVenta = await Venta.create({
        usuario_id:    req.usuario.id,
        emision: {
          vendedor_nombre: req.usuario.nombre,
          empresa: {
            nombre: config.nombre_empresa,
            ruc: config.ruc,
            direccion: config.direccion,
            telefono: config.telefono,
          },
          igv_porcentaje: config.igv,
          base_centimos: baseCentimos,
          igv_centimos: totalCentimos - baseCentimos,
        },
        cliente_id:    clienteFinalId,
        turno_id:      turno.id,
        metodo_pago,
        monto_total:   monto_total.toFixed(2),
        monto_recibido: metodo_pago === 'Efectivo' ? montoRecibido.toFixed(2) : null,
        monto_yape:    metodo_pago === 'Yape' ? (digitalNetoDecimos / 10).toFixed(2) : null,
        monto_plin:    metodo_pago === 'Plin' ? (digitalNetoDecimos / 10).toFixed(2) : null,
        monto_efectivo: esDigital ? efectivo.toFixed(2) : monto_total.toFixed(2),
        devolucion_transferencia: devolucion > 0 ? devolucion.toFixed(2) : null,
        operacion_id: operacion_id || null,
        solicitud_hash: hashSolicitud,
        vuelto:        metodo_pago === 'Efectivo' ? vuelto.toFixed(2) : null,
        tipo_comprobante: tipoComprobanteFinal,
        numero_comprobante: config[campoCorrelativo],
        serie_comprobante: serie,
        cliente_dni:   tipoDocFinal === 'DNI' ? numeroDocFinal : null,
        cliente_tipo_documento:   tipoDocFinal,
        cliente_numero_documento: numeroDocFinal,
        cliente_nombre:           nombreFinal,
        cliente_ruc:   esFactura ? cliente_ruc : null,
        cliente_razon_social: razonSocialFinal,
        cliente_direccion: direccionFinal,
        yape_verificado: esDigital,
        yape_verificado_por: esDigital ? req.usuario.id : null,
        yape_verificado_en: esDigital ? new Date() : null,
      }, { transaction: t });

      const detalles = await DetalleVenta.bulkCreate(
        detallesData.map((d) => ({ ...d, venta_id: nuevaVenta.id })),
        { transaction: t, returning: true }
      );

      // Descontar stock de los lotes en orden FEFO (primero vence, primero sale).
      // soloVigente: true — nunca se vende de un lote ya vencido, aunque el
      // pre-chequeo de arriba ya lo haya validado (cubre la ventana de carrera).
      for (const detalle of detalles) {
        await consumirStockFIFO({
          producto_id: detalle.producto_id,
          cantidad:    detalle.cantidad,
          tipo:        'Venta',
          referencia:  { detalle_venta_id: detalle.id },
          soloVigente: true,
        }, t);
      }

      const datosMovimiento = { turno_id: turno.id, venta_id: nuevaVenta.id, usuario_id: req.usuario.id };
      const pagos = esDigital
        ? [...montosDigitales.map((monto, i) => [metodo_pago, monto, referencias[i]]), ['Efectivo', efectivo]]
        : [['Efectivo', monto_total]];
      for (const [indice, [metodo, monto, referencia]] of pagos.entries()) {
        if (monto === 0) continue;
        const descripcion = yapeDividido && metodo === 'Yape'
          ? `Depósito Yape ${indice + 1} · venta #${nuevaVenta.id}`
          : `Venta #${nuevaVenta.id}`;
        await MovimientoCaja.create({
          ...datosMovimiento, tipo: 'Venta', descripcion, metodo, monto: monto.toFixed(2), referencia_pago: referencia || null,
        }, { transaction: t });
      }
      if (devolucion > 0) {
        await MovimientoCaja.create({
          ...datosMovimiento, tipo: 'DevolucionTransferencia',
          descripcion: `Excedente de ${metodo_pago} en venta #${nuevaVenta.id}`,
          metodo: 'Efectivo', monto: devolucion.toFixed(2),
        }, { transaction: t });
      }

      return nuevaVenta.id;
    });

    const ventaCompleta = await Venta.findByPk(venta, {
      include: INCLUDE_VENTA_CON_DEPOSITOS,
    });

    return res.status(201).json(presentarVenta(ventaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    if (err.name === 'SequelizeUniqueConstraintError' || err.parent?.code === '23505') {
      if (String(err.parent?.constraint || '').includes('operacion_id')) {
        try {
          const anterior = await Venta.findOne({
            where: { operacion_id: req.body?.operacion_id, usuario_id: req.usuario.id },
            include: INCLUDE_VENTA_CON_DEPOSITOS,
          });
          if (anterior?.solicitud_hash === hashSolicitud) {
            return res.status(200).json(presentarVenta(anterior));
          }
          if (anterior) return res.status(409).json({ mensaje: MSG_REINTENTO_DISTINTO });
        } catch (lookupError) {
          console.error('No se pudo consultar el reintento de venta:', lookupError);
        }
      }
      return res.status(409).json({ mensaje: 'Un número de operación, referencia de pago o documento ya fue usado. Revisa el historial antes de intentar de nuevo.' });
    }
    console.error('Error en registrar venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listar = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, metodo_pago, estado, pagina, limite } = req.query;
    const where = {};

    if (fecha_inicio && fecha_hasta && new Date(fecha_inicio) > new Date(fecha_hasta)) {
      return res.status(400).json({ mensaje: 'La fecha de inicio no puede ser posterior a la fecha final' });
    }

    if (fecha_inicio && fecha_hasta) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    } else if (fecha_inicio) {
      where.createdAt = { [Op.gte]: inicioDiaPeru(fecha_inicio) };
    } else if (fecha_hasta) {
      where.createdAt = { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) };
    }

    if (metodo_pago) {
      where.metodo_pago = metodo_pago;
    }

    if (estado) {
      where.estado = estado;
    }

    // Un Vendedor solo ve sus propias ventas; Administrador/Gerente ven todas.
    if (req.usuario.rol === 'Vendedor') {
      where.usuario_id = req.usuario.id;
    }

    const page = Math.max(1, parseInt(pagina) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(limite) || 25));
    const offset = (page - 1) * limit;

    const { count, rows } = await Venta.findAndCountAll({
      where,
      include: INCLUDE_VENTA,
      distinct: true,
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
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
    const venta = await Venta.findByPk(req.params.id, {
      include: INCLUDE_VENTA_CON_DEPOSITOS,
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

async function calcularReembolso(venta, seleccion) {
  const movimientosVenta = await MovimientoCaja.findAll({
    where: { venta_id: venta.id, tipo: { [Op.in]: ['Venta', 'DevolucionTransferencia'] } },
  });
  if (!movimientosVenta.some((m) => m.tipo === 'Venta')) {
    throw { status: 400, mensaje: 'La venta no tiene movimientos de caja asociados' };
  }
  const plan = planReembolso(movimientosVenta);
  const reembolsoDigital = ['Yape', 'Plin'].filter((metodo) => plan.devoluciones[metodo] > 0);
  const neto = plan.efectivoNeto + plan.devoluciones.Yape + plan.devoluciones.Plin;
  if (reembolsoDigital.length > 1 ||
      (venta.metodo_pago && (reembolsoDigital[0] || 'Efectivo') !== venta.metodo_pago) || Math.round(neto * 100) !== Math.round(Number(venta.monto_total) * 100)) {
    throw { status: 409, mensaje: 'Los pagos y el total de la venta no coinciden. Revisa los movimientos de caja.' };
  }
  const reparto = distribuir(venta, plan, seleccion);
  return { plan: reparto, reembolsoDigital: reembolsoDigital.filter(m => reparto.devoluciones[m] > 0) };
}

async function turnoReembolso(actor, venta, opciones = {}) {
  let turno = await Turno.findOne({ where: { usuario_id: actor.id, estado: 'Abierto' }, ...opciones });
  if (actor.rol === 'Vendedor' && turno?.id !== venta.turno_id) {
    throw { status: 403, mensaje: 'El turno de esta venta ya cerró. Solicita el reembolso al administrador o gerente.' };
  }
  if (!turno && actor.rol !== 'Vendedor' && venta.turno_id) {
    turno = await Turno.findOne({ where: { id: venta.turno_id, estado: 'Abierto' }, ...opciones });
  }
  if (!turno) throw { status: 409, mensaje: 'Se necesita una caja abierta para registrar el reembolso.' };
  return turno;
}

async function previsualizarReembolso(req, res) {
  try {
    const venta = await Venta.findByPk(req.params.id);
    if (!venta) return res.status(404).json({ mensaje: 'Venta no encontrada.' });
    if (req.usuario.rol === 'Vendedor' && venta.usuario_id !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'Solo puedes devolver tus propias ventas.' });
    }
    if (venta.estado !== 'Completada') return res.status(409).json({ mensaje: 'Esta venta ya no está vigente.' });
    const turno = await turnoReembolso(req.usuario, venta);
    const { plan } = await calcularReembolso(venta);
    const disponible = await efectivoDisponibleEnTurno(turno.id);
    return res.json({ turno_id: turno.id, disponible, ...plan });
  } catch (err) {
    return res.status(err.status || 500).json({ mensaje: err.mensaje || 'No se pudo comprobar el reembolso.' });
  }
}

const anular = async (req, res) => {
  try {
    const { motivo, detalles: decisiones, referencia_reembolso } = req.body ?? {};

    if (typeof motivo !== 'string' || !/(?:\p{L}.*){3}/su.test(motivo.slice(0, 256)) || motivo.length > 255) {
      return res.status(400).json({ mensaje: 'Describe el motivo con al menos tres letras y hasta 255 caracteres.' });
    }

    const venta = await Venta.findByPk(req.params.id, {
      include: [{ association: 'detalles' }],
    });
    if (!venta) {
      return res.status(404).json({ mensaje: 'Venta no encontrada' });
    }
    if (req.usuario.rol === 'Vendedor' && venta.usuario_id !== req.usuario.id) {
      return res.status(403).json({ mensaje: 'Solo puedes devolver tus propias ventas' });
    }
    if (venta.estado === 'Anulada') {
      return res.status(400).json({ mensaje: 'La venta ya fue anulada' });
    }

    // Un vendedor solo anula ventas de su turno abierto: una venta de un turno
    // ya cerrado cambiaría un arqueo que ya se contó y requiere que un
    // Administrador o Gerente la autorice.
    if (req.usuario.rol === 'Vendedor') {
      const turnoPropio = await Turno.findOne({ where: { usuario_id: req.usuario.id, estado: 'Abierto' } });
      if (!turnoPropio || venta.turno_id !== turnoPropio.id) {
        return res.status(403).json({ mensaje: 'Esta venta es de un turno ya cerrado. Pide a un Administrador o Gerente que la anule.' });
      }
    }

    // Por cada línea se indica cuántas unidades se pierden (dañadas/vencidas)
    // y cuántas vuelven a stock vendible; las perdidas generan una baja real
    // para que aparezcan en el reporte de mermas.
    if (!venta.detalles.length || !Array.isArray(decisiones) || decisiones.length !== venta.detalles.length ||
        decisiones.some(d => !Number.isSafeInteger(d?.id) || !Number.isSafeInteger(d.cantidad_perdida))) {
      return res.status(400).json({ mensaje: 'Debes indicar qué cantidad de cada producto vuelve a stock' });
    }
    const decisionPorDetalle = new Map(decisiones.map((d) => [Number(d?.id), d]));
    for (const detalle of venta.detalles) {
      const decision = decisionPorDetalle.get(detalle.id);
      if (!decision) {
        return res.status(400).json({ mensaje: `Falta indicar qué pasa con el producto de la línea #${detalle.id}` });
      }
      const perdida = decision.cantidad_perdida;
      if (!Number.isInteger(perdida) || perdida < 0 || perdida > detalle.cantidad) {
        return res.status(400).json({ mensaje: `La cantidad perdida de la línea #${detalle.id} debe ser un entero entre 0 y ${detalle.cantidad}` });
      }
      const nota = decision.motivo_perdida_detalle;
      if ((nota != null && (typeof nota !== 'string' || nota.length > 255)) ||
          (perdida === 0 && (decision.motivo_perdida || nota)) ||
          (decision.motivo_perdida === 'Otro' && !/\p{L}/u.test(nota ?? ''))) {
        return res.status(400).json({ mensaje: 'Revisa el detalle de la baja. Para otro motivo, indica la causa.' });
      }
      if (perdida > 0 && !MOTIVOS_PERDIDA_DEVOLUCION.includes(decision.motivo_perdida)) {
        return res.status(400).json({ mensaje: 'El motivo de la pérdida no es válido para un producto que no vuelve a stock' });
      }
    }

    const seleccion = seleccionar(venta, decisiones, req.body.version, req.body.turno_id);
    const { plan, reembolsoDigital } = await calcularReembolso(venta, seleccion);
    if (!reembolsoDigital.length && referencia_reembolso != null) {
      return res.status(400).json({ mensaje: 'El reembolso en efectivo no lleva número de operación.' });
    }
    const referenciaReembolso = leerReferencia(referencia_reembolso);
    if (reembolsoDigital.length > 0 && !REFERENCIA_PAGO.test(referenciaReembolso)) {
      return res.status(400).json({ mensaje: `Ingresa el número de operación de la devolución por ${reembolsoDigital.join(' / ')} (6 a 30 letras o dígitos).` });
    }

    await sequelize.transaction(async (t) => {
      await verificarOperador(req.usuario, t);
      const opciones = { transaction: t, lock: t.LOCK.UPDATE };
      const turno = await turnoReembolso(req.usuario, venta, opciones);
      if (req.body.turno_id !== undefined && req.body.turno_id !== turno.id) {
        throw { status: 409, mensaje: 'La caja cambió. Vuelve a consultar la venta antes de reembolsar.' };
      }

      const ventaLock = await Venta.findByPk(venta.id, opciones);
      if (req.usuario.rol === 'Vendedor' && turno.id !== ventaLock.turno_id) {
        throw { status: 409, mensaje: 'El turno de la venta cambió. Solicita la devolución a un administrador o gerente.' };
      }
      if (ventaLock.estado === 'Anulada') {
        throw { status: 400, mensaje: 'La venta ya fue anulada' };
      }
      if (acumulado(ventaLock).operaciones.length !== plan.version) {
        throw { status: 409, mensaje: 'Ya se registró otra devolución. Actualiza el historial.' };
      }
      if (reembolsoDigital.length > 0) {
        const [referenciaUsada] = await sequelize.query(`
          SELECT id
            FROM movimientos_caja
           WHERE tipo = 'Anulacion'
             AND metodo IN ('Yape', 'Plin')
             AND referencia_pago IS NOT NULL
             AND regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g') = :referencia
           LIMIT 1
           FOR UPDATE
        `, { replacements: { referencia: referenciaReembolso }, transaction: t, type: QueryTypes.SELECT });
        if (referenciaUsada) {
          throw { status: 409, mensaje: 'Ese número de operación ya está registrado en otra devolución.' };
        }
      }
      if (plan.efectivoNeto > 0) {
        const disponible = await efectivoDisponibleEnTurno(turno.id, t);
        if (Math.round(disponible * 100) < Math.round(plan.efectivoNeto * 100)) {
          throw { status: 400, mensaje: 'Efectivo insuficiente en caja para entregar el reembolso.' };
        }
      }

      const elegidas = new Map(seleccion.lineas.map(l => [l.id, l]));
      const detallesOrdenados = venta.detalles.filter(d => elegidas.has(d.id)).sort((a, b) => a.producto_id - b.producto_id);
      const productoIds = [...new Set(detallesOrdenados.map((detalle) => detalle.producto_id))];
      const productos = await Producto.findAll({
        where: { id: { [Op.in]: productoIds } }, order: [['id', 'ASC']], ...opciones,
      });
      const porId = new Map(productos.map((p) => [p.id, p]));

      for (const detalle of detallesOrdenados) {
        const decision = decisionPorDetalle.get(detalle.id);
        const perdida = decision.cantidad_perdida;
        const producto = porId.get(detalle.producto_id);
        const linea = elegidas.get(detalle.id);
        if (perdida < linea.cantidad && !producto?.activo) {
          throw { status: 409, mensaje: `El producto "${producto?.nombre ?? detalle.producto_id}" está inactivo. Reactívalo antes de devolver unidades al inventario.` };
        }
        let bajaCreada;
        if (perdida > 0) {
          bajaCreada = await BajaInventario.create({
            producto_id: detalle.producto_id,
            cantidad: perdida,
            motivo: decision.motivo_perdida,
            motivo_detalle: typeof decision.motivo_perdida_detalle === 'string' ? decision.motivo_perdida_detalle.trim() || null : null,
            usuario_id: req.usuario.id,
            venta_id: venta.id,
          }, { transaction: t });
        }
        linea.lotes = await revertirConsumo({
          lotes: decision.lotes,
          tipo: 'Venta', referencia_id: detalle.id, reponerStock: perdida === 0,
          bajaId: bajaCreada?.id, cantidadPerdida: perdida, cantidadVendida: linea.disponible, cantidadDevuelta: linea.cantidad, productoVenta: producto,
        }, t);
      }

      registrarDevolucion(ventaLock, seleccion, plan, turno, req.usuario, motivo.trim(), referenciaReembolso);
      if (seleccion.completa) {
        ventaLock.estado = 'Anulada';
        ventaLock.motivo_anulacion = motivo.trim();
        ventaLock.anulado_por = req.usuario.id;
        ventaLock.anulado_en = new Date();
      }
      await ventaLock.save({ transaction: t });

      // El dinero sale por el mismo medio por el que entró.
      const base = { turno_id: turno.id, venta_id: venta.id, usuario_id: req.usuario.id };
      if (plan.devoluciones.Efectivo > 0) {
        await MovimientoCaja.create({
          ...base, tipo: 'ReembolsoVenta', metodo: 'Efectivo', monto: plan.devoluciones.Efectivo.toFixed(2),
          descripcion: `Reembolso en efectivo · venta #${venta.id}`,
        }, { transaction: t });
      }
      for (const metodo of reembolsoDigital) {
        await MovimientoCaja.create({
          ...base, tipo: 'Anulacion', metodo, monto: plan.devoluciones[metodo].toFixed(2),
          descripcion: `Devolución por ${metodo} · venta #${venta.id}`,
          referencia_pago: referenciaReembolso,
        }, { transaction: t });
      }
      if (plan.reintegroEfectivo > 0) {
        await MovimientoCaja.create({
          ...base, tipo: 'Ingreso', metodo: 'Efectivo', monto: plan.reintegroEfectivo.toFixed(2),
          descripcion: `Reintegro del excedente entregado · venta #${venta.id}`,
        }, { transaction: t });
      }
    });

    const ventaCompleta = await Venta.findByPk(venta.id, {
      include: INCLUDE_VENTA,
    });

    return res.status(200).json(presentarVenta(ventaCompleta));
  } catch (err) {
    if (err.status && err.mensaje) {
      return res.status(err.status).json({ mensaje: err.mensaje });
    }
    if (err.original?.code === '23505' && err.original?.constraint === 'movimientos_reembolso_referencia_unica') {
      return res.status(409).json({ mensaje: 'Ese número de operación ya está registrado en otra devolución.' });
    }
    console.error('Error al anular venta:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { registrar, listar, obtener, anular, previsualizarReembolso };
