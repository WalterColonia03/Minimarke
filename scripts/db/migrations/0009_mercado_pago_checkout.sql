ALTER TABLE pagos_flow
  ADD COLUMN proveedor_pago varchar(20) NOT NULL DEFAULT 'Flow'
    CHECK (proveedor_pago IN ('Flow', 'MercadoPago')),
  ADD COLUMN mp_order_id varchar(64) UNIQUE;

CREATE UNIQUE INDEX pagos_mp_una_orden_por_turno
  ON pagos_flow (turno_id) WHERE proveedor_pago = 'MercadoPago' AND estado = 'Pendiente';

ALTER TABLE ventas ADD COLUMN proveedor_pago varchar(20)
  CHECK (proveedor_pago IN ('Flow', 'MercadoPago'));
