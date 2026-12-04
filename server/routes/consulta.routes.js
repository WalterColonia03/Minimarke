const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { verificarRol, verificarToken } = require('../middlewares/auth.middleware');
const { consultarDni, consultarRuc, consultarCe, leerPasaporte, confirmarIdentidad } = require('../controllers/consulta.controller');

const router = Router();
const crearLimiteConsulta = () => rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: req => String(req.usuario.id),
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje: 'Espera un minuto antes de volver a consultar el documento.' },
});
const limitarConsultaDocumento = crearLimiteConsulta();
const limitarRucVenta = crearLimiteConsulta();

router.use(verificarToken);

router.get('/dni/:dni', consultarDni);
router.get('/ruc/:ruc', (req, res, next) => {
  if (req.query.uso === 'venta') return limitarRucVenta(req, res, next);
  return next();
}, consultarRuc);
router.post('/ce', verificarRol('Vendedor', 'Administrador'), limitarConsultaDocumento, consultarCe);
router.post('/pasaporte', verificarRol('Vendedor', 'Administrador'), limitarConsultaDocumento, leerPasaporte);
router.post('/confirmar-identidad', verificarRol('Vendedor', 'Administrador'), confirmarIdentidad);

module.exports = router;
