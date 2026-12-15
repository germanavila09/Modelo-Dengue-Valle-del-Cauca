# 04 · Combinación v1.0 + XGBoost

**Estado:** se calcula dentro de `pronostico/publicar_pronostico.py` (promedio simple de las medias μ). Falta formalizarla como modelo propio con su validación.

## Resultados (corte SE 46/2026)
- Con la validación del modelo 03: **WIS 2,32**, −5 % frente a la v1.0; mejora o empata en todos los años (2023: 2,43 vs 2,57; 2024: 6,77 vs 7,17), horizontes y tamaños. Con clima: 2,37.
- Con el método publicado: **WIS 2,31** (−7 % vs v1.0, −11 % vs referencia). Cobertura del 80 % en el Valle: 86 %.

Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio.

## Pendiente
- [ ] Mover la combinación a `combinacion.py` con su notebook.
- [ ] Decidir si queda como modelo por defecto en GeoSalud (`DEFECTO = 'comb'`).
- [ ] Probar pesos distintos al promedio simple (con cuidado de no sobreajustar).
