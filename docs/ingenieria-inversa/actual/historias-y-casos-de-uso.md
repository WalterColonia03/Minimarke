# Historias y casos de uso

La asignación de beneficios es inferida. Las decisiones comerciales se remiten a [hallazgos](hallazgos.md). Un mismo caso de uso alcanza varias pantallas cuando comparten la capacidad.

<a id="cu-aut-01"></a>
## CU-AUT-01 · Iniciar sesión

<a id="hu-aut-01"></a>
**HU-AUT-01.** Como Público, quiero iniciar sesión para trabajar con mi propia identidad (beneficio inferido).

**Precondición y disparador.** Abrir Iniciar sesión con cuenta activa. **Secuencia.** Correo y contraseña obligatorios, mostrar/ocultar, bloqueo de doble envío. Busca correo normalizado, valida hash, quinto fallo activa bloqueo temporal, versión cambia al iniciar otra sesión. **Alternativa.** 401 o 429; esperar desbloqueo. Una firma o respuesta perdida puede dejar acceso registrado. **Poscondición.** Login registra acceso y reemplaza sesión anterior; token y usuario locales deciden destino por rol.

[FL-AUT-01](flujos.md#fl-aut-01) · [RN-AUT-01](reglas.md#rn-aut-01) · [LoginPage.jsx:45–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/LoginPage.jsx#L45-L60) · [auth.controller.js:15–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L15-L96)

<a id="cu-aut-02"></a>
## CU-AUT-02 · Terminar o renovar la sesión visible

<a id="hu-aut-02"></a>
**HU-AUT-02.** Como Todos autenticados, quiero terminar o renovar la sesión visible para trabajar con mi propia identidad (beneficio inferido).

**Precondición y disparador.** Menú Salir, restaurar navegador o latido de la pestaña. **Secuencia.** Contexto local y consulta /me, aviso de turno abierto según rol; salir limpia almacenamiento. Middleware consulta activo, rol y versión; logout marca sesión inactiva y registra Logout si corresponde. **Alternativa.** Si consulta de turno falla permite salir; incluso si POST falla borra estado local. Volver atrás y contrastar acceso de sesión de ensayo. **Poscondición.** Se regresa a login; el turno sigue abierto. El latido no asigna al menú el nuevo rol.

[FL-AUT-02](flujos.md#fl-aut-02) · [RN-AUT-02](reglas.md#rn-aut-02) · [MainLayout.jsx:82–111](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/MainLayout.jsx#L82-L111) · [AuthContext.jsx:13–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/AuthContext.jsx#L13-L73) · [auth.middleware.js:13–81](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/middlewares/auth.middleware.js#L13-L81) · [auth.controller.js:102–149](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L102-L149)

<a id="cu-aut-03"></a>
## CU-AUT-03 · Solicitar o reenviar código

<a id="hu-aut-03"></a>
**HU-AUT-03.** Como Público, quiero solicitar o reenviar código para trabajar con mi propia identidad (beneficio inferido).

**Precondición y disparador.** ¿Olvidaste tu contraseña? con correo. **Secuencia.** Enviar código pasa al formulario de confirmación tras respuesta normal; Reenviar vuelve al primer paso. Respuesta genérica para cuenta desconocida/inactiva; para activa solicita envío SMTP, guarda código y vencimiento y registra log. **Alternativa.** El correo puede salir antes de fallo de escritura. Reenviar exige pulsar Enviar otra vez. **Poscondición.** Código nuevo sustituye al anterior; aceptación SMTP no acredita recepción en el buzón.

[FL-AUT-03](flujos.md#fl-aut-03) · [RN-AUT-03](reglas.md#rn-aut-03) · [ResetPasswordPage.jsx:28–43](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L28-L43) · [auth.controller.js:165–217](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L165-L217) · [mail.service.js:3–23](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/mail.service.js#L3-L23)

<a id="cu-aut-04"></a>
## CU-AUT-04 · Restablecer contraseña

<a id="hu-aut-04"></a>
**HU-AUT-04.** Como Público, quiero restablecer contraseña para trabajar con mi propia identidad (beneficio inferido).

**Precondición y disparador.** Código solicitado para cuenta activa. **Secuencia.** 4 cifras, dos campos iguales, reglas de complejidad, visibilidad de contraseña. Valida código, bloqueo, vigencia, uso y clave diferente; guarda hash, invalida versión y registra evento. **Alternativa.** Error conserva paso de edición. Fallo del log tras guardar puede coexistir con clave ya modificada. **Poscondición.** Éxito presenta acceso al login; código anterior deja de servir.

[FL-AUT-04](flujos.md#fl-aut-04) · [RN-AUT-04](reglas.md#rn-aut-04) · [ResetPasswordPage.jsx:43–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L43-L96) · [auth.controller.js:219–294](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L219-L294)

<a id="cu-usu-01"></a>
## CU-USU-01 · Consultar usuarios y filtrar

<a id="hu-usu-01"></a>
**HU-USU-01.** Como Administrador, SuperAdmin, quiero consultar usuarios y filtrar para asignar acceso al puesto adecuado (beneficio inferido).

**Precondición y disparador.** Usuarios, filtro rol/estado. **Secuencia.** Lista y filtros locales; lectura para Admin. Lista o detalle por id; presenta identidad, rol, activo y sesión. **Alternativa.** Lista filtrada vacía se describe como ningún usuario. Recargar tras fallo. **Poscondición.** Consulta global, sin escritura.

[FL-USU-01](flujos.md#fl-usu-01) · [RN-USU-01](reglas.md#rn-usu-01) · [UsuariosPage.jsx:168–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L168-L215) · [usuario.controller.js:11–33](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L11-L33)

<a id="cu-usu-02"></a>
## CU-USU-02 · Dar de alta o editar usuario

<a id="hu-usu-02"></a>
**HU-USU-02.** Como SuperAdmin, quiero dar de alta o editar usuario para asignar acceso al puesto adecuado (beneficio inferido).

**Precondición y disparador.** Nuevo usuario o editar fila. **Secuencia.** Nombre/correo requeridos, clave requerida en alta, selector de cuatro roles asignables. Alta exige nombre trim, correo válido único y contraseña compleja; edición aplica validaciones distintas. **Alternativa.** Duplicado 400; conservar formulario y cotejar por correo antes de repetir. Toast de cambio de rol promete efecto diferido. **Poscondición.** Crea activo con hash o modifica ficha; rol efectivo se relee en API en cada petición.

[FL-USU-02](flujos.md#fl-usu-02) · [RN-USU-02](reglas.md#rn-usu-02) · [UsuariosPage.jsx:19–159](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L19-L159) · [UsuariosPage.jsx:208–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L208-L215) · [usuario.controller.js:36–125](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L36-L125)

<a id="cu-usu-03"></a>
## CU-USU-03 · Desactivar, reactivar o forzar cierre

<a id="hu-usu-03"></a>
**HU-USU-03.** Como SuperAdmin, quiero desactivar, reactivar o forzar cierre para asignar acceso al puesto adecuado (beneficio inferido).

**Precondición y disparador.** Acciones de fila ajena y confirmación. **Secuencia.** Protege controles de cuenta propia; texto de éxito concatena el infinitivo. Desactivación propia prohibida; reactivación limpia bloqueo; cierre forzado cambia versión y escribe log. **Alternativa.** Repetir cierre puede generar otro log. Tras fallo del refresco consultar cuenta y logs antes de repetir. **Poscondición.** Activo controla autorización; el cierre forzado invalida sesión anterior.

[FL-USU-03](flujos.md#fl-usu-03) · [RN-USU-03](reglas.md#rn-usu-03) · [UsuariosPage.jsx:220–245](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L220-L245) · [UsuariosPage.jsx:352–423](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L352-L423) · [usuario.controller.js:168–247](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L168-L247)

<a id="cu-usu-04"></a>
## CU-USU-04 · Cambiar contraseña propia por API

Operación técnica o vía sin acción montada. Sin HU propia.

**Precondición y disparador.** PATCH de cuenta autenticada, sin control localizado. **Secuencia.** No aplica a un formulario montado. Compara contraseña actual; la política del reset no se reutiliza aquí. **Alternativa.** Fallo al registrar auditoría no prueba que siga vigente la clave anterior. **Poscondición.** Guarda hash y registra evento separado.

[FL-USU-04](flujos.md#fl-usu-04) · [RN-USU-04](reglas.md#rn-usu-04) · [usuario.controller.js:128–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L128-L163)

<a id="cu-log-01"></a>
## CU-LOG-01 · Consultar registros de acceso

<a id="hu-log-01"></a>
**HU-LOG-01.** Como Administrador, SuperAdmin, quiero consultar registros de acceso para reconstruir los accesos (beneficio inferido).

**Precondición y disparador.** Logs de Acceso, Filtrar o Actualizar. **Secuencia.** Fecha/tipo y página disparan consulta; nombre por botón/Enter. Página de 25. Filtros por usuario, nombre y tipo, límite 1–100; dos fechas usan BETWEEN con extremo superior de día siguiente. **Alternativa.** Conservar número de página puede ocultar resultados; respuesta tardía o vacía exige releer. **Poscondición.** Lista paginada global de Login, Logout y Otro.

[FL-LOG-01](flujos.md#fl-log-01) · [RN-LOG-01](reglas.md#rn-log-01) · [LogsAccesoPage.jsx:29–71](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/logs/LogsAccesoPage.jsx#L29-L71) · [logAcceso.controller.js:8–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/logAcceso.controller.js#L8-L62)

<a id="cu-cli-01"></a>
## CU-CLI-01 · Buscar clientes y contar compras

<a id="hu-cli-01"></a>
**HU-CLI-01.** Como Gerente, Administrador, SuperAdmin, quiero buscar clientes y contar compras para identificar al comprador (beneficio inferido).

**Precondición y disparador.** Abrir /clientes directamente. **Secuencia.** Filtra en memoria por nombre/DNI; Gerente no ve correo en tabla. GET agrupa clientes y cuenta ventas asociadas incluidas anuladas; envía correo también al rol de consulta. **Alternativa.** Error inicial, cero y vacío pueden verse juntos; verificar tras recarga exitosa. **Poscondición.** Sin escritura; número de la cabecera sale del estado local.

[FL-CLI-01](flujos.md#fl-cli-01) · [RN-CLI-01](reglas.md#rn-cli-01) · [ClientesPage.jsx:13–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L13-L46) · [ClientesPage.jsx:79–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L79-L146) · [cliente.controller.js:29–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L29-L46)

<a id="cu-cli-02"></a>
## CU-CLI-02 · Editar correo de cliente

<a id="hu-cli-02"></a>
**HU-CLI-02.** Como Administrador, SuperAdmin, quiero editar correo de cliente para identificar al comprador (beneficio inferido).

**Precondición y disparador.** Editar fila, Enter/Guardar, Escape/Cancelar. **Secuencia.** Correo opcional con validación de formato; edición local hasta guardar. PUT valida correo y destinatario existente; vacío se transforma en null. **Alternativa.** Rechazo deja edición; volver a leer tras respuesta perdida. **Poscondición.** Modifica email de Cliente y sustituye el valor visible al aceptar.

[FL-CLI-02](flujos.md#fl-cli-02) · [RN-CLI-02](reglas.md#rn-cli-02) · [ClientesPage.jsx:41–74](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L41-L74) · [ClientesPage.jsx:160–213](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L160-L213) · [cliente.controller.js:50–75](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L50-L75)

<a id="cu-cfg-01"></a>
## CU-CFG-01 · Leer o cambiar datos del negocio

<a id="hu-cfg-01"></a>
**HU-CFG-01.** Como Lectura autenticada; edición Administrador/SuperAdmin, quiero leer o cambiar datos del negocio para usar los datos del comercio (beneficio inferido).

**Precondición y disparador.** Datos del Negocio, Consultar SUNAT, editar manualmente y Guardar. **Secuencia.** RUC de empresa, nombre, dirección, teléfono, IGV y series; segundo envío por cambio de RUC. GET findOrCreate id 1; PUT valida formato, normaliza series y guarda; la consulta externa es independiente. **Alternativa.** Tras error el hook conserva valores por defecto. Cancelar cambio de RUC puede conservar nombre/dirección recién consultados. **Poscondición.** Emisor y tasa actuales alimentan impresión; GET inicial puede crear configuración.

[FL-CFG-01](flujos.md#fl-cfg-01) · [RN-CFG-01](reglas.md#rn-cfg-01) · [ConfiguracionPage.jsx:34–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/configuracion/ConfiguracionPage.jsx#L34-L136) · [configuracion.controller.js:19–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/configuracion.controller.js#L19-L73) · [useConfiguracion.js:24–53](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/hooks/useConfiguracion.js#L24-L53)

<a id="cu-cat-01"></a>
## CU-CAT-01 · Consultar, crear o editar categoría

<a id="hu-cat-01"></a>
**HU-CAT-01.** Como Almacenero, Administrador, SuperAdmin; GET todos autenticados, quiero consultar, crear o editar categoría para encontrar el artículo por categoría (beneficio inferido).

**Precondición y disparador.** Categorías, Nueva categoría o lápiz. **Secuencia.** Nombre trim obligatorio, descarta duplicado en lista; cancelar sólo cierra modal. POST/PUT busca coincidencia iLike y actualiza nombre; modelo declara unique. **Alternativa.** Rechazo conserva ficha; recargar tras respuesta perdida antes de repetir alta. **Poscondición.** Guarda catálogo utilizado por Productos y refresca.

[FL-CAT-01](flujos.md#fl-cat-01) · [RN-CAT-01](reglas.md#rn-cat-01) · [CategoriasPage.jsx:27–59](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L27-L59) · [CategoriasPage.jsx:125–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L125-L146) · [categoria.controller.js:6–70](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L6-L70)

<a id="cu-cat-02"></a>
## CU-CAT-02 · Eliminar categoría sin productos

<a id="hu-cat-02"></a>
**HU-CAT-02.** Como Administrador, SuperAdmin, quiero eliminar categoría sin productos para encontrar el artículo por categoría (beneficio inferido).

**Precondición y disparador.** Papelera y confirmación. **Secuencia.** Pide confirmar; cancelar cierra diálogo. Bloquea si cualquier producto referencia la categoría, incluso inactivo. **Alternativa.** 400 si asociada, 404 si ya no existe. Recargar catálogo antes de repetir. **Poscondición.** Destruye fila solo cuando queda libre.

[FL-CAT-02](flujos.md#fl-cat-02) · [RN-CAT-02](reglas.md#rn-cat-02) · [CategoriasPage.jsx:147–162](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L147-L162) · [CategoriasPage.jsx:218–232](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L218-L232) · [categoria.controller.js:73–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L73-L96)

<a id="cu-prv-01"></a>
## CU-PRV-01 · Consultar, crear o editar proveedor

<a id="hu-prv-01"></a>
**HU-PRV-01.** Como Almacenero, Administrador, SuperAdmin; Gerente consulta API, quiero consultar, crear o editar proveedor para identificar al abastecedor de la mercadería (beneficio inferido).

**Precondición y disparador.** Proveedores, nuevo o editar, buscar RUC, país/contacto. **Secuencia.** RUC 11 sin prefijo 10, consulta externa y estado/condición cuando informados; teléfono según país y correo opcional. Alta/edición validan forma y unicidad en BD, no reconsultan SUNAT; sin obligación general de prefijo 20. **Alternativa.** Una respuesta tardía puede pertenecer al RUC anterior; comparar RUC y razón tras guardar. **Poscondición.** Persiste ficha; selección de proveedor alimenta compras y solicitudes.

[FL-PRV-01](flujos.md#fl-prv-01) · [RN-PRV-01](reglas.md#rn-prv-01) · [ProveedoresPage.jsx:30–188](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L30-L188) · [proveedor.controller.js:11–132](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L11-L132)

<a id="cu-prv-02"></a>
## CU-PRV-02 · Desactivar y reactivar proveedor

<a id="hu-prv-02"></a>
**HU-PRV-02.** Como Administrador, SuperAdmin, quiero desactivar y reactivar proveedor para identificar al abastecedor de la mercadería (beneficio inferido).

**Precondición y disparador.** Acción de estado por fila, confirmar. **Secuencia.** Confirmación y aviso dinámico de éxito. PATCH modifica activo por id; inventario solicita proveedores activos. **Alternativa.** La confirmación tiene participio erróneo; recarga fallida deja estado anterior en tabla. **Poscondición.** Cambian elegibles en catálogos posteriores; historial previo sigue referenciando id.

[FL-PRV-02](flujos.md#fl-prv-02) · [RN-PRV-02](reglas.md#rn-prv-02) · [ProveedoresPage.jsx:387–406](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L387-L406) · [ProveedoresPage.jsx:508–524](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L508-L524) · [proveedor.controller.js:139–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L139-L167)

<a id="cu-pro-01"></a>
## CU-PRO-01 · Buscar productos, alertas y lotes

<a id="hu-pro-01"></a>
**HU-PRO-01.** Como Almacenero, Administrador, SuperAdmin; otros según API, quiero buscar productos, alertas y lotes para ofrecer artículos con datos fiables (beneficio inferido).

**Precondición y disparador.** Productos, filtros, tarjetas de stock y detalle lotes. **Secuencia.** Agotado y bajo usan stock físico; mínimo por ficha o 5; caducidad y detalle por lote. GET lista enriquece con stock vigente y fecha próxima; GET entradas por producto; código de escáner no recibe ese enriquecimiento. **Alternativa.** Fallo de alertas puede quedar como lista vacía; recargar lotes y contrastar vendible. **Poscondición.** Lectura de Producto/Entrada; el POS puede usar físico como respaldo.

[FL-PRO-01](flujos.md#fl-pro-01) · [RN-PRO-01](reglas.md#rn-pro-01) · [ProductosPage.jsx:405–429](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L405-L429) · [ProductosPage.jsx:785–909](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L785-L909) · [producto.controller.js:20–117](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L20-L117) · [producto.controller.js:383–428](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L383-L428)

<a id="cu-pro-02"></a>
## CU-PRO-02 · Crear, editar o cambiar estado de producto

<a id="hu-pro-02"></a>
**HU-PRO-02.** Como Almacenero, Administrador, SuperAdmin, quiero crear, editar o cambiar estado de producto para ofrecer artículos con datos fiables (beneficio inferido).

**Precondición y disparador.** Nuevo producto, editar o confirmar acción de fila. **Secuencia.** Nombre, precio, categoría obligatoria en formulario; mínimo inicial 10; precio usa punto. Normaliza nombre/marca; duplicados y precio; modelo admite categoría nula. Al editar se comprueba el código incluso si es null. **Alternativa.** Otra ficha sin código puede impedir editar; refrescar antes de reintentar; aviso de estado con error gramatical. **Poscondición.** Crea con stock 0; modifica ficha o marca activo sin mover lotes.

[FL-PRO-02](flujos.md#fl-pro-02) · [RN-PRO-02](reglas.md#rn-pro-02) · [ProductosPage.jsx:25–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L25-L46) · [ProductosPage.jsx:129–165](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L129-L165) · [ProductosPage.jsx:823–837](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L823-L837) · [producto.controller.js:189–250](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L189-L250) · [producto.controller.js:261–362](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L261-L362)

<a id="cu-pro-03"></a>
## CU-PRO-03 · Completar ficha por código de barras

<a id="hu-pro-03"></a>
**HU-PRO-03.** Como Almacenero, Administrador, SuperAdmin, quiero completar ficha por código de barras para ofrecer artículos con datos fiables (beneficio inferido).

**Precondición y disparador.** Escribir/escanear y pulsar búsqueda. **Secuencia.** Presenta coincidencia interna o prellena campos de fuentes externas; imagen solo previsualización. 6–14 dígitos; busca local antes de tres fuentes en orden; ausencia y excepción retornan igual. **Alternativa.** La ausencia comunicada no distingue indisponibilidad; se puede completar manualmente; verificar última selección. **Poscondición.** La consulta no guarda producto ni imagen; la persistencia requiere Guardar.

[FL-PRO-03](flujos.md#fl-pro-03) · [RN-PRO-03](reglas.md#rn-pro-03) · [ProductosPage.jsx:102–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L102-L124) · [ProductosPage.jsx:189–219](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L189-L219) · [producto.controller.js:123–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L123-L167) · [barcodeService.js:22–51](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/barcodeService.js#L22-L51)

<a id="cu-inv-01"></a>
## CU-INV-01 · Registrar entrada de mercadería

<a id="hu-inv-01"></a>
**HU-INV-01.** Como Almacenero, Administrador, SuperAdmin, quiero registrar entrada de mercadería para explicar el saldo de cada lote (beneficio inferido).

**Precondición y disparador.** Inventario → Entradas, producto elegible. **Secuencia.** Producto, unidades, proveedor opcional, lote y vencimiento según producto; alerta a menos de siete días. Entero positivo, fecha entre hoy y +15 años si perece; Almacenero sólo primera carga histórica sin solicitud; Admin puede reponer. **Alternativa.** Falla GET posterior puede mostrar error tras commit. Identificar lote antes de repetir; el filtro del historial puede ofrecer producto no elegible. **Poscondición.** Transacción crea lote, cantidad restante, suma stock y pondera costo cuando se suministra.

[FL-INV-01](flujos.md#fl-inv-01) · [RN-INV-01](reglas.md#rn-inv-01) · [InventarioPage.jsx:213–254](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L213-L254) · [InventarioPage.jsx:470–577](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L470-L577) · [inventario.controller.js:34–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L34-L131) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46)

<a id="cu-inv-02"></a>
## CU-INV-02 · Registrar baja y elegir lote

<a id="hu-inv-02"></a>
**HU-INV-02.** Como Almacenero, Administrador, SuperAdmin, quiero registrar baja y elegir lote para explicar el saldo de cada lote (beneficio inferido).

**Precondición y disparador.** Inventario → Bajas o Productos → Dar de Baja. **Secuencia.** Seis motivos en Inventario; Vencido propone todo; Dañado precisa lote en Inventario; Productos omite su id. Comprueba existencia, cantidad y saldo por tipo de lote; consumo FEFO en transacción. **Alternativa.** Dañado desde Productos es rechazable aunque su modal lo ofrezca. Tras fallo de recarga releer antes de repetir. **Poscondición.** Baja, ConsumoLote, restante y stock físico se actualizan juntos.

[FL-INV-02](flujos.md#fl-inv-02) · [RN-INV-02](reglas.md#rn-inv-02) · [InventarioPage.jsx:259–301](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L259-L301) · [InventarioPage.jsx:753–894](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L753-L894) · [ProductosPage.jsx:611–703](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L611-L703) · [inventario.controller.js:181–271](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L181-L271) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133)

<a id="cu-inv-03"></a>
## CU-INV-03 · Ajustar por conteo físico

<a id="hu-inv-03"></a>
**HU-INV-03.** Como Almacenero, Administrador, SuperAdmin, quiero ajustar por conteo físico para explicar el saldo de cada lote (beneficio inferido).

**Precondición y disparador.** Inventario → Ajustes; seleccionar producto y contar. **Secuencia.** Cantidad física entera no negativa, diferencia prevista y fecha si hay sobrante perecedero. Bloquea producto, compara físico y sistema, rechaza igualdad; Number convierte null/cadena vacía a cero si se reciben. **Alternativa.** Fallo revierte transacción; tras error al refrescar verificar ajuste/saldo; un nuevo conteo ya puede dar diferencia cero. **Poscondición.** Ajuste registra anterior/diferencia/actual y actor; sobrante crea lote, faltante consume FEFO.

[FL-INV-03](flujos.md#fl-inv-03) · [RN-INV-03](reglas.md#rn-inv-03) · [InventarioPage.jsx:373–419](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L373-L419) · [InventarioPage.jsx:1041–1141](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L1041-L1141) · [inventario.controller.js:307–382](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L307-L382)

<a id="cu-inv-04"></a>
## CU-INV-04 · Consultar movimientos y filtrar historiales

<a id="hu-inv-04"></a>
**HU-INV-04.** Como Almacenero, Administrador, SuperAdmin, quiero consultar movimientos y filtrar historiales para explicar el saldo de cada lote (beneficio inferido).

**Precondición y disparador.** Entradas, Bajas, Ajustes; filtros de producto y fecha. **Secuencia.** Filtrar y Limpiar recargan tabla; datos de entradas también gobiernan lista de primeras cargas. GET aplica producto/fechas; con dos extremos BETWEEN incluye medianoche de día siguiente. **Alternativa.** Error inicial puede coexistir con falta de registros; retrasar dos consultas y comprobar fila seleccionada. **Poscondición.** Historial de lote/baja/ajuste con actor; sin escritura.

[FL-INV-04](flujos.md#fl-inv-04) · [RN-INV-04](reglas.md#rn-inv-04) · [InventarioPage.jsx:76–209](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L209) · [inventario.controller.js:135–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L135-L163) · [inventario.controller.js:275–302](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L275-L302) · [inventario.controller.js:387–417](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L387-L417)

<a id="cu-sol-01"></a>
## CU-SOL-01 · Listar y solicitar reposición

<a id="hu-sol-01"></a>
**HU-SOL-01.** Como Almacenero, Administrador, SuperAdmin; Gerente lectura, quiero listar y solicitar reposición para conocer qué mercadería falta recibir (beneficio inferido).

**Precondición y disparador.** Solicitudes o acción de fila en Productos. **Secuencia.** Filtro de estado local, cantidad positiva; proveedor obligatorio sólo en modal de Productos. Crea solicitud Pendiente con usuario; no incrementa existencias. **Alternativa.** Error de primera carga puede convivir con lista vacía; alta repetida puede duplicar pedido. **Poscondición.** Pendiente visible a gerencia/almacén tras releer.

[FL-SOL-01](flujos.md#fl-sol-01) · [RN-SOL-01](reglas.md#rn-sol-01) · [SolicitudesPage.jsx:22–80](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L22-L80) · [SolicitudesPage.jsx:482–558](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L482-L558) · [ProductosPage.jsx:526–556](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L526-L556) · [inventario.controller.js:429–483](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L429-L483)

<a id="cu-sol-02"></a>
## CU-SOL-02 · Aprobar o rechazar solicitud

<a id="hu-sol-02"></a>
**HU-SOL-02.** Como Gerente, Administrador, SuperAdmin, quiero aprobar o rechazar solicitud para conocer qué mercadería falta recibir (beneficio inferido).

**Precondición y disparador.** Solicitud Pendiente; abrir el diálogo correspondiente. **Secuencia.** Al aprobar pide fecha estimada; al rechazar motivo. Proveedor ajustable. API admite fecha o motivo ausentes; no borra el proveedor previo con vacío; lee estado antes de guardar. **Alternativa.** Secuencialmente otra decisión es rechazada; concurrente pendiente de contrastar. **Poscondición.** Registra resolución y actor; aprobar/rechazar no crea lote.

[FL-SOL-02](flujos.md#fl-sol-02) · [RN-SOL-02](reglas.md#rn-sol-02) · [SolicitudesPage.jsx:146–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L146-L318) · [inventario.controller.js:486–555](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L486-L555)

<a id="cu-sol-03"></a>
## CU-SOL-03 · Recibir una solicitud aprobada

<a id="hu-sol-03"></a>
**HU-SOL-03.** Como Almacenero, Administrador, SuperAdmin, quiero recibir una solicitud aprobada para conocer qué mercadería falta recibir (beneficio inferido).

**Precondición y disparador.** Registrar Entrada en fila Aprobada. **Secuencia.** Cantidad mostrada deshabilitada y completa; introducir vencimiento cuando corresponda. API acepta recepción parcial o incluso superior; parcial crea hija pendiente; estado se lee antes de la transacción. **Alternativa.** Segundo envío secuencial rechazado; concurrencia de dos recepciones podría duplicar lotes. **Poscondición.** Crea lote, incrementa stock, completa original e identifica entrada/solicitud restante.

[FL-SOL-03](flujos.md#fl-sol-03) · [RN-SOL-03](reglas.md#rn-sol-03) · [SolicitudesPage.jsx:328–452](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L328-L452) · [inventario.controller.js:559–647](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L559-L647) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46)

<a id="cu-caj-01"></a>
## CU-CAJ-01 · Abrir un turno

<a id="hu-caj-01"></a>
**HU-CAJ-01.** Como Vendedor, Administrador, SuperAdmin, quiero abrir un turno para rendir el dinero de mi turno (beneficio inferido).

**Precondición y disparador.** Mi Caja → Abrir turno, sin turno propio abierto. **Secuencia.** Mínimo S/ 500, formato de importe y estado enviando. Valida mínimo, comprueba abierto propio; modelo Turno declara índice único parcial. **Alternativa.** 400 con 100 o doble apertura; si falla lectura posterior comprobar /activo antes de reintentar. **Poscondición.** Una transacción crea Turno Abierto y un MovimientoCaja Apertura en efectivo; 201 después de releer.

[FL-CAJ-01](flujos.md#fl-caj-01) · [RN-CAJ-01](reglas.md#rn-caj-01) · [CajaPage.jsx:45–100](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L45-L100) · [CajaPage.jsx:264–293](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L264-L293) · [caja.controller.js:29–79](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L29-L79) · [Turno.js:24–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/models/Turno.js#L24-L29)

<a id="cu-caj-02"></a>
## CU-CAJ-02 · Consultar turno y calcular efectivo/Yape

<a id="hu-caj-02"></a>
**HU-CAJ-02.** Como Vendedor, Administrador, SuperAdmin, quiero consultar turno y calcular efectivo/Yape para rendir el dinero de mi turno (beneficio inferido).

**Precondición y disparador.** Mi Caja, consulta del POS o recuperación posterior. **Secuencia.** Mi Caja carga movimientos; POS guarda null también al fallar consulta; mientras es undefined aún permite armar confirmación. GET activo devuelve 200 null o turno del usuario con movimientos; esperado por medio suma apertura/ventas/ingresos y resta anulaciones/egresos. **Alternativa.** Distinguir turno inexistente, fallo de consulta y respuesta tardía antes de orientar a abrir otro. **Poscondición.** Lectura por turno; en pantalla pueden faltar movimientos posteriores hasta refresco.

[FL-CAJ-02](flujos.md#fl-caj-02) · [RN-CAJ-02](reglas.md#rn-caj-02) · [CajaPage.jsx:66–78](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L66-L78) · [VentasPage.jsx:221–240](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L221-L240) · [VentasPage.jsx:410–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L410-L438) · [caja.controller.js:197–212](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L197-L212) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29) · [caja.js:11–28](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/caja.js#L11-L28)

<a id="cu-caj-03"></a>
## CU-CAJ-03 · Registrar un movimiento manual

Operación técnica o vía sin acción montada. Sin HU propia.

**Precondición y disparador.** Sólo API de caja; POS sugiere registrar ingreso para dar vuelto. **Secuencia.** Sin botón localizado en Mi Caja; tabla muestra movimientos recibidos. Ingreso/Egreso, importe >0 y ≤5000, descripción no vacía y turno propio abierto. **Alternativa.** Rechazo antes de crear o fallo posterior a inserción. Antes de repetir consultar movimientos; repetición no deduplicada. **Poscondición.** Inserta movimiento manual y relee con usuario; cambia saldo según método.

[FL-CAJ-03](flujos.md#fl-caj-03) · [RN-CAJ-03](reglas.md#rn-caj-03) · [CajaPage.jsx:162–241](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L162-L241) · [VentasPage.jsx:577–585](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L577-L585) · [caja.controller.js:216–259](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L216-L259)

<a id="cu-caj-04"></a>
## CU-CAJ-04 · Cerrar y arquear el turno propio

<a id="hu-caj-04"></a>
**HU-CAJ-04.** Como Vendedor, Administrador, SuperAdmin, quiero cerrar y arquear el turno propio para rendir el dinero de mi turno (beneficio inferido).

**Precondición y disparador.** Cerrar turno con efectivo contado, Yape y observaciones. **Secuencia.** Solicita efectivo; Yape vacío se envía 0. Resume esperado, contado y diferencia por medio. Calcula desde movimientos precargados; montos finitos ≥0; diferencia = contado − esperado redondeada; guarda turno. **Alternativa.** 404 sin turno; dos pestañas o un cobro concurrente requieren contrastar instantánea guardada y movimientos finales. **Poscondición.** Estado Cerrado y fecha; cierre normal usa lectura y save sin la transacción de cobro; recargar /activo devuelve null.

[FL-CAJ-04](flujos.md#fl-caj-04) · [RN-CAJ-04](reglas.md#rn-caj-04) · [CajaPage.jsx:102–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L102-L136) · [CajaPage.jsx:297–375](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L297-L375) · [caja.controller.js:87–135](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L87-L135) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29)

<a id="cu-caj-05"></a>
## CU-CAJ-05 · Consultar, aprobar o cerrar caja de otro cajero

<a id="hu-caj-05"></a>
**HU-CAJ-05.** Como Gerente, Administrador, SuperAdmin, quiero consultar, aprobar o cerrar caja de otro cajero para rendir el dinero de mi turno (beneficio inferido).

**Precondición y disparador.** Historial Caja, filtrar/expandir fila, aprobar cerrado o cerrar forzado. **Secuencia.** Filtros por apertura/estado, alerta >16 h; cierre requiere motivo y efectivo, Yape vacío envía 0. Historial global y detalle; aprobación sólo cerrado y no aprobado; cierre forzado exige motivo, lee y bloquea turno en transacción. **Alternativa.** Detalle/aprobación pueden fallar en silencio. Tras cierre forzado la fila puede seguir en filtro Abierto; refrescar antes de repetir. **Poscondición.** Graba aprobador o cerrador/motivo y arqueo; historial muestra movimientos y usuario.

[FL-CAJ-05](flujos.md#fl-caj-05) · [RN-CAJ-05](reglas.md#rn-caj-05) · [HistorialCajaPage.jsx:39–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L39-L73) · [HistorialCajaPage.jsx:161–201](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L161-L201) · [HistorialCajaPage.jsx:318–391](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L318-L391) · [caja.controller.js:146–192](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L146-L192) · [caja.controller.js:264–332](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L264-L332)

<a id="cu-ven-01"></a>
## CU-VEN-01 · Elegir artículos y reconstruir carrito

<a id="hu-ven-01"></a>
**HU-VEN-01.** Como Vendedor, Administrador, SuperAdmin; Gerente consulta, quiero elegir artículos y reconstruir carrito para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Punto de Venta, búsqueda, código escaneado, categoría, páginas, añadir o quitar. **Secuencia.** 25 por página; usa stock_vigente o físico de respaldo; más/menos y cesta en localStorage por usuario; restauración reconcilia una vez. GET activos calcula vigentes; GET por código lee producto sin el mismo enriquecimiento; ninguna reserva. **Alternativa.** Búsqueda fallida o código inactivo avisa; recuperar borrador puede cambiar cantidades. Antes de cobrar tras corte consultar historial. **Poscondición.** Carrito cambia sólo en navegador, no hay venta ni movimiento al añadir. Precio y vigencia reales se consultan al cobrar.

[FL-VEN-01](flujos.md#fl-ven-01) · [RN-VEN-01](reglas.md#rn-ven-01) · [VentasPage.jsx:223–230](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L230) · [VentasPage.jsx:266–328](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L266-L328) · [VentasPage.jsx:334–405](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L334-L405) · [producto.controller.js:44–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L44-L116)

<a id="cu-ven-02"></a>
## CU-VEN-02 · Cobrar en efectivo

<a id="hu-ven-02"></a>
**HU-VEN-02.** Como Vendedor, Administrador, SuperAdmin, quiero cobrar en efectivo para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Confirmar cesta y dinero recibido con turno propio. **Secuencia.** Normaliza entrada, compara total, comprueba vuelto con saldo local, ref bloquea doble clic en componente. Valida items/medio, turno, enteros, cliente, producto activo y stock vigente; revalida turno/productos con lock; calcula precio de BD, vuelto y disponible. **Alternativa.** 400 antes/dentro de transacción; 500 en relectura o red perdida puede ocultar venta guardada. Revisar historial antes de reenviar; sin llave de idempotencia en efectivo. **Poscondición.** Una transacción guarda correlativo, posible Cliente, Venta, DetalleVenta, ConsumoLote, lote, stock y MovimientoCaja por total; relee tras commit y devuelve 201.

[FL-VEN-02](flujos.md#fl-ven-02) · [RN-VEN-02](reglas.md#rn-ven-02) · [VentasPage.jsx:20–47](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L20-L47) · [VentasPage.jsx:419–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L419-L438) · [VentasPage.jsx:564–651](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L564-L651) · [venta.controller.js:42–88](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L42-L88) · [venta.controller.js:133–335](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L133-L335) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133)

<a id="cu-ven-03"></a>
## CU-VEN-03 · Cobrar por Yape y registrar verificación

<a id="hu-ven-03"></a>
**HU-VEN-03.** Como Vendedor, Administrador, SuperAdmin, quiero cobrar por Yape y registrar verificación para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Elegir Yape, generar el cobro en la app IziPay del POS externo y declarar confirmación con número. **Secuencia.** Confirmación humana, referencia de seis cifras y bandera local; no se consulta abono bancario. Verifica expresión de seis dígitos y unicidad antes de cobro, modelo unique; PATCH posterior sólo si venta Yape no verificada. **Alternativa.** Autorización repetida rechazada; si respuesta se pierde, localizar venta por referencia e historial; no repetir cobro externo. **Poscondición.** Venta/Movimiento por Yape, verificador/hora si bandera verdadera; efectivo no aumenta. PATCH separado sin control cliente localizado.

[FL-VEN-03](flujos.md#fl-ven-03) · [RN-VEN-03](reglas.md#rn-ven-03) · [VentasPage.jsx:169–176](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L169-L176) · [VentasPage.jsx:603–643](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L603-L643) · [venta.controller.js:49–69](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L49-L69) · [venta.controller.js:233–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L233-L282) · [venta.controller.js:417–445](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L417-L445)

<a id="cu-ven-04"></a>
## CU-VEN-04 · Consultar DNI/RUC y asociar comprador

<a id="hu-ven-04"></a>
**HU-VEN-04.** Como Vendedor, Administrador, SuperAdmin en POS; consulta autenticada reutilizada, quiero consultar DNI/RUC y asociar comprador para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Elegir boleta simple, boleta con DNI o factura. **Secuencia.** DNI 8 o RUC 11, lookup externo e indicación éxito/error; un 404 puede cachearse; DNI compara nombre con ficha. Boleta exige forma y nombre enviado sin nueva verificación externa; factura reconsulta y usa estado/condición si informados; busca/crea cliente por DNI dentro del cobro. **Alternativa.** Ausencia, red/servicio fallidos y datos incompletos; comprobar respuesta tardía de A tras editar B y volver a consultar. **Poscondición.** Consulta sola no crea cliente; al cobrar queda asociación o datos facturados. Consulta tributaria de datos separada de emitir documento.

[FL-VEN-04](flujos.md#fl-ven-04) · [RN-VEN-04](reglas.md#rn-ven-04) · [VentasPage.jsx:468–562](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L468-L562) · [venta.controller.js:91–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L91-L131) · [venta.controller.js:250–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L250-L282) · [consulta.controller.js:11–38](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/consulta.controller.js#L11-L38) · [consulta.service.js:22–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/consulta.service.js#L22-L116) · [cliente.controller.js:10–27](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L10-L27)

<a id="cu-ven-05"></a>
## CU-VEN-05 · Ver comprobante y descargar o reimprimir PDF

<a id="hu-ven-05"></a>
**HU-VEN-05.** Como Vendedor de la venta, Administrador, SuperAdmin; Gerente desde historial, quiero ver comprobante y descargar o reimprimir PDF para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Tras 201 se abre modal e intenta descarga, historial permite descargar detalle elegible. **Secuencia.** Construye número, total e IGV, documento en navegador y QR; exige datos de emisor y detalle. Cerrar comprobante limpia carrito. GET venta autorizada en historial; descarga local no envía documento a un emisor fiscal. **Alternativa.** Mensaje de error PDF permite descargar otra vez sin nueva venta. Reabrir desde historial antes de repetir cobro. **Poscondición.** Venta persiste aunque PDF falle; número/serie guardados o respaldo histórico; emisor, tasa y nombre de producto pueden variar al reimprimir.

[FL-VEN-05](flujos.md#fl-ven-05) · [RN-VEN-05](reglas.md#rn-ven-05) · [VentasPage.jsx:49–157](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L49-L157) · [VentasPage.jsx:634–669](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L634-L669) · [HistorialVentasPage.jsx:94–114](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L94-L114) · [comprobante.js:45–140](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L45-L140) · [comprobante.js:197–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L197-L318)

<a id="cu-ven-06"></a>
## CU-VEN-06 · Consultar historial y detalle de ventas

<a id="hu-ven-06"></a>
**HU-VEN-06.** Como Vendedor propias; Administrador, Gerente, SuperAdmin todas, quiero consultar historial y detalle de ventas para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Historial Ventas → fecha, medio, página o Detalle. **Secuencia.** 25 por página, cambios disparan lectura; Filtrar sólo lleva a página 1. GET lista excluye ventas ajenas al Vendedor, GET detalle verifica propiedad; rango de fechas y paginación. **Alternativa.** Rechazo al detalle avisa; contraste total paginado con venta multilínea. Reabrir detalle tras recuperar conexión. **Poscondición.** Sin escritura; presenta medio, referencia, estado, comprador, líneas y anulación.

[FL-VEN-06](flujos.md#fl-ven-06) · [RN-VEN-06](reglas.md#rn-ven-06) · [HistorialVentasPage.jsx:63–115](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L63-L115) · [HistorialVentasPage.jsx:156–346](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L156-L346) · [venta.controller.js:339–413](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L339-L413)

<a id="cu-ven-07"></a>
## CU-VEN-07 · Anular venta y disponer de la mercadería

<a id="hu-ven-07"></a>
**HU-VEN-07.** Como Gerente, Administrador, SuperAdmin, quiero anular venta y disponer de la mercadería para atender y reconciliar la venta (beneficio inferido).

**Precondición y disparador.** Anular desde historial, motivo y decisión por cada detalle. **Secuencia.** Cada línea repone por defecto o exige motivo de pérdida; cancelar no envía. Verifica estado, turno original abierto y línea decidida; bloquea venta y revierte consumos o registra baja por línea. **Alternativa.** Turno cerrado o repetición 400. Turno se comprueba antes de transacción; cotejar carrera de cierre y relectura tras commit. **Poscondición.** Marca venta Anulada, actor/hora/motivo, movimiento inverso y según decisión devuelve al lote original o reclasifica consumos a baja.

[FL-VEN-07](flujos.md#fl-ven-07) · [RN-VEN-07](reglas.md#rn-ven-07) · [HistorialVentasPage.jsx:115–148](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L115-L148) · [HistorialVentasPage.jsx:464–549](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L464-L549) · [venta.controller.js:449–550](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L449-L550) · [inventario.service.js:142–182](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L142-L182)

<a id="cu-das-01"></a>
## CU-DAS-01 · Revisar indicadores y abrir sus detalles

<a id="hu-das-01"></a>
**HU-DAS-01.** Como Gerente, Administrador, SuperAdmin, quiero revisar indicadores y abrir sus detalles para revisar el estado de la tienda (beneficio inferido).

**Precondición y disparador.** Dashboard → rango, Actualizar, tarjetas, tabla o enlace. **Secuencia.** Ventas/rango y fotografías de inventario actual; top 5, seis tarjetas; detalles en caché, máximo 100 ventas en modal. Agregados de ventas completadas, métodos, inventario y solicitudes globales; enlaces de Productos pasan por guard de rol. **Alternativa.** Tras fallo o cambio de rango volver a consultar; Gerente ve enlaces a Productos pero la ruta lo redirige. **Poscondición.** Sólo lectura, excepto posible inicialización de configuración compartida. Listas y gráfico pueden representar instantes distintos.

[FL-DAS-01](flujos.md#fl-das-01) · [RN-DAS-01](reglas.md#rn-das-01) · [DashboardPage.jsx:313–467](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L313-L467) · [DashboardPage.jsx:684–824](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L684-L824) · [reporte.controller.js:38–150](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L38-L150) · [reporte.controller.js:151–216](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L151-L216) · [PrivateRoute.jsx:24–31](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/PrivateRoute.jsx#L24-L31)

<a id="cu-rep-01"></a>
## CU-REP-01 · Conciliar ventas, métodos y existencias del periodo

<a id="hu-rep-01"></a>
**HU-REP-01.** Como Gerente, Administrador, SuperAdmin, quiero conciliar ventas, métodos y existencias del periodo para cuadrar los importes del periodo (beneficio inferido).

**Precondición y disparador.** Reportes → Desde/Hasta, Aplicar filtros, Limpiar, umbral. **Secuencia.** Seis consultas de periodo agrupadas; stock crítico carga aparte; vacío inicial puede parecer sin alertas. Ventas Completadas, días Lima; stock físico ≤ mínimo propio/umbral de respaldo. Yape no exige estar verificado para sumar. **Alternativa.** Limpiar puede releer rango anterior; umbral 0 acaba en 5 en API; ante fallo verificar rango aplicado y datos antes de exportar. **Poscondición.** Consulta global; fechas de ventas y cortes de caja tienen distintos criterios. Recargo se calcula sobre costo.

[FL-REP-01](flujos.md#fl-rep-01) · [RN-REP-01](reglas.md#rn-rep-01) · [ReportesPage.jsx:57–138](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L57-L138) · [ReportesPage.jsx:329–392](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L392) · [ReportesPage.jsx:626–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L626-L745) · [reporte.controller.js:16–205](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L16-L205)

<a id="cu-rep-02"></a>
## CU-REP-02 · Revisar margen y mermas por lote

<a id="hu-rep-02"></a>
**HU-REP-02.** Como Gerente, Administrador, SuperAdmin, quiero revisar margen y mermas por lote para cuadrar los importes del periodo (beneficio inferido).

**Precondición y disparador.** Reportes → Margen por Producto y Mermas por Motivo. **Secuencia.** Tabla de costo/ingreso/margen y cantidad/valorización; pide registrar costo unitario. Margen une detalles y consumos con costo; merma agrupa bajas tras unir consumos y usa costos de respaldo. **Alternativa.** Costo omitido en entrada por UI deja la venta fuera del margen. Una tabla vacía tras fallo no demuestra falta de mermas. **Poscondición.** Consulta; una línea o baja que toca dos lotes se repite en agregados de cabecera.

[FL-REP-02](flujos.md#fl-rep-02) · [RN-REP-02](reglas.md#rn-rep-02) · [ReportesPage.jsx:500–560](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L500-L560) · [ReportesPage.jsx:709–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L709-L745) · [reporte.controller.js:218–315](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L218-L315) · [reporte.presenter.js:30–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/presenters/reporte.presenter.js#L30-L60)

<a id="cu-rep-03"></a>
## CU-REP-03 · Exportar reporte PDF

<a id="hu-rep-03"></a>
**HU-REP-03.** Como Gerente, Administrador, SuperAdmin, quiero exportar reporte PDF para cuadrar los importes del periodo (beneficio inferido).

**Precondición y disparador.** Generar PDF después de consultar o editar fechas. **Secuencia.** Genera secciones con los arrays locales y encabezado con fechas de los controles; omite secciones vacías y stock crítico. No hay petición para validar que el periodo del encabezado sea el de los datos. **Alternativa.** Fallo se informa en consola; se puede exportar con filtros sin aplicar o tras carga fallida. **Poscondición.** Descarga local; sin escritura de ventas ni de caja.

[FL-REP-03](flujos.md#fl-rep-03) · [RN-REP-03](reglas.md#rn-rep-03) · [ReportesPage.jsx:140–307](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L140-L307) · [ReportesPage.jsx:329–377](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L377)

<a id="cu-tec-01"></a>
## CU-TEC-01 · Iniciar API y atender peticiones

Operación técnica o vía sin acción montada. Sin HU propia.

**Precondición y disparador.** Entrada local server/app.js o api/index.js en despliegue. **Secuencia.** Cliente Vite y proxy /api o URL configurada; health devuelve ok del proceso. Al importar, Sequelize sincroniza con alter y ejecuta seed de acceso; middleware espera hasta 4 s y continúa, error capturado. **Alternativa.** Sin destino aislado no arrancar. Despliegue, restauración y estado del esquema desconocidos. **Poscondición.** Puede modificar esquema/usuarios; health no acredita disponibilidad de BD. CORS y proxy según entorno.

[FL-TEC-01](flujos.md#fl-tec-01) · [RN-TEC-01](reglas.md#rn-tec-01) · [app.js:33–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L33-L73) · [app.js:89–105](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L89-L105) · [db.js:1–26](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/config/db.js#L1-L26)

<a id="cu-tec-02"></a>
## CU-TEC-02 · Refrescar datos entre vistas y pestañas

Operación técnica o vía sin acción montada. Sin HU propia.

**Precondición y disparador.** Visibilidad de pestaña, aviso de stock o intervalo. **Secuencia.** BroadcastChannel/contador, sondeo 15 s; estado local activa recarga de pantallas suscritas. Las lecturas son rutas normales con guardas y servidores independientes; no es un job periódico de BD. **Alternativa.** Comparar dos cuentas y dos pestañas con solicitud lenta; releer saldos antes de conciliar. **Poscondición.** No reserva inventario; la recarga puede conservar datos anteriores o fallar.

[FL-TEC-02](flujos.md#fl-tec-02) · [RN-TEC-02](reglas.md#rn-tec-02) · [StockSyncContext.jsx:19–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/StockSyncContext.jsx#L19-L62) · [VentasPage.jsx:223–265](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L265) · [InventarioPage.jsx:76–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L124)
