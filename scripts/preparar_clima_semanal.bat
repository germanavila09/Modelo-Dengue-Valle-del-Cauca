@echo off
REM Convierte el clima exportado de Earth Engine a semanas epidemiologicas (bd\clima_satelital)
cd /d "%~dp0"
uv run --no-project --with pandas --with pyarrow python preparar_clima_semanal.py %*
pause
