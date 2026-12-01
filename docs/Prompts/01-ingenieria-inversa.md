# 01 · Reconstruir el funcionamiento actual

**Encargo para un chat nuevo.** Actúa como responsable de ingeniería inversa. Lee `AGENTS.md`, fija el SHA de la aplicación y crea `docs/ingenieria-inversa/actual/`. El producto de esta fase es un mapa auditable. Conserva el código y las notas históricas tal como los recibiste.

## Reconocer y repartir

1. Enumera las entradas reales de la aplicación y su configuración local y desplegada. Sigue el montaje de rutas y las llamadas del cliente. Registra pantallas, roles efectivos y su herencia, endpoints, operaciones en BD, scripts operativos, integraciones y tareas programadas que encuentres conectadas. Separa código alcanzable, utilidades manuales, archivos de soporte y componentes sin uso demostrado.
2. Convoca subagentes de solo lectura con el mismo SHA y encargos sin solapamiento. Por ejemplo, uno sigue ventas y caja, otro inventario y reposición, otro identidad y administración. Asigna los módulos restantes y los cruces entre áreas después del inventario. Cada agente devuelve rutas, símbolos, evidencia que contradiga su primera interpretación y límites de su revisión. El coordinador integra los IDs, comprueba los enlaces y resuelve contradicciones examinando ambos lados. Si falta capacidad de subagentes, registra la limitación y cubre las mismas áreas secuencialmente.
3. Crea `inventario.md` con una fila por elemento identificado, punto de entrada, módulo, estado de revisión, flujo asociado o razón de exclusión. Conserva el denominador aunque una entrada no se pueda ejecutar. Solo entonces contrasta los dos documentos históricos y registra las discrepancias por separado.

## Seguir una operación completa

Para cada flujo genera una ficha en `flujos.md`. Identifica actor, disparador, precondiciones, secuencia, alternativas, efecto final, fallos y recuperación. Sigue pantalla → petición → ruta y permisos → regla → lectura/escritura → respuesta → estado visible. Incluye operaciones iniciadas por el servidor cuando existan. Registra qué ocurre con caja, stock, comprobante y registros relacionados si el proceso se interrumpe. Usa «desconocido» cuando la evidencia se agote.

En `validaciones.md` usa una fila por condición y flujo. Columnas mínimas: entrada o estado, UI, API, restricción en modelo/BD, rol, resultado al aceptar/rechazar, persistencia, evidencia y estado de ejecución. Distingue «se comprobó aquí», «no localizada en las rutas revisadas», «no aplica» y «sin verificar». Para una ausencia indica dónde buscaste y qué caso permitiría comprobarla. Verifica que la regla alcance cada vía identificada. Un modelo de Sequelize por sí solo no demuestra qué restricciones están instaladas en una BD desplegada.

## Reconstruir los artefactos

| Archivo | Contenido mínimo |
|---|---|
| `reglas.md` | RN, flujo, condición y resultado comprobables, capa, ejemplo sintético y fuente. Identifica cálculos, transiciones y efectos de rechazo. |
| `historias-y-casos-de-uso.md` | HU por capacidad visible y actor. Marca el beneficio inferido. CU por interacción con precondiciones, flujo principal, alternativos y poscondiciones. Enlaza HU, CU, FL y RN. |
| `criterios-y-casos.md` | CA actual en Dado/Cuando/Entonces. CP con precondiciones, datos, pasos, resultado esperado según el código, capa adecuada, prioridad, observado y estado. Cubre operación válida, negativa, límites y permisos cuando correspondan. Deja los diseños de PU o UAT objetivo a la fase 02. |
| `hallazgos.md` | H, alcance, impacto, evidencia, ruta revisada, confianza, alternativa explicativa y siguiente comprobación. Separa defecto reproducido, contradicción, sospecha y falta de evidencia. |
| `matriz.md` | FL ↔ RN ↔ HU/CU ↔ CA ↔ CP ↔ prueba existente o pendiente ↔ origen ↔ ejecución. Una prueba existente lleva ruta y nombre del test. Una prueba propuesta lleva estado diseñado. |

**Ejemplo del proyecto para calibrar la lectura.** En `d9a0153786dec603f433ae0b0ced213d9f472ecb`, `server/controllers/venta.controller.js:74-79` busca el turno abierto del usuario y devuelve 400 si no existe. En `client/src/modules/ventas/VentasPage.jsx:231-239,428-433,577-580`, un fallo al consultar el turno también guarda `null` y activa la condición «sin turno». Diseña dos CP distintos. Para el primero, prepara una petición válida de un vendedor sin turno y verifica respuesta y ausencia de movimientos. Para el segundo, usa un turno abierto y simula en pruebas la indisponibilidad de la consulta. Describe el resultado visible y deja abierta la decisión sobre el mensaje y el reintento. Ambos parten como lectura estática. Revalida las referencias en tu SHA.

## Cierre cuantificable

Completa el inventario de mensajes de `docs/prompts/revision-qa-mensajes-y-excepciones.md` y enlázalo al catálogo visible. Para cada texto dinámico conserva la plantilla y las variantes que cambian el significado o la gramática. Contrasta condiciones de renderizado, valores iniciales, respuestas de la API y estado de los datos. Identifica estados contradictorios que puedan aparecer a la vez y textos de éxito posibles antes de verificar el efecto.

Añade `catalogo-interfaz.md` y `diccionario-de-campos.md` conforme al apartado 3 de `docs/prompts/guion-aceptacion-minimarket.md`. Asigna IDs a controles y campos. Recorre menús y rutas con cada rol y contrasta el catálogo con el enrutador, componentes, modales y API. Lista las vistas y estados que solo pudiste inspeccionar en código. Levanta una matriz rol × operación con acceso de lectura, escritura, alcance de datos y rechazo esperado. Incluye navegación directa, estados sin datos y acciones visibles cuyo efecto no se pueda verificar. Publica el índice con enlaces legibles desde el punto de vista de quien atiende la tienda.

Entrega `entrega.md` con cubiertos/identificados por módulo para rutas, pantallas y flujos, CA con CP/CA totales, afirmaciones con fuente/afirmaciones emitidas, y CP ejecutados/CP diseñados. Lista los IDs huérfanos, duplicados y referencias rotas. Para un denominador vacío escribe «no aplica». Revisa todos los flujos críticos de extremo a extremo e identifica cualquier salto sin evidencia. El 100 % solo vale para un conjunto declarado y contabilizado. Una ejecución pendiente conserva ese estado incluso si toda la documentación tiene fuente.
