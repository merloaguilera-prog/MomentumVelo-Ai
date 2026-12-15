# Localización y primer experimento de anticipación

## Lo que existe

- `radar-core.js`: variaciones observadas de BTC, ETH y SOL, usando ventanas de 60/300/900 segundos. No prevé el futuro.
- `detector-core.js`: CSV diarios, movimientos, caídas desde máximos, cruce de media y volumen. No prevé el futuro.
- `anticipation-core.js`: nuevo módulo experimental, sin conectar al público, que propone candidatos ANTES de superar el máximo/mínimo de cierres previos. No es un modelo entrenado, ni predicción demostrada, ni probabilidad de ganar.

## Hipótesis inicial verificable

Con al menos 20 cierres previos, cierre a menos de un 1 % del extremo del rango, movimiento de los últimos tres cierres hacia ese extremo y volumen de al menos 1,5 veces la media anterior, emitir un candidato direccional. La hipótesis se considera acertada si algún cierre posterior se mueve al menos 3 % en esa dirección en los siguientes cinco cierres. Son parámetros iniciales arbitrarios, pendientes de investigación y validación. No se afirma que sean óptimos.

La señal solo consulta información disponible hasta su fecha. La evaluación futura está separada; cuenta fallos y resultados pendientes. No cuenta horizontes solapados como observaciones independientes. Las pruebas sintéticas verifican el software; NO son evidencia de que anticipe la bolsa. Los cierres diarios no permiten evaluar alertas de minutos ni movimientos intradía. El plazo medido es número de cierres posteriores, no minutos de antelación.

## Cómo ejecutarlo

`node scripts/evaluate-anticipation.cjs historico.csv`

CSV con `date,close,volume`, un único activo y al menos 100 cierres diarios. Reutiliza el lector existente (máximo 1.000 filas). Reserva el último 30 % por fecha para evaluación, sin optimizar los parámetros con ese tramo. Devuelve cada señal con fecha, precio, objetivo, acierto/fallo/pendiente y cierres hasta objetivo; resumen con tasa de aciertos y errores y comparación con señalar siempre subida o siempre bajada en esas mismas fechas. Esta comparación condicionada a las fechas elegidas no mide todos los movimientos del mercado. Cero señales significa ausencia de evidencia, no éxito. Rentabilidad permanece `null`: no incorpora entradas ejecutables, costes, deslizamiento, disponibilidad de préstamo para cortos ni operaciones reales.

## Lo necesario para darle utilidad real

1. Datos históricos y en directo de acciones, con volumen, marcas temporales, ajustes corporativos y licencia de uso/redistribución adecuada. Alpaca es una ruta técnica candidata, no contratada ni integrada. API oficial: https://docs.alpaca.markets/us/reference/stockbars y https://docs.alpaca.markets/us/docs/historical-stock-data-1 . Revisar cobertura, retrasos y condiciones antes de elegirla.
2. Comparar contra reglas simples y periodos sin señales; separar por activo, volatilidad y régimen. Controlar sesgo de supervivencia y múltiples pruebas. Exigir suficientes casos y evaluación cronológica independiente.
3. Para minutos de anticipación, repetir con barras intradía y sus horarios, sin confundirlas con cierres diarios; validar latencia y mercado abierto.
4. Simulación prospectiva con señales guardadas antes del resultado, falsos avisos, movimientos no detectados, excursión adversa y costes. El porcentaje de aciertos de este módulo no basta para comercializarlo.
5. Servicio en servidor para vigilancia continua y entrega de notificaciones, permisos Android, duplicados, caducidad y reintentos. El radar actual solo funciona con página abierta.

No se ha contratado un proveedor, aceptado costes, conectado un bróker ni enviado señales de inversión. El experimento queda aislado del radar público y no cambia su descripción ni habilita cobros Premium.
