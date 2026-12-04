export function formatMoneda(valor) {
  return `S/ ${parseFloat(valor).toFixed(2)}`;
}

// Para fechas "solo fecha" (sin hora, ej. fecha_vencimiento) el backend manda
// un string 'YYYY-MM-DD'. `new Date('YYYY-MM-DD')` lo interpreta como
// medianoche UTC, y al mostrarlo en un navegador en Perú (UTC-5) se corre un
// día hacia atrás (14/07 aparecía como 13/07). Por eso se extraen los
// componentes directo del string en vez de pasar por conversión de zona
// horaria — esto NO aplica a timestamps reales (createdAt, fecha_hora), que
// sí deben mostrarse en la hora local del navegador (ver formatFechaHora).
export function formatFecha(fecha) {
  if (!fecha) return '';
  if (typeof fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    const [yy, mm, dd] = fecha.split('-');
    return `${dd}/${mm}/${yy}`;
  }
  const d = new Date(fecha);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  return `${dd}/${mm}/${yy}`;
}

export function formatFechaHora(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${min}`;
}

export function formatStock(stock) {
  return `${stock} und(s)`;
}

// 'YYYY-MM-DD' de una fecha en el calendario LOCAL del navegador (no UTC).
// `date.toISOString().split('T')[0]` se usaba para esto en varios formularios
// (mínimos de fecha de vencimiento), pero toISOString() convierte a UTC
// primero — de noche en Perú (UTC-5) eso adelanta la fecha un día. Esto
// extrae año/mes/día directo de los getters locales, sin pasar por UTC.
export function fechaLocalISO(date = new Date()) {
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

// Convierte un monto (número o string decimal) a centavos enteros exactos,
// evitando errores IEEE-754 en POS (p. ej. 3 × 1.10 = 330 centavos exactos).
export function aCentavos(valor) {
  if (valor === null || valor === undefined || valor === '') {
    return 0;
  }

  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (limpio === '' || limpio === '.') return 0;

    const matchExacto = limpio.match(/^(-)?(\d*)(?:\.(\d{0,2}))?$/);
    if (matchExacto && (matchExacto[2] !== '' || (matchExacto[3] && matchExacto[3] !== ''))) {
      const negativo = Boolean(matchExacto[1]);
      const entero = matchExacto[2] ? Number(matchExacto[2]) : 0;
      const decimales = Number((matchExacto[3] || '').padEnd(2, '0'));
      const total = entero * 100 + decimales;
      if (!Number.isSafeInteger(total)) return NaN;
      return negativo && total !== 0 ? -total : total;
    }

    const num = Number(limpio);
    if (!Number.isFinite(num)) return NaN;
    const redondeado = Math.round(Number((num * 100).toPrecision(12)));
    return redondeado === 0 ? 0 : redondeado;
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return NaN;
    const texto = String(valor);
    const matchExacto = texto.match(/^(-)?(\d+)(?:\.(\d{1,2}))?$/);
    if (matchExacto) {
      const negativo = Boolean(matchExacto[1]);
      const entero = Number(matchExacto[2]);
      const decimales = Number((matchExacto[3] || '').padEnd(2, '0'));
      const total = entero * 100 + decimales;
      if (Number.isSafeInteger(total)) {
        return negativo && total !== 0 ? -total : total;
      }
    }
    const redondeado = Math.round(Number((valor * 100).toPrecision(12)));
    return redondeado === 0 ? 0 : redondeado;
  }

  return NaN;
}

// Convierte centavos enteros a número decimal exacto de hasta 2 decimales.
export function desdeCentavos(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) {
    return NaN;
  }
  const valor = Number((centavos / 100).toFixed(2));
  return valor === 0 ? 0 : valor;
}

// Deja solo dígitos y un único punto decimal (normaliza coma decimal "," -> ".",
// bloquea "e", "+", "-", letras, etc. — con type="number" el navegador los deja
// escribir igual, ya que "1e5" es notación científica válida para HTML). Limita
// a 6 dígitos enteros + múltiplos exactos de S/ 0.10 (primer decimal 0-9 y
// segundo decimal únicamente '0'). Usar junto con <input type="text" inputMode="decimal">.
export function sanitizarMonto(valor) {
  let limpio = String(valor ?? '').replace(/,/g, '.').replace(/[^0-9.]/g, '');

  const primerPunto = limpio.indexOf('.');
  if (primerPunto !== -1) {
    limpio = limpio.slice(0, primerPunto + 1) + limpio.slice(primerPunto + 1).replace(/\./g, '');
  }

  let [entero, decimal] = limpio.split('.');
  entero = (entero || '').slice(0, 6);
  if (decimal !== undefined) {
    const decimo = decimal.slice(0, 1);
    const centesimo = decimal.length >= 2 && decimal[1] === '0' ? '0' : '';
    limpio = `${entero}.${decimo}${centesimo}`;
  } else {
    limpio = entero;
  }

  return limpio;
}

// Verifica que un monto (número o cadena) represente un valor >= 0 en múltiplos
// exactos de S/ 0.10 (10 céntimos, sin monedas de 1 ni 5 céntimos).
export function esMontoMultiploDiezCentimos(valor) {
  const centavos = aCentavos(valor);
  return Number.isFinite(centavos) && centavos >= 0 && centavos % 10 === 0;
}

// Aplica un pegado sobre un valor de monto respetando el rango seleccionado
// (selectionStart / selectionEnd) y normalizando comas decimales.
export function aplicarPegadoMonto(valorActual, textoPegado, selectionStart, selectionEnd) {
  const actual = String(valorActual ?? '');
  const pegado = String(textoPegado ?? '');
  const combinado =
    typeof selectionStart === 'number' && typeof selectionEnd === 'number'
      ? actual.slice(0, selectionStart) + pegado + actual.slice(selectionEnd)
      : actual + pegado;
  return sanitizarMonto(combinado);
}

// Handler reusable de onPaste para inputs monetarios: respeta la selección
// actual del input y normaliza la coma decimal ("6,50" -> "6.50").
export function handlePasteMonto(e, valorActual, setValue) {
  e.preventDefault();
  const texto = e.clipboardData?.getData('text') ?? '';
  const target = e.currentTarget || e.target;
  const start = typeof target?.selectionStart === 'number' ? target.selectionStart : undefined;
  const end = typeof target?.selectionEnd === 'number' ? target.selectionEnd : undefined;
  const actual = valorActual !== undefined ? valorActual : (target?.value ?? '');
  const resultado = aplicarPegadoMonto(actual, texto, start, end);
  if (typeof setValue === 'function') {
    setValue(resultado);
  }
  return resultado;
}

// Props comunes para inputs monetarios controlados (<input type="text" inputMode="decimal">).
export function propsMonto(value, setValue) {
  return {
    type: 'text',
    inputMode: 'decimal',
    value,
    title: 'Solo montos en múltiplos de S/ 0.10 (ej. 0.10, 0.20, 0.50, 1.00)',
    onChange: (e) => setValue(sanitizarMonto(e.target.value)),
    onKeyDown: (e) => {
      if (['e', 'E', '+', '-'].includes(e.key)) {
        e.preventDefault();
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const target = e.currentTarget || e.target;
        const actual = String(target?.value ?? value ?? '');
        const start = typeof target?.selectionStart === 'number' ? target.selectionStart : null;
        const end = typeof target?.selectionEnd === 'number' ? target.selectionEnd : null;
        const punto = actual.indexOf('.');
        if (punto !== -1 && start !== null && start === end && start >= punto + 2) {
          e.preventDefault();
        }
      }
    },
    onPaste: (e) => handlePasteMonto(e, value, setValue),
  };
}
