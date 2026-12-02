const { Router } = require('express');
const inventarioController = require('../controllers/inventario.controller');
const { verificarToken, verificarRol } = require('../middlewares/auth.middleware');

const router = Router();

router.use(verificarToken);

// Entradas
router.post(
  '/entradas',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.registrarEntrada
);

// DEC-INV-21: completar/actualizar costo unitario de un lote existente
router.patch(
  '/entradas/:id/costo',
  verificarRol('Administrador', 'Gerente', 'SuperAdmin'),
  inventarioController.actualizarCostoEntrada
);

// Almacenero/Administrador operan inventario; Gerente consulta lotes desde
// ProductosPage ("Ver lotes", solo lectura — Bloque 3 QA).
router.get(
  '/entradas',
  verificarRol('Almacenero', 'Administrador', 'Gerente'),
  inventarioController.listarEntradas
);

// Bajas
router.post(
  '/bajas',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.registrarBaja
);

router.get(
  '/bajas',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.listarBajas
);

// Ajustes (conteo físico)
router.post(
  '/ajustes',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.registrarAjuste
);

router.get(
  '/ajustes',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.listarAjustes
);

// Solicitudes
router.post(
  '/solicitudes',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.crearSolicitud
);

router.get(
  '/solicitudes',
  verificarRol('Almacenero', 'Administrador', 'Gerente'),
  inventarioController.listarSolicitudes
);

router.patch(
  '/solicitudes/:id/aprobar',
  verificarRol('Administrador', 'Gerente'),
  inventarioController.aprobarSolicitud
);

router.patch(
  '/solicitudes/:id/rechazar',
  verificarRol('Administrador', 'Gerente'),
  inventarioController.rechazarSolicitud
);

router.patch(
  '/solicitudes/:id/completar',
  verificarRol('Almacenero', 'Administrador'),
  inventarioController.completarSolicitud
);

module.exports = router;
