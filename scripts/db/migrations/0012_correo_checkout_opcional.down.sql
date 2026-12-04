DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pagos_flow WHERE email_pagador IS NULL) THEN
    RAISE EXCEPTION 'Hay órdenes de Mercado Pago sin correo. La reversión exigiría modificar datos históricos.';
  END IF;
END $$;
ALTER TABLE pagos_flow
  DROP CONSTRAINT pagos_flow_correo_proveedor,
  ALTER COLUMN email_pagador SET NOT NULL;
