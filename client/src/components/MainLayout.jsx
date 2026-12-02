import { useState, useEffect, useRef, Suspense } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import Spinner from './Spinner';
import ConfirmDialog from './ConfirmDialog';
import api, { SESSION_EXPIRED_EVENT } from '../utils/axios';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Package,
  Tag,
  Truck,
  ShoppingCart,
  Warehouse,
  ClipboardList,
  BarChart2,
  Clock,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Wallet,
  History,
  Fingerprint,
  KeyRound,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { rolSatisface } from '../utils/roles';

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', roles: ['Gerente', 'Administrador'] },
  { to: '/usuarios', icon: Users, label: 'Usuarios', roles: ['Administrador'] },
  { to: '/logs-acceso', icon: Fingerprint, label: 'Logs de Acceso', roles: ['Administrador'] },
  { to: '/productos', icon: Package, label: 'Productos', roles: ['Administrador', 'Almacenero', 'Gerente'] },
  { to: '/categorias', icon: Tag, label: 'Categorías', roles: ['Administrador', 'Almacenero'] },
  { to: '/proveedores', icon: Truck, label: 'Proveedores', roles: ['Administrador', 'Almacenero'] },
  { to: '/ventas', icon: ShoppingCart, label: 'Ventas', roles: ['Vendedor', 'Administrador', 'Gerente'] },
  { to: '/ventas/historial', icon: Clock, label: 'Historial Ventas', roles: ['Vendedor', 'Administrador', 'Gerente'] },
  { to: '/caja',           icon: Wallet,  label: 'Mi Caja',         roles: ['Vendedor', 'Administrador'] },
  { to: '/caja/historial', icon: History, label: 'Historial Caja',  roles: ['Administrador', 'Gerente'] },
  { to: '/inventario', icon: Warehouse, label: 'Inventario', roles: ['Almacenero', 'Administrador'] },
  { to: '/solicitudes', icon: ClipboardList, label: 'Solicitudes', roles: ['Almacenero', 'Administrador', 'Gerente'] },
  { to: '/clientes', icon: UserCheck, label: 'Clientes', roles: ['SuperAdmin', 'Administrador', 'Gerente'] },
  { to: '/reportes', icon: BarChart2, label: 'Reportes', roles: ['Gerente', 'Administrador'] },
  { to: '/configuracion', icon: Settings, label: 'Configuración', roles: ['Administrador'] },
];

const PAGE_TITLES = {
  '/dashboard': 'Dashboard',
  '/usuarios': 'Usuarios',
  '/logs-acceso': 'Logs de Acceso',
  '/productos': 'Productos',
  '/categorias': 'Categorías',
  '/proveedores': 'Proveedores',
  '/ventas': 'Ventas',
  '/ventas/historial': 'Historial de Ventas',
  '/caja':           'Mi Caja',
  '/caja/historial': 'Historial de Caja',
  '/inventario': 'Inventario',
  '/solicitudes': 'Solicitudes',
  '/clientes': 'Clientes',
  '/reportes': 'Reportes',
  '/configuracion': 'Configuración',
};

function validarPasswordCliente(pw) {
  if (typeof pw !== 'string' || pw.length < 7) return 'Debe tener al menos 7 caracteres';
  if (!/[A-Z]/.test(pw)) return 'Debe contener una mayúscula';
  if (!/[a-z]/.test(pw)) return 'Debe contener una minúscula';
  if (!/\d/.test(pw)) return 'Debe contener un dígito';
  return null;
}

function ModalCambiarPassword({ abierto, onCerrar, onExito }) {
  const [passwordActual, setPasswordActual] = useState('');
  const [passwordNueva, setPasswordNueva] = useState('');
  const [passwordConfirmar, setPasswordConfirmar] = useState('');
  const [showActual, setShowActual] = useState(false);
  const [showNueva, setShowNueva] = useState(false);
  const [showConfirmar, setShowConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');
  const timerRef = useRef(null);

  useEffect(() => {
    if (abierto) {
      setPasswordActual('');
      setPasswordNueva('');
      setPasswordConfirmar('');
      setShowActual(false);
      setShowNueva(false);
      setShowConfirmar(false);
      setError('');
      setExito('');
      setGuardando(false);
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [abierto]);

  if (!abierto) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setExito('');

    if (!passwordActual) {
      setError('Ingresa tu contraseña actual');
      return;
    }
    if (passwordNueva !== passwordConfirmar) {
      setError('Las contraseñas nuevas no coinciden');
      return;
    }
    const pwError = validarPasswordCliente(passwordNueva);
    if (pwError) {
      setError(`Contraseña inválida: ${pwError}`);
      return;
    }
    if (passwordActual === passwordNueva) {
      setError('La nueva contraseña debe ser diferente a la actual');
      return;
    }

    setGuardando(true);
    try {
      const { data } = await api.patch('/usuarios/me/password', {
        password_actual: passwordActual,
        password_nueva: passwordNueva,
      });
      setExito(
        data?.mensaje ||
          'Contraseña actualizada correctamente. Por seguridad, inicia sesión nuevamente.'
      );
      timerRef.current = setTimeout(() => {
        onExito();
      }, 1500);
    } catch (err) {
      setError(
        err.response?.data?.mensaje ||
          err.response?.data?.message ||
          'Error al cambiar la contraseña'
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#6366f1]" />
            <h2 className="text-lg font-bold text-gray-800">Cambiar mi contraseña</h2>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando || Boolean(exito)}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-50"
            title="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {exito ? (
          <div className="py-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-green-500" />
            <p className="mt-3 text-sm font-medium text-gray-800">{exito}</p>
            <p className="mt-1 text-xs text-gray-500">
              Redirigiendo al inicio de sesión...
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Contraseña actual
              </label>
              <div className="relative">
                <input
                  type={showActual ? 'text' : 'password'}
                  value={passwordActual}
                  onChange={(e) => setPasswordActual(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="button"
                  onClick={() => setShowActual((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showActual ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Nueva contraseña
              </label>
              <div className="relative">
                <input
                  type={showNueva ? 'text' : 'password'}
                  value={passwordNueva}
                  onChange={(e) => setPasswordNueva(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="button"
                  onClick={() => setShowNueva((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showNueva ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1 text-xs text-gray-400">
                Mínimo 7 caracteres, una mayúscula, una minúscula y un dígito.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Confirmar nueva contraseña
              </label>
              <div className="relative">
                <input
                  type={showConfirmar ? 'text' : 'password'}
                  value={passwordConfirmar}
                  onChange={(e) => setPasswordConfirmar(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmar((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showConfirmar ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCerrar}
                disabled={guardando}
                className="rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className="flex items-center gap-2 rounded-lg bg-[#6366f1] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-600 disabled:opacity-70"
              >
                {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                Actualizar contraseña
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function MainLayout() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    return localStorage.getItem('sidebar_collapsed') === 'true';
  });
  const [avisoTurnoAbierto, setAvisoTurnoAbierto] = useState(false);
  const [modalPasswordAbierto, setModalPasswordAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  // Ref, no state: un state recién se refleja en el próximo render, así que
  // dos clics disparados en el mismo tick (doble clic real, o Enter
  // repetido) todavía podían colarse los dos antes de que el botón se
  // deshabilitara visualmente — cada uno con su propio POST /auth/logout.
  // El ref se lee/escribe de forma síncrona, así que el segundo clic se
  // corta acá mismo, sin siquiera llegar a hacer la petición de red.
  const saliendoRef = useRef(false);

  useEffect(() => {
    localStorage.setItem('sidebar_collapsed', String(collapsed));
  }, [collapsed]);

  const cerrarSesionYSalir = async () => {
    await logout();
    navigate('/login');
  };

  const finalizarCambioPassword = () => {
    setModalPasswordAbierto(false);
    try {
      sessionStorage.setItem(
        'auth_logout_mensaje',
        'Contraseña actualizada correctamente. Inicia sesión con tu nueva contraseña.'
      );
    } catch {
      // Ignorar errores de sessionStorage
    }
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    navigate('/login');
  };

  const handleLogout = async () => {
    if (saliendoRef.current) return;
    saliendoRef.current = true;
    setSaliendo(true);
    try {
      // Solo estos roles pueden tener un turno de caja abierto ("Mi Caja" en
      // NAV_ITEMS, incluyendo SuperAdmin vía herencia rolSatisface) — para el
      // resto no tiene sentido consultar. Es solo un recordatorio (no bloquea
      // el cierre de sesión): si el usuario olvidó cerrar su turno, es mejor
      // avisarle acá que dejarlo abierto sin que nadie se dé cuenta.
      if (rolSatisface(usuario?.rol, ['Vendedor', 'Administrador'])) {
        try {
          const { data: turno } = await api.get('/caja/activo');
          if (turno) {
            setAvisoTurnoAbierto(true);
            return;
          }
        } catch {
          // Si la consulta falla, no bloquea el cierre de sesión normal.
        }
      }
      await cerrarSesionYSalir();
    } finally {
      saliendoRef.current = false;
      setSaliendo(false);
    }
  };

  const filteredNav = NAV_ITEMS.filter((item) => rolSatisface(usuario?.rol, item.roles));
  const pageTitle = PAGE_TITLES[location.pathname] || '';

  return (
    <div className="flex h-screen">
      <aside
        className={`flex flex-col bg-[#111827] text-white transition-all duration-300 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className={`flex items-center py-5 ${collapsed ? 'justify-center px-0' : 'gap-2 px-6'}`}>
          <ShoppingCart className="h-6 w-6 text-indigo-400" />
          {!collapsed && <span className="text-lg font-bold">Minimarket</span>}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {filteredNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center rounded-lg px-3 py-2 text-sm transition-colors ${
                  collapsed ? 'justify-center' : 'gap-3'
                } ${
                  isActive
                    ? 'bg-[#6366f1] text-white'
                    : 'text-[#9ca3af] hover:bg-[#1f2937] hover:text-white'
                }`
              }
              title={collapsed ? item.label : undefined}
            >
              <item.icon className="h-5 w-5 shrink-0" />
              {!collapsed && item.label}
            </NavLink>
          ))}
        </nav>

        <div className={`border-t border-gray-700 ${collapsed ? 'px-2 py-4' : 'px-6 py-4'}`}>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="mb-3 flex w-full items-center justify-center rounded-lg px-3 py-2 text-[#9ca3af] transition-colors hover:bg-[#1f2937] hover:text-white"
            title={collapsed ? 'Expandir' : 'Colapsar'}
          >
            {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
          </button>
          {!collapsed && (
            <div className="mb-3">
              <p className="text-sm font-medium text-white">{usuario?.nombre}</p>
              <p className="text-xs text-[#9ca3af]">{usuario?.rol}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setModalPasswordAbierto(true)}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-[#9ca3af] transition-colors hover:bg-[#1f2937] hover:text-white"
            title="Cambiar mi contraseña"
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            {!collapsed && 'Cambiar mi contraseña'}
          </button>
          <button
            onClick={handleLogout}
            disabled={saliendo}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm text-[#9ca3af] transition-colors hover:bg-[#1f2937] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            title="Cerrar sesión"
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {!collapsed && 'Cerrar sesión'}
          </button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
          <h2 className="text-lg font-semibold text-gray-800">{pageTitle}</h2>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-500">{usuario?.nombre}</span>
            <span className="rounded-full bg-[#6366f1] px-2.5 py-0.5 text-xs font-medium text-white">
              {usuario?.rol}
            </span>
            <button
              type="button"
              onClick={() => setModalPasswordAbierto(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              title="Cambiar mi contraseña"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Cambiar mi contraseña
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto bg-[#f9fafb] p-6">
          <Suspense fallback={<Spinner texto="Cargando..." />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <ModalCambiarPassword
        abierto={modalPasswordAbierto}
        onCerrar={() => setModalPasswordAbierto(false)}
        onExito={finalizarCambioPassword}
      />

      <ConfirmDialog
        abierto={avisoTurnoAbierto}
        titulo="Tienes un turno de caja abierto"
        mensaje="Todavía no cerraste tu turno en Mi Caja. ¿Seguro que quieres cerrar sesión sin cerrarlo?"
        colorConfirmar="#6366f1"
        onCancelar={() => setAvisoTurnoAbierto(false)}
        onConfirmar={async () => {
          if (saliendoRef.current) return;
          saliendoRef.current = true;
          setSaliendo(true);
          setAvisoTurnoAbierto(false);
          try {
            await cerrarSesionYSalir();
          } finally {
            saliendoRef.current = false;
            setSaliendo(false);
          }
        }}
      />
    </div>
  );
}
