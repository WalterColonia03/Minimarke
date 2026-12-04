import { useEffect, useRef, useState } from 'react';
import api from '../../utils/axios';

const MAX_IMAGEN_BYTES = 700 * 1024;

function leerImagen(archivo) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result).split(',')[1]);
    lector.onerror = reject;
    lector.readAsDataURL(archivo);
  });
}

export default function ConsultaVerifik({ tipo, numero, bloqueado, aplicarDatos }) {
  const [fecha, setFecha] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [cargando, setCargando] = useState(false);
  const solicitud = useRef(null);
  const numeroLeido = useRef(null);
  const foto = useRef(null);
  const esCe = tipo === 'CE';

  useEffect(() => {
    if (numeroLeido.current !== numero || bloqueado) setMensaje('');
    numeroLeido.current = null;
    setFecha('');
    if (foto.current) foto.current.value = '';
    setCargando(false);
    return () => {
      solicitud.current?.abort();
      solicitud.current = null;
    };
  }, [numero, bloqueado]);

  async function consultar() {
    if (solicitud.current || bloqueado) return;
    const archivo = foto.current?.files[0];
    if (!esCe && (!archivo || !['image/jpeg', 'image/png'].includes(archivo.type) || archivo.size > MAX_IMAGEN_BYTES)) {
      setMensaje('Selecciona una imagen JPEG o PNG de hasta 700 KB.');
      return;
    }
    const controller = new AbortController();
    solicitud.current = controller;
    setCargando(true);
    setMensaje('');
    try {
      let respuesta;
      if (esCe) {
        respuesta = await api.post('/consulta/ce', { numero: numero.trim(), fecha_nacimiento: fecha }, { signal: controller.signal });
      } else {
        const imagen = await leerImagen(archivo);
        respuesta = await api.post('/consulta/pasaporte', { imagen, tipo_imagen: archivo.type }, { signal: controller.signal });
      }
      if (controller.signal.aborted) return;
      const { data } = respuesta;
      if (!esCe && numero.trim() && numero.trim().toUpperCase() !== data.numero.toUpperCase()) {
        setMensaje('El número leído difiere del que digitaste. Revisa el pasaporte antes de continuar.');
        return;
      }
      if (!esCe) numeroLeido.current = data.numero;
      aplicarDatos(data);
      if (esCe) {
        setFecha('');
        setMensaje(data.vigencia === 'vencido'
          ? 'El carné figura vencido en Verifik. Revisa el documento antes de continuar.'
          : 'Carné encontrado en Verifik. Revisa los nombres y apellidos.');
      } else {
        setMensaje('Datos leídos por OCR. Compáralos con el pasaporte físico.');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMensaje(error.response?.data?.mensaje || 'No se pudo consultar Verifik. Puedes ingresar los datos manualmente.');
      }
    } finally {
      if (solicitud.current === controller) {
        solicitud.current = null;
        setCargando(false);
        if (foto.current) foto.current.value = '';
      }
    }
  }

  const puedeConsultar = esCe ? /^\d{6,15}$/.test(numero.trim()) && Boolean(fecha) : true;
  return (
    <details className="space-y-2 rounded-lg border border-gray-200 bg-white p-2 text-xs text-gray-700">
      <summary className="cursor-pointer font-medium text-indigo-700">
        {esCe ? 'Consultar carné en Verifik' : 'Leer pasaporte con Verifik'} · opcional
      </summary>
      {esCe ? (
        <label className="block">
          Fecha de nacimiento para la consulta
          <input
            type="date"
            autoComplete="off"
            value={fecha}
            onChange={e => setFecha(e.target.value)}
            disabled={cargando}
            className="mt-1 block rounded border border-gray-300 px-2 py-1"
          />
        </label>
      ) : (
        <label className="block">
          Imagen de la página de datos del pasaporte
          <input
            ref={foto}
            type="file"
            accept="image/jpeg,image/png"
            disabled={cargando}
            className="mt-1 block w-full"
          />
        </label>
      )}
      <p>{esCe ? 'Se envían el número y la fecha de nacimiento a Verifik.' : 'Verifik recibe la imagen para extraer los datos.'} También puedes digitarlos.</p>
      <button
        type="button"
        onClick={consultar}
        disabled={bloqueado || cargando || !puedeConsultar}
        className="rounded-md bg-indigo-600 px-2.5 py-2 font-medium text-white disabled:opacity-50"
      >
        {cargando ? 'Consultando…' : esCe ? 'Enviar consulta' : 'Enviar imagen y leer'}
      </button>
      {mensaje && <p role="status">{mensaje}</p>}
    </details>
  );
}
