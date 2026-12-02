import axios from 'axios';

export const SESSION_EXPIRED_EVENT = 'minimarket:session-expired';

const RUTAS_401_SIN_REDIRECCION = [
  '/auth/login',
  '/auth/reset-password',
  '/auth/forgot-password',
  '/auth/reset/solicitar',
  '/auth/reset/confirmar',
  '/usuarios/me/password',
];

const PAGINAS_AUTH_PUBLICAS = ['/login', '/reset-password'];

const normalizarRuta = (rawUrl) => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  let ruta = rawUrl.trim();
  try {
    if (/^https?:\/\//i.test(ruta)) {
      ruta = new URL(ruta).pathname;
    }
  } catch {
    // Mantener cadena original si no es una URL absoluta válida
  }
  ruta = ruta.split(/[?#]/)[0];
  if (ruta.startsWith('/api/')) {
    ruta = ruta.slice(4);
  }
  if (!ruta.startsWith('/')) {
    ruta = `/${ruta}`;
  }
  return ruta.replace(/\/+$/, '') || '/';
};

export const debeOmitirRedireccion401 = (requestUrl, currentPathname = '') => {
  const rutaRequest = normalizarRuta(requestUrl);
  if (RUTAS_401_SIN_REDIRECCION.some((ruta) => rutaRequest === ruta || rutaRequest.endsWith(ruta))) {
    return true;
  }

  const rutaActual = normalizarRuta(currentPathname);
  if (PAGINAS_AUTH_PUBLICAS.some((pagina) => rutaActual === pagina)) {
    return true;
  }

  return false;
};

export const manejarErrorRespuesta = (
  error,
  {
    storage = typeof localStorage !== 'undefined' ? localStorage : null,
    session = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    win = typeof window !== 'undefined' ? window : null,
  } = {}
) => {
  if (error?.response?.status === 401) {
    const requestUrl = error.config?.url || '';
    const currentPathname = win?.location?.pathname || '';

    if (!debeOmitirRedireccion401(requestUrl, currentPathname)) {
      const yaHabiaSesion = Boolean(storage?.getItem('token'));
      const data = error.response?.data || {};
      const motivo = data.motivo || null;
      const mensaje = data.mensaje || 'Tu sesión se cerró.';

      if (yaHabiaSesion && motivo && session) {
        session.setItem('auth_logout_mensaje', mensaje);
      }

      storage?.removeItem('token');
      storage?.removeItem('usuario');

      if (win?.location) {
        // Marca la recarga saliente antes de disparar SESSION_EXPIRED_EVENT para que
        // un montaje transitorio de LoginPage en el documento viejo no borre
        // `auth_logout_mensaje` antes de que `location.replace('/login')` complete.
        win.__minimarketRedirecting401 = true;
      }

      if (win && typeof win.dispatchEvent === 'function') {
        try {
          const evento =
            typeof CustomEvent === 'function'
              ? new CustomEvent(SESSION_EXPIRED_EVENT, { detail: { motivo, mensaje } })
              : { type: SESSION_EXPIRED_EVENT, detail: { motivo, mensaje } };
          win.dispatchEvent(evento);
        } catch {
          // Entornos sin soporte completo de CustomEvent
        }
      }

      if (win?.location) {
        if (typeof win.location.replace === 'function') {
          win.location.replace('/login');
        } else {
          win.location.href = '/login';
        }
      }
    }
  }

  return Promise.reject(error);
};

const api = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || '/api',
});

api.interceptors.request.use((config) => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => manejarErrorRespuesta(error)
);

export default api;
