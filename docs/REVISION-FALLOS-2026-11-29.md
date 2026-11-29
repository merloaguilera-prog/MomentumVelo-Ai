# MomentumVelo: revisión de fallos del 29 de noviembre de 2026

## Resultado de la revisión

Se revisó la candidata de PR #45, partiendo del commit
`6d17c2ebdf8246c09d2d26050dc27c4f947a15e7`, y se comprobaron la búsqueda,
la ficha individual y la vuelta al explorador en su Preview. El formulario
de acceso de producción carga; sus controles siguen en inglés. No se inició
sesión ni se creó o borró ninguna cuenta.

Las 212 pruebas existentes pasaban antes de las correcciones. Se añadieron
10 pruebas de regresión: ocho fallaban por los problemas de esta tabla; dos
protegen las rutas de recuperación de la caché. Después de corregirlos,
las 222 pruebas pasan y `npm run check` y `git diff --check` terminan sin errores.
Se comprobaron 505 referencias locales de 17 páginas HTML, sin archivos
ni anclas ausentes.

| Fallo reproducido | Comportamiento corregido | Evidencia |
| --- | --- | --- |
| El enlace a `#mapa` dejaba cerrado el apartado y no iniciaba su carga | La entrada directa y la navegación interna abren el mapa; repetir el enlace después de cerrarlo también lo abre | Observación en navegador anterior y dos pruebas del controlador real |
| Si no se podía abrir Cache Storage, se rechazaba la petición antes de consultar la red | La respuesta de red sigue disponible aunque falle la caché | Prueba con almacenamiento no disponible |
| Si fallaba la escritura de caché, se descartaba una respuesta de red correcta y se devolvía una copia antigua | La respuesta recién recibida conserva prioridad | Prueba de cuota agotada para página y JavaScript |
| Inicio y Centro de operaciones no tenían recuperación sin conexión | Una navegación a esas entradas utiliza la página sin conexión ya instalada, sin guardar sus respuestas en caché | Prueba de ambas entradas y aislamiento de acceso/API |
| El radar de resultados sobrescribía el error de guardado con «añadido» y conservaba mensajes anteriores al quitar un símbolo | Se mantiene el aviso si falla el guardado y se confirma la retirada cuando se guarda | Dos pruebas de altas/bajas y recuperación del almacenamiento |
| El patrón HTML de símbolos era inválido con la sintaxis de los navegadores actuales | Se validan símbolos simples, con punto o guion; se rechazan caracteres ajenos y longitudes inválidas | Prueba del patrón real con bandera `v` |

La caché pública pasa a `v9`. Los fallos de almacenamiento no se confunden
con fallos de conexión. Si faltan tanto red como copia, se conserva el error
de red. Un JavaScript ausente no recibe una página HTML como sustituto.
Las rutas de identidad, pagos, API y cotizaciones externas siguen fuera
de esta caché. `radar-resultados.js` se incorpora al control de sintaxis.

## Alcance de la evidencia

Las incidencias de almacenamiento y conexión se reproducen mediante
dependencias controladas sobre el código real; no se declara una prueba
de desconexión en un teléfono. La navegación del mapa se observó en el
navegador y tiene cobertura automatizada. Esta revisión no sustituye el
ciclo completo de acceso ni la instalación desde Google Play.

Producción conserva `main`; las correcciones se preparan en PR #45.
Las ventas Premium continúan desactivadas. No se modificaron credenciales,
firma Android, paquetes publicados ni datos de otros proyectos.

Persisten los cierres pendientes descritos en la revisión de publicación:
cuenta completa, contacto y privacidad definitivos, despliegue de los
certificados de Play e instalación y navegación desde el paquete distribuido.
No se afirma que no queden más fallos por descubrir.
