/**
 * server/utils/caja.js
 *
 * Utilidades puras de caja y comprobantes (sin dependencias de BD):
 *  - calcularResumenTurno: arqueo exacto en centavos enteros separando Efectivo y Yape,
 *    garantizando que Anulacion en Efectivo descuenta gaveta física y Anulacion en Yape
 *    descuenta saldo digital Yape sin alterar el efectivo en gaveta (DEC-VEN-03).
 *  - validarIdentificacionAdquirenteBoleta: regla Art. 8, numeral 3.10 del Reglamento
 *    de Comprobantes de Pago (R.S. N.° 007-99/SUNAT) para Boletas > S/ 700.00 o cuando
 *    el comprador solicita identificación (DEC-VEN-02).
 */

const { aCentavos, desdeCentavos } = require('./dinero');

const UMBRAL_IDENTIFICACION_BOLETA_CENTAVOS = 70000; // S/ 700.00 exactos
const TIPOS_DOC_BOLETA_VALIDOS = ['DNI', 'CE', 'Pasaporte'];
const REGEX_DNI = /^\d{8}$/;
const REGEX_CE_PASAPORTE = /^[A-Za-z0-9-]{6,15}$/;
const MAX_NOMBRE_ADQUIRENTE_LEN = 150;

/**
 * Calcula el resumen esperado de un turno en centavos enteros exactos.
 * Soporta tanto la columna BD `metodo` como el alias `metodo_pago`.
 *
 * Reglas de signo:
 *  - 'Apertura', 'Venta', 'Ingreso' suman al canal correspondiente.
 *  - 'Egreso', 'Anulacion' restan del canal correspondiente:
 *      * Anulacion + Efectivo -> reduce esperado_efectivo (gaveta) y NO esperado_yape.
 *      * Anulacion + Yape     -> reduce esperado_yape y NO esperado_efectivo.
 *
 * @param {Array<{ tipo: string, metodo?: string, metodo_pago?: string, monto: string|number }>} movimientos
 */
function calcularResumenTurno(movimientos) {
  let efectivoCentavos = 0;
  let yapeCentavos = 0;
  let flowCentavos = 0;

  for (const m of movimientos || []) {
    if (!m) continue;
    const metodo = m.metodo ?? m.metodo_pago;
    const montoCentavos = aCentavos(m.monto);
    if (!Number.isFinite(montoCentavos)) continue;

    if (m.tipo === 'Egreso' || m.tipo === 'Anulacion') {
      if (metodo === 'Efectivo') efectivoCentavos -= montoCentavos;
      else if (metodo === 'Yape') yapeCentavos -= montoCentavos;
      else if (metodo === 'Flow') flowCentavos -= montoCentavos;
    } else if (metodo === 'Efectivo') {
      efectivoCentavos += montoCentavos;
    } else if (metodo === 'Yape') {
      yapeCentavos += montoCentavos;
    } else if (metodo === 'Flow') {
      flowCentavos += montoCentavos;
    }
  }

  const esperadoEfectivo = desdeCentavos(efectivoCentavos);
  const esperadoYape = desdeCentavos(yapeCentavos);
  const esperadoFlow = desdeCentavos(flowCentavos);

  return {
    esperado_efectivo: esperadoEfectivo,
    esperado_yape: esperadoYape,
    esperado_flow: esperadoFlow,
    monto_esperado_efectivo: esperadoEfectivo,
    monto_esperado_yape: esperadoYape,
    monto_esperado_flow: esperadoFlow,
    esperado_efectivo_centavos: efectivoCentavos,
    esperado_yape_centavos: yapeCentavos,
    esperado_flow_centavos: flowCentavos,
  };
}

/**
 * Retorna el efectivo físico disponible en el turno en centavos enteros.
 */
function calcularEfectivoDisponibleCentavos(movimientos) {
  return calcularResumenTurno(movimientos).esperado_efectivo_centavos;
}

const limpiarTextoOpcional = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Valida la identificación del adquirente en Boletas conforme al Art. 8, numeral 3.10
 * del Reglamento de Comprobantes de Pago (R.S. N.° 007-99/SUNAT — DEC-VEN-02):
 *  - Total <= S/ 700.00 (incluyendo S/ 700.00 exactos) sin solicitud ni datos -> permitido sin ID.
 *  - Total > S/ 700.00, o identificacion_solicitada === true, o si se envió algún dato
 *    de identificación -> exige tipo ('DNI' | 'CE' | 'Pasaporte'), número válido,
 *    apellidos y nombres no vacíos.
 */
function validarIdentificacionAdquirenteBoleta({
  totalCentavos,
  identificacion_solicitada = false,
  cliente_tipo_doc = null,
  cliente_doc = null,
  cliente_dni = null,
  cliente_apellidos = null,
  cliente_nombres = null,
  cliente_nombre = null,
} = {}) {
  const superaUmbral = Number(totalCentavos) > UMBRAL_IDENTIFICACION_BOLETA_CENTAVOS;
  const solicitada = Boolean(identificacion_solicitada);

  const tipoDoc = limpiarTextoOpcional(cliente_tipo_doc);
  const docPrincipal = limpiarTextoOpcional(cliente_doc);
  const docLegacy = limpiarTextoOpcional(cliente_dni);
  const docFinal = docPrincipal || docLegacy;
  const apellidos = limpiarTextoOpcional(cliente_apellidos);
  const nombres = limpiarTextoOpcional(cliente_nombres);
  const nombreLegacy = limpiarTextoOpcional(cliente_nombre);

  const hayAlgunDato = Boolean(tipoDoc || docFinal || apellidos || nombres || nombreLegacy);
  const requiereIdentificacion = superaUmbral || solicitada || hayAlgunDato;

  if (!requiereIdentificacion) {
    return {
      ok: true,
      requiereIdentificacion: false,
      tieneIdentificacion: false,
      identificacion_solicitada: false,
      cliente_tipo_doc: null,
      cliente_doc: null,
      cliente_apellidos: null,
      cliente_nombres: null,
      cliente_nombre: null,
      error: null,
    };
  }

  if (!tipoDoc && !docFinal && !apellidos && !nombres) {
    const error = superaUmbral
      ? 'Para boletas que superan S/ 700.00 es obligatorio consignar tipo y número de documento, apellidos y nombres del adquirente (Art. 8.3.10 R.S. N.° 007-99/SUNAT).'
      : 'Al solicitar identificación del adquirente debes consignar tipo y número de documento, apellidos y nombres (Art. 8.3.10 R.S. N.° 007-99/SUNAT).';
    return { ok: false, requiereIdentificacion: true, tieneIdentificacion: false, error };
  }

  if (!TIPOS_DOC_BOLETA_VALIDOS.includes(tipoDoc)) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: 'El tipo de documento del adquirente es obligatorio y debe ser DNI, CE o Pasaporte (Art. 8.3.10 R.S. N.° 007-99/SUNAT).',
    };
  }

  if (!docFinal) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: `El número de ${tipoDoc} del adquirente es obligatorio.`,
    };
  }

  if (tipoDoc === 'DNI') {
    if (!REGEX_DNI.test(docFinal)) {
      return {
        ok: false,
        requiereIdentificacion: true,
        tieneIdentificacion: false,
        error: 'El DNI del adquirente debe tener exactamente 8 dígitos numéricos.',
      };
    }
  } else if (!REGEX_CE_PASAPORTE.test(docFinal)) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: `El número de ${tipoDoc} debe tener entre 6 y 15 caracteres alfanuméricos o guiones.`,
    };
  }

  if (!apellidos) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: 'Los apellidos del adquirente son obligatorios (Art. 8.3.10 R.S. N.° 007-99/SUNAT).',
    };
  }
  if (apellidos.length > MAX_NOMBRE_ADQUIRENTE_LEN) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: `Los apellidos del adquirente no pueden superar los ${MAX_NOMBRE_ADQUIRENTE_LEN} caracteres.`,
    };
  }

  if (!nombres) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: 'Los nombres del adquirente son obligatorios (Art. 8.3.10 R.S. N.° 007-99/SUNAT).',
    };
  }
  if (nombres.length > MAX_NOMBRE_ADQUIRENTE_LEN) {
    return {
      ok: false,
      requiereIdentificacion: true,
      tieneIdentificacion: false,
      error: `Los nombres del adquirente no pueden superar los ${MAX_NOMBRE_ADQUIRENTE_LEN} caracteres.`,
    };
  }

  return {
    ok: true,
    requiereIdentificacion: true,
    tieneIdentificacion: true,
    identificacion_solicitada: solicitada,
    cliente_tipo_doc: tipoDoc,
    cliente_doc: docFinal,
    cliente_apellidos: apellidos,
    cliente_nombres: nombres,
    cliente_nombre: `${nombres} ${apellidos}`.trim(),
    error: null,
  };
}

module.exports = {
  UMBRAL_IDENTIFICACION_BOLETA_CENTAVOS,
  TIPOS_DOC_BOLETA_VALIDOS,
  calcularResumenTurno,
  calcularEfectivoDisponibleCentavos,
  validarIdentificacionAdquirenteBoleta,
};
