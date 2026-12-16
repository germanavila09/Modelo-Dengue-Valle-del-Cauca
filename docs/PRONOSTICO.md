# Pronóstico en GeoSalud: contrato de datos

GeoSalud ya tiene el lugar para el análisis predictivo. Cuando el modelo produzca resultados, basta con
generar `frontend/pronostico-data.js` con `scripts/exportar_pronostico.py`; las secciones lo detectan solas:

| Sección | Qué muestra con pronóstico |
|---|---|
| **Predicción** (`prediccion.html`) | Tendencia y pronóstico en una sola sección: mapa de prioridad (o situación de hoy) de los 42 municipios, submódulos Valle del Cauca / municipio, ficha con nivel hoy → próximas 4 semanas, gráfico semana a semana (canal endémico + pronóstico), gráfico de todo el periodo (2019 a hoy + validación + pronóstico), tabla de priorización y, plegado, modelos, confiabilidad y método. Escala única: los 4 niveles de la Circular 013. Hoy = clasificación oficial; próximas 4 semanas = **nivel proyectado** (99 escenarios con los cuantiles del pronóstico + la misma regla de `src/canal_endemico.py`; nivel más alto con probabilidad ≥ 50 % en alguna semana; la SE incompleta se corrige por retraso), que es la prioridad |
| Municipios (sala) | Panel de pronóstico del municipio y probabilidad de superar el límite superior |
| Situación | Columna «Prob. de superar el límite (próx. 4 SE)» en la tabla de clasificación |

Sin el archivo, esas piezas no aparecen (Predicción muestra «todavía no hay un pronóstico publicado» y conserva la tendencia). Nada más cambia.

**Pronóstico vigente:** lo publica `modelo/pronostico/publicar_pronostico.py` (ver su README y `modelo/MODELOS.md`).
Desde el 26-11-2026 publica **tres modelos** en el mismo archivo: la versión 1.0 (regresión de conteo en municipios
< 150 mil hab. + últimas semanas corregidas en los ≥ 150 mil, publicada por defecto), XGBoost y la combinación de los
dos. El elegido en la sección Predicción se recuerda en el navegador y lo usan todas las secciones.

## Qué debe predecir el modelo

- **Evento:** solo ficha `210` (dengue), igual que el canal endémico y la clasificación de la Circular 013, para poder comparar con el límite superior.
  Casos por municipio de procedencia y semana de inicio de síntomas, semanas 1 a 52; se excluyen procedencia fuera del Valle, códigos de municipio inválidos y la semana 53.
  Las cifras e incidencia del observatorio siguen sumando 210 + 220; el pronóstico y el canal no.
- **Unidad:** casos por **municipio de procedencia** y **semana epidemiológica de inicio de síntomas**.
- **Fuente de entrenamiento:** `public.modelo_dengue` (base depurada INS 2019–2025 + SIVIGILA 2026).
  La semana más reciente está incompleta por el retraso de notificación: el modelo debe corregirla
  (nowcasting) o arrancar desde la semana anterior.
- **Horizonte:** el formato admite 1 a 12 semanas; los modelos actuales publican 1 a 4.
- **Cuantiles** (al menos 0.025, 0.25, 0.5, 0.75 y 0.975; se aceptan más).
- **Opcional:** probabilidad de superar el límite superior del canal en cada semana pronosticada (`p_ls`).

## Archivo de entrada del exportador (CSV, formato largo)

| Columna | Ejemplo | Descripción |
|---|---|---|
| `cod_mun` | `76147` | DIVIPOLA de 5 dígitos; `76` para el total departamental |
| `anio_origen`, `se_origen` | `2026`, `45` | Última semana de datos usada para entrenar/pronosticar |
| `horizonte` | `1`…`12` | Semanas hacia adelante |
| `anio`, `se` | `2026`, `46` | Semana pronosticada |
| `cuantil` | `0.5` | Nivel del cuantil (texto o número) |
| `valor` | `183.4` | Casos pronosticados para ese cuantil |
| `p_ls` | `0.82` | (Opcional) probabilidad de superar el límite superior en esa semana |

## Salida: `frontend/pronostico-data.js`

```js
var PRONOSTICO = {
  meta: { modelo, version, generado, datos_hasta: {anio, se}, evento: '210', unidad: 'casos',
          cuantiles: [...], horizonte_max, validacion: {...} },        // validación: WIS, cobertura, etc.
  series: { '76147': { anio: [...], se: [...], q: {'0.025': [...], '0.5': [...], ...}, p_ls: [...] },
            '76': { ... } }                                              // '76' = Valle del Cauca
};
```

## Uso

```
python scripts/exportar_pronostico.py --csv salidas/pronostico_SE45.csv --modelo "XGBoost cuantílico" --version 0.1 ^
       --validacion salidas/validacion.json
```

**Varios modelos** (selector de la sección Predicción):

```
python scripts/exportar_pronostico.py --modelos resultados/pronostico_modelos.json
```

El manifiesto lista los modelos: `{"defecto": "v10", "orden": ["v10", "xgb", "comb"], "contexto": {...},
"modelos": [{"id", "corto", "nombre", "version", "descripcion", "csv", "validacion", "detalle"}, …]}`. Cada CSV se
valida igual que con `--csv`, y todos deben tener la misma semana de origen. El resultado:

```js
var PRONOSTICO = {
  meta, series, explicacion, historial,          // los del modelo por defecto (compatibilidad)
  contexto, modelo_defecto: 'v10', orden: ['v10', 'xgb', 'comb'],
  modelos: { v10: { meta, series, explicacion, historial }, xgb: {...}, comb: {...} }   // meta incluye id, corto, descripcion
};
```

`geosalud-comun.js` copia al nivel superior el modelo elegido (`localStorage` `geosalud_modelo_pron`) antes de que
cargue cada sección, así ninguna sección necesita saber que hay varios modelos.

Opcional: `--detalle <json>` agrega al archivo las llaves `explicacion` (por municipio: método, ritmo actual,
esperados en 4 semanas, cambio, factores de la regresión o contribuciones SHAP de XGBoost), `contexto` (El Niño, completitud, avisos de datos) e
`historial` (pronóstico a 2 semanas frente a lo observado en el Valle), que usa la sección Predicción.

El exportador valida que los cuantiles no se crucen, que los códigos sean municipios del Valle y que
los horizontes sean consecutivos; si algo falla, no escribe el archivo.
