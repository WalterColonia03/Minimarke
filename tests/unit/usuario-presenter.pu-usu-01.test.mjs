/**
 * tests/unit/usuario-presenter.pu-usu-01.test.mjs
 *
 * PU-USU-01 (parte protectora · Inmediata · CA-USU-01)
 * Verifica que `presentarUsuario` y `presentarLista` nunca filtren campos
 * sensibles (`password_hash`, `reset_code`, `session_version`, `intentos_fallidos`,
 * `bloqueo_hasta`).
 */

import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { presentarUsuario, presentarLista } = require('../../server/presenters/usuario.presenter.js');

describe('[PU-USU-01] Presenter de usuarios sin fuga de credenciales ni metadatos de sesión', () => {
  it('[PU-USU-01][CA-USU-01] presentarUsuario expone únicamente id, nombre, email, rol y activo', () => {
    const entidadSintetica = {
      id: 7,
      nombre: 'UAT Vendedor Uno',
      email: 'uat.vendedor1@minimarket.test',
      rol: 'Vendedor',
      activo: true,
      password_hash: '$2b$10$syntheticHashValueNotReal000000000000000000000',
      reset_code: '999999',
      reset_code_expires: new Date(),
      session_version: 4,
      sesion_activa: true,
      intentos_fallidos: 3,
      bloqueo_hasta: new Date(),
      motivo_sesion_cerrada: 'Cierre forzado por SuperAdmin',
    };

    const presentado = presentarUsuario(entidadSintetica);

    expect(presentado).toEqual({
      id: 7,
      nombre: 'UAT Vendedor Uno',
      email: 'uat.vendedor1@minimarket.test',
      rol: 'Vendedor',
      activo: true,
    });
    expect(Object.keys(presentado).sort()).toEqual(['activo', 'email', 'id', 'nombre', 'rol']);
    expect(presentado).not.toHaveProperty('password_hash');
    expect(presentado).not.toHaveProperty('reset_code');
    expect(presentado).not.toHaveProperty('session_version');
    expect(presentado).not.toHaveProperty('intentos_fallidos');
  });

  it('[PU-USU-01][CA-USU-01] presentarLista transforma arreglos preservando orden y ocultando campos sensibles', () => {
    const lista = presentarLista([
      { id: 1, nombre: 'A', email: 'a@minimarket.test', rol: 'SuperAdmin', activo: true, password_hash: 'x' },
      { id: 2, nombre: 'B', email: 'b@minimarket.test', rol: 'Gerente', activo: false, reset_code: '1234' },
    ]);

    expect(lista).toHaveLength(2);
    expect(lista[0].id).toBe(1);
    expect(lista[1].id).toBe(2);
    for (const item of lista) {
      expect(item).not.toHaveProperty('password_hash');
      expect(item).not.toHaveProperty('reset_code');
    }
  });
});
