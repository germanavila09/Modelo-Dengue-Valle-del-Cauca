# 03 · XGBoost

**Estado:** piloto entrenado (corte SE 46/2026). Publicado en GeoSalud como alternativa a la v1.0.

## Cómo se entrenó
1. **Datos:** el mismo panel que la v1.0 más el de clima (`panel_xgb.parquet`: +46 variables de clima satelital, El Niño y fijas; el clima entra hasta t−1). Un solo modelo para los 42 municipios; los ceros se conservan.
2. **Objetivo y parámetros:** Tweedie (potencia 1,3), profundidad 3, tasa de aprendizaje 0,05.
3. **Offset = log(ritmo reciente corregido + 0,2):** los árboles aprenden **cuánto multiplicar «las últimas semanas»**, en vez de partir de la población. Sin ese punto de partida daba WIS 3,3, porque los árboles no extrapolan a epidemias mayores que las del entrenamiento.
4. **Validación interna:** con los 2 últimos años del entrenamiento se eligen el número de árboles (parada temprana) y la dispersión binomial negativa fuera de muestra por tamaño de municipio, de donde salen los intervalos.
5. **Interpretación:** SHAP (`pred_contribs`). El Niño (RONI) es la 6.ª variable más importante y sube los casos.

## Resultados (WIS, 41.748 pronósticos, corte SE 46/2026)
| Variante | WIS |
|---|---|
| XGBoost solo casos | 2,48 |
| XGBoost con clima | 2,46 |
| v1.0 (comparación) | 2,44 |

Solo, empata con la v1.0: gana en ciudades grandes, 2024 y 2026; pierde en 2023. El clima no aporta en el total. Cobertura del 80 % en el Valle: 90 % (intervalos más anchos de lo necesario).

Hiperparámetros, offset y variante se eligieron con la misma validación: la ventaja real puede ser algo menor.

Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio.

## Pendiente
- [ ] Recalibrar intervalos (están más anchos de lo necesario en el Valle).
- [ ] Probar el clima con otra forma (rezagos agregados, interacción con El Niño) antes de descartarlo.

## Archivos esperados
- `xgboost_dengue.py`, `xgboost_dengue.ipynb` (copiar desde el equipo de trabajo)
