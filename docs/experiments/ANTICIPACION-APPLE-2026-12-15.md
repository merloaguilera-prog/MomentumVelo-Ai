# Primera evaluación histórica: hipótesis sin evidencia útil

Fecha: 15 de diciembre de 2026. Reglas congeladas antes de ejecutar; no se han reajustado después de observar el resultado.

Fuente de datos de ejemplo: Plotly datasets, `finance-charts-apple.csv`, revisión `6a88de1c9a95f0019566d3b568eb26444feda686`:
https://raw.githubusercontent.com/plotly/datasets/6a88de1c9a95f0019566d3b568eb26444feda686/finance-charts-apple.csv

506 cierres de Apple, del 17/02/2015 al 16/02/2017. Se toman Date, AAPL.Close y AAPL.Volume, sin usar indicadores precalculados del CSV. SHA256 de la copia fuente: `24c7604edfd5afe862ddb9f9535e2fd7351f43711bfc442bca52055e15e37bcd`.

Se reserva el último 30 % por fecha, desde 13/07/2016. Con las reglas iniciales (20 cierres, cercanía 1 %, volumen 1,5 veces, objetivo 3 % en 5 cierres), aparece UNA señal: subida el 16/09/2016 a cierre 114,919998; no alcanza el objetivo en los cinco cierres siguientes. Resultado: 0 aciertos, 1 fallo, 0 pendientes. La comparación siempre subida/siempre bajada en esa misma fecha tampoco alcanza objetivo. No se calcula rentabilidad.

**Conclusión: esta regla no acredita utilidad y no debe activarse como detector validado.** Un solo caso no estima una tasa de acierto general ni demuestra que sea imposible anticipar movimientos. Se trata de un conjunto de ejemplo antiguo, un único activo y cierres sin ajuste explícito de operaciones corporativas; no cubre los mercados actuales ni las alertas intradía. Es una primera comprobación reproducible, no una validación para invertir.

Resultado completo: `apple-2015-2017-anticipation.json`. Para reproducir, transformar las tres columnas indicadas a `date,close,volume` y ejecutar `node scripts/evaluate-anticipation.cjs archivo.csv`. No cambiar parámetros para mejorar este resultado. La siguiente hipótesis necesitará un tramo nuevo que no se haya usado para diseñarla y un universo de activos predefinido.
