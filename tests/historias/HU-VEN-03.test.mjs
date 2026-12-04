/**
 * Pruebas automatizadas de la Historia de Usuario HU-VEN-03:
 * "Como Vendedor con turno abierto, quiero cobrar en efectivo ingresando el dinero
 *  que entrega el cliente, para calcular el vuelto exacto y validar que alcanza el
 *  efectivo disponible."
 *
 * Ejecución: npm run test:HU-VEN-03
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'node:module';

// Entorno sintético aislado antes de cargar módulos del servidor
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'clave-sintetica-pruebas-hu-ven-03';

const require = createRequire(import.meta.url);
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { Op } = require('sequelize');

function fechaFuturaISO(dias) {
  const base = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(base);
}

function crearEstadoInicial() {
  return {
    seq: { venta: 0, detalle: 0, consumo: 0, movimiento: 1 },
    usuarios: [
      { id: 1, nombre: 'Vendedor Uno', rol: 'Vendedor', activo: true, session_version: 1, motivo_sesion_cerrada: null },
      { id: 2, nombre: 'Vendedor Sin Turno', rol: 'Vendedor', activo: true, session_version: 1, motivo_sesion_cerrada: null },
      { id: 3, nombre: 'Gerente General', rol: 'Gerente', activo: true, session_version: 1, motivo_sesion_cerrada: null },
    ],
    turnos: [
      { id: 1, usuario_id: 1, estado: 'Abierto', monto_apertura: '500.00' },
    ],
    movimientosCaja: [
      { id: 1, turno_id: 1, tipo: 'Apertura', descripcion: 'Apertura de turno', metodo: 'Efectivo', monto: '500.00', venta_id: null, usuario_id: 1 },
    ],
    productos: [
      { id: 1, nombre: 'Galleta Vainilla 60g', marca: 'Sol', codigo_barras: '7750000000350', precio: '3.50', stock: 10, activo: true, maneja_vencimiento: true, costo_promedio: '2.00' },
    ],
    entradas: [
      { id: 1, producto_id: 1, codigo_lote: 'L-PRONTO-01', cantidad: 2, cantidad_restante: 2, fecha_vencimiento: fechaFuturaISO(10), createdAt: '2026-11-01T10:00:00.000Z' },
      { id: 2, producto_id: 1, codigo_lote: 'L-LARGO-02', cantidad: 8, cantidad_restante: 8, fecha_vencimiento: fechaFuturaISO(60), createdAt: '2026-11-05T10:00:00.000Z' },
    ],
    configuraciones: [
      { id: 1, serie_boleta: 'B001', serie_factura: 'F001', correlativo_boleta: 0, correlativo_factura: 0 },
    ],
    clientes: [],
    ventas: [],
    detallesVenta: [],
    consumosLote: [],
  };
}

/**
 * Adaptador de persistencia en memoria con soporte transaccional (rollback ante fallo)
 * para probar rutas, middlewares, controladores y servicios reales sin base de datos externa.
 */
function crearBaseEnMemoria() {
  let estado = crearEstadoInicial();

  const envolverRegistro = (registro) => {
    if (!registro) return null;
    const copia = { ...registro };
    copia.save = async () => {
      const { save, ...datosPlanos } = copia;
      Object.assign(registro, datosPlanos);
      return copia;
    };
    return copia;
  };

  const cumpleCondicion = (lote, cond) => {
    if (Object.prototype.hasOwnProperty.call(cond, 'fecha_vencimiento')) {
      const filtro = cond.fecha_vencimiento;
      if (filtro === null) return lote.fecha_vencimiento === null;
      if (filtro && typeof filtro === 'object' && filtro[Op.gt]) {
        return lote.fecha_vencimiento !== null && lote.fecha_vencimiento > filtro[Op.gt];
      }
    }
    return true;
  };

  return {
    reiniciar() {
      estado = crearEstadoInicial();
    },
    obtenerEstado() {
      return estado;
    },
    sequelize: {
      async transaction(fn) {
        const respaldo = structuredClone(estado);
        try {
          return await fn({ LOCK: { UPDATE: 'UPDATE' } });
        } catch (error) {
          estado = respaldo;
          throw error;
        }
      },
    },
    Usuario: {
      async findByPk(id) {
        return envolverRegistro(estado.usuarios.find((u) => u.id === Number(id)));
      },
    },
    Turno: {
      async findOne({ where = {} }) {
        return envolverRegistro(
          estado.turnos.find(
            (t) =>
              (where.id === undefined || t.id === Number(where.id)) &&
              (where.usuario_id === undefined || t.usuario_id === Number(where.usuario_id)) &&
              (where.estado === undefined || t.estado === where.estado)
          )
        );
      },
    },
    Producto: {
      async findByPk(id) {
        return envolverRegistro(estado.productos.find((p) => p.id === Number(id)));
      },
    },
    EntradaMercaderia: {
      async findAll({ where = {} }) {
        const filtrados = estado.entradas.filter((lote) => {
          if (where.producto_id !== undefined && lote.producto_id !== Number(where.producto_id)) return false;
          if (where.id !== undefined && lote.id !== Number(where.id)) return false;
          if (where.cantidad_restante?.[Op.gt] !== undefined && !(lote.cantidad_restante > where.cantidad_restante[Op.gt])) return false;
          if (where[Op.or] && !where[Op.or].some((c) => cumpleCondicion(lote, c))) return false;
          return true;
        });

        filtrados.sort((a, b) => {
          const fa = a.fecha_vencimiento || '9999-12-31';
          const fb = b.fecha_vencimiento || '9999-12-31';
          if (fa !== fb) return fa.localeCompare(fb);
          if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
          return a.id - b.id;
        });

        return filtrados.map(envolverRegistro);
      },
    },
    MovimientoCaja: {
      async findAll({ where = {} }) {
        return estado.movimientosCaja
          .filter((m) => where.turno_id === undefined || m.turno_id === Number(where.turno_id))
          .map(envolverRegistro);
      },
      async create(datos) {
        const nuevo = { id: ++estado.seq.movimiento, ...datos };
        estado.movimientosCaja.push(nuevo);
        return envolverRegistro(nuevo);
      },
    },
    Configuracion: {
      async findByPk(id) {
        return envolverRegistro(estado.configuraciones.find((c) => c.id === Number(id)));
      },
      async create(datos) {
        const nueva = { id: 1, serie_boleta: 'B001', serie_factura: 'F001', correlativo_boleta: 0, correlativo_factura: 0, ...datos };
        estado.configuraciones.push(nueva);
        return envolverRegistro(nueva);
      },
    },
    Cliente: {
      async findOrCreate({ where, defaults }) {
        let cliente = estado.clientes.find((c) => c.dni === where.dni);
        let creado = false;
        if (!cliente) {
          cliente = { id: estado.clientes.length + 1, dni: where.dni, ...defaults };
          estado.clientes.push(cliente);
          creado = true;
        }
        return [envolverRegistro(cliente), creado];
      },
    },
    Venta: {
      async create(datos) {
        const nueva = {
          id: ++estado.seq.venta,
          estado: 'Completada',
          createdAt: new Date().toISOString(),
          ...datos,
        };
        estado.ventas.push(nueva);
        return envolverRegistro(nueva);
      },
      async findByPk(id) {
        const venta = estado.ventas.find((v) => v.id === Number(id));
        if (!venta) return null;
        const usuario = estado.usuarios.find((u) => u.id === venta.usuario_id);
        const cliente = venta.cliente_id ? estado.clientes.find((c) => c.id === venta.cliente_id) : null;
        const detalles = estado.detallesVenta
          .filter((d) => d.venta_id === venta.id)
          .map((d) => ({
            ...d,
            producto: estado.productos.find((p) => p.id === d.producto_id),
          }));
        return { ...venta, usuario, cliente, anulador: null, detalles };
      },
    },
    DetalleVenta: {
      async bulkCreate(filas) {
        const creados = filas.map((f) => ({ id: ++estado.seq.detalle, ...f }));
        estado.detallesVenta.push(...creados);
        return creados.map(envolverRegistro);
      },
    },
    ConsumoLote: {
      async bulkCreate(filas) {
        const creados = filas.map((f) => ({ id: ++estado.seq.consumo, ...f }));
        estado.consumosLote.push(...creados);
        return creados.map(envolverRegistro);
      },
    },
    BajaInventario: {},
  };
}

const baseMemoria = crearBaseEnMemoria();
const rutaModelos = require.resolve('../../server/models');
require.cache[rutaModelos] = {
  id: rutaModelos,
  filename: rutaModelos,
  loaded: true,
  exports: baseMemoria,
};

const ventaRoutes = require('../../server/routes/venta.routes');
const { calcularEsperados } = require('../../server/services/caja.service');

const app = express();
app.use(express.json());
app.use('/api/ventas', ventaRoutes);

function crearToken(usuarioId) {
  return jwt.sign({ id: usuarioId, sv: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

describe('HU-VEN-03: Cobrar venta en Efectivo', () => {
  const tokenVendedor1 = crearToken(1);
  const tokenVendedorSinTurno = crearToken(2);
  const tokenGerente = crearToken(3);

  beforeEach(() => {
    baseMemoria.reiniciar();
  });

  it('Caso 1 - Cobro válido en efectivo con vuelto exacto (S/ 3.00), descuento primero del lote próximo a vencer y boleta B001-1', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedor1}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 10.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 2 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.metodo_pago).toBe('Efectivo');
    expect(res.body.monto_total).toBe('7.00');
    expect(res.body.monto_recibido).toBe('10.00');
    expect(res.body.vuelto).toBe('3.00');
    expect(res.body.serie_comprobante).toBe('B001');
    expect(res.body.numero_comprobante).toBe(1);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.productos[0].stock).toBe(8);
    expect(estado.entradas[0].cantidad_restante).toBe(0);
    expect(estado.entradas[1].cantidad_restante).toBe(8);
    expect(calcularEsperados(estado.movimientosCaja).monto_esperado_efectivo).toBe(507);
  });

  it('Caso 2 - Rechazo por monto recibido menor al total (S/ 6.90 < S/ 7.00)', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedor1}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 6.9,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 2 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/monto recibido insuficiente/i);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.ventas).toHaveLength(0);
    expect(estado.productos[0].stock).toBe(10);
    expect(estado.configuraciones[0].correlativo_boleta).toBe(0);
    expect(calcularEsperados(estado.movimientosCaja).monto_esperado_efectivo).toBe(500);
  });

  it('Caso 2b - Rechazo por monto recibido con céntimos no múltiplos de S/ 0.10 (S/ 6.99)', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedor1}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 6.99,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 2 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/múltiplo de S\/ 0\.10/i);
  });

  it('Caso 3 - Rechazo cuando el vuelto supera el efectivo disponible en caja (vuelto S/ 596.50 > S/ 500.00)', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedor1}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 600.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/monto en caja insuficiente para dar el vuelto/i);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.ventas).toHaveLength(0);
    expect(estado.productos[0].stock).toBe(10);
    expect(calcularEsperados(estado.movimientosCaja).monto_esperado_efectivo).toBe(500);
  });

  it('Caso 4 - Rechazo cuando la cantidad solicitada supera el stock disponible (11 uds solicitadas con 10 disponibles)', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedor1}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 50.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 11 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/stock insuficiente/i);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.ventas).toHaveLength(0);
    expect(estado.productos[0].stock).toBe(10);
    expect(estado.configuraciones[0].correlativo_boleta).toBe(0);
    expect(calcularEsperados(estado.movimientosCaja).monto_esperado_efectivo).toBe(500);
  });

  it('Caso 5 - Bloqueo al intentar cobrar sin turno de caja abierto', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenVendedorSinTurno}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/no tienes un turno de caja abierto/i);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.ventas).toHaveLength(0);
    expect(estado.productos[0].stock).toBe(10);
  });

  it('Caso 6 - Acceso denegado para puesto de solo consulta (Gerente)', async () => {
    const res = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokenGerente}`)
      .send({
        metodo_pago: 'Efectivo',
        monto_recibido: 5.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });

    expect(res.status).toBe(403);
    expect(res.body.mensaje).toMatch(/acceso no autorizado/i);

    const estado = baseMemoria.obtenerEstado();
    expect(estado.ventas).toHaveLength(0);
    expect(estado.productos[0].stock).toBe(10);
  });
});
