const { Router } = require('express');
const flowController = require('../controllers/flow.controller');
const { verificarToken, verificarRol } = require('../middlewares/auth.middleware');

const router = Router();

// Webhooks / callbacks públicos de Flow (autenticados mediante consulta firmada HMAC-SHA256 getStatus)
router.post('/confirmacion', flowController.webhookConfirmacion);
router.post('/reembolso-callback', flowController.callbackReembolso);
router.post('/retorno', flowController.retornoNavegador);
router.get('/retorno', flowController.retornoNavegador);
router.post('/mercadopago/notificacion', flowController.notificarMercadoPago);

// Endpoints autenticados de POS / administración
router.use(verificarToken);

router.post('/mercadopago/:token/espera', verificarRol('Vendedor', 'Administrador'), flowController.dejarEnEspera);
router.post('/mercadopago/:token/cancelar', verificarRol('Vendedor', 'Administrador'), flowController.cancelarMercadoPago);

router.get(
  '/config',
  verificarRol('Vendedor', 'Administrador', 'Gerente'),
  flowController.obtenerConfig
);

router.post(
  '/crear',
  verificarRol('Vendedor', 'Administrador'),
  flowController.crearOrden
);

router.post(
  '/:token/confirmar',
  verificarRol('Vendedor', 'Administrador', 'Gerente'),
  flowController.confirmarPago
);

router.get(
  '/:token/estado',
  verificarRol('Vendedor', 'Administrador', 'Gerente'),
  flowController.consultarEstado
);

router.post(
  '/:token/reembolsar',
  verificarRol('Administrador', 'Gerente'),
  flowController.reembolsarConflicto
);

module.exports = router;
