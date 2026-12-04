ALTER TABLE pagos_flow
  ADD COLUMN en_espera_desde timestamptz,
  ADD COLUMN venta_alternativa_id integer UNIQUE REFERENCES ventas(id),
  ADD CONSTRAINT espera_solo_mp CHECK (en_espera_desde IS NULL OR
    (proveedor_pago = 'MercadoPago' AND mp_order_id IS NOT NULL)),
  ADD CONSTRAINT alternativa_sin_venta_digital CHECK (venta_alternativa_id IS NULL OR
    (proveedor_pago = 'MercadoPago' AND venta_id IS NULL AND estado IN ('Anulado','Conflicto','Reembolsado')));

DROP INDEX pagos_mp_una_orden_por_turno;
CREATE UNIQUE INDEX pagos_mp_una_orden_por_turno ON pagos_flow (turno_id)
  WHERE proveedor_pago = 'MercadoPago' AND estado = 'Pendiente' AND en_espera_desde IS NULL;
