# Entrega de fase 01 · Ingeniería inversa del minimarket

**Cierre local, 1 de diciembre de 2026 (Lima).** Se reconstruyeron los cinco puestos y el recorrido de una venta por sus efectos en caja, lotes, comprobante e informes. La versión admite una apertura mínima de **S/ 500**, por lo que la venta del guion con fondo S/ 100 se detendría antes del cobro. Se conservaron ambos escenarios: rechazo esperado con 100 y variante de conciliación con 500, venta de 7 y cierre esperado en 507. La decisión sobre el fondo corresponde al propietario. [Recorrido y evidencia](venta-conciliada.md) · [Matriz](matriz.md).

## Identidad y alcance

- **Código estudiado:** BeennSn/minimarket, rama de referencia main, SHA completo **d9a0153786dec603f433ae0b0ced213d9f472ecb**. [Árbol permanente](https://github.com/BeennSn/minimarket/tree/d9a0153786dec603f433ae0b0ced213d9f472ecb).
- **Copia recibida:** la raíz no contenía .git. git rev-parse y git status fallaron al inicio. git ls-remote --symref confirmó main y el SHA. Se obtuvo el objeto con fetch en un repositorio temporal y se compararon los 145 blobs byte por byte, incluidas ambas notas situadas en docs/origen/. Coincidieron **145/145** sin normalización. Los archivos adicionales eran AGENTS.md y seis encargos del curso. No se puede atribuir una rama local anterior al directorio recibido.
- **Historial recuperado:** clon completo de sólo lectura del origen, 121 commits alcanzables en el código estudiado. Se adjuntó únicamente los metadatos de Git a la copia comprobada y se creó la rama local **fase-01**. El material proporcionado quedó en **0dcccfa199fbf4f249b9409ca197bfd76fc737b1**. Las notas originales se reconocen como traslados idénticos. **Commit de los artefactos analíticos:** 3393a66faa419b057b79b12267e9657e25145fe4. El commit posterior que contiene esta acta se identifica con el comando git log -1 --format=%H -- docs/ingenieria-inversa/actual/entrega.md. No hubo publicación ni cambio de código funcional.
- **Revisión independiente coordinada:** un lector revisó catálogo/almacén/reposición, otro acceso/usuarios/clientes/configuración y otro dashboard/historiales/reportes/documentos. Trabajaron en la misma instantánea sin editarla. El coordinador cotejó el POST de venta, bloqueo de turno, consumo y reversión de lotes, escritura de movimientos y consulta posterior, además de las rutas y el caso multilote. Se corrigió una interpretación inicial sobre el QR: el cajero lo genera en IziPay externo y declara el resultado en esta app. [Venta](flujos.md#fl-ven-03) · [Contraste histórico](contraste-historico.md).

## Por dónde empezar

| Archivo | Pregunta que permite responder |
|---|---|
| [venta-conciliada.md](venta-conciliada.md) | Seguir una venta de apertura a cierre; cruzar cajero, lote, comprobante y reporte. |
| [catalogo-interfaz.md](catalogo-interfaz.md) | Elegir uno de los cinco puestos y encontrar menú, URL, controles, estados y pantallas sin menú. |
| [diccionario-de-campos.md](diccionario-de-campos.md) | Localizar CAM por etiqueta, obligatoriedad, normalización, formato, UI/API y modelo. |
| [mensajes.md](mensajes.md) | Encontrar el texto literal o plantilla, su condición, los fallos y las garantías que faltan por demostrar. |
| [matriz.md](matriz.md) | Navegar de flujo a regla, HU/CU, CA y CP, origen permanente y ejecución. |
| [indice-inverso.md](indice-inverso.md) | Partir de una capacidad y volver al UI/CAM/MSG exacto. |
| [roles-y-operaciones.md](roles-y-operaciones.md) | Separar lectura, escritura, alcance y rechazo esperado por rol. |
| [inventario.md](inventario.md) | Revisar montajes y llamadas, procedencia de archivos, integraciones, variables y scripts. |
| [flujos.md](flujos.md) | Seguir actor, disparador, regla, persistencia, fallo y reintento de cada capacidad. |
| [validaciones.md](validaciones.md) | Consultar condiciones de UI, guardas de API y declaraciones de los modelos. |
| [reglas.md](reglas.md) | Localizar reglas actuales, ejemplos y cálculos. |
| [historias-y-casos-de-uso.md](historias-y-casos-de-uso.md) | Contrastar capacidades, beneficio inferido y alternativas por puesto. |
| [criterios-y-casos.md](criterios-y-casos.md) | Ver CA actuales, CP diseñados, casos de frontera, permisos y experimentos medidos. |
| [hallazgos.md](hallazgos.md) | Revisar incidencias abiertas, impacto, explicaciones alternativas y decisiones. |
| [ejecuciones.md](ejecuciones.md) | Reproducir los experimentos aislados y comparar su salida exacta. |
| [contraste-historico.md](contraste-historico.md) | Contrastar las dos notas originales con los recorridos actuales tras el inventario. |

La carpeta pantallas/ contiene una ficha por vista y otra para elementos comunes, mensajes API y PDF. Las ubicaciones fuente de estos elementos se enumeran en el [índice de mensajes](mensajes.md). Todas las vistas, incluida /clientes por URL directa, quedan pendientes de ejecución integrada.

## Qué se revisó y qué se ejecutó

| Módulo | Rutas HTTP revisadas / montadas | Pantallas leídas / montadas | Flujos trazados / identificados |
|---|---|---|---|
| Acceso y recuperación | 7/7 | 2/2 | 4/4 |
| Usuarios | 8/8 | 1/1 | 4/4 |
| Logs de Acceso | 1/1 | 1/1 | 1/1 |
| Configuración | 2/2 | 1/1 | 1/1 |
| Clientes | 3/3 | 1/1 | 2/2 |
| Categorías | 4/4 | 1/1 | 2/2 |
| Proveedores | 6/6 | 1/1 | 2/2 |
| Productos | 10/10 | 1/1 | 3/3 |
| Inventario | 6/6 | 1/1 | 4/4 |
| Solicitudes | 5/5 | 1/1 | 3/3 |
| Caja e Historial Caja | 8/8 | 2/2 | 5/5 |
| Ventas e Historial Ventas | 7/7 | 2/2 | 7/7 |
| Dashboard | no aplica | 1/1 | 1/1 |
| Reportes | 8/8 | 1/1 | 3/3 |
| Proceso, salud y refresco | 1/1 | no aplica | 2/2 |
| Total | 76/76 | 17/17 | 44/44 |

Se contabilizó cada declaración HTTP una vez (75 en routers, incluidos dos aliases públicos de recuperación, y GET / de salud). Las consultas DNI/RUC se atribuyen a Ventas, que también las comparte con otras pantallas. Reposición es su propio módulo aunque esté en el router de inventario. Los endpoints de reporte se cuentan en Reportes incluso si alimentan Dashboard. Los endpoints compartidos se enlazan desde todos sus recorridos. La redirección de índice del cliente y los guards se registraron como navegación, sin contarlos como páginas. 101 sitios de llamada de Axios catalogados, 14 destinos de menú lateral, 2 páginas públicas y 1 vista protegida localizada sólo por URL. [Inventario](inventario.md).

| Medida | Resultado y denominador |
|---|---|
| Criterios actuales con CP / CA totales | 62/62 (44 de flujo y 18 de mensajes parametrizados). |
| CP ejecutados / CP diseñados | 7/93 en capas aisladas. 0 recorridos integrados ejecutados de 44 diseñados; navegador, API real y PostgreSQL pendientes. |
| CP de partición negativa ejecutados / diseñados | 3/22 casos dedicados con clasificación negativo. Los ensayos de frontera y las variantes dentro de un CP se contabilizan aparte. |
| Controles / campos con origen | 356/356 ubicaciones UI; 118/118 ubicaciones CAM. Incluye componentes compartidos, acciones por fila y las 14 entradas del menú. |
| Mensajes inventariados con prueba aplicable / inventariados | 2265/2265 filas MSG con un CP funcional y un CP-MSG parametrizado; ubicación fuente, no cadena única. |
| Mensajes verificados en pantalla / inventariados | 0/2265. Se observaron seis salidas de tres plantillas de estado en memoria; 0 de las tres plantillas se ejercieron en navegador. |
| Afirmaciones analíticas con fuente / emitidas | 75/75 proposiciones de revisión identificadas (44 RN + 31 H). Aparte se cuantifican por su unidad UI, CAM y MSG; esta métrica no cuenta palabras ni afirma que el negocio las haya aceptado. |
| Suites preexistentes ejecutadas / identificadas | No aplica. Ningún archivo de prueba ni script test localizado en el árbol de referencia. No hubo ejecución de CI. |
| Roles recorridos en navegador | 0/5; las guardas, menús y lecturas/escrituras se contrastaron estáticamente para 5/5. |
| Integridad de referencias | IDs huérfanos: ninguno en los identificadores de trazabilidad. Duplicados: ninguno. Enlaces internos y referencias de fuente rotos: ninguno en la verificación final contra el árbol, líneas y anclas. |

## Hallazgos y consecuencias

| Hecho | Estado de evidencia | Consecuencia para la tienda |
|---|---|---|
| [Fondo mínimo](hallazgos.md#h-caj-01) | Leído en ambas capas; función de caja observada | 100 + 7 = 107 en movimientos sintéticos. El operador no puede abrir con 100 por la vía normal. |
| [Agregación multilote](hallazgos.md#h-rep-01) | Observado en ejecución de SQL original y presentadores, SQLite en memoria | Una venta de 2 unidades por S/ 7 produjo 4 y S/ 14 en margen; una baja de 2 produjo dos bajas y 4 unidades. PostgreSQL y pantalla pendientes. |
| [Respuesta perdida](hallazgos.md#h-ven-01) | Leído el commit previo a la relectura; duplicación inferida | La pantalla puede desconocer un cobro persistido. Releer turno/historial antes de repetir. |
| [Baja por daño](hallazgos.md#h-inv-02) | Leído en dos formularios y controlador | Productos ofrece la acción sin enviar el id de lote requerido; Inventario permite elegirlo. |
| [Búsqueda sin resultado](hallazgos.md#h-qa-01) y [confirmaciones](hallazgos.md#h-qa-03) | Servicio y plantillas observados en ejecución aislada | Tres fuentes caídas se confunden con tres ausencias. Las seis confirmaciones de estado producen un participio incorrecto. |
| [Comprobante](hallazgos.md#h-ven-03) y [Yape](hallazgos.md#h-ven-02) | Lectura de flujo; fecha/folio de QR observados en función | Generación local y confirmación humana no acreditan aceptación fiscal ni abono. |
| [Acceso a Clientes](hallazgos.md#h-cli-01) y [enlaces del Gerente](hallazgos.md#h-das-01) | Leído en menú, enrutador y guardas | Clientes está protegida sin enlace; un enlace a Productos del Dashboard redirige al Gerente. |

Hay 31 hallazgos abiertos: 15 de impacto media, 1 de impacto baja, 15 de impacto alta. Priorización por dependencia: resolver oráculo de apertura y costo, comprobar atomicidad de cobro/cierre/recepción, conciliar reportes, luego verificar navegación, textos y recuperación. Las decisiones DEC de Yape, fiscalidad, sesiones, márgenes y vencimiento tienen responsable propuesto y estado pendiente en [hallazgos](hallazgos.md). Ninguna modificación funcional se seleccionó en esta fase.

## Comandos, entorno y bloqueos

| Comprobación / comando | Resultado real |
|---|---|
| git rev-parse HEAD; git status --porcelain=v1 --branch (antes de recuperar metadata) | Ambos fallaron: not a git repository. |
| git ls-remote --symref https://github.com/BeennSn/minimarket.git HEAD refs/heads/main; git ls-tree -r del SHA; hash de blob por archivo | main y SHA confirmados; 145/145 idénticos, dos notas en otra carpeta. |
| git rev-list --count main; git diff --exit-code main -- api client server package.json package-lock.json vercel.json | 121 en la referencia; diff funcional vacío. |
| Lectura de server/app.js, server/config/db.js, api/index.js y manifiestos; Test-Path de .env de raíz/client/server; presencia de DATABASE_URL sin mostrar valor | La importación inicia sync({alter:true}) y seedAdmin. No se identificó destino de ensayo aislado, archivos .env ni variable DATABASE_URL en el proceso. No se abrió ningún valor. |
| docker info --format para ServerVersion; detección local de herramientas/compose | Docker CLI presente; daemon Linux inaccesible (named pipe ausente). Sin receta compose de ensayo localizada. No se arrancó la app, no se importó el servidor, no hubo escritura en BD compartida. |
| Extracción estática de JSX/JS en proceso temporal con @babel/parser; contraste con rg, Git y revisión de ambas capas | 17 componentes de página, 118 campos JSX reales; dos menciones adicionales a input son comentarios. Sin instalación en el proyecto. |
| Node.js v24.13.0 en PowerShell; programa y salida exactos en el reporte | Código 0 para funciones cliente/servidor de caja, servicio de código con dobles, plantillas, SQL multilote y fechas de QR. En un intento exploratorio de QR el corte de función incompleto dio SyntaxError; la comprobación corregida sí se ejecutó. |
| Validación documental | Verificación local de enlaces relativos, anclas únicas y pertenencia/rangos de fuentes al commit estudiado. Los enlaces a GitHub se cotejaron con los objetos Git. No son una prueba de disponibilidad del dominio del negocio. |

**Vacíos de demostración.** Persistencia y rollback reales, doble envío entre sesiones, última unidad concurrente, cierre simultáneo, política efectiva tras baja/reactivación, semántica de contadores vacíos, carga tardía, renderizado/descarga e impresión, conciliación de un abono, entrega de correo, DDL instalado, despliegue, respaldo restaurado y rendimiento quedan pendientes. No se consultó la tienda publicada. El propietario deberá identificar destino y proveedores de ensayo antes de una demostración externa.

## Dictámenes y entrada de la siguiente revisión

| Dictamen sobre el SHA estudiado | Estado | Responsable de decisión y evidencia faltante |
|---|---|---|
| Demostración académica | Pendiente | Docente y equipo. Falta recorrer los cinco puestos en navegador y PostgreSQL aislados, resolver el fondo inicial y conciliar la misma operación antes/después. |
| Apertura comercial | Pendiente; sin base para autorizar apertura | Propietario. Falta conciliar informes y dinero, verificar accesos/continuidad y acreditar prestaciones de terceros, recuperación y operación en el destino autorizado. |

El siguiente Astra puede comenzar con el [encargo 02](../../Prompts/02-revision-negocio-y-plan.md), el [guion del empresario](../../Prompts/guion-aceptacion-minimarket.md) y la [revisión QA](../../Prompts/revision-qa-mensajes-y-excepciones.md). Debe conservar los IDs, contrastar las relaciones de la matriz frente al SHA, revisar de forma independiente los hallazgos y acordar criterios objetivo. Los experimentos de esta fase no reemplazan la demostración integrada. La fase 02 quedó sin iniciar.
