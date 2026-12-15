# Bitácora de cortes

Una entrada por cada actualización del modelo: corte de datos, qué se cambió, desempeño y pronóstico publicado.

## Corte SE 46 de 2026 (26 de noviembre de 2026)
- **Datos:** `public.modelo_dengue` hasta SE 46/2026; SE 45–46 en parte del complemento de `dengue_m` (procedencia imputada por residencia) hasta el siguiente corte del SIVIGILA.
- **Cambios:** se corrigió en `datos/panel_base.py` el llenado de `se_h` y `hist_h` para el pronóstico vigente (antes quedaban vacíos y recortaban el pronóstico del XGBoost a ~0,4 del ritmo actual).
- **Validación (WIS, método publicado):** referencia 2,59 · v1.0 2,49 · XGBoost 2,49 · combinación 2,31.
- **Cobertura del 80 % (Valle):** v1.0 84 % · XGBoost 90 % · combinación 86 %.
- **Pronóstico publicado (SE 47–50), casos esperados en el Valle en 4 semanas:** v1.0 1.822 (80 %: 1.199–2.508) · XGBoost 1.926 · combinación 1.874. Modelo por defecto: v1.0.
- **Alerta:** en las 6 semanas evaluadas más recientes los casos del Valle quedaron por encima del intervalo (4–5 de 6 sobre el 95 %). Con casos en ascenso el modelo se queda corto → recalibrar.

## Corte SE 48 de 2026 (pendiente)
- [ ] Cargar el corte nuevo del SIVIGILA a `public.modelo_dengue`
- [ ] Reconstruir paneles hasta SE 48 (vintage) y extender clima y RONI
- [ ] Evaluar los pronósticos de la SE 46 contra lo observado en SE 47–48
- [ ] Recalibrar intervalos con los errores nuevos
- [ ] Publicar SE 49–52 en GeoSalud y decidir el modelo por defecto
