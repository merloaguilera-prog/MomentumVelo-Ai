# Revisión de MomentumVelo · 2 de diciembre de 2026

## Android: contenido web comprobado

PR #52 está integrada. El flujo [46914699807](https://github.com/merloaguilera-prog/MomentumVelo-Ai/actions/runs/46914699807) terminó correctamente: 229 pruebas web, compilación APK/AAB, Android Lint y ejecución en emulador Android 16/API 36 x86_64.

El recorrido nativo sin preparación sigue identificando Chrome FirstRun. El recorrido adicional prepara únicamente Chrome en el emulador desechable mediante los parámetros de pruebas de Chromium; no pulsa acuerdos ni introduce credenciales. Su informe `web-startup.json` confirma:

- Tres aperturas desde el lanzador con Mercados cargado y Chrome en primer plano, sin FirstRun en esta fase.
- Navegación desde el explorador a la ficha de Apple.
- Escritura, recarga y recuperación de una nota temporal, y retirada posterior comprobada mediante otra recarga.
- Vuelta a Mercados y llegada al formulario gestionado de acceso mediante los enlaces de la app.
- Ausencia de cierre nativo o ANR de MomentumVelo en las comprobaciones del recorrido.

APK probada: SHA-256 `a5aef8c07247b7e9cd3c20f0f601964d90bed7bbee98d024b16844b27d762f25`. La prueba usa la web pública `22375e7`; el commit de integración de la PR es `80b26d1`. Los indicadores `authentication_verified` y `play_signing_verified` permanecen en `false`. No acredita una cuenta completa, instalación desde Play ni funcionamiento en un teléfono físico. No se ha distribuido un nuevo binario por Play.

## Fallo reproducido: pérdida de borradores entre ventanas

Si una nota no se podía guardar y otra ventana cambiaba favoritos o notas, el evento de almacenamiento reemplazaba el estado de la primera ventana con la copia persistida. El borrador pendiente desaparecía del editor. Además, reintentar un guardado fallido sin recibir todavía ese evento podía sobrescribir cambios independientes de la otra ventana.

La corrección conserva los cambios pendientes por activo, vuelve a leer la última copia antes de cada guardado y aplica únicamente las ediciones pendientes de esta visita. Los cambios independientes de la otra ventana permanecen disponibles. El aviso de falta de guardado continúa visible hasta completar una escritura. Un borrado explícito desde otra ventana descarta los borradores pendientes para evitar que una acción posterior los restaure.

La caché pública pasa a v11 para renovar el JavaScript. No se incorpora almacenamiento de cuentas ni cotizaciones al caché.

## Validación de la corrección

Las cuatro pruebas nuevas ejecutan `mercados.js` con DOM y almacenamiento controlados. Reprodujeron la pérdida del borrador y la sobrescritura de cambios antes de corregir el código. Comprueban:

1. Conservación del borrador ante el evento de otra ventana y guardado posterior con sus cambios independientes.
2. Lectura de la copia más reciente al reintentar, incluso antes de recibir el evento.
3. Conservación de retiradas de favoritos y notas pendientes ante cambios independientes.
4. Descarte de borradores tras un borrado explícito desde otra ventana, sin restaurarlos en una edición posterior.

Validación local: 233/233 pruebas, comprobación de sintaxis y `git diff --check` correctos. En navegador se comprobó la [Preview de PR #53](https://momentum-velo-qur29nolv-merloaguilera-progs-projects.vercel.app/mercados?activo=NASDAQ%3AAAPL#seguimiento): escritura y recarga de la nota de Apple, lectura y cambio desde una segunda ventana y actualización de la primera. El texto temporal se retiró y la recarga confirmó el editor vacío. El JavaScript servido coincide con el revisado. La ejecución de GitHub se registra en [PR #53](https://github.com/merloaguilera-prog/MomentumVelo-Ai/pull/53). Las condiciones de fallo de almacenamiento son pruebas controladas; el recorrido Android anterior comprueba el guardado normal.

## Pendiente para publicar en tienda

- Ciclo completo con una cuenta autorizada: registro, verificación, entrada, persistencia, recuperación, salida y eliminación de una cuenta dedicada.
- Contacto operativo, datos públicos del responsable y privacidad definitiva.
- Configuración y declaraciones de Play, instalación desde su canal y requisitos de acceso a producción.
- Validación independiente de funciones comerciales antes de activar ventas. Premium sigue cerrado.

El estado de Play descrito en la revisión del 01/12 no se ha vuelto a consultar en esta revisión; no se atribuye a hoy un avance en sus probadores o declaraciones.
