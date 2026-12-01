const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { verificarToken } = require('../middlewares/auth.middleware');

const router = Router();

const parsedRateLimitMax = Number.parseInt(process.env.RATE_LIMIT_MAX || '', 10);
const authRateLimitMax =
  Number.isInteger(parsedRateLimitMax) && parsedRateLimitMax > 0
    ? parsedRateLimitMax
    : process.env.NODE_ENV === 'test'
      ? 1000
      : 10;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: authRateLimitMax,
  message: { mensaje: 'Demasiados intentos. Intente nuevamente en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/login', authLimiter, authController.login);
router.post('/logout', verificarToken, authController.logout);
router.get('/me', verificarToken, authController.me);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-password', authLimiter, authController.resetPassword);
router.post('/reset/solicitar', authLimiter, authController.forgotPassword);
router.post('/reset/confirmar', authLimiter, authController.resetPassword);

module.exports = router;
