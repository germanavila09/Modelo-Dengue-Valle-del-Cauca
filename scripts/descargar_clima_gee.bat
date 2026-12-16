@echo off
REM Descarga el clima semanal por municipio desde Google Earth Engine y lo prepara para el modelo.
REM Primera vez: abre el navegador para autorizar Earth Engine. Para actualizar: descargar_clima_gee.bat --actualizar
cd /d "%~dp0"
uv run --no-project --with earthengine-api --with pandas --with pyarrow python descargar_clima_gee.py %*
pause
