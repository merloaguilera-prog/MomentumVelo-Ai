# Investigación de anticipación: cobertura y primera hipótesis rechazada

## Resultado reproducible

Sin modificar los parámetros originales: ventana 20 cierres, cercanía al extremo 1 %, volumen relativo 1,5, objetivo 3 % en 5 cierres. Último 30 % de cada serie reservado cronológicamente. Conjuntos antiguos de ejemplo, no un universo representativo ni datos en directo.

| Serie | Cierres | Periodo completo | Señales resueltas | Aciertos del objetivo | Fallos |
| --- | ---: | --- | ---: | ---: | ---: |
| Apple | 506 | 2015-02-17 a 2017-02-16 | 1 | 0 | 1 |
| Oracle | 754 | 2012-01-03 a 2014-12-31 | 2 | 0 | 2 |
| Yahoo | 754 | 2012-01-03 a 2014-12-31 | 1 | 0 | 1 |

**La primera hipótesis no acredita utilidad y queda excluida de activación comercial.** Cuatro fallos no demuestran imposibilidad de anticipar; tampoco justifican ajustar parámetros hasta obtener un resultado positivo en estas mismas muestras.

## Medir lo que no se detecta

El evaluador anterior examina ventanas posteriores a las señales y cuenta sus fallos. El nuevo `anticipation-audit.js` añade un segundo circuito: fechas de origen fijas, separadas por cinco cierres; sus ventanas futuras no se solapan y se eligen sin consultar señales ni resultados. En cada origen se evalúan dos objetivos independientes, subida/caída del 3 % en alguno de los próximos cinco cierres, frente al cierre de origen. Se informa TP, FP, FN y TN por dirección; precisión y sensibilidad quedan null cuando su denominador no existe.

| Serie | Ventanas fijas | Objetivos de subida sin aviso en ese origen | Objetivos de caída sin aviso en ese origen |
| --- | ---: | ---: | ---: |
| Apple | 30 | 6 | 2 |
| Oracle | 45 | 5 | 4 |
| Yahoo | 45 | 17 | 13 |

No hay avisos en esos orígenes fijos; por tanto la precisión queda null, no 100 %, y la sensibilidad es cero. Las cuatro señales de la tabla anterior ocurrieron en fechas diferentes a las del muestreo fijo. Son dos auditorías con denominadores distintos; no se suman ni se usan para afirmar que se cubren todos los giros del mercado. Tampoco se transforma alcanzar un cierre objetivo en beneficio ejecutable.

Resultado completo: `multi-asset-audit-2026-12-15.json`. El CLI de CSV incluye ahora ambas auditorías.

## Fuentes y transformaciones

Apple: la revisión y hash figuran en ANTICIPACION-APPLE-2026-12-15.md.

Oracle y Yahoo: fixtures públicos del proyecto Backtrader, revisión `6b7011d4b6b583c7c75dc37aed6be72c4992ee54`:
- https://raw.githubusercontent.com/mementum/backtrader/6b7011d4b6b583c7c75dc37aed6be72c4992ee54/datas/orcl-1995-2014.txt
- https://raw.githubusercontent.com/mementum/backtrader/6b7011d4b6b583c7c75dc37aed6be72c4992ee54/datas/yhoo-1996-2015.txt

Selección temporal fijada antes de calcular: años completos 2012–2014 en ambas series. Se convierten Date, Close y Volume a date,close,volume y se añade symbol. No se optimizan límites ni reglas después del resultado. SHA256 de las copias fuente: Oracle `352b9e0985969d2eb27bfbf65049da3c68fd2a5eebc2d43bec7ccfe553521253`; Yahoo `a713d3e946e5e604a7441d7ff7660f027f98759fe2902c799afa1eeb5499a3c9`.

Límites: precios históricos de ejemplo sin verificación de reconstrucción punto en el tiempo, sin control completo de operaciones corporativas, selección retrospectiva de tres activos y sin licencia de redistribución comercial acreditada. No se incorporan las cotizaciones crudas al producto público ni se presentan como validación actual.

## Investigación metodológica

Bailey, Borwein, López de Prado y Zhu, *The Probability of Backtest Overfitting*: https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf . La selección entre muchas variantes sobre los mismos históricos puede producir resultados aparentes que no se mantienen fuera de muestra. Esto fundamenta registrar variantes probadas y reservar datos nuevos; no se ha implementado su estimador PBO ni se atribuye al artículo la eficacia de esta regla.

La próxima comparación debe incluir una referencia sencilla y evaluar en periodos posteriores a los usados para entrenar/seleccionar. La precisión sobre alertas y la sensibilidad sobre objetivos no son rentabilidad. Los intervalos diarios actuales tampoco prueban minutos de antelación.

## Protocolo siguiente, antes de consultar nuevos resultados

1. Fijar universo y fuentes antes de descargar: acciones de varios sectores y activos retirados, con históricos ajustados y disponibilidad real de cada dato. No seleccionar solo ganadores actuales. Separar datos diarios de intradía.
2. Definir objetivos y costes por adelantado. Mantener separación entre objetivos de movimiento y evaluación de una estrategia ejecutable con entrada posterior, deslizamiento, comisiones y pérdida adversa.
3. Comparar una referencia de dirección persistente, un modelo lineal entrenado con datos anteriores y una alternativa no lineal pequeña. Registrar todas las variantes; ninguna se elegirá por el mejor resultado de estas tres muestras ya observadas.
4. Dividir por fechas en desarrollo, selección y prueba final nueva. Purgar horizontes de etiquetas que crucen fronteras. Calcular normalización y selección de variables solo con entrenamiento.
5. Publicar por activo y periodo precisión, sensibilidad, falsas alarmas, movimientos omitidos y antelación. Probabilidades solo después de calibración fuera de muestra. Sin suficiente soporte, abstenerse de una afirmación de eficacia.
6. Si una alternativa supera referencias de forma consistente, registrarla en simulación prospectiva antes de enviar alertas comerciales. No hay una garantía de detectar todas las subidas y bajadas.

No se ha entrenado todavía ese modelo comparativo, contratado un feed ni activado el detector público. Este avance aporta evidencia negativa verificable y un evaluador que evita ocultar movimientos omitidos.

## Línea de investigación intradía

DeepLOB (Zhang, Zohren y Roberts), https://arxiv.org/abs/1808.03668v6, estudia clasificación de movimientos usando libro de órdenes y redes convolucionales/recurrentes, con evaluación fuera de muestra en instrumentos concretos. Es una ruta a estudiar para alertas a corto plazo; necesita datos de profundidad y una evaluación propia. No se ha implementado DeepLOB, adquirido ese feed ni trasladado sus resultados a MomentumVelo. Un modelo preentrenado tampoco evita por sí mismo la filtración temporal ni acredita rentabilidad tras costes.
