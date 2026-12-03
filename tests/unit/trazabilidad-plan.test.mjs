import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectInventory, verifyPlan } from '../../scripts/verify-plan-traceability.mjs';

const plan = fs.readFileSync('docs/PLANIFICACION_VIVA.md', 'utf8');
const inventario = collectInventory(process.cwd());

describe('Trazabilidad bidireccional del plan', () => {
  it('resuelve el inventario real y las dos direcciones de cada operación', () => {
    const resultado = verifyPlan(inventario, plan);
    expect(resultado.errors).toEqual([]);
    expect(resultado.controlApiEdges).toBeGreaterThan(0);
    expect(resultado.operationEdges).toBeGreaterThan(0);
  });

  it.each([
    ['endpoint inventado', 'GET /api/ensayo-solo-documentado', 'Referencia API inexistente'],
    ['prueba inventada', 'tests/ensayo-sin-archivo.test.mjs', 'Referencia a prueba inexistente'],
  ])('rechaza %s fuera de las matrices', (_, texto, error) => {
    const resultado = verifyPlan(inventario, plan + '\n| Ensayo | ' + texto + ' |\n');
    expect(resultado.errors.join('\n')).toContain(error);
  });

  it.each([
    ['ruta', '| `/ventas` | `VentasPage`', '| `/ausente` | `VentasPage`', 'UI'],
    ['control', 'VentasPage.crearOrdenFlow` | 87', 'VentasPage.crearOrdenFlow` | 88', 'Control/API'],
    ['endpoint', '| 82, 83, 84, 85', '| 82, 84, 85', 'API 83'],
    ['regla', '4.17, INV-03, INV-08', '4.17, INV-08', 'Regla INV-03'],
    ['tabla', '| pagos_flow, ventas, turnos,', '| ventas, turnos,', 'Tabla pagos_flow'],
    ['prueba', 'unit/flow-y-cierre.test.mjs, integration/invariantes-negocio.test.mjs, integration/', 'unit/flow-y-cierre.test.mjs, integration/', 'Suite integration/invariantes-negocio'],
  ])('detecta un vínculo roto de %s aunque la referencia exista en otra fila', (_, original, cambio, error) => {
    const alterado = plan.replace(original, cambio);
    expect(alterado).not.toBe(plan);
    expect(verifyPlan(inventario, alterado).errors.join('\n')).toContain(error);
  });
});
