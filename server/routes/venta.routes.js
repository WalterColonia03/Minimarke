const { Router } = require('express');
const ventaController = require('../controllers/venta.controller');
const { verificarToken, verificarRol } = require('../middlewares/auth.middleware');

const router = Router();
router.param('id', require('../middlewares/id'));

router.use(verificarToken);

router.post(
  '/',
  verificarRol('Vendedor', 'Administrador'),
  ventaController.registrar
);

router.get(
  '/',
  verificarRol('Administrador', 'Gerente', 'Vendedor'),
  ventaController.listar
);

router.get(
  '/:id',
  verificarRol('Administrador', 'Gerente', 'Vendedor'),
  ventaController.obtener
);

router.get(
  '/:id/reembolso',
  verificarRol('Administrador', 'Gerente', 'Vendedor'),
  ventaController.previsualizarReembolso
);

router.patch(
  '/:id/anular',
  verificarRol('Administrador', 'Gerente', 'Vendedor'),
  ventaController.anular
);

module.exports = router;
