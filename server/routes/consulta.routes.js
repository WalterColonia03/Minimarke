const { Router } = require('express');
const { verificarToken } = require('../middlewares/auth.middleware');
const { consultarDni, consultarRuc, consultarCe } = require('../controllers/consulta.controller');

const router = Router();

router.use(verificarToken);

router.get('/dni/:dni', consultarDni);
router.get('/ruc/:ruc', consultarRuc);
router.post('/ce', consultarCe);

module.exports = router;
