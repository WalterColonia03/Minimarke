/**
 * tests/unit/ventas-caja.block1.test.mjs
 *
 * Pruebas unitarias Bloque 1 — Ventas + Caja (H-VEN-20, H-VEN-24, CHG-05, CHG-06).
 * Verifica aritmética exacta en centavos enteros, parseo estricto DECIMAL(10,2)
 * en servidor (`server/utils/dinero.js`) y utilidades cliente (`client/src/utils/format.js`).
 */

import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import {
  aCentavos as aCentavosClient,
  desdeCentavos as desdeCentavosClient,
  sanitizarMonto,
  aplicarPegadoMonto,
  handlePasteMonto,
  propsMonto,
  formatMoneda,
} from '../../client/src/utils/format.js';

const require = createRequire(import.meta.url);
const {
  MAX_DECIMAL_10_2,
  aCentavos,
  desdeCentavos,
  centavosADecimalString,
  parsearMontoEstricto,
} = require('../../server/utils/dinero.js');

describe('[Bloque 1][H-VEN-20] server/utils/dinero.js — centavos exactos y parseo estricto', () => {
  it('calcula 3 × 1.10 como exactamente 330 centavos sin residuos binarios IEEE-754', () => {
    const precioCentavos = aCentavos('1.10');
    const totalCentavos = precioCentavos * 3;
    expect(precioCentavos).toBe(110);
    expect(totalCentavos).toBe(330);
    expect(aCentavos(3 * 1.10)).toBe(330);
    expect(desdeCentavos(totalCentavos)).toBe(3.3);
    expect(centavosADecimalString(totalCentavos)).toBe('3.30');

    // Escenario POS: 3.29 < 3.30 (rechazado), 3.30 === 3.30 (vuelto exacto 0.00)
    const pagoInsuficiente = parsearMontoEstricto(3.29);
    const pagoExacto = parsearMontoEstricto(3.30);
    expect(pagoInsuficiente.ok).toBe(true);
    expect(pagoInsuficiente.centavos).toBe(329);
    expect(pagoInsuficiente.centavos < totalCentavos).toBe(true);

    expect(pagoExacto.ok).toBe(true);
    expect(pagoExacto.centavos).toBe(330);
    expect(pagoExacto.centavos - totalCentavos).toBe(0);
    expect(desdeCentavos(pagoExacto.centavos - totalCentavos)).toBe(0);
    expect(centavosADecimalString(pagoExacto.centavos - totalCentavos)).toBe('0.00');
  });

  it('evita deriva decimal en 0.10 + 0.20 y normaliza -0 a 0', () => {
    const sumaCentavos = aCentavos('0.10') + aCentavos('0.20');
    expect(sumaCentavos).toBe(30);
    expect(desdeCentavos(sumaCentavos)).toBe(0.3);
    expect(Object.is(aCentavos(-0), -0)).toBe(false);
    expect(Object.is(desdeCentavos(-0), -0)).toBe(false);
  });

  it('acepta el límite exacto de DECIMAL(10, 2) (99999999.99) y rechaza desbordes', () => {
    expect(MAX_DECIMAL_10_2).toBe(99999999.99);

    const limiteOk = parsearMontoEstricto('99999999.99');
    expect(limiteOk).toEqual({
      ok: true,
      valor: 99999999.99,
      centavos: 9999999999,
      error: null,
    });

    for (const desborde of ['100000000.00', 100000000, '999999999.99', 999999999.99]) {
      const res = parsearMontoEstricto(desborde);
      expect(res.ok, `debió rechazar ${String(desborde)}`).toBe(false);
      expect(res.valor).toBeNull();
      expect(res.centavos).toBeNull();
    }
  });

  it('rechaza valores malformados, tipos inválidos, sufijos, notación científica, negativos y >2 decimales', () => {
    const invalidos = [
      null,
      undefined,
      true,
      false,
      '',
      '   ',
      '500abc',
      'abc',
      '12.34.56',
      '6,99',
      '+50',
      '.50',
      '500.',
      '1e2',
      '1E5',
      NaN,
      Infinity,
      -Infinity,
      -1,
      '-0.01',
      '1.234',
      1.234,
      {},
      [],
    ];

    for (const caso of invalidos) {
      const res = parsearMontoEstricto(caso);
      expect(res.ok, `debió rechazar ${JSON.stringify(caso)}`).toBe(false);
      expect(res.error).toBeTruthy();
    }
  });

  it('respeta opciones min, max, permitirCero y maxDecimales', () => {
    expect(parsearMontoEstricto(0, { permitirCero: true }).ok).toBe(true);
    expect(parsearMontoEstricto(0, { permitirCero: false }).ok).toBe(false);
    expect(parsearMontoEstricto('499.99', { min: 500 }).ok).toBe(false);
    expect(parsearMontoEstricto('500.00', { min: 500 })).toEqual({
      ok: true,
      valor: 500,
      centavos: 50000,
      error: null,
    });
    expect(parsearMontoEstricto('5000.01', { max: 5000 }).ok).toBe(false);
    expect(parsearMontoEstricto('5000.00', { max: 5000 }).ok).toBe(true);
  });
});

describe('[Bloque 1][H-VEN-20][H-VEN-24] client/src/utils/format.js — centavos exactos y pegado con coma', () => {
  it('calcula centavos exactos en cliente para 3 × 1.10, 3.29 y 3.30', () => {
    const totalCentavos = aCentavosClient(1.10) * 3;
    expect(totalCentavos).toBe(330);
    expect(aCentavosClient(3 * 1.10)).toBe(330);
    expect(aCentavosClient('3.29')).toBe(329);
    expect(aCentavosClient('3.29') < totalCentavos).toBe(true);
    expect(aCentavosClient('3.30')).toBe(330);
    expect(desdeCentavosClient(aCentavosClient('3.30') - totalCentavos)).toBe(0);
    expect(aCentavosClient('.50')).toBe(50);
    expect(aCentavosClient('3.')).toBe(300);
    expect(aCentavosClient('')).toBe(0);
  });

  it('sanitizarMonto normaliza coma decimal "," -> "." y limita a 6 enteros + 2 decimales', () => {
    expect(sanitizarMonto('6,99')).toBe('6.99');
    expect(sanitizarMonto('12,345')).toBe('12.34');
    expect(sanitizarMonto('S/ 6,99')).toBe('6.99');
    expect(sanitizarMonto('-50,2')).toBe('50.2');
    expect(sanitizarMonto('12.3.4')).toBe('12.34');
    expect(sanitizarMonto('1234567,89')).toBe('123456.89');
  });

  it('aplicarPegadoMonto y handlePasteMonto respetan selectionStart/selectionEnd y normalizan "6,99" -> "6.99"', () => {
    // Pegar sobre campo vacío
    expect(aplicarPegadoMonto('', '6,99', 0, 0)).toBe('6.99');
    // Reemplazar todo el texto seleccionado ("10.00" -> "6.99")
    expect(aplicarPegadoMonto('10.00', '6,99', 0, 5)).toBe('6.99');
    // Reemplazar solo parte entera ("10" en "10.00" -> "25.00")
    expect(aplicarPegadoMonto('10.00', '25', 0, 2)).toBe('25.00');
    // Insertar decimales con coma al final ("5" + ",50" -> "5.50")
    expect(aplicarPegadoMonto('5', ',50', 1, 1)).toBe('5.50');

    const preventDefault = vi.fn();
    const setValue = vi.fn();
    const eventoSintetico = {
      preventDefault,
      clipboardData: { getData: () => '6,99' },
      currentTarget: { value: '10.00', selectionStart: 0, selectionEnd: 5 },
    };

    const resultado = handlePasteMonto(eventoSintetico, '10.00', setValue);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(resultado).toBe('6.99');
    expect(setValue).toHaveBeenCalledWith('6.99');
  });

  it('propsMonto bloquea e/E/+/- y conserva compatibilidad de formatMoneda (DEC-MSG-01 pendiente)', () => {
    const setValue = vi.fn();
    const props = propsMonto('10.00', setValue);

    const preventE = vi.fn();
    props.onKeyDown({ key: 'e', preventDefault: preventE });
    expect(preventE).toHaveBeenCalledTimes(1);

    const preventDigit = vi.fn();
    props.onKeyDown({ key: '5', preventDefault: preventDigit });
    expect(preventDigit).not.toHaveBeenCalled();

    // Símbolo S./ se conserva sin cambios hasta aprobación de DEC-MSG-01
    expect(formatMoneda(3.3)).toBe('S./ 3.30');
  });
});
