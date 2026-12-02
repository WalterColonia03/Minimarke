const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { verificarToken } = require('../middlewares/auth.middleware');

const router = Router();

const rawRateLimitMax = process.env.AUTH_RATE_LIMIT_MAX || process.env.RATE_LIMIT_MAX || '';
const parsedRateLimitMax = Number.parseInt(rawRateLimitMax, 10);
const authRateLimitMax =
  Number.isInteger(parsedRateLimitMax) && parsedRateLimitMax > 0
    ? parsedRateLimitMax
    : process.env.NODE_ENV === 'test'
      ? 1000
      : 10;

// Clave compuesta (IP normalizada + email en minúsculas) compatible con NAT de tienda
// (DEC-AUT-02): evita que varios cajeros compartiendo el mismo router Wi-Fi se bloqueen
// entre sí por intentos fallidos en una sola cuenta.
const normalizarIp = (req) => {
  const rawIp = typeof req?.ip === 'string' && req.ip.trim() ? req.ip.trim() : 'unknown';
  if (typeof rateLimit.ipKeyGenerator === 'function' && rawIp !== 'unknown') {
    try {
      return rateLimit.ipKeyGenerator(rawIp);
    } catch {
      return rawIp;
    }
  }
  return rawIp;
};

const buildAuthRateLimitKey = (req) => {
  const ip = normalizarIp(req);
  const emailNormalizado =
    req?.body && typeof req.body.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';
  return `${ip}:${emailNormalizado || '_anon'}`;
};

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: authRateLimitMax,
  keyGenerator: buildAuthRateLimitKey,
  message: { mensaje: 'Demasiados intentos. Intente nuevamente en 15 minutos.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
});

router.post('/login', authLimiter, authController.login);
router.post('/logout', verificarToken, authController.logout);
router.get('/me', verificarToken, authController.me);
router.post('/forgot-password', authLimiter, authController.forgotPassword);
router.post('/reset-password', authLimiter, authController.resetPassword);
router.post('/reset/solicitar', authLimiter, authController.forgotPassword);
router.post('/reset/confirmar', authLimiter, authController.resetPassword);

router.buildAuthRateLimitKey = buildAuthRateLimitKey;
router.authRateLimitMax = authRateLimitMax;

module.exports = router;
