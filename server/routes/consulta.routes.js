const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { verificarRol, verificarToken } = require('../middlewares/auth.middleware');
const { consultarDni, consultarRuc, consultarCe, leerPasaporte, confirmarIdentidad } = require('../controllers/consulta.controller');

const router = Router();
const limitarVerifik = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: req => String(req.usuario.id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Espera un minuto antes de volver a consultar Verifik.' },
});

router.use(verificarToken);

router.get('/dni/:dni', consultarDni);
router.get('/ruc/:ruc', consultarRuc);
router.post('/ce', verificarRol('Vendedor', 'Administrador'), limitarVerifik, consultarCe);
router.post('/pasaporte', verificarRol('Vendedor', 'Administrador'), limitarVerifik, leerPasaporte);
router.post('/confirmar-identidad', verificarRol('Vendedor', 'Administrador'), confirmarIdentidad);

module.exports = router;
