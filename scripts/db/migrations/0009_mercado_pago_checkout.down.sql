DROP INDEX pagos_mp_una_orden_por_turno;
ALTER TABLE pagos_flow DROP COLUMN proveedor_pago, DROP COLUMN mp_order_id;
ALTER TABLE ventas DROP COLUMN proveedor_pago;
