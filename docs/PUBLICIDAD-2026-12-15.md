# Publicidad solo en la versión gratuita

Primera integración: patrocinio directo de texto en Inicio. Una empresa puede contratar ese espacio con la titular; el código no vende campañas ni recauda el pago. No se han inventado anunciantes ni ingresos. Está desactivado por defecto y no genera peticiones de publicidad cuando el acceso gestionado falla.

Premium/Pro no recibe campañas. El servidor comprueba el plan con Clerk; no utiliza un plan de localStorage ni parámetros de URL. También excluye cuentas de plan desconocido, eliminación en curso y transiciones de suscripción. Un visitante sin sesión puede ver el patrocinio una vez resuelta la inicialización de Clerk. Los cambios de sesión ocultan el espacio mientras se vuelve a verificar.

Solo Inicio incorpora un bloque estático separado de herramientas y señales. Radar, gráficos, alertas, acceso y Pulse no incorporan anuncios. No hay ventanas emergentes, reproducción automática, SDK de publicidad, píxeles, cookies publicitarias ni registro de impresiones/clics. El enlace se marca como patrocinado y no envía Referer. Texto mediante textContent. URL HTTPS sin credenciales, puertos especiales, fragmentos o consultas.

## Activación pendiente

1. Conseguir y aprobar una campaña pagada y su destino. No se ha contactado a terceros.
2. Configurar SPONSORSHIP_NAME, SPONSORSHIP_TEXT, SPONSORSHIP_URL y SPONSORSHIP_ENABLED=true en Vercel. La URL debe ser HTTPS y no llevar parámetros de seguimiento.
3. Verificar en producción visitante, cuenta gratuita, cuenta Premium y cambios de sesión. La primera integración aún no se ha probado con una cuenta Premium real.
4. Confirmar las declaraciones de publicidad de Play antes de distribuir un Android que muestre campañas; actualizar la información legal si cambia el tratamiento efectivo.

No se ha integrado AdSense ni AdMob. Si se elige una red, faltarán cuenta aprobada, identificadores, consentimiento certificado y pruebas específicas. No basta con activar esta variable para servir anuncios de Google. Fuente oficial: https://support.google.com/adsense/answer/13554116

El motor de anticipación y las alertas con la aplicación cerrada siguen pendientes. Esta integración publicitaria no acredita avances en predicción ni ingresos reales.
