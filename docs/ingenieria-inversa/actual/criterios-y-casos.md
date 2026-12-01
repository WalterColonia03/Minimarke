# Criterios actuales y casos de comprobación

Versión 1. Estado inicial sintético y aislamiento descritos en [entrega](entrega.md). No se encontraron suites de aplicación versionadas ni scripts test en los tres manifiestos. Los experimentos consignan su capa y no acreditan toda la historia. Los criterios objetivo, PU y UAT corresponden a fase 02.

<a id="ca-aut-01"></a>
## CA-AUT-01 · Iniciar sesión

**Actual, versión 1.** Dado el puesto Público y la condición «Abrir Iniciar sesión con cuenta activa», cuando se completa la interacción descrita en [FL-AUT-01](flujos.md#fl-aut-01), entonces login registra acceso y reemplaza sesión anterior; token y usuario locales deciden destino por rol. La regla aplicada es «Busca correo normalizado, valida hash, quinto fallo activa bloqueo temporal, versión cambia al iniciar otra sesión». [LoginPage.jsx:45–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/LoginPage.jsx#L45-L60) · [auth.controller.js:15–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L15-L96).

<a id="cp-aut-01"></a>
**CP-AUT-01 · recorrido funcional.** En sesión de ensayo de Público, preparar «Abrir Iniciar sesión con cuenta activa». Cuenta de prueba válida, repetir inicio en dos sesiones y releer el rol de ambas. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Login registra acceso y reemplaza sesión anterior; token y usuario locales deciden destino por rol. Alternativa y recuperación: 401 o 429; esperar desbloqueo. Una firma o respuesta perdida puede dejar acceso registrado. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-aut-02"></a>
## CA-AUT-02 · Terminar o renovar la sesión visible

**Actual, versión 1.** Dado el puesto Todos autenticados y la condición «Menú Salir, restaurar navegador o latido de la pestaña», cuando se completa la interacción descrita en [FL-AUT-02](flujos.md#fl-aut-02), entonces se regresa a login; el turno sigue abierto. El latido no asigna al menú el nuevo rol. La regla aplicada es «Middleware consulta activo, rol y versión; logout marca sesión inactiva y registra Logout si corresponde». [MainLayout.jsx:82–111](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/MainLayout.jsx#L82-L111) · [AuthContext.jsx:13–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/AuthContext.jsx#L13-L73) · [auth.middleware.js:13–81](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/middlewares/auth.middleware.js#L13-L81) · [auth.controller.js:102–149](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L102-L149).

<a id="cp-aut-02"></a>
**CP-AUT-02 · recorrido funcional.** En sesión de ensayo de Todos autenticados, preparar «Menú Salir, restaurar navegador o latido de la pestaña». Salir con turno, volver atrás, verificar identidad y acceso desde sesión propia controlada. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Se regresa a login; el turno sigue abierto. El latido no asigna al menú el nuevo rol. Alternativa y recuperación: Si consulta de turno falla permite salir; incluso si POST falla borra estado local. Volver atrás y contrastar acceso de sesión de ensayo. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-aut-03"></a>
## CA-AUT-03 · Solicitar o reenviar código

**Actual, versión 1.** Dado el puesto Público y la condición «¿Olvidaste tu contraseña? con correo», cuando se completa la interacción descrita en [FL-AUT-03](flujos.md#fl-aut-03), entonces código nuevo sustituye al anterior; aceptación SMTP no acredita recepción en el buzón. La regla aplicada es «Respuesta genérica para cuenta desconocida/inactiva; para activa solicita envío SMTP, guarda código y vencimiento y registra log». [ResetPasswordPage.jsx:28–43](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L28-L43) · [auth.controller.js:165–217](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L165-L217) · [mail.service.js:3–23](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/mail.service.js#L3-L23).

<a id="cp-aut-03"></a>
**CP-AUT-03 · recorrido funcional.** En sesión de ensayo de Público, preparar «¿Olvidaste tu contraseña? con correo». Correo sintético con y sin cuenta; simular aceptación y fallo SMTP; cotejar paso y datos. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Código nuevo sustituye al anterior; aceptación SMTP no acredita recepción en el buzón. Alternativa y recuperación: El correo puede salir antes de fallo de escritura. Reenviar exige pulsar Enviar otra vez. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-aut-04"></a>
## CA-AUT-04 · Restablecer contraseña

**Actual, versión 1.** Dado el puesto Público y la condición «Código solicitado para cuenta activa», cuando se completa la interacción descrita en [FL-AUT-04](flujos.md#fl-aut-04), entonces éxito presenta acceso al login; código anterior deja de servir. La regla aplicada es «Valida código, bloqueo, vigencia, uso y clave diferente; guarda hash, invalida versión y registra evento». [ResetPasswordPage.jsx:43–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/auth/ResetPasswordPage.jsx#L43-L96) · [auth.controller.js:219–294](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/auth.controller.js#L219-L294).

<a id="cp-aut-04"></a>
**CP-AUT-04 · recorrido funcional.** En sesión de ensayo de Público, preparar «Código solicitado para cuenta activa». Código vencido, válido, repetido; 6/7 caracteres; comprobar siguiente login con cuenta de ensayo. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Éxito presenta acceso al login; código anterior deja de servir. Alternativa y recuperación: Error conserva paso de edición. Fallo del log tras guardar puede coexistir con clave ya modificada. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-usu-01"></a>
## CA-USU-01 · Consultar usuarios y filtrar

**Actual, versión 1.** Dado el puesto Administrador, SuperAdmin y la condición «Usuarios, filtro rol/estado», cuando se completa la interacción descrita en [FL-USU-01](flujos.md#fl-usu-01), entonces consulta global, sin escritura. La regla aplicada es «Lista o detalle por id; presenta identidad, rol, activo y sesión». [UsuariosPage.jsx:168–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L168-L215) · [usuario.controller.js:11–33](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L11-L33).

<a id="cp-usu-01"></a>
**CP-USU-01 · recorrido funcional.** En sesión de ensayo de Administrador, SuperAdmin, preparar «Usuarios, filtro rol/estado». Dos roles sintéticos y filtro sin coincidencia; Admin intenta alta, API 403. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Consulta global, sin escritura. Alternativa y recuperación: Lista filtrada vacía se describe como ningún usuario. Recargar tras fallo. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-usu-02"></a>
## CA-USU-02 · Dar de alta o editar usuario

**Actual, versión 1.** Dado el puesto SuperAdmin y la condición «Nuevo usuario o editar fila», cuando se completa la interacción descrita en [FL-USU-02](flujos.md#fl-usu-02), entonces crea activo con hash o modifica ficha; rol efectivo se relee en API en cada petición. La regla aplicada es «Alta exige nombre trim, correo válido único y contraseña compleja; edición aplica validaciones distintas». [UsuariosPage.jsx:19–159](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L19-L159) · [UsuariosPage.jsx:208–215](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L208-L215) · [usuario.controller.js:36–125](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L36-L125).

<a id="cp-usu-02"></a>
**CP-USU-02 · recorrido funcional.** En sesión de ensayo de SuperAdmin, preparar «Nuevo usuario o editar fila». Alta con rol Vendedor, repetir correo, editar y comprobar acceso con sesión abierta. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Crea activo con hash o modifica ficha; rol efectivo se relee en API en cada petición. Alternativa y recuperación: Duplicado 400; conservar formulario y cotejar por correo antes de repetir. Toast de cambio de rol promete efecto diferido. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-usu-03"></a>
## CA-USU-03 · Desactivar, reactivar o forzar cierre

**Actual, versión 1.** Dado el puesto SuperAdmin y la condición «Acciones de fila ajena y confirmación», cuando se completa la interacción descrita en [FL-USU-03](flujos.md#fl-usu-03), entonces activo controla autorización; el cierre forzado invalida sesión anterior. La regla aplicada es «Desactivación propia prohibida; reactivación limpia bloqueo; cierre forzado cambia versión y escribe log». [UsuariosPage.jsx:220–245](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L220-L245) · [UsuariosPage.jsx:352–423](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/usuarios/UsuariosPage.jsx#L352-L423) · [usuario.controller.js:168–247](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L168-L247).

<a id="cp-usu-03"></a>
**CP-USU-03 · recorrido funcional.** En sesión de ensayo de SuperAdmin, preparar «Acciones de fila ajena y confirmación». Cancelar, confirmar y recargar cada estado; probar sesión tras baja/reactivación y repetición de cierre. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Activo controla autorización; el cierre forzado invalida sesión anterior. Alternativa y recuperación: Repetir cierre puede generar otro log. Tras fallo del refresco consultar cuenta y logs antes de repetir. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-usu-04"></a>
## CA-USU-04 · Cambiar contraseña propia por API

**Actual, versión 1.** Dado el puesto Cualquier rol autenticado y la condición «PATCH de cuenta autenticada, sin control localizado», cuando se completa la interacción descrita en [FL-USU-04](flujos.md#fl-usu-04), entonces guarda hash y registra evento separado. La regla aplicada es «Compara contraseña actual; la política del reset no se reutiliza aquí». [usuario.controller.js:128–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/usuario.controller.js#L128-L163).

<a id="cp-usu-04"></a>
**CP-USU-04 · recorrido funcional.** En sesión de ensayo de Cualquier rol autenticado, preparar «PATCH de cuenta autenticada, sin control localizado». Comparar regla de complejidad con recuperación y comprobar nueva autenticación. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Guarda hash y registra evento separado. Alternativa y recuperación: Fallo al registrar auditoría no prueba que siga vigente la clave anterior. Capa función/proceso. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-log-01"></a>
## CA-LOG-01 · Consultar registros de acceso

**Actual, versión 1.** Dado el puesto Administrador, SuperAdmin y la condición «Logs de Acceso, Filtrar o Actualizar», cuando se completa la interacción descrita en [FL-LOG-01](flujos.md#fl-log-01), entonces lista paginada global de Login, Logout y Otro. La regla aplicada es «Filtros por usuario, nombre y tipo, límite 1–100; dos fechas usan BETWEEN con extremo superior de día siguiente». [LogsAccesoPage.jsx:29–71](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/logs/LogsAccesoPage.jsx#L29-L71) · [logAcceso.controller.js:8–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/logAcceso.controller.js#L8-L62).

<a id="cp-log-01"></a>
**CP-LOG-01 · recorrido funcional.** En sesión de ensayo de Administrador, SuperAdmin, preparar «Logs de Acceso, Filtrar o Actualizar». Crear 26 eventos sintéticos, filtrar desde página 2 y probar medianoche de Lima. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Lista paginada global de Login, Logout y Otro. Alternativa y recuperación: Conservar número de página puede ocultar resultados; respuesta tardía o vacía exige releer. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-cli-01"></a>
## CA-CLI-01 · Buscar clientes y contar compras

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Abrir /clientes directamente», cuando se completa la interacción descrita en [FL-CLI-01](flujos.md#fl-cli-01), entonces sin escritura; número de la cabecera sale del estado local. La regla aplicada es «GET agrupa clientes y cuenta ventas asociadas incluidas anuladas; envía correo también al rol de consulta». [ClientesPage.jsx:13–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L13-L46) · [ClientesPage.jsx:79–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L79-L146) · [cliente.controller.js:29–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L29-L46).

<a id="cp-cli-01"></a>
**CP-CLI-01 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Abrir /clientes directamente». Cliente con venta anulada, 0/1/2 clientes, filtro vacío, GET fallido y recuperado. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Sin escritura; número de la cabecera sale del estado local. Alternativa y recuperación: Error inicial, cero y vacío pueden verse juntos; verificar tras recarga exitosa. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-cli-02"></a>
## CA-CLI-02 · Editar correo de cliente

**Actual, versión 1.** Dado el puesto Administrador, SuperAdmin y la condición «Editar fila, Enter/Guardar, Escape/Cancelar», cuando se completa la interacción descrita en [FL-CLI-02](flujos.md#fl-cli-02), entonces modifica email de Cliente y sustituye el valor visible al aceptar. La regla aplicada es «PUT valida correo y destinatario existente; vacío se transforma en null». [ClientesPage.jsx:41–74](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L41-L74) · [ClientesPage.jsx:160–213](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/clientes/ClientesPage.jsx#L160-L213) · [cliente.controller.js:50–75](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L50-L75).

<a id="cp-cli-02"></a>
**CP-CLI-02 · recorrido funcional.** En sesión de ensayo de Administrador, SuperAdmin, preparar «Editar fila, Enter/Guardar, Escape/Cancelar». Correo sintético, correo inválido, borrar y cancelar; verificar registro y modo Gerente. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Modifica email de Cliente y sustituye el valor visible al aceptar. Alternativa y recuperación: Rechazo deja edición; volver a leer tras respuesta perdida. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-cfg-01"></a>
## CA-CFG-01 · Leer o cambiar datos del negocio

**Actual, versión 1.** Dado el puesto Lectura autenticada; edición Administrador/SuperAdmin y la condición «Datos del Negocio, Consultar SUNAT, editar manualmente y Guardar», cuando se completa la interacción descrita en [FL-CFG-01](flujos.md#fl-cfg-01), entonces emisor y tasa actuales alimentan impresión; GET inicial puede crear configuración. La regla aplicada es «GET findOrCreate id 1; PUT valida formato, normaliza series y guarda; la consulta externa es independiente». [ConfiguracionPage.jsx:34–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/configuracion/ConfiguracionPage.jsx#L34-L136) · [configuracion.controller.js:19–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/configuracion.controller.js#L19-L73) · [useConfiguracion.js:24–53](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/hooks/useConfiguracion.js#L24-L53).

<a id="cp-cfg-01"></a>
**CP-CFG-01 · recorrido funcional.** En sesión de ensayo de Lectura autenticada; edición Administrador/SuperAdmin, preparar «Datos del Negocio, Consultar SUNAT, editar manualmente y Guardar». Consultar A luego B con respuestas invertidas; cancelar y reimprimir un comprobante anterior. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Emisor y tasa actuales alimentan impresión; GET inicial puede crear configuración. Alternativa y recuperación: Tras error el hook conserva valores por defecto. Cancelar cambio de RUC puede conservar nombre/dirección recién consultados. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-cat-01"></a>
## CA-CAT-01 · Consultar, crear o editar categoría

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin; GET todos autenticados y la condición «Categorías, Nueva categoría o lápiz», cuando se completa la interacción descrita en [FL-CAT-01](flujos.md#fl-cat-01), entonces guarda catálogo utilizado por Productos y refresca. La regla aplicada es «POST/PUT busca coincidencia iLike y actualiza nombre; modelo declara unique». [CategoriasPage.jsx:27–59](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L27-L59) · [CategoriasPage.jsx:125–146](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L125-L146) · [categoria.controller.js:6–70](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L6-L70).

<a id="cp-cat-01"></a>
**CP-CAT-01 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin; GET todos autenticados, preparar «Categorías, Nueva categoría o lápiz». Nombre con tilde/apóstrofo, espacios, misma grafía en mayúsculas; releer en producto. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Guarda catálogo utilizado por Productos y refresca. Alternativa y recuperación: Rechazo conserva ficha; recargar tras respuesta perdida antes de repetir alta. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-cat-02"></a>
## CA-CAT-02 · Eliminar categoría sin productos

**Actual, versión 1.** Dado el puesto Administrador, SuperAdmin y la condición «Papelera y confirmación», cuando se completa la interacción descrita en [FL-CAT-02](flujos.md#fl-cat-02), entonces destruye fila solo cuando queda libre. La regla aplicada es «Bloquea si cualquier producto referencia la categoría, incluso inactivo». [CategoriasPage.jsx:147–162](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L147-L162) · [CategoriasPage.jsx:218–232](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/categorias/CategoriasPage.jsx#L218-L232) · [categoria.controller.js:73–96](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/categoria.controller.js#L73-L96).

<a id="cp-cat-02"></a>
**CP-CAT-02 · recorrido funcional.** En sesión de ensayo de Administrador, SuperAdmin, preparar «Papelera y confirmación». Asociar producto inactivo y solicitar eliminación; contrastar con una categoría libre. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Destruye fila solo cuando queda libre. Alternativa y recuperación: 400 si asociada, 404 si ya no existe. Recargar catálogo antes de repetir. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-prv-01"></a>
## CA-PRV-01 · Consultar, crear o editar proveedor

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin; Gerente consulta API y la condición «Proveedores, nuevo o editar, buscar RUC, país/contacto», cuando se completa la interacción descrita en [FL-PRV-01](flujos.md#fl-prv-01), entonces persiste ficha; selección de proveedor alimenta compras y solicitudes. La regla aplicada es «Alta/edición validan forma y unicidad en BD, no reconsultan SUNAT; sin obligación general de prefijo 20». [ProveedoresPage.jsx:30–188](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L30-L188) · [proveedor.controller.js:11–132](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L11-L132).

<a id="cp-prv-01"></a>
**CP-PRV-01 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin; Gerente consulta API, preparar «Proveedores, nuevo o editar, buscar RUC, país/contacto». Proveedor de ensayo con proveedor externo simulado activo, no habido, ausente y caído; repetir RUC. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Persiste ficha; selección de proveedor alimenta compras y solicitudes. Alternativa y recuperación: Una respuesta tardía puede pertenecer al RUC anterior; comparar RUC y razón tras guardar. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-prv-02"></a>
## CA-PRV-02 · Desactivar y reactivar proveedor

**Actual, versión 1.** Dado el puesto Administrador, SuperAdmin y la condición «Acción de estado por fila, confirmar», cuando se completa la interacción descrita en [FL-PRV-02](flujos.md#fl-prv-02), entonces cambian elegibles en catálogos posteriores; historial previo sigue referenciando id. La regla aplicada es «PATCH modifica activo por id; inventario solicita proveedores activos». [ProveedoresPage.jsx:387–406](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L387-L406) · [ProveedoresPage.jsx:508–524](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/proveedores/ProveedoresPage.jsx#L508-L524) · [proveedor.controller.js:139–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/proveedor.controller.js#L139-L167).

<a id="cp-prv-02"></a>
**CP-PRV-02 · recorrido funcional.** En sesión de ensayo de Administrador, SuperAdmin, preparar «Acción de estado por fila, confirmar». Alternar las dos veces y releer lista activa desde almacén. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Cambian elegibles en catálogos posteriores; historial previo sigue referenciando id. Alternativa y recuperación: La confirmación tiene participio erróneo; recarga fallida deja estado anterior en tabla. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-pro-01"></a>
## CA-PRO-01 · Buscar productos, alertas y lotes

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin; otros según API y la condición «Productos, filtros, tarjetas de stock y detalle lotes», cuando se completa la interacción descrita en [FL-PRO-01](flujos.md#fl-pro-01), entonces lectura de Producto/Entrada; el POS puede usar físico como respaldo. La regla aplicada es «GET lista enriquece con stock vigente y fecha próxima; GET entradas por producto; código de escáner no recibe ese enriquecimiento». [ProductosPage.jsx:405–429](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L405-L429) · [ProductosPage.jsx:785–909](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L785-L909) · [producto.controller.js:20–117](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L20-L117) · [producto.controller.js:383–428](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L383-L428).

<a id="cp-pro-01"></a>
**CP-PRO-01 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin; otros según API, preparar «Productos, filtros, tarjetas de stock y detalle lotes». Lotes ayer, hoy, mañana y sin fecha; contrastar búsqueda por código, listado, alertas y color. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Lectura de Producto/Entrada; el POS puede usar físico como respaldo. Alternativa y recuperación: Fallo de alertas puede quedar como lista vacía; recargar lotes y contrastar vendible. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-pro-02"></a>
## CA-PRO-02 · Crear, editar o cambiar estado de producto

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Nuevo producto, editar o confirmar acción de fila», cuando se completa la interacción descrita en [FL-PRO-02](flujos.md#fl-pro-02), entonces crea con stock 0; modifica ficha o marca activo sin mover lotes. La regla aplicada es «Normaliza nombre/marca; duplicados y precio; modelo admite categoría nula. Al editar se comprueba el código incluso si es null». [ProductosPage.jsx:25–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L25-L46) · [ProductosPage.jsx:129–165](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L129-L165) · [ProductosPage.jsx:823–837](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L823-L837) · [producto.controller.js:189–250](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L189-L250) · [producto.controller.js:261–362](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L261-L362).

<a id="cp-pro-02"></a>
**CP-PRO-02 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Nuevo producto, editar o confirmar acción de fila». Dos fichas sin código, editar; precio 3.50 y 3,50; mínimo 10 con stock 8. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Crea con stock 0; modifica ficha o marca activo sin mover lotes. Alternativa y recuperación: Otra ficha sin código puede impedir editar; refrescar antes de reintentar; aviso de estado con error gramatical. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-pro-03"></a>
## CA-PRO-03 · Completar ficha por código de barras

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Escribir/escanear y pulsar búsqueda», cuando se completa la interacción descrita en [FL-PRO-03](flujos.md#fl-pro-03), entonces la consulta no guarda producto ni imagen; la persistencia requiere Guardar. La regla aplicada es «6–14 dígitos; busca local antes de tres fuentes en orden; ausencia y excepción retornan igual». [ProductosPage.jsx:102–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L102-L124) · [ProductosPage.jsx:189–219](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L189-L219) · [producto.controller.js:123–167](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L123-L167) · [barcodeService.js:22–51](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/barcodeService.js#L22-L51).

<a id="cp-pro-03"></a>
**CP-PRO-03 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Escribir/escanear y pulsar búsqueda». Tres fuentes ausentes, tres caídas, fallo parcial y primer acierto; cotejar forma de respuesta. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: La consulta no guarda producto ni imagen; la persistencia requiere Guardar. Alternativa y recuperación: La ausencia comunicada no distingue indisponibilidad; se puede completar manualmente; verificar última selección. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-inv-01"></a>
## CA-INV-01 · Registrar entrada de mercadería

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Inventario → Entradas, producto elegible», cuando se completa la interacción descrita en [FL-INV-01](flujos.md#fl-inv-01), entonces transacción crea lote, cantidad restante, suma stock y pondera costo cuando se suministra. La regla aplicada es «Entero positivo, fecha entre hoy y +15 años si perece; Almacenero sólo primera carga histórica sin solicitud; Admin puede reponer». [InventarioPage.jsx:213–254](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L213-L254) · [InventarioPage.jsx:470–577](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L470-L577) · [inventario.controller.js:34–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L34-L131) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46).

<a id="cp-inv-01"></a>
**CP-INV-01 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Inventario → Entradas, producto elegible». 10 unidades vigentes sin entradas previas, segunda libre por almacén rechazada, luego verificar en POS. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Transacción crea lote, cantidad restante, suma stock y pondera costo cuando se suministra. Alternativa y recuperación: Falla GET posterior puede mostrar error tras commit. Identificar lote antes de repetir; el filtro del historial puede ofrecer producto no elegible. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-inv-02"></a>
## CA-INV-02 · Registrar baja y elegir lote

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Inventario → Bajas o Productos → Dar de Baja», cuando se completa la interacción descrita en [FL-INV-02](flujos.md#fl-inv-02), entonces baja, ConsumoLote, restante y stock físico se actualizan juntos. La regla aplicada es «Comprueba existencia, cantidad y saldo por tipo de lote; consumo FEFO en transacción». [InventarioPage.jsx:259–301](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L259-L301) · [InventarioPage.jsx:753–894](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L753-L894) · [ProductosPage.jsx:611–703](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L611-L703) · [inventario.controller.js:181–271](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L181-L271) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133).

<a id="cp-inv-02"></a>
**CP-INV-02 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Inventario → Bajas o Productos → Dar de Baja». Lote vigente y vencido; probar Vencido, Dañado y cancelar en ambas pantallas. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Baja, ConsumoLote, restante y stock físico se actualizan juntos. Alternativa y recuperación: Dañado desde Productos es rechazable aunque su modal lo ofrezca. Tras fallo de recarga releer antes de repetir. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-inv-03"></a>
## CA-INV-03 · Ajustar por conteo físico

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Inventario → Ajustes; seleccionar producto y contar», cuando se completa la interacción descrita en [FL-INV-03](flujos.md#fl-inv-03), entonces ajuste registra anterior/diferencia/actual y actor; sobrante crea lote, faltante consume FEFO. La regla aplicada es «Bloquea producto, compara físico y sistema, rechaza igualdad; Number convierte null/cadena vacía a cero si se reciben». [InventarioPage.jsx:373–419](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L373-L419) · [InventarioPage.jsx:1041–1141](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L1041-L1141) · [inventario.controller.js:307–382](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L307-L382).

<a id="cp-inv-03"></a>
**CP-INV-03 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Inventario → Ajustes; seleccionar producto y contar». Stock 8, contar 7/8/9, vacío en UI y valor ausente/null en API; cotejar lote. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Ajuste registra anterior/diferencia/actual y actor; sobrante crea lote, faltante consume FEFO. Alternativa y recuperación: Fallo revierte transacción; tras error al refrescar verificar ajuste/saldo; un nuevo conteo ya puede dar diferencia cero. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-inv-04"></a>
## CA-INV-04 · Consultar movimientos y filtrar historiales

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Entradas, Bajas, Ajustes; filtros de producto y fecha», cuando se completa la interacción descrita en [FL-INV-04](flujos.md#fl-inv-04), entonces historial de lote/baja/ajuste con actor; sin escritura. La regla aplicada es «GET aplica producto/fechas; con dos extremos BETWEEN incluye medianoche de día siguiente». [InventarioPage.jsx:76–209](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L209) · [inventario.controller.js:135–163](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L135-L163) · [inventario.controller.js:275–302](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L275-L302) · [inventario.controller.js:387–417](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L387-L417).

<a id="cp-inv-04"></a>
**CP-INV-04 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Entradas, Bajas, Ajustes; filtros de producto y fecha». Dos días contiguos a medianoche Perú, filtro vacío y GET fallido; recuperar y comparar. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Historial de lote/baja/ajuste con actor; sin escritura. Alternativa y recuperación: Error inicial puede coexistir con falta de registros; retrasar dos consultas y comprobar fila seleccionada. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-sol-01"></a>
## CA-SOL-01 · Listar y solicitar reposición

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin; Gerente lectura y la condición «Solicitudes o acción de fila en Productos», cuando se completa la interacción descrita en [FL-SOL-01](flujos.md#fl-sol-01), entonces pendiente visible a gerencia/almacén tras releer. La regla aplicada es «Crea solicitud Pendiente con usuario; no incrementa existencias». [SolicitudesPage.jsx:22–80](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L22-L80) · [SolicitudesPage.jsx:482–558](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L482-L558) · [ProductosPage.jsx:526–556](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/productos/ProductosPage.jsx#L526-L556) · [inventario.controller.js:429–483](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L429-L483).

<a id="cp-sol-01"></a>
**CP-SOL-01 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin; Gerente lectura, preparar «Solicitudes o acción de fila en Productos». Mismo artículo stock 8, mínimo 10; comparar botón de fila y alta desde Solicitudes con/sin proveedor. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Pendiente visible a gerencia/almacén tras releer. Alternativa y recuperación: Error de primera carga puede convivir con lista vacía; alta repetida puede duplicar pedido. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-sol-02"></a>
## CA-SOL-02 · Aprobar o rechazar solicitud

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Solicitud Pendiente; abrir el diálogo correspondiente», cuando se completa la interacción descrita en [FL-SOL-02](flujos.md#fl-sol-02), entonces registra resolución y actor; aprobar/rechazar no crea lote. La regla aplicada es «API admite fecha o motivo ausentes; no borra el proveedor previo con vacío; lee estado antes de guardar». [SolicitudesPage.jsx:146–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L146-L318) · [inventario.controller.js:486–555](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L486-L555).

<a id="cp-sol-02"></a>
**CP-SOL-02 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Solicitud Pendiente; abrir el diálogo correspondiente». Aprobar vs rechazar la misma solicitud; cancelar, marcar sin proveedor y releer. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Registra resolución y actor; aprobar/rechazar no crea lote. Alternativa y recuperación: Secuencialmente otra decisión es rechazada; concurrente pendiente de contrastar. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-sol-03"></a>
## CA-SOL-03 · Recibir una solicitud aprobada

**Actual, versión 1.** Dado el puesto Almacenero, Administrador, SuperAdmin y la condición «Registrar Entrada en fila Aprobada», cuando se completa la interacción descrita en [FL-SOL-03](flujos.md#fl-sol-03), entonces crea lote, incrementa stock, completa original e identifica entrada/solicitud restante. La regla aplicada es «API acepta recepción parcial o incluso superior; parcial crea hija pendiente; estado se lee antes de la transacción». [SolicitudesPage.jsx:328–452](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/solicitudes/SolicitudesPage.jsx#L328-L452) · [inventario.controller.js:559–647](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/inventario.controller.js#L559-L647) · [inventario.service.js:16–46](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L16-L46).

<a id="cp-sol-03"></a>
**CP-SOL-03 · recorrido funcional.** En sesión de ensayo de Almacenero, Administrador, SuperAdmin, preparar «Registrar Entrada en fila Aprobada». Solicitadas 10, recibir 6/10/11, 0 número y cadena, volver a consultar original, hija y stock. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Crea lote, incrementa stock, completa original e identifica entrada/solicitud restante. Alternativa y recuperación: Segundo envío secuencial rechazado; concurrencia de dos recepciones podría duplicar lotes. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-caj-01"></a>
## CA-CAJ-01 · Abrir un turno

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Mi Caja → Abrir turno, sin turno propio abierto», cuando se completa la interacción descrita en [FL-CAJ-01](flujos.md#fl-caj-01), entonces una transacción crea Turno Abierto y un MovimientoCaja Apertura en efectivo; 201 después de releer. La regla aplicada es «Valida mínimo, comprueba abierto propio; modelo Turno declara índice único parcial». [CajaPage.jsx:45–100](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L45-L100) · [CajaPage.jsx:264–293](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L264-L293) · [caja.controller.js:29–79](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L29-L79) · [Turno.js:24–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/models/Turno.js#L24-L29).

<a id="cp-caj-01"></a>
**CP-CAJ-01 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Mi Caja → Abrir turno, sin turno propio abierto». 100 y 499,99 rechazados, 500 aceptado con una sola apertura; verificar valor desde otra cuenta autorizada. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Una transacción crea Turno Abierto y un MovimientoCaja Apertura en efectivo; 201 después de releer. Alternativa y recuperación: 400 con 100 o doble apertura; si falla lectura posterior comprobar /activo antes de reintentar. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-caj-02"></a>
## CA-CAJ-02 · Consultar turno y calcular efectivo/Yape

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Mi Caja, consulta del POS o recuperación posterior», cuando se completa la interacción descrita en [FL-CAJ-02](flujos.md#fl-caj-02), entonces lectura por turno; en pantalla pueden faltar movimientos posteriores hasta refresco. La regla aplicada es «GET activo devuelve 200 null o turno del usuario con movimientos; esperado por medio suma apertura/ventas/ingresos y resta anulaciones/egresos». [CajaPage.jsx:66–78](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L66-L78) · [VentasPage.jsx:221–240](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L221-L240) · [VentasPage.jsx:410–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L410-L438) · [caja.controller.js:197–212](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L197-L212) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29) · [caja.js:11–28](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/caja.js#L11-L28).

<a id="cp-caj-02"></a>
**CP-CAJ-02 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Mi Caja, consulta del POS o recuperación posterior». Turno abierto con apertura y venta; simular fallo GET sólo en POS y luego recargar. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Lectura por turno; en pantalla pueden faltar movimientos posteriores hasta refresco. Alternativa y recuperación: Distinguir turno inexistente, fallo de consulta y respuesta tardía antes de orientar a abrir otro. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-caj-03"></a>
## CA-CAJ-03 · Registrar un movimiento manual

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Sólo API de caja; POS sugiere registrar ingreso para dar vuelto», cuando se completa la interacción descrita en [FL-CAJ-03](flujos.md#fl-caj-03), entonces inserta movimiento manual y relee con usuario; cambia saldo según método. La regla aplicada es «Ingreso/Egreso, importe >0 y ≤5000, descripción no vacía y turno propio abierto». [CajaPage.jsx:162–241](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L162-L241) · [VentasPage.jsx:577–585](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L577-L585) · [caja.controller.js:216–259](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L216-L259).

<a id="cp-caj-03"></a>
**CP-CAJ-03 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Sólo API de caja; POS sugiere registrar ingreso para dar vuelto». Sin turno, 0, 5000 y 5000,01; verificar método y saldo tras refresco. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Inserta movimiento manual y relee con usuario; cambia saldo según método. Alternativa y recuperación: Rechazo antes de crear o fallo posterior a inserción. Antes de repetir consultar movimientos; repetición no deduplicada. Capa función/proceso. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-caj-04"></a>
## CA-CAJ-04 · Cerrar y arquear el turno propio

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Cerrar turno con efectivo contado, Yape y observaciones», cuando se completa la interacción descrita en [FL-CAJ-04](flujos.md#fl-caj-04), entonces estado Cerrado y fecha; cierre normal usa lectura y save sin la transacción de cobro; recargar /activo devuelve null. La regla aplicada es «Calcula desde movimientos precargados; montos finitos ≥0; diferencia = contado − esperado redondeada; guarda turno». [CajaPage.jsx:102–136](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L102-L136) · [CajaPage.jsx:297–375](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/CajaPage.jsx#L297-L375) · [caja.controller.js:87–135](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L87-L135) · [caja.service.js:6–29](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js#L6-L29).

<a id="cp-caj-04"></a>
**CP-CAJ-04 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Cerrar turno con efectivo contado, Yape y observaciones». Abrir 500, venta efectivo 7, contar 507 y Yape 0; comprobar diferencia 0 y mismo turno en historial. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Estado Cerrado y fecha; cierre normal usa lectura y save sin la transacción de cobro; recargar /activo devuelve null. Alternativa y recuperación: 404 sin turno; dos pestañas o un cobro concurrente requieren contrastar instantánea guardada y movimientos finales. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-caj-05"></a>
## CA-CAJ-05 · Consultar, aprobar o cerrar caja de otro cajero

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Historial Caja, filtrar/expandir fila, aprobar cerrado o cerrar forzado», cuando se completa la interacción descrita en [FL-CAJ-05](flujos.md#fl-caj-05), entonces graba aprobador o cerrador/motivo y arqueo; historial muestra movimientos y usuario. La regla aplicada es «Historial global y detalle; aprobación sólo cerrado y no aprobado; cierre forzado exige motivo, lee y bloquea turno en transacción». [HistorialCajaPage.jsx:39–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L39-L73) · [HistorialCajaPage.jsx:161–201](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L161-L201) · [HistorialCajaPage.jsx:318–391](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/caja/HistorialCajaPage.jsx#L318-L391) · [caja.controller.js:146–192](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L146-L192) · [caja.controller.js:264–332](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/caja.controller.js#L264-L332).

<a id="cp-caj-05"></a>
**CP-CAJ-05 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Historial Caja, filtrar/expandir fila, aprobar cerrado o cerrar forzado». Turno del vendedor, cerrado y abierto con 16/17 h; comprobar autorizados y filtros tras mutación. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Graba aprobador o cerrador/motivo y arqueo; historial muestra movimientos y usuario. Alternativa y recuperación: Detalle/aprobación pueden fallar en silencio. Tras cierre forzado la fila puede seguir en filtro Abierto; refrescar antes de repetir. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-01"></a>
## CA-VEN-01 · Elegir artículos y reconstruir carrito

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin; Gerente consulta y la condición «Punto de Venta, búsqueda, código escaneado, categoría, páginas, añadir o quitar», cuando se completa la interacción descrita en [FL-VEN-01](flujos.md#fl-ven-01), entonces carrito cambia sólo en navegador, no hay venta ni movimiento al añadir. Precio y vigencia reales se consultan al cobrar. La regla aplicada es «GET activos calcula vigentes; GET por código lee producto sin el mismo enriquecimiento; ninguna reserva». [VentasPage.jsx:223–230](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L230) · [VentasPage.jsx:266–328](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L266-L328) · [VentasPage.jsx:334–405](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L334-L405) · [producto.controller.js:44–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/producto.controller.js#L44-L116).

<a id="cp-ven-01"></a>
**CP-VEN-01 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin; Gerente consulta, preparar «Punto de Venta, búsqueda, código escaneado, categoría, páginas, añadir o quitar». Stock 8, selección 1/8/9 y escanear lote vencido, retirar línea, recargar con otro cajero. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Carrito cambia sólo en navegador, no hay venta ni movimiento al añadir. Precio y vigencia reales se consultan al cobrar. Alternativa y recuperación: Búsqueda fallida o código inactivo avisa; recuperar borrador puede cambiar cantidades. Antes de cobrar tras corte consultar historial. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-02"></a>
## CA-VEN-02 · Cobrar en efectivo

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Confirmar cesta y dinero recibido con turno propio», cuando se completa la interacción descrita en [FL-VEN-02](flujos.md#fl-ven-02), entonces una transacción guarda correlativo, posible Cliente, Venta, DetalleVenta, ConsumoLote, lote, stock y MovimientoCaja por total; relee tras commit y devuelve 201. La regla aplicada es «Valida items/medio, turno, enteros, cliente, producto activo y stock vigente; revalida turno/productos con lock; calcula precio de BD, vuelto y disponible». [VentasPage.jsx:20–47](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L20-L47) · [VentasPage.jsx:419–438](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L419-L438) · [VentasPage.jsx:564–651](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L564-L651) · [venta.controller.js:42–88](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L42-L88) · [venta.controller.js:133–335](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L133-L335) · [inventario.service.js:63–133](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L63-L133).

<a id="cp-ven-02"></a>
**CP-VEN-02 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Confirmar cesta y dinero recibido con turno propio». 10 vigentes a 3,50, vender 2 y recibir 10; verificar 7, vuelto 3, stock 8 y movimiento 7; después pedir 9. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Una transacción guarda correlativo, posible Cliente, Venta, DetalleVenta, ConsumoLote, lote, stock y MovimientoCaja por total; relee tras commit y devuelve 201. Alternativa y recuperación: 400 antes/dentro de transacción; 500 en relectura o red perdida puede ocultar venta guardada. Revisar historial antes de reenviar; sin llave de idempotencia en efectivo. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-03"></a>
## CA-VEN-03 · Cobrar por Yape y registrar verificación

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin y la condición «Elegir Yape, generar el cobro en la app IziPay del POS externo y declarar confirmación con número», cuando se completa la interacción descrita en [FL-VEN-03](flujos.md#fl-ven-03), entonces venta/Movimiento por Yape, verificador/hora si bandera verdadera; efectivo no aumenta. PATCH separado sin control cliente localizado. La regla aplicada es «Verifica expresión de seis dígitos y unicidad antes de cobro, modelo unique; PATCH posterior sólo si venta Yape no verificada». [VentasPage.jsx:169–176](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L169-L176) · [VentasPage.jsx:603–643](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L603-L643) · [venta.controller.js:49–69](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L49-L69) · [venta.controller.js:233–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L233-L282) · [venta.controller.js:417–445](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L417-L445).

<a id="cp-ven-03"></a>
**CP-VEN-03 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin, preparar «Elegir Yape, generar el cobro en la app IziPay del POS externo y declarar confirmación con número». Referencia sintética con cero inicial, 5/6/7 dígitos, duplicada y no verificada; cotejar actor y caja. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Venta/Movimiento por Yape, verificador/hora si bandera verdadera; efectivo no aumenta. PATCH separado sin control cliente localizado. Alternativa y recuperación: Autorización repetida rechazada; si respuesta se pierde, localizar venta por referencia e historial; no repetir cobro externo. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-04"></a>
## CA-VEN-04 · Consultar DNI/RUC y asociar comprador

**Actual, versión 1.** Dado el puesto Vendedor, Administrador, SuperAdmin en POS; consulta autenticada reutilizada y la condición «Elegir boleta simple, boleta con DNI o factura», cuando se completa la interacción descrita en [FL-VEN-04](flujos.md#fl-ven-04), entonces consulta sola no crea cliente; al cobrar queda asociación o datos facturados. Consulta tributaria de datos separada de emitir documento. La regla aplicada es «Boleta exige forma y nombre enviado sin nueva verificación externa; factura reconsulta y usa estado/condición si informados; busca/crea cliente por DNI dentro del cobro». [VentasPage.jsx:468–562](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L468-L562) · [venta.controller.js:91–131](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L91-L131) · [venta.controller.js:250–282](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L250-L282) · [consulta.controller.js:11–38](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/consulta.controller.js#L11-L38) · [consulta.service.js:22–116](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/consulta.service.js#L22-L116) · [cliente.controller.js:10–27](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/cliente.controller.js#L10-L27).

<a id="cp-ven-04"></a>
**CP-VEN-04 · recorrido funcional.** En sesión de ensayo de Vendedor, Administrador, SuperAdmin en POS; consulta autenticada reutilizada, preparar «Elegir boleta simple, boleta con DNI o factura». Usar dobles encontrados, ausentes y caídos; no introducir datos reales; verificar ausencia de Cliente tras venta rechazada. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Consulta sola no crea cliente; al cobrar queda asociación o datos facturados. Consulta tributaria de datos separada de emitir documento. Alternativa y recuperación: Ausencia, red/servicio fallidos y datos incompletos; comprobar respuesta tardía de A tras editar B y volver a consultar. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-05"></a>
## CA-VEN-05 · Ver comprobante y descargar o reimprimir PDF

**Actual, versión 1.** Dado el puesto Vendedor de la venta, Administrador, SuperAdmin; Gerente desde historial y la condición «Tras 201 se abre modal e intenta descarga, historial permite descargar detalle elegible», cuando se completa la interacción descrita en [FL-VEN-05](flujos.md#fl-ven-05), entonces venta persiste aunque PDF falle; número/serie guardados o respaldo histórico; emisor, tasa y nombre de producto pueden variar al reimprimir. La regla aplicada es «GET venta autorizada en historial; descarga local no envía documento a un emisor fiscal». [VentasPage.jsx:49–157](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L49-L157) · [VentasPage.jsx:634–669](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L634-L669) · [HistorialVentasPage.jsx:94–114](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L94-L114) · [comprobante.js:45–140](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L45-L140) · [comprobante.js:197–318](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/utils/comprobante.js#L197-L318).

<a id="cp-ven-05"></a>
**CP-VEN-05 · recorrido funcional.** En sesión de ensayo de Vendedor de la venta, Administrador, SuperAdmin; Gerente desde historial, preparar «Tras 201 se abre modal e intenta descarga, historial permite descargar detalle elegible». Forzar fallo de PDF tras 201, volver a descargar; cambiar datos ficticios del negocio, reimprimir y comparar QR/fecha. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Venta persiste aunque PDF falle; número/serie guardados o respaldo histórico; emisor, tasa y nombre de producto pueden variar al reimprimir. Alternativa y recuperación: Mensaje de error PDF permite descargar otra vez sin nueva venta. Reabrir desde historial antes de repetir cobro. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-06"></a>
## CA-VEN-06 · Consultar historial y detalle de ventas

**Actual, versión 1.** Dado el puesto Vendedor propias; Administrador, Gerente, SuperAdmin todas y la condición «Historial Ventas → fecha, medio, página o Detalle», cuando se completa la interacción descrita en [FL-VEN-06](flujos.md#fl-ven-06), entonces sin escritura; presenta medio, referencia, estado, comprador, líneas y anulación. La regla aplicada es «GET lista excluye ventas ajenas al Vendedor, GET detalle verifica propiedad; rango de fechas y paginación». [HistorialVentasPage.jsx:63–115](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L63-L115) · [HistorialVentasPage.jsx:156–346](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L156-L346) · [venta.controller.js:339–413](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L339-L413).

<a id="cp-ven-06"></a>
**CP-VEN-06 · recorrido funcional.** En sesión de ensayo de Vendedor propias; Administrador, Gerente, SuperAdmin todas, preparar «Historial Ventas → fecha, medio, página o Detalle». Dos vendedores y venta con dos líneas; comprobar separación por vendedor y fecha local. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Sin escritura; presenta medio, referencia, estado, comprador, líneas y anulación. Alternativa y recuperación: Rechazo al detalle avisa; contraste total paginado con venta multilínea. Reabrir detalle tras recuperar conexión. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-ven-07"></a>
## CA-VEN-07 · Anular venta y disponer de la mercadería

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Anular desde historial, motivo y decisión por cada detalle», cuando se completa la interacción descrita en [FL-VEN-07](flujos.md#fl-ven-07), entonces marca venta Anulada, actor/hora/motivo, movimiento inverso y según decisión devuelve al lote original o reclasifica consumos a baja. La regla aplicada es «Verifica estado, turno original abierto y línea decidida; bloquea venta y revierte consumos o registra baja por línea». [HistorialVentasPage.jsx:115–148](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L115-L148) · [HistorialVentasPage.jsx:464–549](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/HistorialVentasPage.jsx#L464-L549) · [venta.controller.js:449–550](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/venta.controller.js#L449-L550) · [inventario.service.js:142–182](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/inventario.service.js#L142-L182).

<a id="cp-ven-07"></a>
**CP-VEN-07 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Anular desde historial, motivo y decisión por cada detalle». Venta de dos líneas, una vuelve, otra dañada; cotejar ambos lotes, efectivo/Yape y resumen de gerencia. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Marca venta Anulada, actor/hora/motivo, movimiento inverso y según decisión devuelve al lote original o reclasifica consumos a baja. Alternativa y recuperación: Turno cerrado o repetición 400. Turno se comprueba antes de transacción; cotejar carrera de cierre y relectura tras commit. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-das-01"></a>
## CA-DAS-01 · Revisar indicadores y abrir sus detalles

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Dashboard → rango, Actualizar, tarjetas, tabla o enlace», cuando se completa la interacción descrita en [FL-DAS-01](flujos.md#fl-das-01), entonces sólo lectura, excepto posible inicialización de configuración compartida. Listas y gráfico pueden representar instantes distintos. La regla aplicada es «Agregados de ventas completadas, métodos, inventario y solicitudes globales; enlaces de Productos pasan por guard de rol». [DashboardPage.jsx:313–467](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L313-L467) · [DashboardPage.jsx:684–824](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/dashboard/DashboardPage.jsx#L684-L824) · [reporte.controller.js:38–150](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L38-L150) · [reporte.controller.js:151–216](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L151-L216) · [PrivateRoute.jsx:24–31](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/components/PrivateRoute.jsx#L24-L31).

<a id="cp-das-01"></a>
**CP-DAS-01 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Dashboard → rango, Actualizar, tarjetas, tabla o enlace». 101 ventas completadas; filtro histórico, actualizar y abrir detalle cacheado. Pulsar enlace con Gerente. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Sólo lectura, excepto posible inicialización de configuración compartida. Listas y gráfico pueden representar instantes distintos. Alternativa y recuperación: Tras fallo o cambio de rango volver a consultar; Gerente ve enlaces a Productos pero la ruta lo redirige. Capa UI/API y lectura posterior. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-rep-01"></a>
## CA-REP-01 · Conciliar ventas, métodos y existencias del periodo

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Reportes → Desde/Hasta, Aplicar filtros, Limpiar, umbral», cuando se completa la interacción descrita en [FL-REP-01](flujos.md#fl-rep-01), entonces consulta global; fechas de ventas y cortes de caja tienen distintos criterios. Recargo se calcula sobre costo. La regla aplicada es «Ventas Completadas, días Lima; stock físico ≤ mínimo propio/umbral de respaldo. Yape no exige estar verificado para sumar». [ReportesPage.jsx:57–138](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L57-L138) · [ReportesPage.jsx:329–392](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L392) · [ReportesPage.jsx:626–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L626-L745) · [reporte.controller.js:16–205](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L16-L205).

<a id="cp-rep-01"></a>
**CP-REP-01 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Reportes → Desde/Hasta, Aplicar filtros, Limpiar, umbral». Venta 7, anulación y venta Yape en día contiguo; comparar totales, métodos y stock con cajero. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Consulta global; fechas de ventas y cortes de caja tienen distintos criterios. Recargo se calcula sobre costo. Alternativa y recuperación: Limpiar puede releer rango anterior; umbral 0 acaba en 5 en API; ante fallo verificar rango aplicado y datos antes de exportar. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-rep-02"></a>
## CA-REP-02 · Revisar margen y mermas por lote

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Reportes → Margen por Producto y Mermas por Motivo», cuando se completa la interacción descrita en [FL-REP-02](flujos.md#fl-rep-02), entonces consulta; una línea o baja que toca dos lotes se repite en agregados de cabecera. La regla aplicada es «Margen une detalles y consumos con costo; merma agrupa bajas tras unir consumos y usa costos de respaldo». [ReportesPage.jsx:500–560](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L500-L560) · [ReportesPage.jsx:709–745](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L709-L745) · [reporte.controller.js:218–315](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/controllers/reporte.controller.js#L218-L315) · [reporte.presenter.js:30–60](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/presenters/reporte.presenter.js#L30-L60).

<a id="cp-rep-02"></a>
**CP-REP-02 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Reportes → Margen por Producto y Mermas por Motivo». Una venta de 2 a 3,50 servida de 2 lotes con costo 2; una baja de 2 en dos lotes; conciliar informe. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Consulta; una línea o baja que toca dos lotes se repite en agregados de cabecera. Alternativa y recuperación: Costo omitido en entrada por UI deja la venta fuera del margen. Una tabla vacía tras fallo no demuestra falta de mermas. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-rep-03"></a>
## CA-REP-03 · Exportar reporte PDF

**Actual, versión 1.** Dado el puesto Gerente, Administrador, SuperAdmin y la condición «Generar PDF después de consultar o editar fechas», cuando se completa la interacción descrita en [FL-REP-03](flujos.md#fl-rep-03), entonces descarga local; sin escritura de ventas ni de caja. La regla aplicada es «No hay petición para validar que el periodo del encabezado sea el de los datos». [ReportesPage.jsx:140–307](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L140-L307) · [ReportesPage.jsx:329–377](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/reportes/ReportesPage.jsx#L329-L377).

<a id="cp-rep-03"></a>
**CP-REP-03 · recorrido funcional.** En sesión de ensayo de Gerente, Administrador, SuperAdmin, preparar «Generar PDF después de consultar o editar fechas». Aplicar periodo A, editar B sin aplicar, exportar; verificar encabezado vs filas, secciones y totales. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Descarga local; sin escritura de ventas ni de caja. Alternativa y recuperación: Fallo se informa en consola; se puede exportar con filtros sin aplicar o tras carga fallida. Capa UI/API y lectura posterior. Prioridad alta. Diseñado; ejecución integral pendiente.

<a id="ca-tec-01"></a>
## CA-TEC-01 · Iniciar API y atender peticiones

**Actual, versión 1.** Dado el puesto Proceso Node o invocación serverless y la condición «Entrada local server/app.js o api/index.js en despliegue», cuando se completa la interacción descrita en [FL-TEC-01](flujos.md#fl-tec-01), entonces puede modificar esquema/usuarios; health no acredita disponibilidad de BD. CORS y proxy según entorno. La regla aplicada es «Al importar, Sequelize sincroniza con alter y ejecuta seed de acceso; middleware espera hasta 4 s y continúa, error capturado». [app.js:33–73](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L33-L73) · [app.js:89–105](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/app.js#L89-L105) · [db.js:1–26](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/config/db.js#L1-L26).

<a id="cp-tec-01"></a>
**CP-TEC-01 · recorrido funcional.** En sesión de ensayo de Proceso Node o invocación serverless, preparar «Entrada local server/app.js o api/index.js en despliegue». En entorno desechable detener BD y comparar health con operación real; capturar tiempos y efectos de arranque. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: Puede modificar esquema/usuarios; health no acredita disponibilidad de BD. CORS y proxy según entorno. Alternativa y recuperación: Sin destino aislado no arrancar. Despliegue, restauración y estado del esquema desconocidos. Capa función/proceso. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="ca-tec-02"></a>
## CA-TEC-02 · Refrescar datos entre vistas y pestañas

**Actual, versión 1.** Dado el puesto Interfaz de cada rol y la condición «Visibilidad de pestaña, aviso de stock o intervalo», cuando se completa la interacción descrita en [FL-TEC-02](flujos.md#fl-tec-02), entonces no reserva inventario; la recarga puede conservar datos anteriores o fallar. La regla aplicada es «Las lecturas son rutas normales con guardas y servidores independientes; no es un job periódico de BD». [StockSyncContext.jsx:19–62](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/context/StockSyncContext.jsx#L19-L62) · [VentasPage.jsx:223–265](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/ventas/VentasPage.jsx#L223-L265) · [InventarioPage.jsx:76–124](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/modules/inventario/InventarioPage.jsx#L76-L124).

<a id="cp-tec-02"></a>
**CP-TEC-02 · recorrido funcional.** En sesión de ensayo de Interfaz de cada rol, preparar «Visibilidad de pestaña, aviso de stock o intervalo». Venta por una cuenta, retomar pestaña de almacén antes y después del sondeo y leer lote. Registrar estado previo, efectuar la acción desde la entrada indicada y releer el dato por su id. Resultado esperado: No reserva inventario; la recarga puede conservar datos anteriores o fallar. Alternativa y recuperación: Comparar dos cuentas y dos pestañas con solicitud lenta; releer saldos antes de conciliar. Capa función/proceso. Prioridad media. Diseñado; ejecución integral pendiente.

<a id="cp-ven-21"></a>
### CP-VEN-21 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** API + BD. **Prioridad:** alta. **Precondiciones, datos y pasos:** Vendedor sin turno, cesta válida de 2 y efectivo 10; solicitar venta. **Esperado según código o condición bajo investigación:** 400 informa que debe abrir turno; comparar conteos antes/después: cero ventas, detalles, consumos y movimientos nuevos, correlativo idéntico. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-22"></a>
### CP-VEN-22 · Consultar turno y calcular efectivo/Yape

[CA-CAJ-02](criterios-y-casos.md#ca-caj-02) · [FL-CAJ-02](flujos.md#fl-caj-02). **Partición:** negativo. **Capa:** UI con API simulada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Vendedor con turno abierto; hacer fallar sólo GET activo, después devolver el turno. **Esperado según código o condición bajo investigación:** El fallo asigna null, muestra indicación de abrir y bloquea; en carga inicial undefined no prueba ausencia. Al recuperar debe contrastarse si la UI se actualiza. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-23"></a>
### CP-VEN-23 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** UI + API + BD. **Prioridad:** alta. **Precondiciones, datos y pasos:** Turno 500, 8 vendibles, pedir 9 desde cesta desactualizada y desde API; precio 3,50. **Esperado según código o condición bajo investigación:** La UI normalmente acota cantidad. Con cesta antigua o API, rechazo por disponibilidad; no cambia lote, stock, caja ni correlativo. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-24"></a>
### CP-VEN-24 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** frontera. **Capa:** UI + API. **Prioridad:** alta. **Precondiciones, datos y pasos:** Total 7, comparar vacío, 6.99, 7.00, 10.00, 6,99, 3 decimales y texto mezclado. **Esperado según código o condición bajo investigación:** Confirmación depende de valor saneado. 6.99 insuficiente, 7 exacto, 10 da 3. Coma se elimina en UI y parseFloat en API puede interpretar sólo prefijo; releer monto recibido. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-25"></a>
### CP-VEN-25 · Elegir artículos y reconstruir carrito

[CA-VEN-01](criterios-y-casos.md#ca-ven-01) · [FL-VEN-01](flujos.md#fl-ven-01). **Partición:** frontera. **Capa:** UI + API. **Prioridad:** alta. **Precondiciones, datos y pasos:** Stock 8, probar vacío, −1, 0, 1, 8, 9, 1.5 y texto en cantidad por unidad; comparar con API. **Esperado según código o condición bajo investigación:** Edición UI acota o normaliza, API exige entero ≥1 y comprueba vigente; 1 y 8 aceptables con turno/fondos válidos. Preservar saldo en rechazos. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-26"></a>
### CP-VEN-26 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Doblar clic en la misma pestaña al cobrar; luego perder respuesta posterior al commit y consultar historial antes de repetir. **Esperado según código o condición bajo investigación:** Ref síncrona evita el segundo clic local; red sin respuesta muestra «Verifique si la venta fue registrada». Otro envío en efectivo no tiene deduplicación identificada; verificar cuántas ventas persistieron. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-27"></a>
### CP-VEN-27 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Dos vendedores con turnos distintos y una última unidad vigente; confirmar ambas cestas. **Esperado según código o condición bajo investigación:** El segundo en adquirir bloqueo debe hallar saldo insuficiente; verificar una sola venta y un solo turno afectado. Resultado de concurrencia no medido. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-28"></a>
### CP-VEN-28 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Cerrar turno en otra pestaña entre precarga y confirmación; forzar por separado fallo después de reservar correlativo dentro de transacción. **Esperado según código o condición bajo investigación:** Si turno ya cerrado, rechazo por turno; excepción interna previa al commit deshace cabecera, cliente, numeración, detalles, consumos y movimiento. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-29"></a>
### CP-VEN-29 · Cobrar en efectivo

[CA-VEN-02](criterios-y-casos.md#ca-ven-02) · [FL-VEN-02](flujos.md#fl-ven-02). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Devolver error sólo en relectura de Venta después de guardar transacción, con confirmación de efectivo. **Esperado según código o condición bajo investigación:** El cliente puede recibir 500 y seguir con el carrito; cobro y stock ya comprometidos. Verificar el id antes de decidir reenvío. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-30"></a>
### CP-VEN-30 · Cobrar por Yape y registrar verificación

[CA-VEN-03](criterios-y-casos.md#ca-ven-03) · [FL-VEN-03](flujos.md#fl-ven-03). **Partición:** negativo. **Capa:** API + BD. **Prioridad:** alta. **Precondiciones, datos y pasos:** Yape no verificado y luego verificado, repetir referencia en otro turno de ensayo. **Esperado según código o condición bajo investigación:** Unicidad declarada, repetición rechazada y contabilización en Yape desde la venta sin depender de conciliación bancaria. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-31"></a>
### CP-VEN-31 · Anular venta y disponer de la mercadería

[CA-VEN-07](criterios-y-casos.md#ca-ven-07) · [FL-VEN-07](flujos.md#fl-ven-07). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Anular una línea con devolución y otra por pérdida; intentar otra anulación después o con turno cerrado. **Esperado según código o condición bajo investigación:** Primera reintegra al lote original o crea Baja y reclasifica; movimiento inverso por importe total. Repetición o turno cerrado no deben duplicar movimiento; verificar arqueo. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-ven-32"></a>
### CP-VEN-32 · Ver comprobante y descargar o reimprimir PDF

[CA-VEN-05](criterios-y-casos.md#ca-ven-05) · [FL-VEN-05](flujos.md#fl-ven-05). **Partición:** negativo. **Capa:** Navegador + API. **Prioridad:** alta. **Precondiciones, datos y pasos:** Tras 201 hacer fallar descarga; abrir desde historial y reimprimir al cambiar emisor/IGV. **Esperado según código o condición bajo investigación:** El PDF puede cambiar o fallar mientras venta y turno permanecen. Comparar id, serie, comprador, nombre, QR, importes y fecha antes y después. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-caj-21"></a>
### CP-CAJ-21 · Abrir un turno

[CA-CAJ-01](criterios-y-casos.md#ca-caj-01) · [FL-CAJ-01](flujos.md#fl-caj-01). **Partición:** frontera. **Capa:** UI + API + BD. **Prioridad:** alta. **Precondiciones, datos y pasos:** Abrir sucesivamente con 100, 499.99 y 500 en sesiones limpias. **Esperado según código o condición bajo investigación:** Primeros dos rechazos por mínimo; tercera apertura única en transacción por 500. Modelo declara índice parcial, instalación real pendiente. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-caj-22"></a>
### CP-CAJ-22 · Cerrar y arquear el turno propio

[CA-CAJ-04](criterios-y-casos.md#ca-caj-04) · [FL-CAJ-04](flujos.md#fl-caj-04). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Intercalar cobro y cierre normal, y por separado cierre y anulación; después comparar snapshot de cierre con movimientos definitivos. **Esperado según código o condición bajo investigación:** Cierre normal calcula sobre lectura previa a save y anulación comprueba turno fuera del bloqueo de venta; registrar si coincide la diferencia al releer, sin dar la carrera por reproducida. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-inv-21"></a>
### CP-INV-21 · Registrar entrada de mercadería

[CA-INV-01](criterios-y-casos.md#ca-inv-01) · [FL-INV-01](flujos.md#fl-inv-01). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Dos primeras cargas simultáneas por almacén; repetir después de haber agotado lote inicial. **Esperado según código o condición bajo investigación:** Validación histórica anterior al lock. Repetición secuencial 403, posible carrera por confirmar. Contrastar número de lotes y Stock. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-inv-22"></a>
### CP-INV-22 · Registrar baja y elegir lote

[CA-INV-02](criterios-y-casos.md#ca-inv-02) · [FL-INV-02](flujos.md#fl-inv-02). **Partición:** negativo. **Capa:** UI + API. **Prioridad:** alta. **Precondiciones, datos y pasos:** Desde Productos elegir Dañado para 1, repetir desde Inventario con lote vigente seleccionado. **Esperado según código o condición bajo investigación:** La primera vía no envía entrada_id y la API rechaza; en la segunda baja, consumo y saldo quedan ligados al lote. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-inv-23"></a>
### CP-INV-23 · Registrar entrada de mercadería

[CA-INV-01](criterios-y-casos.md#ca-inv-01) · [FL-INV-01](flujos.md#fl-inv-01). **Partición:** frontera. **Capa:** API + UI. **Prioridad:** alta. **Precondiciones, datos y pasos:** Tres lotes de ensayo vencen ayer, hoy y mañana; comparar fecha de alta, POS y aviso de próximos. **Esperado según código o condición bajo investigación:** Alta admite hoy; venta excluye hoy y baja ya lo considera vencido; alerta de Productos lo clasifica por vencer. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-sol-21"></a>
### CP-SOL-21 · Recibir una solicitud aprobada

[CA-SOL-03](criterios-y-casos.md#ca-sol-03) · [FL-SOL-03](flujos.md#fl-sol-03). **Partición:** negativo. **Capa:** Integración aislada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Aprobada por 10, ejecutar dos confirmaciones simultáneas y repetir tras éxito. **Esperado según código o condición bajo investigación:** Secuencial 400; con concurrencia prelectura de estado permite una carrera. Registrar si hay dos lotes y saldo, sin afirmar que ocurrió. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-sol-22"></a>
### CP-SOL-22 · Recibir una solicitud aprobada

[CA-SOL-03](criterios-y-casos.md#ca-sol-03) · [FL-SOL-03](flujos.md#fl-sol-03). **Partición:** frontera. **Capa:** API + UI. **Prioridad:** alta. **Precondiciones, datos y pasos:** 10 solicitadas, recibir 6. **Esperado según código o condición bajo investigación:** API crea lote 6 y solicitud hija Pendiente por 4. Desde formulario estándar cantidad fija impide seleccionar 6. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-aut-21"></a>
### CP-AUT-21 · Solicitar o reenviar código

[CA-AUT-03](criterios-y-casos.md#ca-aut-03) · [FL-AUT-03](flujos.md#fl-aut-03). **Partición:** negativo. **Capa:** Servicio simulado + UI. **Prioridad:** alta. **Precondiciones, datos y pasos:** Cuenta ausente y cuenta activa con SMTP que acepta solicitud pero sin constancia de entrega. **Esperado según código o condición bajo investigación:** La misma transición visible puede ocurrir sin correo; observar llamada simulada, estado del código y paso habilitado. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-aut-22"></a>
### CP-AUT-22 · Terminar o renovar la sesión visible

[CA-AUT-02](criterios-y-casos.md#ca-aut-02) · [FL-AUT-02](flujos.md#fl-aut-02). **Partición:** negativo. **Capa:** UI + API. **Prioridad:** alta. **Precondiciones, datos y pasos:** Salir normalmente, volver atrás; desde sesión propia de ensayo comprobar revocación según política acordada. **Esperado según código o condición bajo investigación:** Navegador borra acceso local; versión y activo gobiernan autorización del servidor. Evaluar efecto real del cierre y de baja/reactivación sin registrar credenciales. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-cli-21"></a>
### CP-CLI-21 · Buscar clientes y contar compras

[CA-CLI-01](criterios-y-casos.md#ca-cli-01) · [FL-CLI-01](flujos.md#fl-cli-01). **Partición:** negativo. **Capa:** UI con API simulada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Fallar primera consulta, después devolver [], una fila, y filtrar sin coincidencia. **Esperado según código o condición bajo investigación:** Error inicial puede coincidir con cero y tabla vacía; distinguir cero real, filtro y error; comprobar gramática de 1. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-cfg-21"></a>
### CP-CFG-21 · Leer o cambiar datos del negocio

[CA-CFG-01](criterios-y-casos.md#ca-cfg-01) · [FL-CFG-01](flujos.md#fl-cfg-01). **Partición:** negativo. **Capa:** UI con API simulada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Retrasar consulta A, consultar B y resolver B antes que A; cancelar cambio de RUC. **Esperado según código o condición bajo investigación:** Comprobar qué nombre/dirección quedan asociados y qué intenta persistir el formulario; no existe prueba integrada de correspondencia. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-rep-21"></a>
### CP-REP-21 · Conciliar ventas, métodos y existencias del periodo

[CA-REP-01](criterios-y-casos.md#ca-rep-01) · [FL-REP-01](flujos.md#fl-rep-01). **Partición:** negativo. **Capa:** UI + API simulada. **Prioridad:** alta. **Precondiciones, datos y pasos:** Hacer fallar GET stock crítico y datos de periodo; después exportar tras editar filtros sin aplicar. **Esperado según código o condición bajo investigación:** Stock puede parecer en orden y mermas vacías; cabecera del PDF puede usar otro periodo. Tras recuperar comparar fecha, filas, total y mensaje. **Resultado:** diseñado, pendiente; no hay resultado de ejecución.

<a id="cp-evi-01"></a>
### CP-EVI-01 · Consultar turno y calcular efectivo/Yape

[CA-CAJ-02](criterios-y-casos.md#ca-caj-02) · [FL-CAJ-02](flujos.md#fl-caj-02). **Partición:** normal. **Capa:** Funciones cliente y servidor. **Prioridad:** alta. **Precondiciones, datos y pasos:** Movimientos sintéticos Apertura Efectivo 100 y Venta Efectivo 7. **Esperado según código o condición bajo investigación:** Ambos cálculos devuelven efectivo 107, Yape 0. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#caja).

<a id="cp-evi-02"></a>
### CP-EVI-02 · Consultar turno y calcular efectivo/Yape

[CA-CAJ-02](criterios-y-casos.md#ca-caj-02) · [FL-CAJ-02](flujos.md#fl-caj-02). **Partición:** normal. **Capa:** Funciones cliente y servidor. **Prioridad:** alta. **Precondiciones, datos y pasos:** Movimientos Apertura Efectivo 100, Venta Yape 7. **Esperado según código o condición bajo investigación:** Efectivo 100, Yape 7. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#caja).

<a id="cp-evi-03"></a>
### CP-EVI-03 · Consultar turno y calcular efectivo/Yape

[CA-CAJ-02](criterios-y-casos.md#ca-caj-02) · [FL-CAJ-02](flujos.md#fl-caj-02). **Partición:** normal. **Capa:** Funciones cliente y servidor. **Prioridad:** alta. **Precondiciones, datos y pasos:** Agregar Anulacion al caso de efectivo y al de Yape por el mismo medio e importe. **Esperado según código o condición bajo investigación:** Ambos medios vuelven a efectivo 100, Yape 0 en ambos helpers. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#caja).

<a id="cp-evi-04"></a>
### CP-EVI-04 · Completar ficha por código de barras

[CA-PRO-03](criterios-y-casos.md#ca-pro-03) · [FL-PRO-03](flujos.md#fl-pro-03). **Partición:** negativo. **Capa:** Servicio de código con fetch simulado. **Prioridad:** alta. **Precondiciones, datos y pasos:** Ausencia total, caída total, fallo parcial con coincidencia y coincidencia en la primera fuente. **Esperado según código o condición bajo investigación:** Ausencia y caída devuelven encontrado:false tras 3 llamadas; los aciertos terminan en la primera coincidencia. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#barras).

<a id="cp-evi-05"></a>
### CP-EVI-05 · Crear, editar o cambiar estado de producto

[CA-PRO-02](criterios-y-casos.md#ca-pro-02) · [FL-PRO-02](flujos.md#fl-pro-02). **Partición:** negativo. **Capa:** Plantillas de Productos, Usuarios y Proveedores. **Prioridad:** alta. **Precondiciones, datos y pasos:** Evaluar el literal real con desactivar y reactivar en los tres módulos. **Esperado según código o condición bajo investigación:** Los seis avisos generan desactivardo o reactivardo; evento UI y persistencia pendientes. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#gramatica).

<a id="cp-evi-06"></a>
### CP-EVI-06 · Revisar margen y mermas por lote

[CA-REP-02](criterios-y-casos.md#ca-rep-02) · [FL-REP-02](flujos.md#fl-rep-02). **Partición:** negativo. **Capa:** SQL del controlador y presentadores en SQLite en memoria. **Prioridad:** alta. **Precondiciones, datos y pasos:** Venta de 2 unidades, subtotal 7, consumo de 1 en cada lote de costo 2; una baja de 2 repartida igual. **Esperado según código o condición bajo investigación:** La consulta produce 4 unidades, ingreso 14, costo 4, margen 10; 2 bajas, 4 unidades y costo 4. Valores de negocio esperables 2/7/4/3 y 1/2/4. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#multilote).

<a id="cp-evi-07"></a>
### CP-EVI-07 · Ver comprobante y descargar o reimprimir PDF

[CA-VEN-05](criterios-y-casos.md#ca-ven-05) · [FL-VEN-05](flujos.md#fl-ven-05). **Partición:** frontera. **Capa:** Funciones de folio, IGV y contenido de QR. **Prioridad:** alta. **Precondiciones, datos y pasos:** Venta sintética a las 20:00 en Lima el 30/11, serie de respaldo B001 y luego B009, total 7 al 18%. **Esperado según código o condición bajo investigación:** QR usa 01/12 UTC, fecha local es 30/11, IGV 1,07. Serie de respaldo cambia; no se renderiza PDF. **Resultado:** observado en ejecución aislada, [comando y salida](ejecuciones.md#qr).


## Casos parametrizados de mensajes

<a id="ca-msg-00"></a>
### CA-MSG-00 · Componentes comunes, API y PDF

**Actual v1, caracterización.** Dada la sesión de el rol del llamador del componente o de la ruta y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/mensajes-compartidos.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-00"></a>
**CP-MSG-00 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-01"></a>
### CA-MSG-01 · Iniciar sesión

**Actual v1, caracterización.** Dada la sesión de Público y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/login.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-01"></a>
**CP-MSG-01 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-02"></a>
### CA-MSG-02 · Recuperar contraseña

**Actual v1, caracterización.** Dada la sesión de Público y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/resetpassword.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-02"></a>
**CP-MSG-02 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-03"></a>
### CA-MSG-03 · Dashboard

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/dashboard.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-03"></a>
**CP-MSG-03 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-04"></a>
### CA-MSG-04 · Usuarios

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/usuarios.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-04"></a>
**CP-MSG-04 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-05"></a>
### CA-MSG-05 · Logs de Acceso

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/logsacceso.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-05"></a>
**CP-MSG-05 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-06"></a>
### CA-MSG-06 · Productos

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Almacenero y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/productos.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-06"></a>
**CP-MSG-06 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-07"></a>
### CA-MSG-07 · Categorías

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Almacenero y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/categorias.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-07"></a>
**CP-MSG-07 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-08"></a>
### CA-MSG-08 · Proveedores

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Almacenero y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/proveedores.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-08"></a>
**CP-MSG-08 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-09"></a>
### CA-MSG-09 · Ventas · Punto de Venta

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Vendedor, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/ventas.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-09"></a>
**CP-MSG-09 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-10"></a>
### CA-MSG-10 · Historial Ventas

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Vendedor, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/historialventas.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-10"></a>
**CP-MSG-10 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-11"></a>
### CA-MSG-11 · Mi Caja

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Vendedor y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/caja.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-11"></a>
**CP-MSG-11 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-12"></a>
### CA-MSG-12 · Historial Caja

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/historialcaja.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-12"></a>
**CP-MSG-12 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-13"></a>
### CA-MSG-13 · Inventario

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Almacenero y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/inventario.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-13"></a>
**CP-MSG-13 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-14"></a>
### CA-MSG-14 · Solicitudes

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Almacenero, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/solicitudes.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-14"></a>
**CP-MSG-14 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-15"></a>
### CA-MSG-15 · Reportes

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/reportes.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-15"></a>
**CP-MSG-15 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-16"></a>
### CA-MSG-16 · Configuración · Datos del Negocio

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/configuracion.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-16"></a>
**CP-MSG-16 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.

<a id="ca-msg-17"></a>
### CA-MSG-17 · Clientes

**Actual v1, caracterización.** Dada la sesión de SuperAdmin, Administrador, Gerente y el estado de la fila MSG, cuando se activa la condición o el manejador indicado, entonces la rama emite el literal o valor de [su tabla](pantallas/clientes.md). En estados contradictorios se ensaya también su coexistencia; el texto objetivo está pendiente de decisión. El texto del servidor y lo que renderiza el cliente son dos observaciones distintas.

<a id="cp-msg-17"></a>
**CP-MSG-17 · UI o respuesta parametrizada; diseñado, pendiente.** Ejecutar una fila por ubicación MSG de esta pantalla. Preparar el dato sintético mínimo que satisfaga la condición y una variante que la deje de cumplir. Activar la acción, comparar texto exacto y valor (singular/plural, cero/uno/varios), capturar el id del registro, y verificar si procede contra una relectura autorizada. Para guardado comparar cancelar, rechazo y éxito. Para lecturas contrastar cargando, lista vacía, filtro sin coincidencia, fallo y recuperación con éxito. Para exportaciones abrir el archivo y cotejar datos y periodo. El resultado esperado por fila es su literal/plantilla, condición y flujo de datos en la tabla fuente. Marcar como desconocida cualquier salida que no se pueda activar. Prioridad alta en permisos, dinero, stock y promesas de éxito; media en etiquetas. No se ha ejecutado este CP en navegador.
