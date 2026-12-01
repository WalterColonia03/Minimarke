/**
 * tests/unit/caja.pu-caj-01.test.mjs
 *
 * PU-CAJ-01 (proteger correcto · Inmediata · CA-CAJ-02, CA-CAJ-04, CP-EVI-01..03)
 * Verifica el cálculo puro de arqueo y resumen de turno en servidor
 * (`server/services/caja.service.js`) y cliente (`client/src/utils/caja.js`).
 */

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { calcularMontosCaja } from '../../client/src/utils/caja.js';

const require = createRequire(import.meta.url);
const { calcularEsperados } = require('../../server/services/caja.service.js');

describe('[PU-CAJ-01] Cálculo puro de arqueo y resumen de turno (servidor y cliente)', () => {
  it('[PU-CAJ-01][CA-CAJ-02][CA-CAJ-04][CP-EVI-01] Apertura S/ 100.00 + Venta Efectivo S/ 7.00 cuenta apertura una sola vez (= 107.00)', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Venta', metodo: 'Efectivo', monto: '7.00' },
    ];
    const copiaOriginal = structuredClone(movimientos);

    const resServer = calcularEsperados(movimientos);
    const resClient = calcularMontosCaja(movimientos);

    expect(resServer).toEqual({
      monto_esperado_efectivo: 107,
      monto_esperado_yape: 0,
    });
    expect(resClient).toEqual({
      efectivo: 107,
      yape: 0,
    });
    // Inmutabilidad: no debe mutar el arreglo de entrada
    expect(movimientos).toEqual(copiaOriginal);
  });

  it('[PU-CAJ-01][CA-CAJ-02][CP-EVI-02] Apertura S/ 100.00 + Venta Yape S/ 7.00 mantiene efectivo en 100.00 y Yape en 7.00', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Venta', metodo: 'Yape', monto: '7.00' },
    ];

    const resServer = calcularEsperados(movimientos);
    const resClient = calcularMontosCaja(movimientos);

    expect(resServer).toEqual({
      monto_esperado_efectivo: 100,
      monto_esperado_yape: 7,
    });
    expect(resClient).toEqual({
      efectivo: 100,
      yape: 7,
    });
  });

  it('[PU-CAJ-01][CA-CAJ-02][CP-EVI-03] Anulación espejo en Efectivo y en Yape restituye exactamente a 100.00 / 0.00', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Venta', metodo: 'Efectivo', monto: '7.00' },
      { tipo: 'Anulacion', metodo: 'Efectivo', monto: '7.00' },
      { tipo: 'Venta', metodo: 'Yape', monto: '12.50' },
      { tipo: 'Anulacion', metodo: 'Yape', monto: '12.50' },
    ];

    const resServer = calcularEsperados(movimientos);
    const resClient = calcularMontosCaja(movimientos);

    expect(resServer).toEqual({
      monto_esperado_efectivo: 100,
      monto_esperado_yape: 0,
    });
    expect(resClient).toEqual({
      efectivo: 100,
      yape: 0,
    });
  });

  it('[PU-CAJ-01][CA-CAJ-04] Ingreso (+50), Egreso (-20), decimales (0.10 + 0.20) y lista vacía sin NaN', () => {
    const mix = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Ingreso', metodo: 'Efectivo', monto: '50.00' },
      { tipo: 'Egreso', metodo: 'Efectivo', monto: '20.00' },
    ];
    expect(calcularEsperados(mix)).toEqual({
      monto_esperado_efectivo: 130,
      monto_esperado_yape: 0,
    });
    expect(calcularMontosCaja(mix)).toEqual({
      efectivo: 130,
      yape: 0,
    });

    const decimales = [
      { tipo: 'Venta', metodo: 'Efectivo', monto: '0.10' },
      { tipo: 'Venta', metodo: 'Efectivo', monto: '0.20' },
      { tipo: 'Venta', metodo: 'Yape', monto: '3.30' },
    ];
    const decServer = calcularEsperados(decimales);
    const decClient = calcularMontosCaja(decimales);
    // Servidor redondea con toFixed(2); cliente conserva precisión binaria (documentado para Fase 04)
    expect(decServer.monto_esperado_efectivo).toBe(0.3);
    expect(decServer.monto_esperado_yape).toBe(3.3);
    expect(decClient.efectivo).toBeCloseTo(0.3, 2);
    expect(decClient.yape).toBeCloseTo(3.3, 2);

    expect(calcularEsperados([])).toEqual({
      monto_esperado_efectivo: 0,
      monto_esperado_yape: 0,
    });
    expect(calcularMontosCaja([])).toEqual({
      efectivo: 0,
      yape: 0,
    });
    expect(Number.isNaN(calcularEsperados([]).monto_esperado_efectivo)).toBe(false);
    expect(Number.isNaN(calcularMontosCaja(null).efectivo)).toBe(false);
  });
});
