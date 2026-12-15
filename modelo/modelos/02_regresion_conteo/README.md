# 02 · Regresión de conteo (binomial negativa) → versión 1.0

**Estado:** piloto entrenado (corte SE 46/2026). Es el modelo publicado por defecto en GeoSalud (`DEFECTO = 'v10'`).

## Cómo se entrenó
1. **Datos:** panel municipio × semana de origen (`panel_xgb_base.parquet`): 42 municipios × 398 semanas = 16.716 filas; 16.128 con los 4 objetivos. Objetivo: casos de la ficha 210 por municipio de procedencia y semana de inicio de síntomas, 1 a 4 semanas adelante. Años 2019–2026, con 2024 marcado como año epidémico.
2. **Modelo:** regresión binomial negativa sobre los casos futuros. Lo que más pesa: casos de las últimas 4–8 semanas, casos de los municipios vecinos y del Valle; las semanas sin casos bajan la predicción (−32 % por desviación estándar).
3. **Variantes probadas:**
   | Variante | WIS | Relativo a la referencia |
   |---|---|---|
   | Solo casos | 2,68 | 1,06 |
   | Casos + clima | 2,94 | 1,16 |
   El clima en forma lineal no ayudó (variables muy correlacionadas, efectos inestables).
4. **Por tamaño:** mejora en municipios < 150 mil hab. (relativo 0,89–0,97) y empeora en los ≥ 150 mil (1,23; se pasa en el pico de 2024 en Cali).
5. **Versión 1.0 = selección por tamaño:** regresión de conteo (solo casos) en municipios < 150 mil hab. y «últimas semanas» corregidas en los ≥ 150 mil (Cali, Palmira, Buenaventura, Tuluá, Jamundí). El corte de 150 mil se eligió con la misma validación, así que la ventaja real puede ser menor.
6. **Intervalos:** dispersión de la binomial negativa estimada por máxima verosimilitud con los errores fuera de muestra, por grupo de tamaño × horizonte (Valle: por horizonte). Niveles 50/80/90/95 %, 9 cuantiles.

## Resultados (corte SE 46/2026)
- **WIS 2,44** frente a 2,54 de la referencia (−4 %).
- Cobertura dejando un año fuera, Valle: 50 → 54 %, 80 → 84 %, 90 → 91 %, 95 → 94 % (bien calibrado). Municipios: 79 / 93 / 96 / 98 % (sobrecobertura por conteos pequeños).

Validación común de `comun/`: por años 2022–2026 (entrena con los años anteriores), horizontes 1–4, WIS + error absoluto + cobertura 50/95 %, desagregado por tamaño de municipio.

## Pendiente
- [ ] Recalibrar intervalos con los cortes nuevos (en las últimas 6 semanas evaluadas el Valle quedó por encima del intervalo).
- [ ] Revisar el corte de 150 mil hab. con datos nuevos.

## Archivos esperados
- `regresion_conteo.py`, `regresion_conteo.ipynb` (copiar desde el equipo de trabajo)
