/**
 * tests/helpers/pdf-rows.mjs
 *
 * Parser PDF puro en Node (sin dependencias externas, usando `node:zlib`) para
 * reconstruir filas visuales reales a partir de las coordenadas de texto PDF
 * (`Tm` / `Td` / `TD` / `T*` / `TL` dentro de bloques `BT ... ET` y matriz `cm`)
 * tanto en streams `/FlateDecode` comprimidos como sin compresión.
 *
 * Compartido entre pruebas unitarias (`tests/unit/bloque4-reportes-dinero.test.mjs`)
 * y pruebas E2E (`tests/e2e/bloque4-demo.spec.mjs`) para garantizar que montos como
 * `Cobro confirmado` y `Pendiente de verificar` estén ligados a su fila visual exacta
 * y fallen de inmediato si aparecen intercambiados.
 */

import zlib from 'node:zlib';

function normalizarBufferPdf(entrada) {
  if (Buffer.isBuffer(entrada)) return entrada;
  if (entrada instanceof ArrayBuffer) return Buffer.from(entrada);
  if (ArrayBuffer.isView(entrada)) {
    return Buffer.from(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  }
  throw new TypeError('extraerFilasTextoPdf requiere un Buffer, Uint8Array o ArrayBuffer PDF.');
}

function decodificarLiteralPdf(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === '\r') {
      if (raw[i + 1] === '\n') i += 1;
      continue;
    }
    if (esc === '\n') continue;
    if (esc === 'n') out += '\n';
    else if (esc === 'r') out += '\r';
    else if (esc === 't') out += '\t';
    else if (esc === 'b') out += '\b';
    else if (esc === 'f') out += '\f';
    else if (esc === '(' || esc === ')' || esc === '\\') out += esc;
    else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      for (let k = 0; k < 2 && i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7'; k += 1) {
        i += 1;
        oct += raw[i];
      }
      out += String.fromCharCode(parseInt(oct, 8) & 0xff);
    } else {
      out += esc;
    }
  }
  return out;
}

function decodificarHexPdf(hexRaw) {
  const limpio = hexRaw.replace(/\s+/g, '');
  if (!limpio) return '';
  const par = limpio.length % 2 === 1 ? `${limpio}0` : limpio;
  const bytes = Buffer.from(par, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return out;
  }
  return bytes.toString('latin1');
}

function multiplicarMatriz(m1, m2) {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + b1 * c2,
    a1 * b2 + b1 * d2,
    c1 * a2 + d1 * c2,
    c1 * b2 + d1 * d2,
    e1 * a2 + f1 * c2 + e2,
    e1 * b2 + f1 * d2 + f2,
  ];
}

function aplicarMatriz(m, x, y) {
  return {
    x: x * m[0] + y * m[2] + m[4],
    y: x * m[1] + y * m[3] + m[5],
  };
}

function esDelimitadorPdf(ch) {
  return (
    ch === ' ' ||
    ch === '\t' ||
    ch === '\r' ||
    ch === '\n' ||
    ch === '\f' ||
    ch === '\0' ||
    ch === '(' ||
    ch === ')' ||
    ch === '<' ||
    ch === '>' ||
    ch === '[' ||
    ch === ']' ||
    ch === '{' ||
    ch === '}' ||
    ch === '/' ||
    ch === '%'
  );
}

function tokenizarStreamContenido(contenido) {
  const tokens = [];
  const len = contenido.length;
  let i = 0;

  const leerLiteral = () => {
    i += 1; // saltar '('
    let raw = '';
    let profundidad = 1;
    while (i < len && profundidad > 0) {
      const ch = contenido[i];
      if (ch === '\\') {
        raw += ch;
        i += 1;
        if (i < len) {
          raw += contenido[i];
          i += 1;
        }
        continue;
      }
      if (ch === '(') {
        profundidad += 1;
        raw += ch;
        i += 1;
        continue;
      }
      if (ch === ')') {
        profundidad -= 1;
        if (profundidad > 0) raw += ch;
        i += 1;
        continue;
      }
      raw += ch;
      i += 1;
    }
    return { type: 'str', value: decodificarLiteralPdf(raw) };
  };

  const leerHex = () => {
    i += 1; // saltar '<'
    const start = i;
    while (i < len && contenido[i] !== '>') i += 1;
    const raw = contenido.slice(start, i);
    if (i < len && contenido[i] === '>') i += 1;
    return { type: 'str', value: decodificarHexPdf(raw) };
  };

  const leerTokenSimple = () => {
    const start = i;
    while (i < len && !esDelimitadorPdf(contenido[i])) i += 1;
    const palabra = contenido.slice(start, i);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(palabra)) {
      return { type: 'num', value: Number(palabra) };
    }
    return { type: 'op', value: palabra };
  };

  const leerSiguiente = () => {
    while (i < len) {
      const ch = contenido[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0') {
        i += 1;
        continue;
      }
      if (ch === '%') {
        while (i < len && contenido[i] !== '\n' && contenido[i] !== '\r') i += 1;
        continue;
      }
      if (ch === '(') return leerLiteral();
      if (ch === '<') {
        if (contenido[i + 1] === '<') {
          i += 2;
          return { type: 'dict_start', value: '<<' };
        }
        return leerHex();
      }
      if (ch === '>') {
        if (contenido[i + 1] === '>') {
          i += 2;
          return { type: 'dict_end', value: '>>' };
        }
        i += 1;
        continue;
      }
      if (ch === '[') {
        i += 1;
        const elementos = [];
        while (i < len) {
          while (
            i < len &&
            (contenido[i] === ' ' ||
              contenido[i] === '\t' ||
              contenido[i] === '\r' ||
              contenido[i] === '\n' ||
              contenido[i] === '\f' ||
              contenido[i] === '\0')
          ) {
            i += 1;
          }
          if (i >= len) break;
          if (contenido[i] === ']') {
            i += 1;
            break;
          }
          const sub = leerSiguiente();
          if (sub) elementos.push(sub);
        }
        return { type: 'array', value: elementos };
      }
      if (ch === ']') {
        i += 1;
        continue;
      }
      if (ch === '/') {
        i += 1;
        const start = i;
        while (i < len && !esDelimitadorPdf(contenido[i])) i += 1;
        return { type: 'name', value: contenido.slice(start, i) };
      }
      if (ch === "'" || ch === '"') {
        i += 1;
        return { type: 'op', value: ch };
      }
      return leerTokenSimple();
    }
    return null;
  };

  while (i < len) {
    const tok = leerSiguiente();
    if (!tok) break;
    tokens.push(tok);
  }
  return tokens;
}

function extraerChunksPosicionadosDeStream(contenido) {
  if (!contenido || !contenido.includes('BT')) return [];
  const tokens = tokenizarStreamContenido(contenido);
  const chunks = [];

  let ctm = [1, 0, 0, 1, 0, 0];
  const pilaCtm = [];
  let inText = false;
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let leading = 0;
  const operandos = [];

  const emitirTexto = (textoRaw) => {
    const limpio = String(textoRaw ?? '').replace(/\s+/g, ' ').trim();
    if (!limpio) return;
    const { x, y } = aplicarMatriz(ctm, tm[4], tm[5]);
    chunks.push({ x, y, text: limpio });
  };

  const textoDesdeArregloTJ = (elementos) => {
    let out = '';
    for (const el of elementos) {
      if (el.type === 'str') {
        out += el.value;
      } else if (el.type === 'num' && el.value < -180 && out && !out.endsWith(' ')) {
        out += ' ';
      }
    }
    return out;
  };

  for (const tok of tokens) {
    if (tok.type !== 'op') {
      operandos.push(tok);
      continue;
    }

    const op = tok.value;
    if (op === 'q') {
      pilaCtm.push([...ctm]);
    } else if (op === 'Q') {
      if (pilaCtm.length > 0) ctm = pilaCtm.pop();
    } else if (op === 'cm' && operandos.length >= 6) {
      const nums = operandos.slice(-6).map((o) => Number(o.value));
      if (nums.every(Number.isFinite)) {
        ctm = multiplicarMatriz(nums, ctm);
      }
    } else if (op === 'BT') {
      inText = true;
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === 'ET') {
      inText = false;
    } else if (op === 'TL' && operandos.length >= 1) {
      const val = Number(operandos[operandos.length - 1].value);
      if (Number.isFinite(val)) leading = val;
    } else if (inText && op === 'Tm' && operandos.length >= 6) {
      const nums = operandos.slice(-6).map((o) => Number(o.value));
      if (nums.every(Number.isFinite)) {
        tm = [...nums];
        tlm = [...nums];
      }
    } else if (inText && (op === 'Td' || op === 'TD') && operandos.length >= 2) {
      const dx = Number(operandos[operandos.length - 2].value);
      const dy = Number(operandos[operandos.length - 1].value);
      if (Number.isFinite(dx) && Number.isFinite(dy)) {
        if (op === 'TD') leading = -dy;
        tlm = multiplicarMatriz([1, 0, 0, 1, dx, dy], tlm);
        tm = [...tlm];
      }
    } else if (inText && op === 'T*') {
      tlm = multiplicarMatriz([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm];
    } else if (inText && op === 'Tj' && operandos.length >= 1) {
      const ultimo = operandos[operandos.length - 1];
      if (ultimo.type === 'str') emitirTexto(ultimo.value);
    } else if (inText && op === 'TJ' && operandos.length >= 1) {
      const ultimo = operandos[operandos.length - 1];
      if (ultimo.type === 'array') emitirTexto(textoDesdeArregloTJ(ultimo.value));
    } else if (inText && op === "'" && operandos.length >= 1) {
      tlm = multiplicarMatriz([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm];
      const ultimo = operandos[operandos.length - 1];
      if (ultimo.type === 'str') emitirTexto(ultimo.value);
    } else if (inText && op === '"' && operandos.length >= 3) {
      tlm = multiplicarMatriz([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm];
      const ultimo = operandos[operandos.length - 1];
      if (ultimo.type === 'str') emitirTexto(ultimo.value);
    }

    operandos.length = 0;
  }

  return chunks;
}

function agruparChunksEnFilas(chunks, toleranciaY = 1.5) {
  if (!chunks.length) return [];
  const ordenados = [...chunks].sort((a, b) => {
    if (Math.abs(b.y - a.y) > toleranciaY) return b.y - a.y;
    return a.x - b.x;
  });

  const grupos = [];
  for (const chunk of ordenados) {
    let destino = null;
    for (const g of grupos) {
      if (Math.abs(g.y - chunk.y) <= toleranciaY) {
        destino = g;
        break;
      }
    }
    if (!destino) {
      grupos.push({ y: chunk.y, items: [chunk] });
    } else {
      destino.items.push(chunk);
    }
  }

  grupos.sort((a, b) => b.y - a.y);

  return grupos
    .map((g) => {
      g.items.sort((a, b) => a.x - b.x);
      return g.items.map((item) => item.text).join(' | ');
    })
    .filter(Boolean);
}

function descomprimirStreamPdf(chunk, trimmedChunk) {
  const intentos = [trimmedChunk, chunk];
  for (const candidato of intentos) {
    try {
      return zlib.inflateSync(candidato).toString('latin1');
    } catch {
      // continuar con fallback
    }
    try {
      return zlib.inflateRawSync(candidato).toString('latin1');
    } catch {
      // continuar
    }
  }
  return trimmedChunk.toString('latin1');
}

/**
 * Extrae y reconstruye las filas visuales de texto de un binario PDF real,
 * descomprimiendo todos los streams `/FlateDecode` (y soportando streams sin
 * compresión), respetando las coordenadas exactas Y/X de cada página.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer} pdfBuffer
 * @param {{ toleranciaY?: number }} [opciones]
 * @returns {string[]}
 */
export function extraerFilasTextoPdf(pdfBuffer, { toleranciaY = 1.5 } = {}) {
  const buf = normalizarBufferPdf(pdfBuffer);
  if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new Error('El buffer proporcionado no corresponde a un archivo PDF válido (%PDF-).');
  }

  const streamToken = Buffer.from('stream');
  const endstreamToken = Buffer.from('endstream');
  const filas = [];

  let pos = 0;
  while (pos < buf.length) {
    const startIdx = buf.indexOf(streamToken, pos);
    if (startIdx === -1) break;

    // Ignorar falsos positivos como `endstream`
    const prevByte = startIdx > 0 ? buf[startIdx - 1] : 0x20;
    const prevEsValido =
      prevByte === 0x20 ||
      prevByte === 0x0a ||
      prevByte === 0x0d ||
      prevByte === 0x09 ||
      prevByte === 0x3e || // '>'
      prevByte === 0x5d; // ']'
    if (!prevEsValido) {
      pos = startIdx + streamToken.length;
      continue;
    }

    let dataStart = startIdx + streamToken.length;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (buf[dataStart] === 0x0a) {
      dataStart += 1;
    } else {
      pos = startIdx + streamToken.length;
      continue;
    }

    const endIdx = buf.indexOf(endstreamToken, dataStart);
    if (endIdx === -1) break;

    let trimmedEnd = endIdx;
    if (trimmedEnd >= dataStart + 2 && buf[trimmedEnd - 2] === 0x0d && buf[trimmedEnd - 1] === 0x0a) {
      trimmedEnd -= 2;
    } else if (trimmedEnd > dataStart && (buf[trimmedEnd - 1] === 0x0a || buf[trimmedEnd - 1] === 0x0d)) {
      trimmedEnd -= 1;
    }

    const headerSlice = buf.subarray(Math.max(0, startIdx - 512), startIdx).toString('latin1');
    const esImagen = /\/Subtype\s*\/Image\b/.test(headerSlice);
    if (!esImagen) {
      const rawChunk = buf.subarray(dataStart, endIdx);
      const trimmedChunk = buf.subarray(dataStart, trimmedEnd);
      const contenido = /\/FlateDecode\b/.test(headerSlice)
        ? descomprimirStreamPdf(rawChunk, trimmedChunk)
        : trimmedChunk.toString('latin1');

      const chunks = extraerChunksPosicionadosDeStream(contenido);
      if (chunks.length > 0) {
        filas.push(...agruparChunksEnFilas(chunks, toleranciaY));
      }
    }

    pos = endIdx + endstreamToken.length;
  }

  return filas;
}

function extraerMontosSolesEnFila(fila) {
  const matches = String(fila || '').match(/S\/\s*-?\d+(?:,\d{3})*(?:\.\d{2})?/g) || [];
  return matches.map((m) => m.replace(/\s+/g, ' ').trim());
}

function normalizarMontoEsperado(valor) {
  return String(valor).replace(/\s+/g, ' ').trim();
}

/**
 * Valida estrictamente por FILA VISUAL los montos financieros del PDF de Reportes:
 * - Fila `Ventas registradas`: monto exacto `ventasRegistradas` y conteo `cantidadVentas`.
 * - Fila `Cobro confirmado`: contiene EXCLUSIVAMENTE `cobroConfirmado` (rechaza montos
 *   diferentes o intercambiados).
 * - Fila `Pendiente de verificar`: contiene EXCLUSIVAMENTE `pendienteVerificar` (rechaza
 *   montos diferentes o intercambiados).
 * - Rechaza símbolos prohibidos (`S/.`, `S./`) y la etiqueta obsoleta `Entró:`.
 *
 * @param {string[]} filas
 * @param {{ ventasRegistradas?: string, cobroConfirmado: string, pendienteVerificar: string, cantidadVentas?: number|string }} esperado
 */
export function verificarFilasPdfDinero(
  filas,
  { ventasRegistradas, cobroConfirmado, pendienteVerificar, cantidadVentas } = {}
) {
  if (!Array.isArray(filas) || filas.length === 0) {
    throw new Error('No se extrajeron filas visuales de texto del PDF.');
  }

  for (const fila of filas) {
    if (/S\/\.|S\.\//.test(fila)) {
      throw new Error(`Símbolo monetario inválido encontrado en fila PDF: "${fila}"`);
    }
    if (/Entr[óo]:/i.test(fila)) {
      throw new Error(`Etiqueta prohibida "Entró:" encontrada en fila PDF: "${fila}"`);
    }
  }

  const filaVentas = filas.find((f) => /^\s*Ventas registradas\b/i.test(f));
  if (!filaVentas) {
    throw new Error(`No se encontró la fila "Ventas registradas" en el PDF. Filas: ${JSON.stringify(filas.slice(0, 15))}`);
  }

  if (ventasRegistradas !== undefined && ventasRegistradas !== null) {
    const esperadoVentas = normalizarMontoEsperado(ventasRegistradas);
    const montosVentas = extraerMontosSolesEnFila(filaVentas);
    if (montosVentas.length !== 1 || montosVentas[0] !== esperadoVentas) {
      throw new Error(
        `Fila "Ventas registradas" no coincide: se esperaba exclusivamente "${esperadoVentas}", pero la fila contiene ${JSON.stringify(montosVentas)} ("${filaVentas}").`
      );
    }
  }

  if (cantidadVentas !== undefined && cantidadVentas !== null) {
    const cantStr = String(cantidadVentas).trim();
    const celdas = filaVentas.split('|').map((c) => c.trim());
    const coincideCelda = celdas.some((c) => c === cantStr);
    const coincideTexto = new RegExp(`\\b${cantStr}\\s+ventas?\\b`, 'i').test(filaVentas);
    if (!coincideCelda && !coincideTexto) {
      throw new Error(
        `Fila "Ventas registradas" no contiene la cantidad esperada (${cantStr}): "${filaVentas}".`
      );
    }
  }

  const filaCobroConfirmado = filas.find((f) => /^\s*Cobro confirmado\b/i.test(f));
  if (!filaCobroConfirmado) {
    throw new Error(`No se encontró la fila "Cobro confirmado" en el PDF. Filas: ${JSON.stringify(filas.slice(0, 15))}`);
  }
  const esperadoConfirmado = normalizarMontoEsperado(cobroConfirmado);
  const montosConfirmado = extraerMontosSolesEnFila(filaCobroConfirmado);
  if (montosConfirmado.length !== 1 || montosConfirmado[0] !== esperadoConfirmado) {
    throw new Error(
      `Fila "Cobro confirmado" no coincide (posible intercambio de montos): se esperaba exclusivamente "${esperadoConfirmado}", pero la fila contiene ${JSON.stringify(montosConfirmado)} ("${filaCobroConfirmado}").`
    );
  }

  const filaPendienteVerificar = filas.find((f) => /^\s*Pendiente de verificar\b/i.test(f));
  if (!filaPendienteVerificar) {
    throw new Error(`No se encontró la fila "Pendiente de verificar" en el PDF. Filas: ${JSON.stringify(filas.slice(0, 15))}`);
  }
  const esperadoPendiente = normalizarMontoEsperado(pendienteVerificar);
  const montosPendiente = extraerMontosSolesEnFila(filaPendienteVerificar);
  if (montosPendiente.length !== 1 || montosPendiente[0] !== esperadoPendiente) {
    throw new Error(
      `Fila "Pendiente de verificar" no coincide (posible intercambio de montos): se esperaba exclusivamente "${esperadoPendiente}", pero la fila contiene ${JSON.stringify(montosPendiente)} ("${filaPendienteVerificar}").`
    );
  }

  return {
    filaVentas,
    filaCobroConfirmado,
    filaPendienteVerificar,
  };
}
