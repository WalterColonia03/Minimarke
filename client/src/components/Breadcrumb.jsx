import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const RUTA_INICIO_POR_ROL = {
  SuperAdmin: '/dashboard',
  Administrador: '/dashboard',
  Gerente: '/dashboard',
  Vendedor: '/ventas',
  Almacenero: '/inventario',
};

export function obtenerRutaInicioPorRol(rol) {
  return RUTA_INICIO_POR_ROL[rol] || '/dashboard';
}

export default function Breadcrumb({ items }) {
  const { usuario } = useAuth();
  const rutaInicio = obtenerRutaInicioPorRol(usuario?.rol);

  return (
    <nav className="mb-4 flex items-center gap-2 text-sm">
      {items.map((item, i) => {
        const isLast = i === items.length - 1;
        const destino = i === 0 && item.label === 'Inicio' ? rutaInicio : item.path;
        return (
          <span key={item.label} className="flex items-center gap-2">
            {i > 0 && <span className="text-gray-400">/</span>}
            {isLast ? (
              <span className="font-medium text-gray-800">{item.label}</span>
            ) : (
              <Link to={destino} className="cursor-pointer text-indigo-500 hover:underline">
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
