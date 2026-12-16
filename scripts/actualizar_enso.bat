@echo off
REM Actualiza el indice de El Nino (RONI y ONI, NOAA CPC) para el modelo de dengue
cd /d "%~dp0"
uv run --no-project --with pandas --with lxml python actualizar_enso.py %*
pause
