-- 0001_initial_schema.down.sql
-- Reversión completa del esquema inicial (solo ejecutable bajo guardia estricta de BD de test).

DROP TABLE IF EXISTS "logs_acceso" CASCADE;
DROP TABLE IF EXISTS "consumos_lote" CASCADE;
DROP TABLE IF EXISTS "bajas_inventario" CASCADE;
DROP TABLE IF EXISTS "entradas_mercaderia" CASCADE;
DROP TABLE IF EXISTS "ajustes_inventario" CASCADE;
DROP TABLE IF EXISTS "solicitudes_reposicion" CASCADE;
DROP TABLE IF EXISTS "movimientos_caja" CASCADE;
DROP TABLE IF EXISTS "detalle_ventas" CASCADE;
DROP TABLE IF EXISTS "ventas" CASCADE;
DROP INDEX IF EXISTS "turnos_usuario_abierto_unico";
DROP TABLE IF EXISTS "turnos" CASCADE;
DROP TABLE IF EXISTS "productos" CASCADE;
DROP TABLE IF EXISTS "configuracion" CASCADE;
DROP TABLE IF EXISTS "clientes" CASCADE;
DROP TABLE IF EXISTS "proveedores" CASCADE;
DROP TABLE IF EXISTS "categorias" CASCADE;
DROP TABLE IF EXISTS "usuarios" CASCADE;

DROP TYPE IF EXISTS "enum_logs_acceso_tipo";
DROP TYPE IF EXISTS "enum_consumos_lote_tipo";
DROP TYPE IF EXISTS "enum_bajas_inventario_motivo";
DROP TYPE IF EXISTS "enum_solicitudes_reposicion_estado";
DROP TYPE IF EXISTS "enum_movimientos_caja_metodo";
DROP TYPE IF EXISTS "enum_movimientos_caja_tipo";
DROP TYPE IF EXISTS "enum_ventas_estado";
DROP TYPE IF EXISTS "enum_ventas_tipo_comprobante";
DROP TYPE IF EXISTS "enum_ventas_metodo_pago";
DROP TYPE IF EXISTS "enum_turnos_estado";
DROP TYPE IF EXISTS "enum_usuarios_motivo_sesion_cerrada";
DROP TYPE IF EXISTS "enum_usuarios_rol";
