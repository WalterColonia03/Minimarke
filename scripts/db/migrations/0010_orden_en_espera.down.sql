-- La versión anterior desconoce la espera y los vínculos. Evitar pérdida de trazabilidad.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pagos_flow WHERE venta_alternativa_id IS NOT NULL
             OR (en_espera_desde IS NOT NULL AND estado IN ('Pendiente','Conflicto'))) THEN
    RAISE EXCEPTION 'Conserve la versión actual mientras haya esperas abiertas o ventas alternativas vinculadas';
  END IF;
END $$;
DROP INDEX pagos_mp_una_orden_por_turno;
CREATE UNIQUE INDEX pagos_mp_una_orden_por_turno ON pagos_flow (turno_id)
  WHERE proveedor_pago = 'MercadoPago' AND estado = 'Pendiente';
ALTER TABLE pagos_flow DROP COLUMN en_espera_desde, DROP COLUMN venta_alternativa_id;
