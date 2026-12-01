# Flujos actuales del minimarket

[Venta de referencia entre cuatro puestos](venta-conciliada.md) · [Matriz](matriz.md). Las secuencias describen lectura de código. Los resultados de ejecución se identifican en sus CP. En cada flujo, confirmar identidad, escoger el registro sintético y anotar su id antes de comprobarlo desde otra cuenta autorizada.

<a id="fl-aut-01"></a>
## FL-AUT-01 · Iniciar sesión

**Puesto y entrada.** Público. Abrir Iniciar sesión con cuenta activa.

1. Correo y contraseña obligatorios, mostrar/ocultar, bloqueo de doble envío.
2. Busca correo normalizado, valida hash, quinto fallo activa bloqueo temporal, versión cambia al iniciar otra sesión.
3. Login registra acceso y reemplaza sesión anterior; token y usuario locales deciden destino por rol.

**Fallo, alternativa y reintento.** 401 o 429; esperar desbloqueo. Una firma o respuesta perdida puede dejar acceso registrado.

**Rutas de este recorrido.** [API-AUTH-01](inventario.md#api-auth-01).

**Evidencia estática.** [LoginPage.jsx:45–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/LoginPage.jsx#L45-L60) · [auth.controller.js:15–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L15-L96).

**Cruces.** —. **Comprobaciones.** [CP-AUT-01](criterios-y-casos.md#cp-aut-01). **Hallazgos.** —.

<a id="fl-aut-02"></a>
## FL-AUT-02 · Terminar o renovar la sesión visible

**Puesto y entrada.** Todos autenticados. Menú Salir, restaurar navegador o latido de la pestaña.

1. Contexto local y consulta /me, aviso de turno abierto según rol; salir limpia almacenamiento.
2. Middleware consulta activo, rol y versión; logout marca sesión inactiva y registra Logout si corresponde.
3. Se regresa a login; el turno sigue abierto. El latido no asigna al menú el nuevo rol.

**Fallo, alternativa y reintento.** Si consulta de turno falla permite salir; incluso si POST falla borra estado local. Volver atrás y contrastar acceso de sesión de ensayo.

**Rutas de este recorrido.** [API-AUTH-02](inventario.md#api-auth-02) · [API-AUTH-03](inventario.md#api-auth-03).

**Evidencia estática.** [MainLayout.jsx:82–111](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/MainLayout.jsx#L82-L111) · [AuthContext.jsx:13–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/AuthContext.jsx#L13-L73) · [auth.middleware.js:13–81](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/middlewares/auth.middleware.js#L13-L81) · [auth.controller.js:102–149](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L102-L149).

**Cruces.** —. **Comprobaciones.** [CP-AUT-02](criterios-y-casos.md#cp-aut-02) · [CP-AUT-22](criterios-y-casos.md#cp-aut-22). **Hallazgos.** [H-AUT-01](hallazgos.md#h-aut-01) · [H-USU-01](hallazgos.md#h-usu-01).

<a id="fl-aut-03"></a>
## FL-AUT-03 · Solicitar o reenviar código

**Puesto y entrada.** Público. ¿Olvidaste tu contraseña? con correo.

1. Enviar código pasa al formulario de confirmación tras respuesta normal; Reenviar vuelve al primer paso.
2. Respuesta genérica para cuenta desconocida/inactiva; para activa solicita envío SMTP, guarda código y vencimiento y registra log.
3. Código nuevo sustituye al anterior; aceptación SMTP no acredita recepción en el buzón.

**Fallo, alternativa y reintento.** El correo puede salir antes de fallo de escritura. Reenviar exige pulsar Enviar otra vez.

**Rutas de este recorrido.** [API-AUTH-04](inventario.md#api-auth-04) · [API-AUTH-06](inventario.md#api-auth-06).

**Evidencia estática.** [ResetPasswordPage.jsx:28–43](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L28-L43) · [auth.controller.js:165–217](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L165-L217) · [mail.service.js:3–23](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/mail.service.js#L3-L23).

**Cruces.** —. **Comprobaciones.** [CP-AUT-03](criterios-y-casos.md#cp-aut-03) · [CP-AUT-21](criterios-y-casos.md#cp-aut-21). **Hallazgos.** [H-AUT-02](hallazgos.md#h-aut-02).

<a id="fl-aut-04"></a>
## FL-AUT-04 · Restablecer contraseña

**Puesto y entrada.** Público. Código solicitado para cuenta activa.

1. 4 cifras, dos campos iguales, reglas de complejidad, visibilidad de contraseña.
2. Valida código, bloqueo, vigencia, uso y clave diferente; guarda hash, invalida versión y registra evento.
3. Éxito presenta acceso al login; código anterior deja de servir.

**Fallo, alternativa y reintento.** Error conserva paso de edición. Fallo del log tras guardar puede coexistir con clave ya modificada.

**Rutas de este recorrido.** [API-AUTH-05](inventario.md#api-auth-05) · [API-AUTH-07](inventario.md#api-auth-07).

**Evidencia estática.** [ResetPasswordPage.jsx:43–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L43-L96) · [auth.controller.js:219–294](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L219-L294).

**Cruces.** —. **Comprobaciones.** [CP-AUT-04](criterios-y-casos.md#cp-aut-04). **Hallazgos.** [H-AUT-02](hallazgos.md#h-aut-02).

<a id="fl-usu-01"></a>
## FL-USU-01 · Consultar usuarios y filtrar

**Puesto y entrada.** Administrador, SuperAdmin. Usuarios, filtro rol/estado.

1. Lista y filtros locales; lectura para Admin.
2. Lista o detalle por id; presenta identidad, rol, activo y sesión.
3. Consulta global, sin escritura.

**Fallo, alternativa y reintento.** Lista filtrada vacía se describe como ningún usuario. Recargar tras fallo.

**Rutas de este recorrido.** [API-USUARIOS-01](inventario.md#api-usuarios-01) · [API-USUARIOS-02](inventario.md#api-usuarios-02).

**Evidencia estática.** [UsuariosPage.jsx:168–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L168-L215) · [usuario.controller.js:11–33](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L11-L33).

**Cruces.** —. **Comprobaciones.** [CP-USU-01](criterios-y-casos.md#cp-usu-01). **Hallazgos.** —.

<a id="fl-usu-02"></a>
## FL-USU-02 · Dar de alta o editar usuario

**Puesto y entrada.** SuperAdmin. Nuevo usuario o editar fila.

1. Nombre/correo requeridos, clave requerida en alta, selector de cuatro roles asignables.
2. Alta exige nombre trim, correo válido único y contraseña compleja; edición aplica validaciones distintas.
3. Crea activo con hash o modifica ficha; rol efectivo se relee en API en cada petición.

**Fallo, alternativa y reintento.** Duplicado 400; conservar formulario y cotejar por correo antes de repetir. Toast de cambio de rol promete efecto diferido.

**Rutas de este recorrido.** [API-USUARIOS-03](inventario.md#api-usuarios-03) · [API-USUARIOS-04](inventario.md#api-usuarios-04).

**Evidencia estática.** [UsuariosPage.jsx:19–159](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L19-L159) · [UsuariosPage.jsx:208–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L208-L215) · [usuario.controller.js:36–125](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L36-L125).

**Cruces.** [FL-AUT-01](flujos.md#fl-aut-01), [FL-AUT-02](flujos.md#fl-aut-02), [FL-LOG-01](flujos.md#fl-log-01). **Comprobaciones.** [CP-USU-02](criterios-y-casos.md#cp-usu-02). **Hallazgos.** [H-USU-01](hallazgos.md#h-usu-01).

<a id="fl-usu-03"></a>
## FL-USU-03 · Desactivar, reactivar o forzar cierre

**Puesto y entrada.** SuperAdmin. Acciones de fila ajena y confirmación.

1. Protege controles de cuenta propia; texto de éxito concatena el infinitivo.
2. Desactivación propia prohibida; reactivación limpia bloqueo; cierre forzado cambia versión y escribe log.
3. Activo controla autorización; el cierre forzado invalida sesión anterior.

**Fallo, alternativa y reintento.** Repetir cierre puede generar otro log. Tras fallo del refresco consultar cuenta y logs antes de repetir.

**Rutas de este recorrido.** [API-USUARIOS-06](inventario.md#api-usuarios-06) · [API-USUARIOS-07](inventario.md#api-usuarios-07) · [API-USUARIOS-08](inventario.md#api-usuarios-08).

**Evidencia estática.** [UsuariosPage.jsx:220–245](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L220-L245) · [UsuariosPage.jsx:352–423](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L352-L423) · [usuario.controller.js:168–247](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L168-L247).

**Cruces.** —. **Comprobaciones.** [CP-USU-03](criterios-y-casos.md#cp-usu-03) · [CP-EVI-05](criterios-y-casos.md#cp-evi-05). **Hallazgos.** [H-QA-03](hallazgos.md#h-qa-03) · [H-AUT-01](hallazgos.md#h-aut-01).

<a id="fl-usu-04"></a>
## FL-USU-04 · Cambiar contraseña propia por API

**Puesto y entrada.** Cualquier rol autenticado. PATCH de cuenta autenticada, sin control localizado.

1. No aplica a un formulario montado.
2. Compara contraseña actual; la política del reset no se reutiliza aquí.
3. Guarda hash y registra evento separado.

**Fallo, alternativa y reintento.** Fallo al registrar auditoría no prueba que siga vigente la clave anterior.

**Rutas de este recorrido.** [API-USUARIOS-05](inventario.md#api-usuarios-05).

**Evidencia estática.** [usuario.controller.js:128–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L128-L163).

**Cruces.** —. **Comprobaciones.** [CP-USU-04](criterios-y-casos.md#cp-usu-04). **Hallazgos.** —.

<a id="fl-log-01"></a>
## FL-LOG-01 · Consultar registros de acceso

**Puesto y entrada.** Administrador, SuperAdmin. Logs de Acceso, Filtrar o Actualizar.

1. Fecha/tipo y página disparan consulta; nombre por botón/Enter. Página de 25.
2. Filtros por usuario, nombre y tipo, límite 1–100; dos fechas usan BETWEEN con extremo superior de día siguiente.
3. Lista paginada global de Login, Logout y Otro.

**Fallo, alternativa y reintento.** Conservar número de página puede ocultar resultados; respuesta tardía o vacía exige releer.

**Rutas de este recorrido.** [API-LOGS-ACCESO-01](inventario.md#api-logs-acceso-01).

**Evidencia estática.** [LogsAccesoPage.jsx:29–71](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/logs/LogsAccesoPage.jsx#L29-L71) · [logAcceso.controller.js:8–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/logAcceso.controller.js#L8-L62).

**Cruces.** —. **Comprobaciones.** [CP-LOG-01](criterios-y-casos.md#cp-log-01). **Hallazgos.** [H-REP-04](hallazgos.md#h-rep-04).

<a id="fl-cli-01"></a>
## FL-CLI-01 · Buscar clientes y contar compras

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Abrir /clientes directamente.

1. Filtra en memoria por nombre/DNI; Gerente no ve correo en tabla.
2. GET agrupa clientes y cuenta ventas asociadas incluidas anuladas; envía correo también al rol de consulta.
3. Sin escritura; número de la cabecera sale del estado local.

**Fallo, alternativa y reintento.** Error inicial, cero y vacío pueden verse juntos; verificar tras recarga exitosa.

**Rutas de este recorrido.** [API-CLIENTES-01](inventario.md#api-clientes-01).

**Evidencia estática.** [ClientesPage.jsx:13–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L13-L46) · [ClientesPage.jsx:79–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L79-L146) · [cliente.controller.js:29–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L29-L46).

**Cruces.** [FL-VEN-04](flujos.md#fl-ven-04). **Comprobaciones.** [CP-CLI-01](criterios-y-casos.md#cp-cli-01) · [CP-CLI-21](criterios-y-casos.md#cp-cli-21). **Hallazgos.** [H-QA-02](hallazgos.md#h-qa-02) · [H-CLI-01](hallazgos.md#h-cli-01).

<a id="fl-cli-02"></a>
## FL-CLI-02 · Editar correo de cliente

**Puesto y entrada.** Administrador, SuperAdmin. Editar fila, Enter/Guardar, Escape/Cancelar.

1. Correo opcional con validación de formato; edición local hasta guardar.
2. PUT valida correo y destinatario existente; vacío se transforma en null.
3. Modifica email de Cliente y sustituye el valor visible al aceptar.

**Fallo, alternativa y reintento.** Rechazo deja edición; volver a leer tras respuesta perdida.

**Rutas de este recorrido.** [API-CLIENTES-03](inventario.md#api-clientes-03).

**Evidencia estática.** [ClientesPage.jsx:41–74](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L41-L74) · [ClientesPage.jsx:160–213](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L160-L213) · [cliente.controller.js:50–75](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L50-L75).

**Cruces.** —. **Comprobaciones.** [CP-CLI-02](criterios-y-casos.md#cp-cli-02). **Hallazgos.** [H-CLI-01](hallazgos.md#h-cli-01).

<a id="fl-cfg-01"></a>
## FL-CFG-01 · Leer o cambiar datos del negocio

**Puesto y entrada.** Lectura autenticada; edición Administrador/SuperAdmin. Datos del Negocio, Consultar SUNAT, editar manualmente y Guardar.

1. RUC de empresa, nombre, dirección, teléfono, IGV y series; segundo envío por cambio de RUC.
2. GET findOrCreate id 1; PUT valida formato, normaliza series y guarda; la consulta externa es independiente.
3. Emisor y tasa actuales alimentan impresión; GET inicial puede crear configuración.

**Fallo, alternativa y reintento.** Tras error el hook conserva valores por defecto. Cancelar cambio de RUC puede conservar nombre/dirección recién consultados.

**Rutas de este recorrido.** [API-CONFIGURACION-01](inventario.md#api-configuracion-01) · [API-CONFIGURACION-02](inventario.md#api-configuracion-02).

**Evidencia estática.** [ConfiguracionPage.jsx:34–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/configuracion/ConfiguracionPage.jsx#L34-L136) · [configuracion.controller.js:19–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/configuracion.controller.js#L19-L73) · [useConfiguracion.js:24–53](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/hooks/useConfiguracion.js#L24-L53).

**Cruces.** [FL-VEN-05](flujos.md#fl-ven-05), [FL-VEN-04](flujos.md#fl-ven-04). **Comprobaciones.** [CP-CFG-01](criterios-y-casos.md#cp-cfg-01) · [CP-CFG-21](criterios-y-casos.md#cp-cfg-21). **Hallazgos.** [H-VEN-03](hallazgos.md#h-ven-03) · [H-VEN-04](hallazgos.md#h-ven-04) · [H-CFG-01](hallazgos.md#h-cfg-01).

<a id="fl-cat-01"></a>
## FL-CAT-01 · Consultar, crear o editar categoría

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin; GET todos autenticados. Categorías, Nueva categoría o lápiz.

1. Nombre trim obligatorio, descarta duplicado en lista; cancelar sólo cierra modal.
2. POST/PUT busca coincidencia iLike y actualiza nombre; modelo declara unique.
3. Guarda catálogo utilizado por Productos y refresca.

**Fallo, alternativa y reintento.** Rechazo conserva ficha; recargar tras respuesta perdida antes de repetir alta.

**Rutas de este recorrido.** [API-CATEGORIAS-01](inventario.md#api-categorias-01) · [API-CATEGORIAS-02](inventario.md#api-categorias-02) · [API-CATEGORIAS-03](inventario.md#api-categorias-03).

**Evidencia estática.** [CategoriasPage.jsx:27–59](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L27-L59) · [CategoriasPage.jsx:125–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L125-L146) · [categoria.controller.js:6–70](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L6-L70).

**Cruces.** —. **Comprobaciones.** [CP-CAT-01](criterios-y-casos.md#cp-cat-01). **Hallazgos.** —.

<a id="fl-cat-02"></a>
## FL-CAT-02 · Eliminar categoría sin productos

**Puesto y entrada.** Administrador, SuperAdmin. Papelera y confirmación.

1. Pide confirmar; cancelar cierra diálogo.
2. Bloquea si cualquier producto referencia la categoría, incluso inactivo.
3. Destruye fila solo cuando queda libre.

**Fallo, alternativa y reintento.** 400 si asociada, 404 si ya no existe. Recargar catálogo antes de repetir.

**Rutas de este recorrido.** [API-CATEGORIAS-04](inventario.md#api-categorias-04).

**Evidencia estática.** [CategoriasPage.jsx:147–162](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L147-L162) · [CategoriasPage.jsx:218–232](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L218-L232) · [categoria.controller.js:73–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L73-L96).

**Cruces.** —. **Comprobaciones.** [CP-CAT-02](criterios-y-casos.md#cp-cat-02). **Hallazgos.** —.

<a id="fl-prv-01"></a>
## FL-PRV-01 · Consultar, crear o editar proveedor

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin; Gerente consulta API. Proveedores, nuevo o editar, buscar RUC, país/contacto.

1. RUC 11 sin prefijo 10, consulta externa y estado/condición cuando informados; teléfono según país y correo opcional.
2. Alta/edición validan forma y unicidad en BD, no reconsultan SUNAT; sin obligación general de prefijo 20.
3. Persiste ficha; selección de proveedor alimenta compras y solicitudes.

**Fallo, alternativa y reintento.** Una respuesta tardía puede pertenecer al RUC anterior; comparar RUC y razón tras guardar.

**Rutas de este recorrido.** [API-PROVEEDORES-01](inventario.md#api-proveedores-01) · [API-PROVEEDORES-02](inventario.md#api-proveedores-02) · [API-PROVEEDORES-03](inventario.md#api-proveedores-03) · [API-PROVEEDORES-04](inventario.md#api-proveedores-04).

**Evidencia estática.** [ProveedoresPage.jsx:30–188](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L30-L188) · [proveedor.controller.js:11–132](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L11-L132).

**Cruces.** —. **Comprobaciones.** [CP-PRV-01](criterios-y-casos.md#cp-prv-01). **Hallazgos.** —.

<a id="fl-prv-02"></a>
## FL-PRV-02 · Desactivar y reactivar proveedor

**Puesto y entrada.** Administrador, SuperAdmin. Acción de estado por fila, confirmar.

1. Confirmación y aviso dinámico de éxito.
2. PATCH modifica activo por id; inventario solicita proveedores activos.
3. Cambian elegibles en catálogos posteriores; historial previo sigue referenciando id.

**Fallo, alternativa y reintento.** La confirmación tiene participio erróneo; recarga fallida deja estado anterior en tabla.

**Rutas de este recorrido.** [API-PROVEEDORES-05](inventario.md#api-proveedores-05) · [API-PROVEEDORES-06](inventario.md#api-proveedores-06).

**Evidencia estática.** [ProveedoresPage.jsx:387–406](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L387-L406) · [ProveedoresPage.jsx:508–524](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L508-L524) · [proveedor.controller.js:139–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L139-L167).

**Cruces.** —. **Comprobaciones.** [CP-PRV-02](criterios-y-casos.md#cp-prv-02) · [CP-EVI-05](criterios-y-casos.md#cp-evi-05). **Hallazgos.** [H-QA-03](hallazgos.md#h-qa-03).

<a id="fl-pro-01"></a>
## FL-PRO-01 · Buscar productos, alertas y lotes

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin; otros según API. Productos, filtros, tarjetas de stock y detalle lotes.

1. Agotado y bajo usan stock físico; mínimo por ficha o 5; caducidad y detalle por lote.
2. GET lista enriquece con stock vigente y fecha próxima; GET entradas por producto; código de escáner no recibe ese enriquecimiento.
3. Lectura de Producto/Entrada; el POS puede usar físico como respaldo.

**Fallo, alternativa y reintento.** Fallo de alertas puede quedar como lista vacía; recargar lotes y contrastar vendible.

**Rutas de este recorrido.** [API-PRODUCTOS-01](inventario.md#api-productos-01) · [API-PRODUCTOS-03](inventario.md#api-productos-03) · [API-PRODUCTOS-06](inventario.md#api-productos-06).

**Evidencia estática.** [ProductosPage.jsx:405–429](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L405-L429) · [ProductosPage.jsx:785–909](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L785-L909) · [producto.controller.js:20–117](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L20-L117) · [producto.controller.js:383–428](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L383-L428).

**Cruces.** —. **Comprobaciones.** [CP-PRO-01](criterios-y-casos.md#cp-pro-01). **Hallazgos.** [H-VEN-06](hallazgos.md#h-ven-06) · [H-INV-01](hallazgos.md#h-inv-01) · [H-DAS-01](hallazgos.md#h-das-01).

<a id="fl-pro-02"></a>
## FL-PRO-02 · Crear, editar o cambiar estado de producto

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Nuevo producto, editar o confirmar acción de fila.

1. Nombre, precio, categoría obligatoria en formulario; mínimo inicial 10; precio usa punto.
2. Normaliza nombre/marca; duplicados y precio; modelo admite categoría nula. Al editar se comprueba el código incluso si es null.
3. Crea con stock 0; modifica ficha o marca activo sin mover lotes.

**Fallo, alternativa y reintento.** Otra ficha sin código puede impedir editar; refrescar antes de reintentar; aviso de estado con error gramatical.

**Rutas de este recorrido.** [API-PRODUCTOS-07](inventario.md#api-productos-07) · [API-PRODUCTOS-08](inventario.md#api-productos-08) · [API-PRODUCTOS-09](inventario.md#api-productos-09) · [API-PRODUCTOS-10](inventario.md#api-productos-10).

**Evidencia estática.** [ProductosPage.jsx:25–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L25-L46) · [ProductosPage.jsx:129–165](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L129-L165) · [ProductosPage.jsx:823–837](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L823-L837) · [producto.controller.js:189–250](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L189-L250) · [producto.controller.js:261–362](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L261-L362).

**Cruces.** [FL-PRV-02](flujos.md#fl-prv-02), [FL-USU-03](flujos.md#fl-usu-03). **Comprobaciones.** [CP-PRO-02](criterios-y-casos.md#cp-pro-02) · [CP-EVI-05](criterios-y-casos.md#cp-evi-05). **Hallazgos.** [H-QA-03](hallazgos.md#h-qa-03) · [H-PRO-01](hallazgos.md#h-pro-01).

<a id="fl-pro-03"></a>
## FL-PRO-03 · Completar ficha por código de barras

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Escribir/escanear y pulsar búsqueda.

1. Presenta coincidencia interna o prellena campos de fuentes externas; imagen solo previsualización.
2. 6–14 dígitos; busca local antes de tres fuentes en orden; ausencia y excepción retornan igual.
3. La consulta no guarda producto ni imagen; la persistencia requiere Guardar.

**Fallo, alternativa y reintento.** La ausencia comunicada no distingue indisponibilidad; se puede completar manualmente; verificar última selección.

**Rutas de este recorrido.** [API-PRODUCTOS-05](inventario.md#api-productos-05).

**Evidencia estática.** [ProductosPage.jsx:102–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L102-L124) · [ProductosPage.jsx:189–219](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L189-L219) · [producto.controller.js:123–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L123-L167) · [barcodeService.js:22–51](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/barcodeService.js#L22-L51).

**Cruces.** [FL-PRO-02](flujos.md#fl-pro-02). **Comprobaciones.** [CP-PRO-03](criterios-y-casos.md#cp-pro-03) · [CP-EVI-04](criterios-y-casos.md#cp-evi-04). **Hallazgos.** [H-QA-01](hallazgos.md#h-qa-01).

<a id="fl-inv-01"></a>
## FL-INV-01 · Registrar entrada de mercadería

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Inventario → Entradas, producto elegible.

1. Producto, unidades, proveedor opcional, lote y vencimiento según producto; alerta a menos de siete días.
2. Entero positivo, fecha entre hoy y +15 años si perece; Almacenero sólo primera carga histórica sin solicitud; Admin puede reponer.
3. Transacción crea lote, cantidad restante, suma stock y pondera costo cuando se suministra.

**Fallo, alternativa y reintento.** Falla GET posterior puede mostrar error tras commit. Identificar lote antes de repetir; el filtro del historial puede ofrecer producto no elegible.

**Rutas de este recorrido.** [API-INVENTARIO-01](inventario.md#api-inventario-01).

**Evidencia estática.** [InventarioPage.jsx:213–254](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L213-L254) · [InventarioPage.jsx:470–577](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L470-L577) · [inventario.controller.js:34–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L34-L131) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46).

**Cruces.** —. **Comprobaciones.** [CP-INV-01](criterios-y-casos.md#cp-inv-01) · [CP-INV-21](criterios-y-casos.md#cp-inv-21) · [CP-INV-23](criterios-y-casos.md#cp-inv-23). **Hallazgos.** [H-INV-01](hallazgos.md#h-inv-01) · [H-INV-03](hallazgos.md#h-inv-03) · [H-INV-04](hallazgos.md#h-inv-04) · [H-REP-01](hallazgos.md#h-rep-01) · [H-REP-02](hallazgos.md#h-rep-02).

<a id="fl-inv-02"></a>
## FL-INV-02 · Registrar baja y elegir lote

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Inventario → Bajas o Productos → Dar de Baja.

1. Seis motivos en Inventario; Vencido propone todo; Dañado precisa lote en Inventario; Productos omite su id.
2. Comprueba existencia, cantidad y saldo por tipo de lote; consumo FEFO en transacción.
3. Baja, ConsumoLote, restante y stock físico se actualizan juntos.

**Fallo, alternativa y reintento.** Dañado desde Productos es rechazable aunque su modal lo ofrezca. Tras fallo de recarga releer antes de repetir.

**Rutas de este recorrido.** [API-INVENTARIO-03](inventario.md#api-inventario-03).

**Evidencia estática.** [InventarioPage.jsx:259–301](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L259-L301) · [InventarioPage.jsx:753–894](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L753-L894) · [ProductosPage.jsx:611–703](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L611-L703) · [inventario.controller.js:181–271](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L181-L271) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133).

**Cruces.** —. **Comprobaciones.** [CP-INV-02](criterios-y-casos.md#cp-inv-02) · [CP-INV-22](criterios-y-casos.md#cp-inv-22). **Hallazgos.** [H-INV-01](hallazgos.md#h-inv-01) · [H-INV-02](hallazgos.md#h-inv-02) · [H-INV-03](hallazgos.md#h-inv-03).

<a id="fl-inv-03"></a>
## FL-INV-03 · Ajustar por conteo físico

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Inventario → Ajustes; seleccionar producto y contar.

1. Cantidad física entera no negativa, diferencia prevista y fecha si hay sobrante perecedero.
2. Bloquea producto, compara físico y sistema, rechaza igualdad; Number convierte null/cadena vacía a cero si se reciben.
3. Ajuste registra anterior/diferencia/actual y actor; sobrante crea lote, faltante consume FEFO.

**Fallo, alternativa y reintento.** Fallo revierte transacción; tras error al refrescar verificar ajuste/saldo; un nuevo conteo ya puede dar diferencia cero.

**Rutas de este recorrido.** [API-INVENTARIO-05](inventario.md#api-inventario-05).

**Evidencia estática.** [InventarioPage.jsx:373–419](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L373-L419) · [InventarioPage.jsx:1041–1141](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L1041-L1141) · [inventario.controller.js:307–382](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L307-L382).

**Cruces.** —. **Comprobaciones.** [CP-INV-03](criterios-y-casos.md#cp-inv-03). **Hallazgos.** [H-INV-03](hallazgos.md#h-inv-03).

<a id="fl-inv-04"></a>
## FL-INV-04 · Consultar movimientos y filtrar historiales

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Entradas, Bajas, Ajustes; filtros de producto y fecha.

1. Filtrar y Limpiar recargan tabla; datos de entradas también gobiernan lista de primeras cargas.
2. GET aplica producto/fechas; con dos extremos BETWEEN incluye medianoche de día siguiente.
3. Historial de lote/baja/ajuste con actor; sin escritura.

**Fallo, alternativa y reintento.** Error inicial puede coexistir con falta de registros; retrasar dos consultas y comprobar fila seleccionada.

**Rutas de este recorrido.** [API-INVENTARIO-02](inventario.md#api-inventario-02) · [API-INVENTARIO-04](inventario.md#api-inventario-04) · [API-INVENTARIO-06](inventario.md#api-inventario-06).

**Evidencia estática.** [InventarioPage.jsx:76–209](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L209) · [inventario.controller.js:135–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L135-L163) · [inventario.controller.js:275–302](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L275-L302) · [inventario.controller.js:387–417](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L387-L417).

**Cruces.** [FL-PRO-01](flujos.md#fl-pro-01). **Comprobaciones.** [CP-INV-04](criterios-y-casos.md#cp-inv-04). **Hallazgos.** [H-REP-04](hallazgos.md#h-rep-04).

<a id="fl-sol-01"></a>
## FL-SOL-01 · Listar y solicitar reposición

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin; Gerente lectura. Solicitudes o acción de fila en Productos.

1. Filtro de estado local, cantidad positiva; proveedor obligatorio sólo en modal de Productos.
2. Crea solicitud Pendiente con usuario; no incrementa existencias.
3. Pendiente visible a gerencia/almacén tras releer.

**Fallo, alternativa y reintento.** Error de primera carga puede convivir con lista vacía; alta repetida puede duplicar pedido.

**Rutas de este recorrido.** [API-INVENTARIO-07](inventario.md#api-inventario-07) · [API-INVENTARIO-08](inventario.md#api-inventario-08).

**Evidencia estática.** [SolicitudesPage.jsx:22–80](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L22-L80) · [SolicitudesPage.jsx:482–558](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L482-L558) · [ProductosPage.jsx:526–556](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L526-L556) · [inventario.controller.js:429–483](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L429-L483).

**Cruces.** —. **Comprobaciones.** [CP-SOL-01](criterios-y-casos.md#cp-sol-01). **Hallazgos.** —.

<a id="fl-sol-02"></a>
## FL-SOL-02 · Aprobar o rechazar solicitud

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Solicitud Pendiente; abrir el diálogo correspondiente.

1. Al aprobar pide fecha estimada; al rechazar motivo. Proveedor ajustable.
2. API admite fecha o motivo ausentes; no borra el proveedor previo con vacío; lee estado antes de guardar.
3. Registra resolución y actor; aprobar/rechazar no crea lote.

**Fallo, alternativa y reintento.** Secuencialmente otra decisión es rechazada; concurrente pendiente de contrastar.

**Rutas de este recorrido.** [API-INVENTARIO-09](inventario.md#api-inventario-09) · [API-INVENTARIO-10](inventario.md#api-inventario-10).

**Evidencia estática.** [SolicitudesPage.jsx:146–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L146-L318) · [inventario.controller.js:486–555](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L486-L555).

**Cruces.** —. **Comprobaciones.** [CP-SOL-02](criterios-y-casos.md#cp-sol-02). **Hallazgos.** —.

<a id="fl-sol-03"></a>
## FL-SOL-03 · Recibir una solicitud aprobada

**Puesto y entrada.** Almacenero, Administrador, SuperAdmin. Registrar Entrada en fila Aprobada.

1. Cantidad mostrada deshabilitada y completa; introducir vencimiento cuando corresponda.
2. API acepta recepción parcial o incluso superior; parcial crea hija pendiente; estado se lee antes de la transacción.
3. Crea lote, incrementa stock, completa original e identifica entrada/solicitud restante.

**Fallo, alternativa y reintento.** Segundo envío secuencial rechazado; concurrencia de dos recepciones podría duplicar lotes.

**Rutas de este recorrido.** [API-INVENTARIO-11](inventario.md#api-inventario-11).

**Evidencia estática.** [SolicitudesPage.jsx:328–452](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L328-L452) · [inventario.controller.js:559–647](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L559-L647) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46).

**Cruces.** [FL-SOL-01](flujos.md#fl-sol-01), [FL-SOL-02](flujos.md#fl-sol-02), [FL-INV-01](flujos.md#fl-inv-01). **Comprobaciones.** [CP-SOL-03](criterios-y-casos.md#cp-sol-03) · [CP-SOL-21](criterios-y-casos.md#cp-sol-21) · [CP-SOL-22](criterios-y-casos.md#cp-sol-22). **Hallazgos.** [H-INV-04](hallazgos.md#h-inv-04) · [H-SOL-01](hallazgos.md#h-sol-01) · [H-REP-02](hallazgos.md#h-rep-02).

<a id="fl-caj-01"></a>
## FL-CAJ-01 · Abrir un turno

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Mi Caja → Abrir turno, sin turno propio abierto.

1. Mínimo S/ 500, formato de importe y estado enviando.
2. Valida mínimo, comprueba abierto propio; modelo Turno declara índice único parcial.
3. Una transacción crea Turno Abierto y un MovimientoCaja Apertura en efectivo; 201 después de releer.

**Fallo, alternativa y reintento.** 400 con 100 o doble apertura; si falla lectura posterior comprobar /activo antes de reintentar.

**Rutas de este recorrido.** [API-CAJA-01](inventario.md#api-caja-01).

**Evidencia estática.** [CajaPage.jsx:45–100](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L45-L100) · [CajaPage.jsx:264–293](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L264-L293) · [caja.controller.js:29–79](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L29-L79) · [Turno.js:24–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/models/Turno.js#L24-L29).

**Cruces.** —. **Comprobaciones.** [CP-CAJ-01](criterios-y-casos.md#cp-caj-01) · [CP-CAJ-21](criterios-y-casos.md#cp-caj-21). **Hallazgos.** [H-CAJ-01](hallazgos.md#h-caj-01).

<a id="fl-caj-02"></a>
## FL-CAJ-02 · Consultar turno y calcular efectivo/Yape

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Mi Caja, consulta del POS o recuperación posterior.

1. Mi Caja carga movimientos; POS guarda null también al fallar consulta; mientras es undefined aún permite armar confirmación.
2. GET activo devuelve 200 null o turno del usuario con movimientos; esperado por medio suma apertura/ventas/ingresos y resta anulaciones/egresos.
3. Lectura por turno; en pantalla pueden faltar movimientos posteriores hasta refresco.

**Fallo, alternativa y reintento.** Distinguir turno inexistente, fallo de consulta y respuesta tardía antes de orientar a abrir otro.

**Rutas de este recorrido.** [API-CAJA-03](inventario.md#api-caja-03).

**Evidencia estática.** [CajaPage.jsx:66–78](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L66-L78) · [VentasPage.jsx:221–240](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L221-L240) · [VentasPage.jsx:410–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L410-L438) · [caja.controller.js:197–212](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L197-L212) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29) · [caja.js:11–28](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/caja.js#L11-L28).

**Cruces.** —. **Comprobaciones.** [CP-CAJ-02](criterios-y-casos.md#cp-caj-02) · [CP-VEN-22](criterios-y-casos.md#cp-ven-22) · [CP-EVI-01](criterios-y-casos.md#cp-evi-01) · [CP-EVI-02](criterios-y-casos.md#cp-evi-02) · [CP-EVI-03](criterios-y-casos.md#cp-evi-03). **Hallazgos.** [H-CAJ-02](hallazgos.md#h-caj-02).

<a id="fl-caj-03"></a>
## FL-CAJ-03 · Registrar un movimiento manual

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Sólo API de caja; POS sugiere registrar ingreso para dar vuelto.

1. Sin botón localizado en Mi Caja; tabla muestra movimientos recibidos.
2. Ingreso/Egreso, importe >0 y ≤5000, descripción no vacía y turno propio abierto.
3. Inserta movimiento manual y relee con usuario; cambia saldo según método.

**Fallo, alternativa y reintento.** Rechazo antes de crear o fallo posterior a inserción. Antes de repetir consultar movimientos; repetición no deduplicada.

**Rutas de este recorrido.** [API-CAJA-04](inventario.md#api-caja-04).

**Evidencia estática.** [CajaPage.jsx:162–241](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L162-L241) · [VentasPage.jsx:577–585](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L577-L585) · [caja.controller.js:216–259](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L216-L259).

**Cruces.** —. **Comprobaciones.** [CP-CAJ-03](criterios-y-casos.md#cp-caj-03). **Hallazgos.** [H-CAJ-03](hallazgos.md#h-caj-03).

<a id="fl-caj-04"></a>
## FL-CAJ-04 · Cerrar y arquear el turno propio

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Cerrar turno con efectivo contado, Yape y observaciones.

1. Solicita efectivo; Yape vacío se envía 0. Resume esperado, contado y diferencia por medio.
2. Calcula desde movimientos precargados; montos finitos ≥0; diferencia = contado − esperado redondeada; guarda turno.
3. Estado Cerrado y fecha; cierre normal usa lectura y save sin la transacción de cobro; recargar /activo devuelve null.

**Fallo, alternativa y reintento.** 404 sin turno; dos pestañas o un cobro concurrente requieren contrastar instantánea guardada y movimientos finales.

**Rutas de este recorrido.** [API-CAJA-02](inventario.md#api-caja-02).

**Evidencia estática.** [CajaPage.jsx:102–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L102-L136) · [CajaPage.jsx:297–375](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L297-L375) · [caja.controller.js:87–135](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L87-L135) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29).

**Cruces.** —. **Comprobaciones.** [CP-CAJ-04](criterios-y-casos.md#cp-caj-04) · [CP-CAJ-22](criterios-y-casos.md#cp-caj-22). **Hallazgos.** [H-CAJ-01](hallazgos.md#h-caj-01) · [H-CAJ-04](hallazgos.md#h-caj-04).

<a id="fl-caj-05"></a>
## FL-CAJ-05 · Consultar, aprobar o cerrar caja de otro cajero

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Historial Caja, filtrar/expandir fila, aprobar cerrado o cerrar forzado.

1. Filtros por apertura/estado, alerta >16 h; cierre requiere motivo y efectivo, Yape vacío envía 0.
2. Historial global y detalle; aprobación sólo cerrado y no aprobado; cierre forzado exige motivo, lee y bloquea turno en transacción.
3. Graba aprobador o cerrador/motivo y arqueo; historial muestra movimientos y usuario.

**Fallo, alternativa y reintento.** Detalle/aprobación pueden fallar en silencio. Tras cierre forzado la fila puede seguir en filtro Abierto; refrescar antes de repetir.

**Rutas de este recorrido.** [API-CAJA-05](inventario.md#api-caja-05) · [API-CAJA-06](inventario.md#api-caja-06) · [API-CAJA-07](inventario.md#api-caja-07) · [API-CAJA-08](inventario.md#api-caja-08).

**Evidencia estática.** [HistorialCajaPage.jsx:39–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L39-L73) · [HistorialCajaPage.jsx:161–201](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L161-L201) · [HistorialCajaPage.jsx:318–391](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L318-L391) · [caja.controller.js:146–192](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L146-L192) · [caja.controller.js:264–332](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L264-L332).

**Cruces.** [FL-CAJ-04](flujos.md#fl-caj-04), [FL-DAS-01](flujos.md#fl-das-01). **Comprobaciones.** [CP-CAJ-05](criterios-y-casos.md#cp-caj-05). **Hallazgos.** [H-CAJ-05](hallazgos.md#h-caj-05).

<a id="fl-ven-01"></a>
## FL-VEN-01 · Elegir artículos y reconstruir carrito

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin; Gerente consulta. Punto de Venta, búsqueda, código escaneado, categoría, páginas, añadir o quitar.

1. 25 por página; usa stock_vigente o físico de respaldo; más/menos y cesta en localStorage por usuario; restauración reconcilia una vez.
2. GET activos calcula vigentes; GET por código lee producto sin el mismo enriquecimiento; ninguna reserva.
3. Carrito cambia sólo en navegador, no hay venta ni movimiento al añadir. Precio y vigencia reales se consultan al cobrar.

**Fallo, alternativa y reintento.** Búsqueda fallida o código inactivo avisa; recuperar borrador puede cambiar cantidades. Antes de cobrar tras corte consultar historial.

**Rutas de este recorrido.** [API-PRODUCTOS-02](inventario.md#api-productos-02) · [API-PRODUCTOS-04](inventario.md#api-productos-04) · [API-PRODUCTOS-01](inventario.md#api-productos-01) · [API-PRODUCTOS-03](inventario.md#api-productos-03) · [API-PRODUCTOS-06](inventario.md#api-productos-06).

**Evidencia estática.** [VentasPage.jsx:223–230](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L230) · [VentasPage.jsx:266–328](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L266-L328) · [VentasPage.jsx:334–405](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L334-L405) · [producto.controller.js:44–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L44-L116).

**Cruces.** —. **Comprobaciones.** [CP-VEN-01](criterios-y-casos.md#cp-ven-01) · [CP-VEN-25](criterios-y-casos.md#cp-ven-25). **Hallazgos.** [H-VEN-06](hallazgos.md#h-ven-06).

<a id="fl-ven-02"></a>
## FL-VEN-02 · Cobrar en efectivo

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Confirmar cesta y dinero recibido con turno propio.

1. Normaliza entrada, compara total, comprueba vuelto con saldo local, ref bloquea doble clic en componente.
2. Valida items/medio, turno, enteros, cliente, producto activo y stock vigente; revalida turno/productos con lock; calcula precio de BD, vuelto y disponible.
3. Una transacción guarda correlativo, posible Cliente, Venta, DetalleVenta, ConsumoLote, lote, stock y MovimientoCaja por total; relee tras commit y devuelve 201.

**Fallo, alternativa y reintento.** 400 antes/dentro de transacción; 500 en relectura o red perdida puede ocultar venta guardada. Revisar historial antes de reenviar; sin llave de idempotencia en efectivo.

**Rutas de este recorrido.** [API-VENTAS-01](inventario.md#api-ventas-01).

**Evidencia estática.** [VentasPage.jsx:20–47](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L20-L47) · [VentasPage.jsx:419–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L419-L438) · [VentasPage.jsx:564–651](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L564-L651) · [venta.controller.js:42–88](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L42-L88) · [venta.controller.js:133–335](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L133-L335) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133).

**Cruces.** [FL-VEN-01](flujos.md#fl-ven-01), [FL-VEN-04](flujos.md#fl-ven-04), [FL-VEN-05](flujos.md#fl-ven-05), [FL-CAJ-02](flujos.md#fl-caj-02), [FL-INV-01](flujos.md#fl-inv-01), [FL-CAJ-04](flujos.md#fl-caj-04), [FL-VEN-06](flujos.md#fl-ven-06), [FL-REP-01](flujos.md#fl-rep-01). **Comprobaciones.** [CP-VEN-02](criterios-y-casos.md#cp-ven-02) · [CP-VEN-21](criterios-y-casos.md#cp-ven-21) · [CP-VEN-23](criterios-y-casos.md#cp-ven-23) · [CP-VEN-24](criterios-y-casos.md#cp-ven-24) · [CP-VEN-26](criterios-y-casos.md#cp-ven-26) · [CP-VEN-27](criterios-y-casos.md#cp-ven-27) · [CP-VEN-28](criterios-y-casos.md#cp-ven-28) · [CP-VEN-29](criterios-y-casos.md#cp-ven-29). **Hallazgos.** [H-CAJ-02](hallazgos.md#h-caj-02) · [H-CAJ-03](hallazgos.md#h-caj-03) · [H-CAJ-04](hallazgos.md#h-caj-04) · [H-VEN-01](hallazgos.md#h-ven-01).

<a id="fl-ven-03"></a>
## FL-VEN-03 · Cobrar por Yape y registrar verificación

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin. Elegir Yape, generar el cobro en la app IziPay del POS externo y declarar confirmación con número.

1. Confirmación humana, referencia de seis cifras y bandera local; no se consulta abono bancario.
2. Verifica expresión de seis dígitos y unicidad antes de cobro, modelo unique; PATCH posterior sólo si venta Yape no verificada.
3. Venta/Movimiento por Yape, verificador/hora si bandera verdadera; efectivo no aumenta. PATCH separado sin control cliente localizado.

**Fallo, alternativa y reintento.** Autorización repetida rechazada; si respuesta se pierde, localizar venta por referencia e historial; no repetir cobro externo.

**Rutas de este recorrido.** [API-VENTAS-04](inventario.md#api-ventas-04) · [API-VENTAS-01](inventario.md#api-ventas-01).

**Evidencia estática.** [VentasPage.jsx:169–176](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L169-L176) · [VentasPage.jsx:603–643](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L603-L643) · [venta.controller.js:49–69](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L49-L69) · [venta.controller.js:233–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L233-L282) · [venta.controller.js:417–445](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L417-L445).

**Cruces.** [FL-CAJ-02](flujos.md#fl-caj-02), [FL-VEN-02](flujos.md#fl-ven-02), [FL-REP-01](flujos.md#fl-rep-01). **Comprobaciones.** [CP-VEN-03](criterios-y-casos.md#cp-ven-03) · [CP-VEN-30](criterios-y-casos.md#cp-ven-30). **Hallazgos.** [H-VEN-02](hallazgos.md#h-ven-02) · [H-VEN-05](hallazgos.md#h-ven-05).

<a id="fl-ven-04"></a>
## FL-VEN-04 · Consultar DNI/RUC y asociar comprador

**Puesto y entrada.** Vendedor, Administrador, SuperAdmin en POS; consulta autenticada reutilizada. Elegir boleta simple, boleta con DNI o factura.

1. DNI 8 o RUC 11, lookup externo e indicación éxito/error; un 404 puede cachearse; DNI compara nombre con ficha.
2. Boleta exige forma y nombre enviado sin nueva verificación externa; factura reconsulta y usa estado/condición si informados; busca/crea cliente por DNI dentro del cobro.
3. Consulta sola no crea cliente; al cobrar queda asociación o datos facturados. Consulta tributaria de datos separada de emitir documento.

**Fallo, alternativa y reintento.** Ausencia, red/servicio fallidos y datos incompletos; comprobar respuesta tardía de A tras editar B y volver a consultar.

**Rutas de este recorrido.** [API-CLIENTES-02](inventario.md#api-clientes-02) · [API-CONSULTA-01](inventario.md#api-consulta-01) · [API-CONSULTA-02](inventario.md#api-consulta-02) · [API-VENTAS-01](inventario.md#api-ventas-01).

**Evidencia estática.** [VentasPage.jsx:468–562](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L468-L562) · [venta.controller.js:91–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L91-L131) · [venta.controller.js:250–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L250-L282) · [consulta.controller.js:11–38](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/consulta.controller.js#L11-L38) · [consulta.service.js:22–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/consulta.service.js#L22-L116) · [cliente.controller.js:10–27](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L10-L27).

**Cruces.** —. **Comprobaciones.** [CP-VEN-04](criterios-y-casos.md#cp-ven-04). **Hallazgos.** —.

<a id="fl-ven-05"></a>
## FL-VEN-05 · Ver comprobante y descargar o reimprimir PDF

**Puesto y entrada.** Vendedor de la venta, Administrador, SuperAdmin; Gerente desde historial. Tras 201 se abre modal e intenta descarga, historial permite descargar detalle elegible.

1. Construye número, total e IGV, documento en navegador y QR; exige datos de emisor y detalle. Cerrar comprobante limpia carrito.
2. GET venta autorizada en historial; descarga local no envía documento a un emisor fiscal.
3. Venta persiste aunque PDF falle; número/serie guardados o respaldo histórico; emisor, tasa y nombre de producto pueden variar al reimprimir.

**Fallo, alternativa y reintento.** Mensaje de error PDF permite descargar otra vez sin nueva venta. Reabrir desde historial antes de repetir cobro.

**Rutas de este recorrido.** [API-VENTAS-02](inventario.md#api-ventas-02) · [API-VENTAS-03](inventario.md#api-ventas-03) · [API-CONFIGURACION-01](inventario.md#api-configuracion-01) · [API-CONFIGURACION-02](inventario.md#api-configuracion-02).

**Evidencia estática.** [VentasPage.jsx:49–157](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L49-L157) · [VentasPage.jsx:634–669](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L634-L669) · [HistorialVentasPage.jsx:94–114](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L94-L114) · [comprobante.js:45–140](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L45-L140) · [comprobante.js:197–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L197-L318).

**Cruces.** —. **Comprobaciones.** [CP-VEN-05](criterios-y-casos.md#cp-ven-05) · [CP-VEN-32](criterios-y-casos.md#cp-ven-32) · [CP-EVI-07](criterios-y-casos.md#cp-evi-07). **Hallazgos.** [H-VEN-01](hallazgos.md#h-ven-01) · [H-VEN-03](hallazgos.md#h-ven-03) · [H-VEN-04](hallazgos.md#h-ven-04) · [H-CFG-01](hallazgos.md#h-cfg-01).

<a id="fl-ven-06"></a>
## FL-VEN-06 · Consultar historial y detalle de ventas

**Puesto y entrada.** Vendedor propias; Administrador, Gerente, SuperAdmin todas. Historial Ventas → fecha, medio, página o Detalle.

1. 25 por página, cambios disparan lectura; Filtrar sólo lleva a página 1.
2. GET lista excluye ventas ajenas al Vendedor, GET detalle verifica propiedad; rango de fechas y paginación.
3. Sin escritura; presenta medio, referencia, estado, comprador, líneas y anulación.

**Fallo, alternativa y reintento.** Rechazo al detalle avisa; contraste total paginado con venta multilínea. Reabrir detalle tras recuperar conexión.

**Rutas de este recorrido.** [API-VENTAS-02](inventario.md#api-ventas-02) · [API-VENTAS-03](inventario.md#api-ventas-03).

**Evidencia estática.** [HistorialVentasPage.jsx:63–115](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L63-L115) · [HistorialVentasPage.jsx:156–346](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L156-L346) · [venta.controller.js:339–413](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L339-L413).

**Cruces.** —. **Comprobaciones.** [CP-VEN-06](criterios-y-casos.md#cp-ven-06). **Hallazgos.** [H-VEN-05](hallazgos.md#h-ven-05) · [H-REP-04](hallazgos.md#h-rep-04).

<a id="fl-ven-07"></a>
## FL-VEN-07 · Anular venta y disponer de la mercadería

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Anular desde historial, motivo y decisión por cada detalle.

1. Cada línea repone por defecto o exige motivo de pérdida; cancelar no envía.
2. Verifica estado, turno original abierto y línea decidida; bloquea venta y revierte consumos o registra baja por línea.
3. Marca venta Anulada, actor/hora/motivo, movimiento inverso y según decisión devuelve al lote original o reclasifica consumos a baja.

**Fallo, alternativa y reintento.** Turno cerrado o repetición 400. Turno se comprueba antes de transacción; cotejar carrera de cierre y relectura tras commit.

**Rutas de este recorrido.** [API-VENTAS-05](inventario.md#api-ventas-05).

**Evidencia estática.** [HistorialVentasPage.jsx:115–148](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L115-L148) · [HistorialVentasPage.jsx:464–549](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L464-L549) · [venta.controller.js:449–550](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L449-L550) · [inventario.service.js:142–182](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L142-L182).

**Cruces.** [FL-INV-02](flujos.md#fl-inv-02), [FL-CAJ-04](flujos.md#fl-caj-04), [FL-REP-01](flujos.md#fl-rep-01), [FL-VEN-06](flujos.md#fl-ven-06). **Comprobaciones.** [CP-VEN-07](criterios-y-casos.md#cp-ven-07) · [CP-VEN-31](criterios-y-casos.md#cp-ven-31). **Hallazgos.** [H-CAJ-04](hallazgos.md#h-caj-04).

<a id="fl-das-01"></a>
## FL-DAS-01 · Revisar indicadores y abrir sus detalles

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Dashboard → rango, Actualizar, tarjetas, tabla o enlace.

1. Ventas/rango y fotografías de inventario actual; top 5, seis tarjetas; detalles en caché, máximo 100 ventas en modal.
2. Agregados de ventas completadas, métodos, inventario y solicitudes globales; enlaces de Productos pasan por guard de rol.
3. Sólo lectura, excepto posible inicialización de configuración compartida. Listas y gráfico pueden representar instantes distintos.

**Fallo, alternativa y reintento.** Tras fallo o cambio de rango volver a consultar; Gerente ve enlaces a Productos pero la ruta lo redirige.

**Rutas de este recorrido.** [API-REPORTES-06](inventario.md#api-reportes-06) · [API-REPORTES-01](inventario.md#api-reportes-01) · [API-REPORTES-02](inventario.md#api-reportes-02) · [API-REPORTES-03](inventario.md#api-reportes-03) · [API-REPORTES-04](inventario.md#api-reportes-04) · [API-REPORTES-05](inventario.md#api-reportes-05) · [API-INVENTARIO-07](inventario.md#api-inventario-07) · [API-INVENTARIO-08](inventario.md#api-inventario-08) · [API-CAJA-05](inventario.md#api-caja-05) · [API-CAJA-06](inventario.md#api-caja-06) · [API-CAJA-07](inventario.md#api-caja-07) · [API-CAJA-08](inventario.md#api-caja-08).

**Evidencia estática.** [DashboardPage.jsx:313–467](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L313-L467) · [DashboardPage.jsx:684–824](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L684-L824) · [reporte.controller.js:38–150](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L38-L150) · [reporte.controller.js:151–216](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L151-L216) · [PrivateRoute.jsx:24–31](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/PrivateRoute.jsx#L24-L31).

**Cruces.** [FL-REP-01](flujos.md#fl-rep-01), [FL-SOL-01](flujos.md#fl-sol-01). **Comprobaciones.** [CP-DAS-01](criterios-y-casos.md#cp-das-01). **Hallazgos.** [H-DAS-01](hallazgos.md#h-das-01).

<a id="fl-rep-01"></a>
## FL-REP-01 · Conciliar ventas, métodos y existencias del periodo

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Reportes → Desde/Hasta, Aplicar filtros, Limpiar, umbral.

1. Seis consultas de periodo agrupadas; stock crítico carga aparte; vacío inicial puede parecer sin alertas.
2. Ventas Completadas, días Lima; stock físico ≤ mínimo propio/umbral de respaldo. Yape no exige estar verificado para sumar.
3. Consulta global; fechas de ventas y cortes de caja tienen distintos criterios. Recargo se calcula sobre costo.

**Fallo, alternativa y reintento.** Limpiar puede releer rango anterior; umbral 0 acaba en 5 en API; ante fallo verificar rango aplicado y datos antes de exportar.

**Rutas de este recorrido.** [API-REPORTES-01](inventario.md#api-reportes-01) · [API-REPORTES-02](inventario.md#api-reportes-02) · [API-REPORTES-03](inventario.md#api-reportes-03) · [API-REPORTES-04](inventario.md#api-reportes-04) · [API-REPORTES-05](inventario.md#api-reportes-05).

**Evidencia estática.** [ReportesPage.jsx:57–138](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L57-L138) · [ReportesPage.jsx:329–392](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L392) · [ReportesPage.jsx:626–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L626-L745) · [reporte.controller.js:16–205](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L16-L205).

**Cruces.** —. **Comprobaciones.** [CP-REP-01](criterios-y-casos.md#cp-rep-01) · [CP-REP-21](criterios-y-casos.md#cp-rep-21). **Hallazgos.** [H-REP-03](hallazgos.md#h-rep-03) · [H-REP-04](hallazgos.md#h-rep-04).

<a id="fl-rep-02"></a>
## FL-REP-02 · Revisar margen y mermas por lote

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Reportes → Margen por Producto y Mermas por Motivo.

1. Tabla de costo/ingreso/margen y cantidad/valorización; pide registrar costo unitario.
2. Margen une detalles y consumos con costo; merma agrupa bajas tras unir consumos y usa costos de respaldo.
3. Consulta; una línea o baja que toca dos lotes se repite en agregados de cabecera.

**Fallo, alternativa y reintento.** Costo omitido en entrada por UI deja la venta fuera del margen. Una tabla vacía tras fallo no demuestra falta de mermas.

**Rutas de este recorrido.** [API-REPORTES-07](inventario.md#api-reportes-07) · [API-REPORTES-08](inventario.md#api-reportes-08).

**Evidencia estática.** [ReportesPage.jsx:500–560](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L500-L560) · [ReportesPage.jsx:709–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L709-L745) · [reporte.controller.js:218–315](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L218-L315) · [reporte.presenter.js:30–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/presenters/reporte.presenter.js#L30-L60).

**Cruces.** [FL-INV-01](flujos.md#fl-inv-01), [FL-INV-02](flujos.md#fl-inv-02), [FL-VEN-02](flujos.md#fl-ven-02), [FL-SOL-03](flujos.md#fl-sol-03). **Comprobaciones.** [CP-REP-02](criterios-y-casos.md#cp-rep-02) · [CP-EVI-06](criterios-y-casos.md#cp-evi-06). **Hallazgos.** [H-REP-01](hallazgos.md#h-rep-01) · [H-REP-02](hallazgos.md#h-rep-02).

<a id="fl-rep-03"></a>
## FL-REP-03 · Exportar reporte PDF

**Puesto y entrada.** Gerente, Administrador, SuperAdmin. Generar PDF después de consultar o editar fechas.

1. Genera secciones con los arrays locales y encabezado con fechas de los controles; omite secciones vacías y stock crítico.
2. No hay petición para validar que el periodo del encabezado sea el de los datos.
3. Descarga local; sin escritura de ventas ni de caja.

**Fallo, alternativa y reintento.** Fallo se informa en consola; se puede exportar con filtros sin aplicar o tras carga fallida.

**Rutas de este recorrido.** [API-REPORTES-01](inventario.md#api-reportes-01) · [API-REPORTES-02](inventario.md#api-reportes-02) · [API-REPORTES-03](inventario.md#api-reportes-03) · [API-REPORTES-04](inventario.md#api-reportes-04) · [API-REPORTES-05](inventario.md#api-reportes-05) · [API-REPORTES-07](inventario.md#api-reportes-07) · [API-REPORTES-08](inventario.md#api-reportes-08).

**Evidencia estática.** [ReportesPage.jsx:140–307](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L140-L307) · [ReportesPage.jsx:329–377](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L377).

**Cruces.** —. **Comprobaciones.** [CP-REP-03](criterios-y-casos.md#cp-rep-03). **Hallazgos.** [H-REP-03](hallazgos.md#h-rep-03).

<a id="fl-tec-01"></a>
## FL-TEC-01 · Iniciar API y atender peticiones

**Puesto y entrada.** Proceso Node o invocación serverless. Entrada local server/app.js o api/index.js en despliegue.

1. Cliente Vite y proxy /api o URL configurada; health devuelve ok del proceso.
2. Al importar, Sequelize sincroniza con alter y ejecuta seed de acceso; middleware espera hasta 4 s y continúa, error capturado.
3. Puede modificar esquema/usuarios; health no acredita disponibilidad de BD. CORS y proxy según entorno.

**Fallo, alternativa y reintento.** Sin destino aislado no arrancar. Despliegue, restauración y estado del esquema desconocidos.

**Rutas de este recorrido.** Arranque de proceso, sin petición del operador.

**Evidencia estática.** [app.js:33–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L33-L73) · [app.js:89–105](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L89-L105) · [db.js:1–26](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/config/db.js#L1-L26).

**Cruces.** —. **Comprobaciones.** [CP-TEC-01](criterios-y-casos.md#cp-tec-01). **Hallazgos.** [H-TEC-01](hallazgos.md#h-tec-01).

<a id="fl-tec-02"></a>
## FL-TEC-02 · Refrescar datos entre vistas y pestañas

**Puesto y entrada.** Interfaz de cada rol. Visibilidad de pestaña, aviso de stock o intervalo.

1. BroadcastChannel/contador, sondeo 15 s; estado local activa recarga de pantallas suscritas.
2. Las lecturas son rutas normales con guardas y servidores independientes; no es un job periódico de BD.
3. No reserva inventario; la recarga puede conservar datos anteriores o fallar.

**Fallo, alternativa y reintento.** Comparar dos cuentas y dos pestañas con solicitud lenta; releer saldos antes de conciliar.

**Rutas de este recorrido.** [API-PRODUCTOS-01](inventario.md#api-productos-01) · [API-PRODUCTOS-03](inventario.md#api-productos-03) · [API-PRODUCTOS-06](inventario.md#api-productos-06).

**Evidencia estática.** [StockSyncContext.jsx:19–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/StockSyncContext.jsx#L19-L62) · [VentasPage.jsx:223–265](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L265) · [InventarioPage.jsx:76–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L124).

**Cruces.** —. **Comprobaciones.** [CP-TEC-02](criterios-y-casos.md#cp-tec-02). **Hallazgos.** —.
