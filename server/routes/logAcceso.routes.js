const { Router } = require('express');
const logAccesoController = require('../controllers/logAcceso.controller');
const { verificarToken, verificarRol } = require('../middlewares/auth.middleware');

const router = Router();

router.use(verificarToken);

// GET /api/logs-acceso → exclusivo SuperAdmin (DEC-LOG-01 · Opción D · Ley N.° 29733)
router.get(
  '/',
  verificarRol('SuperAdmin'),
  logAccesoController.listar
);

// POST /api/logs-acceso/depurar-retencion → exclusivo SuperAdmin
router.post(
  '/depurar-retencion',
  verificarRol('SuperAdmin'),
  logAccesoController.depurarRetencion
);

// POST /api/logs-acceso/exportacion → trazabilidad de exportaciones PDF/CSV y comprobantes
router.post(
  '/exportacion',
  verificarRol('SuperAdmin', 'Administrador', 'Gerente', 'Vendedor'),
  logAccesoController.registrarExportacion
);

module.exports = router;
