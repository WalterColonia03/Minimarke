import { createContext, useContext, useState, useEffect } from 'react';
import api, { SESSION_EXPIRED_EVENT } from '../utils/axios';

const AuthContext = createContext(null);

// Cada cuántos ms se revisa que la sesión siga activa (cuenta desactivada,
// contraseña cambiada, cierre forzado por SuperAdmin, o login desde otra
// pestaña/dispositivo). El interceptor de axios reacciona al 401 resultante.
const INTERVALO_HEARTBEAT = 12000;

const limpiarStorageAuth = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
};

const leerSesionDesdeStorage = ({ limpiarSiInconsistente = false } = {}) => {
  const savedToken = localStorage.getItem('token');
  const savedUsuario = localStorage.getItem('usuario');

  if (!savedToken || !savedUsuario) {
    if (limpiarSiInconsistente && (savedToken || savedUsuario)) {
      limpiarStorageAuth();
    }
    return { token: null, usuario: null };
  }

  try {
    const parsed = JSON.parse(savedUsuario);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      limpiarStorageAuth();
      return { token: null, usuario: null };
    }
    return { token: savedToken, usuario: parsed };
  } catch {
    limpiarStorageAuth();
    return { token: null, usuario: null };
  }
};

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const sesion = leerSesionDesdeStorage({ limpiarSiInconsistente: true });
    setToken(sesion.token);
    setUsuario(sesion.usuario);
    setLoading(false);
  }, []);

  useEffect(() => {
    const sincronizarDesdeStorage = () => {
      const sesion = leerSesionDesdeStorage({ limpiarSiInconsistente: false });
      setToken(sesion.token);
      setUsuario(sesion.usuario);
    };

    const handleStorage = (event) => {
      // event.key === null ocurre en localStorage.clear()
      if (event.key === null || event.key === 'token' || event.key === 'usuario') {
        sincronizarDesdeStorage();
      }
    };

    const handleSessionExpired = () => {
      setToken(null);
      setUsuario(null);
    };

    const handlePageShow = (event) => {
      // Protección contra botón Atrás / bfcache tras logout: si el navegador
      // restaura una vista en memoria y ya no existe token, limpiar estado React.
      if (event.persisted || !localStorage.getItem('token')) {
        sincronizarDesdeStorage();
      }
    };

    const handlePopState = () => {
      if (!localStorage.getItem('token')) {
        setToken(null);
        setUsuario(null);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    const intervalo = setInterval(() => {
      api.get('/auth/me').catch(() => {});
    }, INTERVALO_HEARTBEAT);
    return () => clearInterval(intervalo);
  }, [token]);

  const login = (data) => {
    if (data?.token && data?.usuario) {
      // Guardar usuario antes que token para evitar lecturas parciales en otras pestañas.
      localStorage.setItem('usuario', JSON.stringify(data.usuario));
      localStorage.setItem('token', data.token);
      setUsuario(data.usuario);
      setToken(data.token);
    } else {
      limpiarStorageAuth();
      setToken(null);
      setUsuario(null);
    }
  };

  const logout = async () => {
    // Se espera la respuesta antes de limpiar el estado local: si no, al
    // navegar de inmediato la petición podía quedar en el aire y el servidor
    // nunca incrementaba session_version ni marcaba sesion_activa=false ni
    // registraba el LogAcceso de "Logout".
    try {
      await api.post('/auth/logout');
    } catch {
      // Best-effort: si el servidor no responde, la sesión igual se cierra
      // localmente para no dejar al usuario atrapado.
    } finally {
      limpiarStorageAuth();
      setToken(null);
      setUsuario(null);
    }
  };

  return (
    <AuthContext.Provider value={{ usuario, token, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return context;
}
