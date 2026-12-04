ALTER TABLE pagos_flow
  ALTER COLUMN email_pagador DROP NOT NULL,
  ADD CONSTRAINT pagos_flow_correo_proveedor
    CHECK (proveedor_pago = 'MercadoPago' OR email_pagador IS NOT NULL);
