ALTER TABLE ventas
  ALTER COLUMN referencia_pago TYPE varchar(32),
  ADD CONSTRAINT ventas_referencia_abono_formato CHECK (
    referencia_pago IS NULL OR referencia_pago ~ '^[A-Z0-9][A-Z0-9-]{0,31}$'
  ) NOT VALID;
