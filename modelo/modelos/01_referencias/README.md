# 01 · Referencias

**Estado:** hecho. Es el punto de comparación de todos los modelos.

## Qué son
- **«Últimas semanas» corregida por retraso:** el ritmo reciente de casos de cada municipio, corregido por la fracción aún no notificada (al cierre de una semana se conoce ~37 % de sus casos; la anterior ~88 %; dos atrás ~95 %; tres atrás ~97 %).
- **Promedio histórico:** lo habitual para esa semana del año.

## Resultados (corte SE 46/2026)
| Referencia | WIS |
|---|---|
| Últimas semanas (corregida) | **2,54** — la referencia a vencer |
| Promedio histórico | 8,76 |

Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio.

## Archivos esperados
- `referencias.py`, `referencias.ipynb` (copiar desde el equipo de trabajo)
