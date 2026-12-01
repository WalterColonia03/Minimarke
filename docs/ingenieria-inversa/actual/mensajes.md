# Qué afirma la aplicación

El literal se localiza en la sección Mensajes de la pantalla. Se incluyen botones, ayudas, placeholders, conteos, tablas, confirmaciones, estados y valores calculados. Para ver qué cambia al pulsar, siga el flujo. [Incidencias](hallazgos.md) · [Pruebas de plantillas y servicios](ejecuciones.md). Se recorrieron JSX, atributos visibles, expresiones, errores/avisos, controladores y exportaciones. Se enumeran ubicaciones fuente, no cada instancia de una fila viva. Los ejemplos con aspecto de correo o identificador potencialmente sensible llevan marcador.

| Pantalla o procedencia | Ubicaciones MSG | Controles UI | Campos CAM |
|---|---|---|---|
| [Iniciar sesión](pantallas/login.md) | 12 | 6 | 2 |
| [Recuperar contraseña](pantallas/resetpassword.md) | 30 | 12 | 4 |
| [Dashboard](pantallas/dashboard.md) | 145 | 19 | 2 |
| [Usuarios](pantallas/usuarios.md) | 56 | 18 | 6 |
| [Logs de Acceso](pantallas/logsacceso.md) | 42 | 9 | 4 |
| [Productos](pantallas/productos.md) | 199 | 49 | 17 |
| [Categorías](pantallas/categorias.md) | 30 | 11 | 2 |
| [Proveedores](pantallas/proveedores.md) | 75 | 19 | 7 |
| [Ventas · Punto de Venta](pantallas/ventas.md) | 192 | 31 | 12 |
| [Historial Ventas](pantallas/historialventas.md) | 139 | 22 | 7 |
| [Mi Caja](pantallas/caja.md) | 74 | 17 | 4 |
| [Historial Caja](pantallas/historialcaja.md) | 92 | 17 | 7 |
| [Inventario](pantallas/inventario.md) | 258 | 41 | 24 |
| [Solicitudes](pantallas/solicitudes.md) | 126 | 33 | 8 |
| [Reportes](pantallas/reportes.md) | 175 | 7 | 3 |
| [Configuración · Datos del Negocio](pantallas/configuracion.md) | 52 | 13 | 7 |
| [Clientes](pantallas/clientes.md) | 32 | 5 | 2 |
| [Componentes, API y PDF](pantallas/mensajes-compartidos.md) | 536 | 27 | 0 |

## Garantías que requieren otra evidencia

**Guardado, registrado y eliminado** requieren releer el id y, para stock/dinero, conciliar movimientos. **Verificado** en Yape requiere distinguir marca del cajero y abono bancario; en DNI/RUC corresponde a consulta de datos. **Todos, disponible y sin movimientos** exigen conocer alcance del filtro y éxito de lectura. **Enviado** en recuperación no acredita la entrega. **Automático** en código de barras puede indicar una consulta que no trajo campos utilizables. Las seis variantes de participio y la distinción entre ausencia/fallo en código de barras están en el [reporte](ejecuciones.md).
