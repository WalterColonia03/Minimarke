ALTER TABLE pagos_flow
  ADD COLUMN email_pagador_explicito boolean NOT NULL DEFAULT false,
  ADD COLUMN flow_reembolso_clave uuid UNIQUE,
  DROP CONSTRAINT pagos_flow_estado_check;

UPDATE pagos_flow SET estado = CASE
  WHEN flow_reembolso_estado = 'refunded' THEN 'Reembolsado'
  WHEN flow_reembolso_estado IN ('rejected', 'canceled') THEN 'ReembolsoRechazado'
  ELSE 'ReembolsoPendiente' END
WHERE estado = 'Reembolsado';

ALTER TABLE pagos_flow ADD CONSTRAINT pagos_flow_estado_check CHECK
  (estado IN ('Pendiente','Pagado','Rechazado','Anulado','Conflicto','Reembolsado','ReembolsoPendiente','ReembolsoRechazado'));
CREATE UNIQUE INDEX pagos_flow_reembolso_nuevo_unico ON pagos_flow(flow_reembolso_id)
  WHERE flow_reembolso_id IS NOT NULL AND flow_reembolso_clave IS NOT NULL;

-- Conservar el asiento original de 0007 sin descontarlo del saldo hasta confirmar.
ALTER TABLE movimientos_caja ADD COLUMN flow_sin_confirmar boolean NOT NULL DEFAULT false;
UPDATE movimientos_caja m SET flow_sin_confirmar = true FROM ventas v
WHERE m.venta_id = v.id AND m.tipo = 'Anulacion' AND m.metodo = 'Flow'
  AND v.metodo_devolucion = 'Reembolso_Flow' AND v.flow_reembolso_estado IS DISTINCT FROM 'refunded';
CREATE UNIQUE INDEX movimiento_reembolso_flow_unico ON movimientos_caja(venta_id)
  WHERE tipo = 'Anulacion' AND metodo = 'Flow';
