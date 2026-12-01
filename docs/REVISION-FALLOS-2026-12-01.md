# Revisión de MomentumVelo · 1 de diciembre de 2026

## Estado contrastado

PR #45 se integró el 29/11. Vercel sirve producción `88d337ad5984e9723fe344aee7df5af94f888e1a` con estado READY y los dominios `momentumvelo.app` y `momentum-velo.vercel.app`. El informe anterior que describía PR #45 como pendiente ya no reflejaba esa publicación.

Hoy se comprobaron 19 respuestas HTTP: inicio, las dos entradas de cuenta, mercados, Pulse, radar, panel, práctica, comparador, resultados, centro de operaciones, ayuda, eliminación, legal, retorno, cancelación, página sin conexión, manifiesto y asociación Android. Todas respondieron 200. Esto no acredita una cuenta completa ni todas las operaciones de las herramientas.

En navegador se observó la ficha individual de Apple y su integración de TradingView. El componente real de inicio de sesión de Clerk muestra «Correo electrónico» y «Continuar». No se introdujeron credenciales ni se completó el acceso. La configuración pública confirma Clerk directo, modo live y `premiumSalesEnabled:false`. `/api/contact` responde `available:false`. La asociación Android devuelve cuatro certificados sin redirección. Vercel no devuelve grupos de errores de servidor en la ventana de 24 horas consultada.

## Fallo reproducido y corrección

Desde la ficha de Apple, «Mis favoritos y notas» abría la vista general con Nvidia seleccionado. La ficha individual ocultaba toda la sección de seguimiento: no permitía editar directamente la nota del activo de la ficha. Abrir una nota desde la lista general cambiaba el gráfico dentro de esa misma página, sin una ruta propia para conservar la selección y la sección al recargar.

La ficha individual incorpora su nota y el enlace «Mi nota de este activo». Solo muestra el editor del activo seleccionado; la lista de otros activos permanece en la vista general. El enlace a todos los favoritos se identifica por separado. Se conserva la copia de seguridad disponible desde el editor. Abrir una nota guardada navega a `/mercados?activo=…#seguimiento`; la normalización de la URL y la recarga mantienen el activo y el ancla. Un símbolo no disponible oculta el editor y no ofrece la nota de Nvidia como sustituto. La caché pública pasa a v10 para renovar juntos los recursos modificados.

## Validación local

- `npm ci --ignore-scripts`, `npm run check` y `git diff --check`: correctos.
- 229/229 pruebas, sin fallos ni casos omitidos. La base actual tenía 222.
- Cinco pruebas nuevas ejecutan `mercados.js` con un DOM y almacenamiento controlados: selección y persistencia de la nota, apertura de una nota sin favorito, conservación de la nota al retirar el favorito, error de guardado y reintento, y símbolo no disponible.
- Dos pruebas nuevas comprueban las rutas de notas, la recarga, los alias y la restricción a secciones internas previstas.

Las pruebas controladas no equivalen a un teléfono Android ni a una cuenta real. La verificación de navegador de la candidata y su publicación se registrarán con sus identificadores una vez completadas.

## Cierre pendiente

1. Cuenta real: registro, correo de verificación, entrada, persistencia, recuperación y salida; eliminación de una cuenta dedicada cuando esté expresamente preparada para esa prueba.
2. Soporte y privacidad: correo público autorizado, buzón receptor y remitente operativo, datos del responsable y condiciones de conservación confirmadas. No publicar datos personales tomados del perfil.
3. Google Play: revisar el estado actual de ficha, declaraciones, acceso para revisores, capturas, distribución y pruebas exigidas; instalar desde el canal de Play y comprobar la TWA. El borrador y los certificados publicados no acreditan el recorrido completo.
4. Funciones pendientes de producto: IA, avisos con la app cerrada y datos autorizados para el motor propio de acciones e índices. Premium permanece cerrado mientras no se validen las funciones ofrecidas y el circuito comercial.

No se han cambiado credenciales, claves de firma, cuentas de inversión ni cobros.
