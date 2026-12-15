# Modelo de pronóstico de dengue — Valle del Cauca

Pronóstico semanal de casos de dengue (ficha 210) para los 42 municipios del Valle del Cauca y el total departamental, de 1 a 4 semanas adelante, con intervalos de predicción. Los resultados se publican en la sección **Pronóstico** de GeoSalud.

> Esta carpeta corresponde a `E:\laboratorio_TerrarIA\observatorios\geosalud\modelo\` en el equipo de trabajo. Los datos y resultados (`bd\modelo_dengue\`) **no** se suben al repositorio.

## Estado (15 de diciembre de 2026)

| # | Modelo | Carpeta | Estado |
|---|---|---|---|
| 01 | Referencias («últimas semanas», promedio histórico) | `modelos/01_referencias/` | Hecho (punto de comparación) |
| 02 | Regresión de conteo, binomial negativa → **versión 1.0** | `modelos/02_regresion_conteo/` | **Piloto entrenado** (corte SE 46/2026) |
| 03 | XGBoost (Tweedie con offset del ritmo reciente) | `modelos/03_xgboost/` | **Piloto entrenado** (corte SE 46/2026) |
| 04 | Combinación v1.0 + XGBoost | `modelos/04_combinacion/` | Calculada en la publicación; falta formalizarla |
| 05 | Bayesiano espacio-temporal BYM2 + DLNM | `modelos/05_bym2_dlnm/` | Pendiente |
| 06 | MGWR (explicativo) | `modelos/06_mgwr/` | Pendiente |
| 07 | Red sobre el grafo de vecinos (exploratoria) | `modelos/07_red_grafo/` | Pendiente |

Pendientes generales: actualizar los datos a la SE 48 de 2026, recalibrar los intervalos y registrar cada corte en `docs/BITACORA.md`.

## Paso a paso

| Paso | Dónde | Qué hace |
|---|---|---|
| 1. Panel base | `datos/panel_base.py` | Arma el panel municipio × semana de origen desde `public.modelo_dengue` con lo notificado al cierre de cada semana (vintage) y los 4 objetivos (h = 1..4) |
| 2. Clima y El Niño | `datos/panel_clima.py` | Suma 46 variables de clima satelital (GEE), RONI y fijas; el clima entra hasta t−1 |
| 3. Referencias | `modelos/01_referencias/` | Calcula la referencia a vencer |
| 4. Modelos | `modelos/NN_*/` | Cada modelo se entrena y valida con las piezas de `comun/` |
| 5. Validación común | `comun/` | Por años 2022–2026 (entrena con años anteriores), horizontes 1–4, WIS, error absoluto y cobertura, por tamaño de municipio |
| 6. Calibración de intervalos | `comun/` + cada modelo | Dispersión binomial negativa por máxima verosimilitud con errores fuera de muestra, por grupo de tamaño × horizonte |
| 7. Publicación | `pronostico/publicar_pronostico.py`, `pronostico/exportar_pronostico.py` | Entrena con todo, calibra, combina y exporta `pronostico-data.js` para GeoSalud |

Detalle de cada decisión: [`docs/DECISIONES.md`](docs/DECISIONES.md). Historial de cortes: [`docs/BITACORA.md`](docs/BITACORA.md).

## Estructura

```
modelo/
  README.md
  requirements.txt / environment.yml / preparar_ambiente.bat   (ambiente; copiar desde el equipo)
  datos/          paneles (panel_base.py, panel_clima.py)
  comun/          validación, métricas, calibración, retraso de notificación
  modelos/
    01_referencias/  02_regresion_conteo/  03_xgboost/  04_combinacion/
    05_bym2_dlnm/    06_mgwr/              07_red_grafo/
  pronostico/     publicar y exportar a GeoSalud
  docs/           DECISIONES.md, BITACORA.md, SUBIR_CODIGO.md
```

Cada modelo tiene su carpeta con `README.md` (qué es, cómo se entrena, resultados), su script `.py` y su notebook `.ipynb`.

## Ambiente

Python 3.12 en `.venv` creado con `preparar_ambiente.bat` (requirements.txt); kernel «GeoSalud modelo (Python 3.12)» para VS Code. `environment.yml` queda como alternativa con conda.

## Qué no se sube

Microdatos, paneles (`*.parquet`), bases (`*.xlsx`, `*.csv`), modelos serializados ni credenciales. Ver `.gitignore`.
