-- 0003_bloque2_proveedores_auditoria.down.sql
-- Revierte las columnas de auditoría de verificación SUNAT y alta manual en proveedores.

ALTER TABLE "proveedores"
  DROP CONSTRAINT IF EXISTS "proveedores_verificacion_sunat_estado_check",
  DROP COLUMN IF EXISTS "autorizado_manual_en",
  DROP COLUMN IF EXISTS "autorizado_manual_por",
  DROP COLUMN IF EXISTS "motivo_alta_manual",
  DROP COLUMN IF EXISTS "verificacion_sunat_estado",
  DROP COLUMN IF EXISTS "alta_manual";
