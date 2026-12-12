const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { verificarToken } = require('../middlewares/auth.middleware');

const router = Router();

const limites = {
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { mensaje: 'Demasiados intentos. Intente nuevamente en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
};
const authLimiter = rateLimit(limites);
// Los cajeros comparten la IP de la tienda. Mantener el límite de fallos y
// el límite independiente de solicitudes de recuperación.
const loginLimiter = rateLimit({ ...limites, skipSuccessfulRequests: true });

router.post('/login', loginLimiter, authController.login);
router.post('/logout', verificarToken, authController.logout);
router.get('/me', verificarToken, authController.me);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-password', authLimiter, authController.resetPassword);
router.post('/reset/solicitar', authLimiter, authController.forgotPassword);
router.post('/reset/confirmar', authLimiter, authController.resetPassword);

module.exports = router;
