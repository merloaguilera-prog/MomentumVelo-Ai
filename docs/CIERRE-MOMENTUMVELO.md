# Cierre por fases de MomentumVelo

Actualizado: 2 de diciembre de 2026 (Madrid). PR #45 y #51 están integradas; PR #52 añade una comprobación de contenido web desde la APK. Los apartados fechados al final conservan la evidencia de revisiones anteriores.

## Candidato integrado de web gratuita — 29 de diciembre de 2026

Base de producción observada: `5f98f8616ddf29c25431a9d77d96e5a71f1d2a65`.
Se integran en una única rama de revisión las modificaciones de #57 (historial
de movimientos observados de la sesión) y #59 (bloqueo de cuentas locales
cuando falla la configuración de acceso en un entorno desplegado). Sus cambios
no se solapan; ambos parten de la misma base. No se incluyen las ramas de
predicción experimental, cobros ni cambios de Android. Se conserva el máximo
de 20 movimientos por sesión y se aclara la condición de demo de desarrollo en
la página legal; los datos pendientes de identificación siguen indicados como tales.

### Evidencia del 29/12

- Vercel: la producción de `momentum-velo` está READY, asociada al SHA base.
- Navegador, producción actual: Inicio abre; Mercados cambia a Europa y abre
  la ficha Santander con EUR y enlace al proveedor. El radar, activado
  voluntariamente para la prueba, recibe los precios de BTC, ETH y SOL de
  Coinbase y se pausa después; no es una predicción. Se observaron ambos
  formularios de Clerk, sin enviar credenciales ni crear una cuenta.
- Preflight HTTP: las diez rutas de entrada, mercados, radar, práctica,
  comparación, inicio/alta, ayuda, legal y eliminación respondieron 200 y
  mostraron los marcadores de su página. `/api/auth-config` confirma acceso
  gestionado, modo directo y ventas Premium desactivadas; publicidad
  desactivada; `/api/contact` devuelve `available:false`. La página legal
  aún declara identificación/contacto pendientes. El preflight de salida
  falla deliberadamente por estas dos últimas condiciones.
- Candidato local: `npm run check` y 258/258 pruebas de Node, incluidas las
  protecciones de acceso, historial y cinco pruebas de preflight. El trabajo
  no acredita todavía CI en esta rama ni registro de una cuenta real.
- La verificación Android histórica apunta al dominio de producción, no al
  contenido específico de una Preview; no equivale por sí sola a probar la
  navegación del candidato, firma ni distribución Play.

### Revisión del 31/12 — Android 16 y configuración de acceso

- El candidato `990956a196abaa2012f5469a23e98a80093a31b8` terminó con los tres trabajos de CI correctos (run 52979924320): 271 pruebas web, compilación APK/AAB y lint, arranque Android y recorrido web del candidato en emulador API 36. No se acredita firma de distribución, alta real de cuenta ni publicación.
- Se reproducen dos falsos positivos del preflight: aceptar una respuesta de autenticación incompleta y permitir un modo de claves contrario al origen. La comprobación exige `demoAllowed: false`, `proxyEnabled` booleano y formato de clave no vacío. Los orígenes productivos conocidos requieren `pk_live`, cualquier otro origen HTTPS de revisión requiere `pk_test`; esto comprueba indicadores públicos, no autentica una cuenta ni prueba por sí solo el entorno de despliegue. Las siete pruebas dirigidas pasan localmente sin llamadas externas.
- Pendientes de salida: ciclo real autorizado de cuenta, recepción de soporte y revisión legal aprobada. Premium, patrocinio y detector experimental quedan fuera de esta entrega gratuita.

### Revisión del 01/01/2027 — soporte aislado por entorno

- CI 53013579507 del candidato `f49b1bc317cb5e67722eb49ef75c1239c383280d`: 273 pruebas web y los tres trabajos CI correctos. La Preview exacta muestra registro gestionado en modo desarrollo; el alta de prueba aún no se acredita.
- Se reproducen dos regresiones del preflight de soporte: disponibilidad afirmativa al copiar un buzón real a entornos de prueba o un destinatario de simulación a producción, y disponibilidad ante una clave inutilizable, además del riesgo de caracteres de control en direcciones y asuntos. El endpoint rechaza estos casos antes de contactar al proveedor. Preview y desarrollo admiten solo destinatarios de prueba documentados por Resend; producción exige un buzón distinto de los simulados. 11/11 pruebas focalizadas con proveedor simulado, sin email real ni gastos.
- Falta configurar de manera segura el remitente verificado, credencial de envío y destinatarios autorizados por entorno. Un resultado `received/accepted` no acredita entrega; se debe comprobar la recepción en el buzón real antes de abrir el canal. No se habilita soporte ni se modifica la información legal sin los datos aprobados.

### Revisión del 01/01/2027 — aislamiento coherente del acceso

- Sobre el candidato `1a9d9388e624df6ce89d78a6e7a42d33dcf31e12`, cuatro pruebas de regresión reproducen: aceptación de claves Clerk de desarrollo en Production, aceptación de live en entornos sin identificar, prefijos vacíos/no utilizables, y divergencias equivalentes en facturación y eliminación de cuenta. No se hicieron llamadas a proveedores ni se eliminaron cuentas reales.
- `clerkMode` es ahora la decisión central: live exclusivamente con `VERCEL_ENV=production`; Preview, Development y entornos sin identificar admiten únicamente test. Se rechazan prefijos sin contenido y caracteres de espacio/control. La comprobación de tokens, proxy y configuración de acceso ya utilizan esta función; eliminación y `billingMode` también la reutilizan. Se preserva el modo backend sin clave pública cuando el endpoint no la necesita. La coherencia de prefijos no sustituye la verificación criptográfica de proveedor ni acredita que dos claves sean de la misma instancia.
- `npm run check` y 279/279 pruebas locales correctas sobre los 226 objetos Git previamente verificados; las cuatro pruebas añadidas fallaban antes del arreglo. El cambio no toca la versión pública, ni activa ventas, soporte o anuncios. Antes de promover, verificar que Vercel expone `VERCEL_ENV` correctamente y que Production tiene la pareja live prevista; una configuración no coherente falla cerrada, no abre cuentas demo. Pendientes: verificación interactiva completa de sesión de prueba, configuración/recepción de soporte autorizada y revisión legal; la Preview y CI de este cambio requieren nueva comprobación.

### Criterios de cierre

Ejecutar `npm run beta:preflight -- https://momentumvelo.app` (GET, sin datos
privados, pagos ni mutaciones) o con el origen HTTPS de una Preview accesible.
La salida distingue el acceso público básico y la puerta técnica. El código de
salida es 1 cuando falta cualquier condición. No sustituye una revisión legal,
una prueba con una cuenta autorizada ni la entrega real de un mensaje de soporte.

1. Preparar una sola Preview de integración y comprobar las pruebas remotas.
2. Completar alta, verificación de correo, sesión, cierre y recuperación con
   una cuenta autorizada; no usar cuentas de demostración en la web desplegada.
3. Obtener autorización para datos identificativos y contacto de la titular,
   completar la revisión de privacidad y habilitar un remitente verificado,
   destinatario autorizado y proveedor de correo; verificar recepción de una
   consulta de prueba sin datos privados. No se deben inventar datos.
4. Mantener Premium y patrocinio desactivados hasta sus pruebas específicas.
   La primera web se puede revisar sin esperar al detector experimental, que
   sigue fuera de producción. No promocionar, fusionar ni desplegar sin revisar
   los criterios de salida y la autorización correspondiente.

## Revisión anterior (2 de diciembre)

- Revisión de cuenta, contacto y privacidad: enlaces legales visibles en el registro gestionado, retirada del correo de los enlaces de ayuda y aviso sobre datos locales al cerrar sesión. Validación local: 237/237 pruebas. Soporte sigue sin configuración de envío y la cuenta real necesita una cuenta de pruebas indicada por la titular. Detalle: [REVISION-CUENTA-CONTACTO-PRIVACIDAD-2026-12-02.md](REVISION-CUENTA-CONTACTO-PRIVACIDAD-2026-12-02.md).
- Android ya tiene un recorrido automático que supera Chrome FirstRun en un emulador desechable y comprueba Mercados, Apple, persistencia y retirada de una nota temporal y llegada al formulario de acceso. Cuenta completa, firma e instalación de Play siguen pendientes. Evidencia y límites: [REVISION-FALLOS-2026-12-02.md](REVISION-FALLOS-2026-12-02.md).
- Una nueva corrección conserva las notas sin guardar ante cambios de otra ventana y combina las ediciones pendientes con los cambios independientes al reintentar. Las cuatro pruebas nuevas pasan; validación local actual: 233/233.
Los puntos siguientes corresponden a las comprobaciones del 01/12:

- 19 respuestas públicas comprobadas por HTTP, todas con estado 200. No equivalen a completar las operaciones internas de cada página.
- Formulario real de inicio de sesión de Clerk visible en español. La configuración pública confirma el modo directo de producción y las ventas Premium desactivadas. No se ha autenticado una cuenta en esta revisión.
- El envío de soporte continúa desactivado (`available:false`). No se ha enviado ninguna consulta ni publicado datos personales del perfil.
- Digital Asset Links ya sirve las cuatro huellas de Android en producción. La instalación y el recorrido desde Play siguen pendientes.
- Vercel no devuelve grupos de errores de servidor en las últimas 24 horas consultadas; esto no acredita ausencia de errores en el navegador.
- Aquella revisión local superó 229/229 pruebas; siete nuevas cubrían las notas individuales y sus rutas. Detalle y límites: [REVISION-FALLOS-2026-12-01.md](REVISION-FALLOS-2026-12-01.md).

El cierre requiere completar el ciclo real de cuenta, soporte y privacidad definitivos, y la validación y requisitos de Google Play. La IA y los avisos con la aplicación cerrada siguen en preparación. No se han activado cobros.

| Punto | Avance comprobado | Para darlo por terminado |
| --- | --- | --- |
| 1. Acceso | Configuración separada por entorno; límite conjunto de 20 s, errores por fase y herramientas públicas accesibles. El límite incluye la aparición de controles del formulario; una carga vacía ofrece reintento y cancela el montaje. El 01/12 se observa el formulario gestionado en español en producción. | Completar entrada y salida con una cuenta, correo de verificación, registro y recuperación de contraseña. La carga del formulario no acredita una sesión. |
| 2. Rapidez | Inicio y Pulse aplazan gráficos que aún no se ven. Las acciones de periodo y reintento cargan directamente. El vídeo de presentación no descarga metadatos al abrir. Se conserva la navegación Atrás con caché. | Medir LCP, INP y estabilidad en móviles reales y redes lentas. Objetivos propuestos, aún sin acreditar: LCP ≤2,5 s e INP ≤200 ms en el percentil 75. |
| 3. Detección | Ventanas de 1, 5 y 15 min; confirmación opcional de 1 o 3 s; reglas y periodo visibles en cada aviso. Reintentos 2/4/8 s, máximo tres por activación. El latido comprueba conexión y no se presenta como un precio. Cada reconexión descarta la ventana anterior. Pausar u ocultar detiene la conexión y conserva el último precio identificado como anterior. | Evaluar falsas alarmas con históricos y datos observados. Incorporar volumen con una fuente que permita calcularlo correctamente; no deducir volumen de una captura del gráfico ni de una muestra incompleta. |
| 4. Más mercados | Catálogo compartido de acciones, índices, divisas, cripto y otros instrumentos; cada enlace abre su ficha. Los gráficos los suministra TradingView. | Integrar datos aptos para el motor de acciones e índices, con disponibilidad, permisos, latencia y coste conocidos. Los gráficos embebidos no son una API de precios del motor. |
| 5. Validación | Detector y comparador de CSV con reglas explícitas; pruebas de datos inválidos, orden y ventanas. | Evaluación histórica temporal con periodos separados de ajuste y evaluación, costes, falsos avisos, caídas y trazabilidad de cada versión de reglas. |
| 6. IA y avisos | Explicaciones deterministas de las reglas en los avisos. La IA y el índice global se identifican como pendientes. | Explicación con IA basada en evidencia calculada. Servicio de vigilancia independiente de la pestaña para avisos con la aplicación cerrada; persistencia y permisos de notificación. |
| 7. Publicación | PR #45 publicada en web; cuatro certificados de Android servidos desde el dominio. AAB de revisión guardado anteriormente como borrador interno, sin distribución acreditada. Ventas Premium cerradas. | Completar cuenta, contacto y privacidad, datos para revisores, ficha y declaraciones de Play; validar instalación y recorrido desde Play. Mantener la primera entrega gratuita; el circuito comercial requiere su propia validación antes de activarlo. |

## Límites de la verificación

Las pruebas automatizadas usan mensajes de mercado controlados; comprueban reglas y manejo de errores, no rentabilidad ni disponibilidad permanente de los proveedores. Una página que muestra un formulario no acredita una cuenta creada o autenticada. Los indicadores de carga diferida no equivalen a una medición de rendimiento de usuarios reales.

## Revisión de acceso del 17 de noviembre

Validación local: 210/210 pruebas superadas, `npm run check` y `git diff --check` correctos. Las cinco pruebas nuevas cubren traducción de los recorridos de acceso, carga de la traducción antes del proveedor, montaje diferido, montaje vacío que agota el presupuesto restante y error de montaje con limpieza. Los casos de error conservan el reintento y no crean una cuenta local.

La traducción incluida procede de `@clerk/localizations` 4.25.0, recurso `esES`, con su licencia MIT en `vendor/clerk-localizations-LICENSE.txt`. Se conservan las claves de plantilla del proveedor y se omiten sus traducciones indefinidas para mantener el comportamiento de reserva. Referencia de integración: https://clerk.com/docs/guides/customizing-clerk/localization.

Los errores de renderizado se comprueban con un proveedor controlado; no se atribuye un fallo reproducido de Clerk a la observación puntual de un formulario todavía vacío durante su carga normal. No se ha iniciado una sesión, creado una cuenta ni enviado un correo de recuperación en esta revisión.

## Presentación de herramientas — 19 de noviembre

Mercados, Radar, Cartera, Comparador y Academia incorporan ilustraciones distintas, con menos detalles y reflejos cian y violeta suaves. Se separan las imágenes del texto. La hoja `neon-tools.css` aplica bordes finos, fondos despejados y controles legibles a las herramientas; en Inicio solo cambia la ventana de Academia. Se conservan el toro, el icono y la navegación móvil de la revisión anterior.

Las ilustraciones se sirven en WebP de 1672 y 836 px. Cada versión móvil pesa entre 16 y 21 KB. La caché pública incorpora los nuevos recursos; no incluye respuestas de cuentas ni cotizaciones. El radar conserva sus identificadores, valores iniciales y reglas; la presentación separa su portada y los ajustes.

Validación: 210/210 pruebas, comprobación de sintaxis e identificadores y referencias locales. En navegador se revisaron las cuatro herramientas en contenedores de 320, 390 y 768 px, sin desbordamiento horizontal y con imágenes cargadas. Se abrió Academia desde el menú móvil y se comprobó su cabecera, imagen y tarjetas. Estos controles visuales no sustituyen las pruebas de Android físico ni las mediciones LCP/INP.
