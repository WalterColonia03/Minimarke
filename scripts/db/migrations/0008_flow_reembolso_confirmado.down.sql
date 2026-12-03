DROP INDEX movimiento_reembolso_flow_unico;
ALTER TABLE movimientos_caja DROP COLUMN flow_sin_confirmar;
INSERT INTO movimientos_caja (turno_id,tipo,descripcion,metodo,monto,venta_id,usuario_id,"createdAt")
SELECT m.turno_id,'Anulacion',left('Anulación venta #' || v.id || ': ' || coalesce(v.motivo_anulacion,''),255),
       'Flow',m.monto,v.id,v.anulado_por,v.anulado_en
FROM ventas v JOIN movimientos_caja m ON m.venta_id=v.id AND m.tipo='Venta'
WHERE v.metodo_devolucion='Reembolso_Flow' AND v.estado='Anulada'
  AND NOT EXISTS (SELECT 1 FROM movimientos_caja a WHERE a.venta_id=v.id AND a.tipo='Anulacion' AND a.metodo='Flow');
DROP INDEX pagos_flow_reembolso_nuevo_unico;
ALTER TABLE pagos_flow DROP CONSTRAINT pagos_flow_estado_check;
UPDATE pagos_flow SET estado='Reembolsado' WHERE estado IN ('ReembolsoPendiente','ReembolsoRechazado');
ALTER TABLE pagos_flow ADD CONSTRAINT pagos_flow_estado_check CHECK
  (estado IN ('Pendiente','Pagado','Rechazado','Anulado','Conflicto','Reembolsado')),
  DROP COLUMN email_pagador_explicito, DROP COLUMN flow_reembolso_clave;
