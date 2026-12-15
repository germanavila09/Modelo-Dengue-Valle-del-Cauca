# 06 · MGWR (explicativo)

**Estado:** pendiente.

## Qué es
Regresión geográficamente ponderada multiescala para ver cómo cambia la relación de los casos con clima y condiciones sociales entre municipios. Es explicativo, no de pronóstico.

## Cómo se evaluará
Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio. Se compara contra la referencia, la v1.0 y la combinación.

## Archivos esperados
- `mgwr.py`, `mgwr.ipynb`
