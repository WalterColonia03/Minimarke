import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import api from '../../utils/axios';
import Breadcrumb from '../../components/Breadcrumb';

const ACCIONES_CATALOGO = [
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'login', label: 'Inicio de sesión' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'login_fallido', label: 'Intento fallido de login' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'cuenta_bloqueada', label: 'Cuenta bloqueada' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'logout', label: 'Cierre de sesión' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'cierre_forzado', label: 'Cierre forzado de sesión' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'reset_solicitado', label: 'Solicitud de recuperación' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'reset_completado', label: 'Restablecimiento de contraseña' },
  { grupo: 'Seguridad y Sesión (Art. 46.3 · ≥ 2 años)', valor: 'cambio_password', label: 'Cambio de contraseña' },
  { grupo: 'Usuarios y Roles (Art. 46.3 · ≥ 2 años)', valor: 'usuario_creado', label: 'Usuario creado' },
  { grupo: 'Usuarios y Roles (Art. 46.3 · ≥ 2 años)', valor: 'usuario_editado', label: 'Usuario editado' },
  { grupo: 'Usuarios y Roles (Art. 46.3 · ≥ 2 años)', valor: 'usuario_rol_cambiado', label: 'Cambio de rol de usuario' },
  { grupo: 'Usuarios y Roles (Art. 46.3 · ≥ 2 años)', valor: 'usuario_desactivado', label: 'Usuario desactivado' },
  { grupo: 'Usuarios y Roles (Art. 46.3 · ≥ 2 años)', valor: 'usuario_reactivado', label: 'Usuario reactivado' },
  { grupo: 'Datos Personales y Config. (Art. 46.3 · ≥ 2 años)', valor: 'datos_personales_consulta', label: 'Consulta de datos personales' },
  { grupo: 'Datos Personales y Config. (Art. 46.3 · ≥ 2 años)', valor: 'datos_personales_modificacion', label: 'Modificación de datos personales' },
  { grupo: 'Datos Personales y Config. (Art. 46.3 · ≥ 2 años)', valor: 'datos_personales_exportacion', label: 'Exportación con datos personales' },
  { grupo: 'Datos Personales y Config. (Art. 46.3 · ≥ 2 años)', valor: 'configuracion_actualizada', label: 'Configuración actualizada' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'caja_cierre_forzado', label: 'Cierre forzado de turno' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'caja_egreso_manual', label: 'Egreso manual de caja' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'venta_anulada', label: 'Venta anulada' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'yape_conciliado', label: 'Pago Yape conciliado' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'flow_pago_iniciado', label: 'Pago Flow iniciado' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'flow_pago_confirmado', label: 'Pago Flow confirmado' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'flow_pago_conflicto', label: 'Pago Flow en conflicto' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'flow_reembolso_solicitado', label: 'Reembolso Flow solicitado' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'proveedor_alta_manual', label: 'Alta manual de proveedor' },
  { grupo: 'Operativo Comercial (180 días)', valor: 'reporte_exportado', label: 'Reporte exportado' },
];

const ACCION_LABELS = Object.fromEntries(ACCIONES_CATALOGO.map((a) => [a.valor, a.label]));

const ENTIDADES_CATALOGO = [
  'Sesion',
  'Usuario',
  'Cliente',
  'Configuracion',
  'Turno',
  'Venta',
  'PagoFlow',
  'Proveedor',
  'Reporte',
  'Auditoria',
];

const RESULTADO_BADGE = {
  exito: { color: 'bg-green-100 text-green-700', label: 'Éxito' },
  fallo: { color: 'bg-amber-100 text-amber-800', label: 'Fallo' },
  denegado: { color: 'bg-red-100 text-red-700', label: 'Denegado' },
};

const RETENCION_BADGE = {
  datos_personales_art46_3: {
    color: 'bg-indigo-100 text-indigo-800',
    label: 'Art. 46.3 · ≥ 2 años',
  },
  operativo_comercial: {
    color: 'bg-slate-100 text-slate-700',
    label: 'Operativo · 180 días',
  },
};

function formatearFechaHoraLima(fecha) {
  if (!fecha) return '—';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function formatearFechaCortaLima(fecha) {
  if (!fecha) return '';
  const d = new Date(fecha);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return '';
  }
}

export default function LogsAccesoPage() {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroAccion, setFiltroAccion] = useState('');
  const [filtroEntidad, setFiltroEntidad] = useState('');
  const [filtroResultado, setFiltroResultado] = useState('');
  const [filtroNombre, setFiltroNombre] = useState('');
  const [nombreAplicado, setNombreAplicado] = useState('');
  const [paginaActual, setPaginaActual] = useState(1);

  const rangoFechaInvalido = Boolean(fechaInicio && fechaHasta && fechaInicio > fechaHasta);
  const hayFiltrosActivos = Boolean(
    fechaInicio ||
      fechaHasta ||
      filtroCategoria ||
      filtroAccion ||
      filtroEntidad ||
      filtroResultado ||
      nombreAplicado
  );

  // filtroNombre es el texto que se escribe; nombreAplicado es el valor aplicado
  // al presionar Filtrar/Enter, para evitar llamadas en cada tecla.
  const cargarLogs = useCallback(async () => {
    if (fechaInicio && fechaHasta && fechaInicio > fechaHasta) {
      // Un único aviso inline de rango invertido (sin duplicar en error de tabla).
      setError('');
      setLogs([]);
      setPagination({ total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const params = { pagina: paginaActual, limite: 25 };
      if (fechaInicio) params.desde = fechaInicio;
      if (fechaHasta) params.hasta = fechaHasta;
      if (filtroCategoria) params.categoria_retencion = filtroCategoria;
      if (filtroAccion) params.accion = filtroAccion;
      if (filtroEntidad) params.entidad = filtroEntidad;
      if (filtroResultado) params.resultado = filtroResultado;
      if (nombreAplicado) params.nombre = nombreAplicado;

      const { data } = await api.get('/logs-acceso', { params });
      setLogs(data.data || []);
      setPagination(data.pagination || { total: 0, pagina: 1, limite: 25, totalPaginas: 0 });
    } catch (err) {
      setError(err.response?.data?.mensaje || 'Error al cargar los logs de auditoría');
    } finally {
      setLoading(false);
    }
  }, [
    paginaActual,
    fechaInicio,
    fechaHasta,
    filtroCategoria,
    filtroAccion,
    filtroEntidad,
    filtroResultado,
    nombreAplicado,
  ]);

  useEffect(() => {
    cargarLogs();
  }, [cargarLogs]);

  // H-LOG-20: todo cambio de filtro reinicia paginaActual a 1.
  const handleFechaInicioChange = (valor) => {
    setFechaInicio(valor);
    setPaginaActual(1);
  };
  const handleFechaHastaChange = (valor) => {
    setFechaHasta(valor);
    setPaginaActual(1);
  };
  const handleCategoriaChange = (valor) => {
    setFiltroCategoria(valor);
    setPaginaActual(1);
  };
  const handleAccionChange = (valor) => {
    setFiltroAccion(valor);
    setPaginaActual(1);
  };
  const handleEntidadChange = (valor) => {
    setFiltroEntidad(valor);
    setPaginaActual(1);
  };
  const handleResultadoChange = (valor) => {
    setFiltroResultado(valor);
    setPaginaActual(1);
  };

  const handleFiltrar = () => {
    setNombreAplicado(filtroNombre.trim());
    setPaginaActual(1);
  };

  const handleLimpiar = () => {
    setFechaInicio('');
    setFechaHasta('');
    setFiltroCategoria('');
    setFiltroAccion('');
    setFiltroEntidad('');
    setFiltroResultado('');
    setFiltroNombre('');
    setNombreAplicado('');
    setPaginaActual(1);
  };

  const gruposAcciones = ACCIONES_CATALOGO.reduce((acc, item) => {
    if (!acc[item.grupo]) acc[item.grupo] = [];
    acc[item.grupo].push(item);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: 'Inicio', path: '/dashboard' }, { label: 'Logs de Acceso' }]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Logs de Acceso y Auditoría</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
            <ShieldCheck className="h-4 w-4 text-indigo-600" />
            Exclusivo SuperAdmin · Retención diferenciada: Art. 46.3 Ley N.° 29733 (≥ 2 años) y Operativo (180 días)
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl bg-white p-4 shadow-sm">
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Desde</label>
          <input
            type="date"
            value={fechaInicio}
            max={fechaHasta || undefined}
            onChange={(e) => handleFechaInicioChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Hasta</label>
          <input
            type="date"
            value={fechaHasta}
            min={fechaInicio || undefined}
            onChange={(e) => handleFechaHastaChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Categoría retención</label>
          <select
            value={filtroCategoria}
            onChange={(e) => handleCategoriaChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Todas</option>
            <option value="datos_personales_art46_3">Art. 46.3 · ≥ 2 años</option>
            <option value="operativo_comercial">Operativo · 180 días</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Entidad</label>
          <select
            value={filtroEntidad}
            onChange={(e) => handleEntidadChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Todas</option>
            {ENTIDADES_CATALOGO.map((ent) => (
              <option key={ent} value={ent}>
                {ent}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Resultado</label>
          <select
            value={filtroResultado}
            onChange={(e) => handleResultadoChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Todos</option>
            <option value="exito">Éxito</option>
            <option value="fallo">Fallo</option>
            <option value="denegado">Denegado</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Acción</label>
          <select
            value={filtroAccion}
            onChange={(e) => handleAccionChange(e.target.value)}
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          >
            <option value="">Todas</option>
            {Object.entries(gruposAcciones).map(([grupo, opciones]) => (
              <optgroup key={grupo} label={grupo}>
                {opciones.map((op) => (
                  <option key={op.valor} value={op.valor}>
                    {op.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-gray-500">Actor / Usuario</label>
          <input
            type="text"
            value={filtroNombre}
            onChange={(e) => setFiltroNombre(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleFiltrar()}
            placeholder="Nombre del actor..."
            className="rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <button
          type="button"
          onClick={handleFiltrar}
          disabled={rangoFechaInvalido}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Search className="mr-1 inline h-4 w-4" />
          Filtrar
        </button>
        <button
          type="button"
          onClick={handleLimpiar}
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50"
        >
          <X className="mr-1 inline h-4 w-4" />
          Limpiar
        </button>
        <button
          type="button"
          onClick={cargarLogs}
          disabled={loading || rangoFechaInvalido}
          title="Actualizar"
          className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`mr-1 inline h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>

        {rangoFechaInvalido && (
          <div
            role="alert"
            className="flex w-full items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>La fecha "Desde" no puede ser posterior a la fecha "Hasta". Ajusta el rango para consultar.</span>
          </div>
        )}
      </div>

      {/* Tabla */}
      <div className="overflow-hidden rounded-xl bg-white shadow-sm">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-20 text-sm text-gray-500">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
            <span>Cargando registros de auditoría...</span>
          </div>
        ) : error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5 text-sm text-red-600">
            <span>{error}</span>
            <button
              type="button"
              onClick={cargarLogs}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
            >
              Reintentar
            </button>
          </div>
        ) : rangoFechaInvalido ? (
          <div className="py-12 text-center text-sm text-gray-400">
            Corrige el rango de fechas para visualizar registros.
          </div>
        ) : logs.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">
            {hayFiltrosActivos
              ? 'No se encontraron registros que coincidan con los filtros aplicados.'
              : 'Aún no existen registros de auditoría.'}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Fecha (Lima)</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Actor</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Acción</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Entidad / Registro ID</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-600">Resultado</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Retención</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">IP</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-600">Detalle técnico</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const resBadge = RESULTADO_BADGE[log.resultado] || RESULTADO_BADGE.exito;
                    const retBadge =
                      RETENCION_BADGE[log.categoria_retencion] || RETENCION_BADGE.datos_personales_art46_3;
                    const accionTexto = ACCION_LABELS[log.accion] || log.accion || log.tipo || 'Otro';
                    const entidadTexto = log.entidad
                      ? log.registro_id
                        ? `${log.entidad} #${log.registro_id}`
                        : log.entidad
                      : log.registro_id
                        ? `#${log.registro_id}`
                        : '—';
                    const retenerHastaTexto = formatearFechaCortaLima(log.retener_hasta);

                    return (
                      <tr key={log.id} className="border-b border-gray-50 transition-colors hover:bg-gray-50">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-600">
                          {formatearFechaHoraLima(log.fecha_hora)}
                        </td>
                        <td className="px-4 py-3">
                          {log.usuario_id != null ? (
                            <div>
                              <div className="font-medium text-gray-800">
                                #{log.usuario_id} {log.usuario?.nombre || log.nombre_usuario}
                              </div>
                              <div className="text-xs text-gray-400">{log.usuario?.rol || log.rol}</div>
                            </div>
                          ) : (
                            <span className="italic text-gray-500">Sin identificar</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-gray-800">{accionTexto}</div>
                          <div className="font-mono text-[11px] text-gray-400">{log.accion}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-gray-700">{entidadTexto}</td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${resBadge.color}`}
                          >
                            {resBadge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${retBadge.color}`}
                          >
                            {retBadge.label}
                          </span>
                          {retenerHastaTexto && (
                            <div className="mt-0.5 text-[11px] text-gray-400">
                              Hasta {retenerHastaTexto}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-gray-600">
                          {log.ip || '—'}
                        </td>
                        <td className="max-w-xs break-words px-4 py-3 font-mono text-xs text-gray-500">
                          {log.detalle_tecnico || log.detalle || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Paginación */}
            {pagination.totalPaginas > 1 && (
              <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
                <span className="text-sm text-gray-500">
                  Mostrando {(pagination.pagina - 1) * pagination.limite + 1}–
                  {Math.min(pagination.pagina * pagination.limite, pagination.total)} de {pagination.total}{' '}
                  registros
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPaginaActual((p) => Math.max(1, p - 1))}
                    disabled={paginaActual === 1}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-sm text-gray-600">
                    {paginaActual} / {pagination.totalPaginas}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaginaActual((p) => Math.min(pagination.totalPaginas, p + 1))}
                    disabled={paginaActual === pagination.totalPaginas}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
