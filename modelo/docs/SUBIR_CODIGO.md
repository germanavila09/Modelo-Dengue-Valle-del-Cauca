# Cómo subir el código desde el equipo de trabajo

El código de los modelos entrenados está en `E:\laboratorio_TerrarIA\observatorios\geosalud\modelo\`. Esta rama (`modelo/estructura-modelos`) ya trae la estructura y la documentación; falta copiar los scripts.

1. En el equipo de trabajo, abre PowerShell en la carpeta del repositorio local (la copia de este repositorio), y trae la rama:
   ```powershell
   git fetch origin
   git checkout modelo/estructura-modelos
   ```
2. Copia los archivos a su carpeta, sin datos:
   - `datos/panel_base.py`, `datos/panel_clima.py`
   - `comun/*.py`
   - `modelos/01_referencias/*`, `modelos/02_regresion_conteo/*`, `modelos/03_xgboost/*` (`.py` y `.ipynb`; **limpia las salidas de los notebooks** si muestran datos por municipio-semana)
   - `pronostico/publicar_pronostico.py`, `pronostico/exportar_pronostico.py`
   - `requirements.txt`, `environment.yml`, `preparar_ambiente.bat`, `MODELOS.md`
   - Conserva los `README.md` de esta rama o fusiónalos con los tuyos.
3. Revisa que no entre nada de datos:
   ```powershell
   git status
   git diff --cached --stat
   ```
   No deben aparecer `.parquet`, `.xlsx`, `.csv`, `.pkl`, `.json` de modelos ni `.env`.
4. Sube:
   ```powershell
   git add modelo
   git commit -m "modelo: código de los pilotos 01-03 (corte SE 46/2026)"
   git push
   ```
5. Abre o actualiza el pull request de `modelo/estructura-modelos` hacia `main`.

Para limpiar salidas de notebooks: `jupyter nbconvert --clear-output --inplace modelos/*/*.ipynb`.
