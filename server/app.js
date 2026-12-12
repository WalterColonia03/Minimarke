const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const express = require('express');
const cors    = require('cors');

// Importar sequelize y todos los modelos (con sus asociaciones ya definidas)
const { sequelize } = require('./models');

// ─── Importar rutas ───────────────────────────────────────────────────────────
const authRoutes       = require('./routes/auth.routes');
const usuarioRoutes    = require('./routes/usuario.routes');
const categoriaRoutes   = require('./routes/categoria.routes');
const productoRoutes    = require('./routes/producto.routes');
const proveedorRoutes   = require('./routes/proveedor.routes');
const ventaRoutes       = require('./routes/venta.routes');
const clienteRoutes     = require('./routes/cliente.routes');
const inventarioRoutes  = require('./routes/inventario.routes');
const reporteRoutes          = require('./routes/reporte.routes');
const configuracionRoutes    = require('./routes/configuracion.routes');
const cajaRoutes             = require('./routes/caja.routes');
const consultaRoutes         = require('./routes/consulta.routes');
const logAccesoRoutes        = require('./routes/logAcceso.routes');

// ─── Importar seeders ─────────────────────────────────────────────────────────
const seedAdmin = require('./seeders/adminSeed');

const app = express();

// Vercel pone la app detrás de su propio proxy/edge y agrega X-Forwarded-For
// con la IP real del cliente. Sin esto, Express no confía en ese header y
// express-rate-limit (usado en /api/auth) lanza ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
// y tumba la petición. "1" = confiar en exactamente un salto de proxy (el de Vercel).
if (process.env.VERCEL) {
  app.set('trust proxy', 1);
}

// ─── Middlewares globales ─────────────────────────────────────────────────────
const corsOrigin = process.env.CORS_ORIGIN;
app.use(cors(corsOrigin ? { origin: corsOrigin, credentials: true } : {}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// En producción, el esquema se prepara por separado. El arranque solo
// comprueba la conexión e inicializa el administrador si se configuró.
const esProduccion = process.env.VERCEL || process.env.NODE_ENV === 'production';
let dbReady;
function prepararDb() {
  if (!dbReady) {
    const inicio = esProduccion ? sequelize.authenticate() : sequelize.sync();
    dbReady = inicio.then(async () => {
      await seedAdmin();
      return true;
    }).catch((err) => {
      dbReady = null;
      console.error('No se pudo inicializar la base de datos:', err);
      return false;
    });
  }
  return dbReady;
}

app.use(async (req, res, next) => {
  let timer;
  try {
    const limite = new Promise((resolve) => { timer = setTimeout(resolve, 4000, false); });
    if (!await Promise.race([prepararDb(), limite])) {
      return res.status(503).json({ mensaje: 'Base de datos no disponible' });
    }
    return next();
  } finally {
    clearTimeout(timer);
  }
});

// ─── Rutas ────────────────────────────────────────────────────────────────────
app.use('/api', require('./middlewares/filtros'));
app.use('/api/auth',       authRoutes);
app.use('/api/usuarios',   usuarioRoutes);
app.use('/api/categorias', categoriaRoutes);
app.use('/api/productos',   productoRoutes);
app.use('/api/proveedores', proveedorRoutes);
app.use('/api/ventas',      ventaRoutes);
app.use('/api/clientes',    clienteRoutes);
app.use('/api/inventario',  inventarioRoutes);
app.use('/api/reportes',       reporteRoutes);
app.use('/api/configuracion',  configuracionRoutes);
app.use('/api/caja',           cajaRoutes);
app.use('/api/consulta',       consultaRoutes);
app.use('/api/logs-acceso',    logAccesoRoutes);

// ─── Health check ─────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Minimarket API running' });
});

// ─── Arrancar servidor HTTP solo fuera de Vercel ─────────────────────────────
if (!process.env.VERCEL) {
  const PORT = process.env.PORT || 3000;
  prepararDb().then((lista) => {
    if (!lista) {
      process.exitCode = 1;
      return sequelize.close();
    }
    app.listen(PORT, () => {
      console.log(`🚀 Server listening on port ${PORT}`);
    });
  });
}

module.exports = app;
