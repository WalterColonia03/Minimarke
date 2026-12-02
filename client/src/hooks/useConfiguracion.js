import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api from '../utils/axios';

export const CANAL_CONFIGURACION = 'minimarket-config';
export const STORAGE_KEY_CONFIG_SYNC = 'minimarket-config-sync';
export const EVENTO_CONFIGURACION_ACTUALIZADA = 'minimarket-configuracion-actualizada';

function normalizarConfiguracion(data) {
  if (!data || typeof data !== 'object') return null;
  const igvNum = Number(data.igv);
  const montoMinimoNum = Number(data.monto_minimo_apertura ?? 100);
  return {
    ...data,
    igv: Number.isFinite(igvNum) ? igvNum : 18,
    monto_minimo_apertura: Number.isFinite(montoMinimoNum) ? montoMinimoNum : 100,
    emite_factura: data.emite_factura !== false,
    regimen_tributario: data.regimen_tributario || 'Régimen General',
    serie_boleta: data.serie_boleta || 'B001',
    serie_factura: data.serie_factura || 'F001',
  };
}

/**
 * Notifica a la pestaña actual y a todas las pestañas abiertas del mismo origen
 * que la configuración del negocio cambió (DEC-CFG-01):
 * 1) CustomEvent en la misma pestaña
 * 2) BroadcastChannel('minimarket-config') entre pestañas
 * 3) localStorage como respaldo para navegadores sin BroadcastChannel
 */
export function notificarConfiguracionActualizada(configActualizada = null) {
  if (typeof window !== 'undefined') {
    try {
      const evento =
        typeof CustomEvent === 'function'
          ? new CustomEvent(EVENTO_CONFIGURACION_ACTUALIZADA, { detail: configActualizada })
          : new Event(EVENTO_CONFIGURACION_ACTUALIZADA);
      window.dispatchEvent(evento);
    } catch {
      // Ignorar en entornos sin CustomEvent/Event completo
    }
  }

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const canal = new BroadcastChannel(CANAL_CONFIGURACION);
      canal.postMessage({ tipo: 'config-actualizada', timestamp: Date.now() });
      canal.close();
    } catch {
      // Fallback vía localStorage abajo
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG_SYNC, String(Date.now()));
    } catch {
      // Ignorar errores de cuota o modo privado
    }
  }
}

export function useConfiguracion() {
  const [config, setConfig] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const montadoRef = useRef(true);
  const reqIdRef = useRef(0);

  const recargar = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    if (montadoRef.current) {
      setCargando(true);
      setError('');
    }
    try {
      const { data } = await api.get('/configuracion');
      if (!montadoRef.current || reqId !== reqIdRef.current) return null;
      const normalizada = normalizarConfiguracion(data);
      setConfig(normalizada);
      setError('');
      return normalizada;
    } catch (err) {
      if (!montadoRef.current || reqId !== reqIdRef.current) return null;
      const mensaje =
        err?.response?.data?.mensaje ||
        'No se pudo cargar la configuración del negocio. Intente nuevamente.';
      setConfig(null);
      setError(mensaje);
      return null;
    } finally {
      if (montadoRef.current && reqId === reqIdRef.current) {
        setCargando(false);
      }
    }
  }, []);

  const actualizarConfiguracion = useCallback(async (payload) => {
    const { data } = await api.put('/configuracion', payload);
    const normalizada = normalizarConfiguracion(data);
    if (montadoRef.current) {
      setConfig(normalizada);
      setError('');
    }
    notificarConfiguracionActualizada(normalizada);
    return normalizada;
  }, []);

  useEffect(() => {
    montadoRef.current = true;
    recargar();

    const handleEventoLocal = (event) => {
      if (event?.detail && typeof event.detail === 'object') {
        const normalizada = normalizarConfiguracion(event.detail);
        if (normalizada && montadoRef.current) {
          setConfig(normalizada);
          setError('');
          setCargando(false);
          return;
        }
      }
      recargar();
    };

    const handleStorage = (event) => {
      if (event.key === STORAGE_KEY_CONFIG_SYNC) {
        recargar();
      }
    };

    let canal = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        canal = new BroadcastChannel(CANAL_CONFIGURACION);
        canal.onmessage = () => {
          recargar();
        };
      } catch {
        canal = null;
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener(EVENTO_CONFIGURACION_ACTUALIZADA, handleEventoLocal);
      window.addEventListener('storage', handleStorage);
    }

    return () => {
      montadoRef.current = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(EVENTO_CONFIGURACION_ACTUALIZADA, handleEventoLocal);
        window.removeEventListener('storage', handleStorage);
      }
      if (canal) {
        try {
          canal.close();
        } catch {
          // Ignorar error de cierre
        }
      }
    };
  }, [recargar]);

  // Derivados compatibles para consumidores que aún desestructuren { empresa, igv };
  // siempre null si config falló (jamás se usa un fallback silencioso de prueba).
  const empresa = useMemo(() => {
    if (!config) return null;
    return {
      nombre: config.nombre_empresa,
      ruc: config.ruc,
      direccion: config.direccion,
      telefono: config.telefono,
      serieBoleta: config.serie_boleta,
      serieFactura: config.serie_factura,
      montoMinimoApertura: config.monto_minimo_apertura,
      emiteFactura: config.emite_factura,
      regimenTributario: config.regimen_tributario,
    };
  }, [config]);

  const igv = useMemo(() => {
    if (!config) return null;
    return Number(config.igv) / 100;
  }, [config]);

  return {
    config,
    empresa,
    igv,
    cargando,
    error,
    recargar,
    actualizarConfiguracion,
  };
}
