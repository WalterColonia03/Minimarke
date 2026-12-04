const fs = require('fs');
const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
}

const express = require('express');
const cors = require('cors');

// Importar sequelize y todos los modelos (con sus asociaciones ya definidas).
// Nota: esto NO ejecuta sync({ alter: true }), ni seedAdmin(), ni abre sockets.
const { sequelize } = require('./models');

// ─── Importar rutas ───────────────────────────────────────────────────────────
const authRoutes = require('./routes/auth.routes');
const usuarioRoutes = require('./routes/usuario.routes');
const categoriaRoutes = require('./routes/categoria.routes');
const productoRoutes = require('./routes/producto.routes');
const proveedorRoutes = require('./routes/proveedor.routes');
const ventaRoutes = require('./routes/venta.routes');
const clienteRoutes = require('./routes/cliente.routes');
const inventarioRoutes = require('./routes/inventario.routes');
const reporteRoutes = require('./routes/reporte.routes');
const configuracionRoutes = require('./routes/configuracion.routes');
const cajaRoutes = require('./routes/caja.routes');
const consultaRoutes = require('./routes/consulta.routes');
const logAccesoRoutes = require('./routes/logAcceso.routes');
const flowRoutes = require('./routes/flow.routes');

// ─── Middlewares de hardening HTTP ───────────────────────────────────────────
const {
  validarBodyJsonObjeto,
  validarParametrosNumericos,
  validarQueryEnterosComunes,
  manejarErroresHttp,
} = require('./middlewares/validacionHttp.middleware');

const buildCorsOptions = (rawOrigin) => {
  if (!rawOrigin || !rawOrigin.trim()) {
    return {};
  }

  const allowedOrigins = rawOrigin
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (allowedOrigins.length === 1) {
    return { origin: allowedOrigins[0], credentials: true };
  }

  return {
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  };
};

const createApp = (options = {}) => {
  const app = express();
  app.locals.cobrosHistoricos = process.env.NODE_ENV === 'test' && options.cobrosHistoricos === true;
  app.disable('x-powered-by');

  // Detrás de proxy inverso (Vercel o Nginx en Docker), confiar en 1 salto para
  // preservar la IP real del cliente en express-rate-limit sin ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
  const trustProxy =
    options.trustProxy === true ||
    Boolean(process.env.VERCEL) ||
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true';

  if (trustProxy) {
    app.set('trust proxy', 1);
  }

  // ─── Middlewares globales ───────────────────────────────────────────────────
  const corsOrigin = options.corsOrigin !== undefined ? options.corsOrigin : process.env.CORS_ORIGIN;
  app.use(cors(buildCorsOptions(corsOrigin)));
  app.use(express.json({ limit: '1mb', strict: false }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  // ─── Hardening HTTP para rutas /api ─────────────────────────────────────────
  app.use(
    '/api',
    validarBodyJsonObjeto,
    validarQueryEnterosComunes,
    validarParametrosNumericos
  );

  // ─── Health check real con consulta SQL a PostgreSQL ────────────────────────
  const healthCheck =
    typeof options.checkDbHealth === 'function'
      ? options.checkDbHealth
      : () => sequelize.checkDatabaseHealth();

  app.get('/api/health', async (_req, res) => {
    const timestamp = new Date().toISOString();
    try {
      await healthCheck();
      return res.status(200).json({ status: 'ok', database: 'up', timestamp });
    } catch (_err) {
      return res.status(503).json({ status: 'error', database: 'down', timestamp });
    }
  });

  // ─── Rutas de API ───────────────────────────────────────────────────────────
  app.use('/api/auth', authRoutes);
  app.use('/api/usuarios', usuarioRoutes);
  app.use('/api/categorias', categoriaRoutes);
  app.use('/api/productos', productoRoutes);
  app.use('/api/proveedores', proveedorRoutes);
  app.use('/api/ventas', ventaRoutes);
  app.use('/api/clientes', clienteRoutes);
  app.use('/api/inventario', inventarioRoutes);
  app.use('/api/reportes', reporteRoutes);
  app.use('/api/configuracion', configuracionRoutes);
  app.use('/api/caja', cajaRoutes);
  app.use('/api/consulta', consultaRoutes);
  app.use('/api/logs-acceso', logAccesoRoutes);
  app.use('/api/pagos/flow', flowRoutes);

  // ─── Modo opt-in de frontend compilado (E2E/Playwright en proceso único) ────
  const serveClientDist =
    options.serveClientDist === true ||
    (options.serveClientDist !== false && process.env.SERVE_CLIENT_DIST === 'true');

  if (serveClientDist) {
    const clientDistDir = options.clientDistDir || path.join(__dirname, '..', 'client', 'dist');
    const indexHtmlPath = path.join(clientDistDir, 'index.html');

    app.use(
      express.static(clientDistDir, {
        index: false,
      })
    );

    // Fallback SPA compatible con Express 5 (sin interceptar /api ni /api/*)
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res, next) => {
      if (!fs.existsSync(indexHtmlPath)) {
        return res.status(503).json({
          status: 'error',
          message: 'Frontend compilado no encontrado en client/dist',
        });
      }
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile(indexHtmlPath, (err) => {
        if (err) next(err);
      });
    });
  } else {
    // ─── Respuesta raíz de API (estática; no acredita conexión a PostgreSQL) ──
    app.get('/', (_req, res) => {
      res.json({ status: 'ok', message: 'Minimarket API running' });
    });
  }

  // ─── Manejador global de errores HTTP (debe montarse al final) ──────────────
  app.use(manejarErroresHttp);

  return app;
};

const startServer = (options = {}) => {
  const appInstance = options.app || createApp(options);
  const port = Number(options.port ?? process.env.PORT ?? 3000);
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';

  const server = appInstance.listen(port, host, () => {
    if (!options.silent) {
      console.log(`🚀 Server listening on http://${host}:${port}`);
    }
  });

  return server;
};

const app = createApp();
app.createApp = createApp;
app.startServer = startServer;

// Preserva `node server/app.js` sin abrir puerto al hacer `require('./server/app')`
if (require.main === module && !process.env.VERCEL) {
  startServer({ app });
}

module.exports = app;
