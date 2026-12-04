# Cuenta, contacto y privacidad · 2 de diciembre de 2026

## Resultado de la revisión

| Área | Comprobación realizada | Resultado y cierre pendiente |
| --- | --- | --- |
| Registro | Navegador en el dominio público, formulario real de Clerk en español | Solicita correo y contraseña. Los enlaces propios de privacidad y condiciones estaban ocultos dentro de la demostración local; se incorporan al formulario gestionado visible |
| Cuenta completa | Código y pruebas de acceso, sesión, recuperación, salida y eliminación; revisión de la pantalla de registro | La prueba con una cuenta real requiere una cuenta de prueba indicada por la titular. No se han introducido credenciales ni creado o eliminado una cuenta |
| Soporte | GET público y nombres de variables por entorno en Vercel, sin descifrar valores | `available:false`; faltan `RESEND_API_KEY`, `SUPPORT_EMAIL_TO` y `SUPPORT_EMAIL_FROM`. No se ha enviado ninguna consulta ni activado el canal |
| Privacidad | Revisión de código, páginas y fuentes oficiales de información al interesado | Se corrige una dirección de correo en un enlace de ayuda; se aclaran datos locales y proveedores efectivos. Identificación del responsable, contacto operativo, conservación y garantías contractuales siguen pendientes |
| Dispositivo compartido | Cerrar sesión no borra el almacenamiento de las herramientas públicas | Se informa junto a la cuenta y en privacidad, con enlace al borrado local que exige su propia confirmación. No se añade un borrado automático al salir |

## Correcciones verificadas

1. La recuperación de la demostración local generaba `/ayuda?tema=cuenta&correo=…#contacto`. El correo podía quedar en el historial y en registros de las peticiones. El enlace nuevo lleva únicamente el tema y el ancla.
2. Ayuda deja de usar el correo de los enlaces antiguos como dato del formulario y lo retira de la entrada de historial mediante `replaceState`. Conserva el tema, el ancla y lo que haya escrito el visitante. Si el navegador impide modificar el historial, Ayuda sigue disponible sin usar el correo de la URL.
3. Las páginas de ayuda y acceso utilizan `no-referrer` para sus peticiones posteriores. Esto no elimina un correo que ya se hubiera incluido en una petición inicial o en registros anteriores.
4. Las dos entradas HTML del acceso se igualan: ambas muestran privacidad y condiciones antes del formulario gestionado y el acceso a eliminación/borrado local dentro de la cuenta.
5. Se actualiza la información técnica de privacidad sobre cuenta, soporte, almacenamiento, gráficos y radar, y se distingue el envío desactivado de soporte de las funciones activas. La caché pública pasa a v12.

Las cuatro pruebas nuevas fallaron antes de la corrección y pasan después. La ejecución local completa supera 237/237 pruebas, sin fallos ni casos omitidos. Sintaxis y `git diff --check` correctos. Se comprobaron 520 referencias locales de 17 páginas sin archivos ni anclas ausentes. Las comprobaciones de envío usan un proveedor controlado; no acreditan una entrega real.

## Mapa técnico de datos revisado

| Circuito | Datos o contenido | Destino o almacenamiento observado |
| --- | --- | --- |
| Acceso gestionado | Correo, contraseña, identificadores y sesión; datos técnicos del acceso | Clerk; la app usa los identificadores y la sesión para proteger sus funciones de cuenta |
| Alojamiento y API | Peticiones, rutas y datos técnicos de conexión | Vercel |
| Ayuda | Nombre, correo, tema, mensaje y confirmación de privacidad | Permanecen en la página mientras el envío está desactivado; la descarga prepara un archivo local. El circuito de envío preparado usa Resend y un buzón configurado |
| Favoritos y notas | Selecciones y notas por activo | Almacenamiento del navegador; sin sincronización por cuenta |
| Históricos, comparador y práctica | CSV, cálculos, reglas, operaciones y notas de práctica | Memoria de la página y almacenamiento local o de la pestaña, según la herramienta |
| Gráficos | Dirección IP y datos técnicos que describe el proveedor, página y símbolo del widget | TradingView al cargar sus paneles |
| Radar en directo | Conexión y suscripción a productos públicos de criptomonedas | Coinbase; el código no adjunta notas, cartera ni credenciales de inversión |
| Nuevas compras | Circuito preparado de pago y referencias de suscripción | Stripe; ventas desactivadas |

No se deduce el tratamiento efectivo de un proveedor únicamente por la presencia de variables sin uso. Las variables heredadas de Supabase no demuestran una sincronización de notas o cartera: no se encontró ese circuito en el código revisado.

## Datos y acciones pendientes

- Correo público de soporte y privacidad, identidad y domicilio profesional del responsable autorizados para publicación.
- Configuración del proveedor de correo y remitente verificado; entrega controlada a un buzón autorizado antes de dar el soporte por operativo.
- Cuenta de pruebas para completar registro/verificación, entrada, persistencia, recuperación, salida y eliminación de una cuenta dedicada. La titular no debe enviar contraseñas por chat.
- Plazos o criterios de conservación y garantías aplicables a la configuración efectiva de proveedores. Un texto genérico o un enlace al DPA del proveedor no confirma por sí solo esa configuración.

## Fuentes contrastadas

- AEPD, [derecho de información](https://www.aepd.es/derechos-y-deberes/conoce-tus-derechos/derecho-de-informacion): información básica en la recogida de datos y detalle del responsable, conservación, destinatarios y derechos.
- BOE, [RGPD, artículo 13](https://www.boe.es/buscar/doc.php?id=DOUE-L-2016-80807): información que debe facilitarse al obtener datos de la persona.
- Clerk, [DPA](https://clerk.com/legal/dpa): responsabilidades contractuales sujetas a la configuración; no se ha modificado ni aceptado un contrato.
- TradingView, [información de widgets](https://www.tradingview.com/widget-docs/faq/general/): datos técnicos del proveedor.
- Clerk, [correos y teléfonos de prueba](https://clerk.com/docs/guides/development/testing/test-emails-and-phones): las verificaciones reservadas en desarrollo no acreditan entrega de correo ni acceso de una cuenta real en producción.

Esta revisión técnica no presenta la cuenta, el soporte ni la política definitiva como terminados mientras falten esas comprobaciones y datos.
