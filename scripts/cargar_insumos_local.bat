@echo off
rem Revisa el PostgreSQL configurado en observatorios\geosalud\.env y carga los insumos espaciales.
rem Doble clic, o desde una consola:  scripts\cargar_insumos_local.bat
chcp 65001 >nul
set PYTHONIOENCODING=utf-8
cd /d "%~dp0.."
set PY=python
where uv >nul 2>nul && set PY=uv run python
set LOGDIR=datos\insumos_espaciales

echo === 1/2 Revision de PostgreSQL ===
%PY% scripts\revisar_postgres.py
if errorlevel 1 (
  echo.
  echo No se pudo conectar. Revise el informe en %LOGDIR%\revision_postgres.txt
  pause
  exit /b 1
)

echo.
echo === 2/2 Carga de insumos espaciales (puede tardar 15 a 40 minutos) ===
powershell -NoProfile -Command "& { %PY% scripts\cargar_insumos_espaciales.py 2>&1 | Tee-Object -FilePath '%LOGDIR%\carga_insumos.log' }"

echo.
echo Listo. Registro en %LOGDIR%\carga_insumos.log
pause
