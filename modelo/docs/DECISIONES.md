# Decisiones del modelo de dengue (versión 1)

Tomadas paso a paso entre el 25 y el 26 de noviembre de 2026. Base: `public.modelo_dengue` (servidor obssalud), corte SE 46 de 2026.

| Paso | Decisión |
|---|---|
| 1. Unidad de análisis | Municipio × semana epidemiológica (42 municipios). Las celdas (hexágonos) quedan para una versión 2. |
| 2. Variable a predecir | Solo ficha 210 (dengue), igual que el canal endémico y la clasificación de la Circular 013: casos por municipio de procedencia y semana de inicio de síntomas, semanas 1 a 52; se excluyen procedencia fuera del Valle, códigos de municipio inválidos y la semana 53. |
| 3. Clima | Satelital con Google Earth Engine, semanal, ponderado por población (GHSL 2020): lluvia CHIRPS + GSMaP (semanas recientes), temperatura y humedad ERA5-Land, temperatura de superficie y NDVI MODIS. |
| 3b. El Niño | RONI (índice oficial de NOAA desde febrero de 2026) con el último valor publicado al cierre de cada semana; ONI v6 como alternativa. |
| 4. Años de entrenamiento | 2019–2026, con 2024 incluido (marcado como año epidémico). 2017–2018 excluidos (sin depurar). |
| 5. Entomología | No entra en la versión 1; se prueba después como rezago mensual con marca de «sin dato». |
| 6. Horizonte | 1 a 4 semanas, con cuantiles (formato `pronostico-data.js`). |
| 7. Ceros | Se conservan (son semanas reales sin casos). Un solo modelo para los 42 municipios; evaluación por tamaño de municipio. |
| 8. Retraso de notificación | Las variables se arman con lo notificado al cierre de cada semana de origen (vintage), no con los casos finales. |
| 9. Modelos | 01 referencias; 02 regresión de conteo; 03 XGBoost; luego combinación, BYM2 + DLNM, MGWR (explicativo) y red sobre el grafo de vecinos (exploratoria). |
| 10. Organización del código | Cada modelo en `modelo/modelos/NN_nombre/` con README + script `.py` + notebook; piezas compartidas en `comun/`, paneles en `datos/`, publicación en `pronostico/`. Ambiente `.venv` con Python 3.12. |
| 11. Pronóstico publicado | Tres modelos en GeoSalud (v1.0, XGBoost y combinación) con selector; por defecto la v1.0. |
| 12. Intervalos | Niveles 50/80/90/95 %, 9 cuantiles; el ancho se calibra con los errores fuera de muestra, con el mismo método para los tres modelos. |

## Definición de caso en el observatorio
- Canal endémico, clasificación municipal y pronóstico: ficha 210.
- Cifras e incidencia que muestra GeoSalud: 210 + 220.

## Datos: lo que se sabe
- Panel: 17.220 municipio-semanas; cerca de la mitad en cero; Cali concentra el 46 % de los casos y 5 municipios el 69 %.
- Retraso de notificación (ficha 210): al cierre de una semana se conoce ~37 % de sus casos; la anterior ~88 %; dos atrás ~95 %; tres atrás ~97 %.
- Clima IDEAM insuficiente (19 de 42 municipios, mensual, con huecos) → clima satelital.
- CHIRPS llega con ~7 semanas de atraso → se completa con GSMaP v8 ajustado por municipio. Lluvia de ERA5-Land descartada. Temperatura ERA5-Land con sesgo frío: se usa en anomalías (climatología 2019–2025).

## Regla de prioridad en GeoSalud
Alta si P(superar el límite superior del canal en alguna de las 4 semanas) ≥ 80 %, o ≥ 50 % estando en brote; media si ≥ 50 % o en alerta/brote; si no, vigilancia rutinaria.
