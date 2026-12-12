import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const yaHabiaSesion = !!localStorage.getItem('token');
      if (yaHabiaSesion && /^(post|patch)$/i.test(error.config?.method) && /^\/(ventas|caja)(\/|$)/.test(error.config?.url)) {
        sessionStorage.setItem('auth_logout_mensaje', 'Sesión cerrada. Revisa el historial y la caja con el encargado antes de repetir la operación.');
      } else if (yaHabiaSesion && error.response?.data?.motivo) {
        sessionStorage.setItem('auth_logout_mensaje', error.response.data.mensaje || 'Tu sesión se cerró.');
      }
      localStorage.removeItem('token');
      localStorage.removeItem('usuario');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
