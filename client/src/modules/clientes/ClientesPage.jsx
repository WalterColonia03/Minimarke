import { useState, useEffect, useCallback } from 'react';
import { Search, Mail, Edit2, X, Check, Users, RefreshCw, AlertCircle } from 'lucide-react';
import api from '../../utils/axios';
import { useAuth } from '../../context/AuthContext';
import { rolSatisface } from '../../utils/roles';
import Breadcrumb from '../../components/Breadcrumb';
import Spinner from '../../components/Spinner';

const TIPO_DOC_BADGE = {
  DNI: 'bg-indigo-100 text-indigo-700',
  RUC: 'bg-amber-100 text-amber-800',
  CE: 'bg-emerald-100 text-emerald-700',
  Pasaporte: 'bg-sky-100 text-sky-700',
};

function formatearConteoClientes(cantidad) {
  return cantidad === 1 ? '1 cliente registrado' : `${cantidad} clientes registrados`;
}

export default function ClientesPage() {
  const { usuario } = useAuth();
  // Ley N.° 29733: solo Administrador y SuperAdmin ven/editan correos personales.
  // El backend ya omite el campo `email` del JSON para Gerente.
  const puedeVerEmail = rolSatisface(usuario?.rol, ['Administrador']);
  const [clientes, setClientes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null);
  const [emailEdit, setEmailEdit] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState('');
  const [exito, setExito] = useState('');

  const cargar = useCallback(() => {
    setCargando(true);
    setErrorCarga('');
    api.get('/clientes')
      .then(({ data }) => {
        setClientes(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        setClientes([]);
        setErrorCarga(
          err.response?.data?.mensaje ||
            'No se pudo cargar la lista de clientes. Verifique su conexión e intente nuevamente.'
        );
      })
      .finally(() => setCargando(false));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const busquedaLimpia = busqueda.trim().toLowerCase();
  const filtrados = clientes.filter((c) => {
    if (!busquedaLimpia) return true;
    return (
      (c.nombre && c.nombre.toLowerCase().includes(busquedaLimpia)) ||
      (c.dni && c.dni.toLowerCase().includes(busquedaLimpia)) ||
      (c.tipo_documento && c.tipo_documento.toLowerCase().includes(busquedaLimpia)) ||
      (puedeVerEmail && c.email && c.email.toLowerCase().includes(busquedaLimpia))
    );
  });

  const abrirEdicion = (cliente) => {
    setEditando(cliente.id);
    setEmailEdit(cliente.email || '');
    setErrorEdicion('');
    setExito('');
  };

  const cancelarEdicion = () => {
    setEditando(null);
    setEmailEdit('');
    setErrorEdicion('');
  };

  const guardarEmail = async (id) => {
    const emailLimpio = emailEdit.trim();
    if (emailLimpio && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpio)) {
      setErrorEdicion('Formato de email inválido');
      return;
    }
    setGuardando(true);
    setErrorEdicion('');
    try {
      const { data } = await api.put(`/clientes/${id}`, { email: emailLimpio });
      const clienteActualizado = data?.cliente || data;
      setClientes((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, email: clienteActualizado?.email ?? null } : c
        )
      );
      setEditando(null);
      setExito(
        data?.mensaje ||
          (emailLimpio
            ? 'Correo electrónico actualizado correctamente'
            : 'Correo electrónico eliminado correctamente')
      );
      setTimeout(() => setExito(''), 3500);
    } catch (err) {
      setErrorEdicion(err.response?.data?.mensaje || 'Error al actualizar correo electrónico');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-4">
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Clientes' }]} />

      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-indigo-500" />
          <h1 className="text-2xl font-bold text-gray-800">Clientes</h1>
          {!cargando && !errorCarga && (
            <span className="ml-2 rounded-full bg-gray-100 px-3 py-0.5 text-xs font-medium text-gray-600">
              {formatearConteoClientes(clientes.length)}
            </span>
          )}
        </div>
        {exito && (
          <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
            {exito}
          </span>
        )}
      </div>

      {errorEdicion && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">
          {errorEdicion}
        </div>
      )}

      {/* Buscador (solo cuando hay datos o consulta exitosa) */}
      {!errorCarga && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder={
              puedeVerEmail
                ? 'Buscar por nombre, documento (DNI/RUC/CE/Pasaporte) o email…'
                : 'Buscar por nombre o documento (DNI/RUC/CE/Pasaporte)…'
            }
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            disabled={cargando}
            className="w-full rounded-lg border border-gray-300 py-2 pl-9 pr-4 text-sm focus:border-indigo-500 focus:outline-none disabled:bg-gray-50"
          />
        </div>
      )}

      {/* 4 estados mutuamente excluyentes: cargando | error + Reintentar | vacío real | filtro sin coincidencias | tabla */}
      {cargando ? (
        <Spinner texto="Cargando clientes..." />
      ) : errorCarga ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-10 text-center">
          <AlertCircle className="h-8 w-8 text-red-500" />
          <p className="text-sm font-medium text-red-700">{errorCarga}</p>
          <button
            type="button"
            onClick={cargar}
            className="flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      ) : clientes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white py-14 text-center shadow-sm">
          <Users className="mb-2 h-8 w-8 text-gray-300" />
          <p className="text-sm font-medium text-gray-500">No hay clientes registrados aún</p>
          <p className="mt-1 text-xs text-gray-400">
            Los clientes se registran automáticamente al confirmar ventas con documento de identidad o RUC.
          </p>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-12 text-center shadow-sm">
          <p className="text-sm text-gray-500">
            No se encontraron clientes que coincidan con &ldquo;{busqueda}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setBusqueda('')}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Limpiar búsqueda
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-gray-100">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Nombre / Razón Social
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Documento
                </th>
                {puedeVerEmail && (
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Email
                  </th>
                )}
                <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Compras completadas
                </th>
                {puedeVerEmail && (
                  <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Acción
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtrados.map((c) => {
                const tipoDoc = c.tipo_documento || 'DNI';
                const badgeClass = TIPO_DOC_BADGE[tipoDoc] || 'bg-gray-100 text-gray-700';
                return (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">{c.nombre}</td>
                    <td className="px-4 py-3 text-sm text-gray-600">
                      {c.dni ? (
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                            {tipoDoc}
                          </span>
                          <span className="font-mono text-xs text-gray-700">{c.dni}</span>
                        </div>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    {puedeVerEmail && (
                      <td className="px-4 py-3 text-sm text-gray-600">
                        {editando === c.id ? (
                          <div className="flex items-center gap-2">
                            <div className="relative">
                              <Mail className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                              <input
                                type="email"
                                value={emailEdit}
                                onChange={(e) => setEmailEdit(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') guardarEmail(c.id);
                                  if (e.key === 'Escape') cancelarEdicion();
                                }}
                                autoFocus
                                placeholder="correo@ejemplo.com"
                                className="rounded border border-indigo-300 py-1 pl-7 pr-2 text-xs focus:border-indigo-500 focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => guardarEmail(c.id)}
                              disabled={guardando}
                              className="rounded p-1 text-green-600 hover:bg-green-50 disabled:opacity-50"
                              title="Guardar"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelarEdicion}
                              className="rounded p-1 text-gray-400 hover:bg-gray-100"
                              title="Cancelar"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <span className={c.email ? 'text-gray-600' : 'text-gray-300'}>
                            {c.email || '—'}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="px-4 py-3 text-center text-sm">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
                        {c.total_compras}
                      </span>
                    </td>
                    {puedeVerEmail && (
                      <td className="px-4 py-3 text-center">
                        {editando !== c.id && (
                          <button
                            type="button"
                            onClick={() => abrirEdicion(c)}
                            className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-indigo-600"
                            title="Editar email"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!errorCarga && puedeVerEmail && (
        <p className="text-xs text-gray-400">
          Los clientes se registran automáticamente al procesar ventas con DNI, RUC, CE o Pasaporte.
          El conteo refleja únicamente ventas completadas (excluye anuladas).
        </p>
      )}
    </div>
  );
}
