DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM ventas WHERE char_length(referencia_pago) > 6) THEN
    RAISE EXCEPTION 'La reversión truncaría referencias de pago registradas';
  END IF;
END $$;

ALTER TABLE ventas
  DROP CONSTRAINT ventas_referencia_abono_formato,
  ALTER COLUMN referencia_pago TYPE varchar(6);
