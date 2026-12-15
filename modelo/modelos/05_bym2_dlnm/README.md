# 05 · Bayesiano espacio-temporal BYM2 + DLNM

**Estado:** pendiente.

## Qué es
Modelo jerárquico con efecto espacial BYM2 sobre la vecindad de los 42 municipios y modelos de rezago distribuido no lineal (DLNM) para clima y El Niño. Aporta estructura espacial explícita e incertidumbre bayesiana.

## Cómo se evaluará
Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio. Se compara contra la referencia, la v1.0 y la combinación.

## Archivos esperados
- `bym2_dlnm.py`, `bym2_dlnm.ipynb`
