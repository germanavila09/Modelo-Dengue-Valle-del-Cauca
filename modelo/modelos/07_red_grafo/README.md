# 07 · Red sobre el grafo de vecinos (exploratoria)

**Estado:** pendiente.

## Qué es
Red neuronal sobre el grafo de vecindad municipal (93 conexiones, 4,4 vecinos en promedio). Exploratoria: solo se publica si supera a la combinación en la validación común.

## Cómo se evaluará
Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio. Se compara contra la referencia, la v1.0 y la combinación.

## Archivos esperados
- `red_grafo.py`, `red_grafo.ipynb`
