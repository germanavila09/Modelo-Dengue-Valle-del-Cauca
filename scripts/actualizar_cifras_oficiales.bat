@echo off
rem Regenera los datos del frontend de GeoSalud desde public.modelo_dengue (servidor obssalud).
rem Requiere el tunel abierto: E:\laboratorio_TerrarIA\bd\puente\abrir_tunel.bat
cd /d "%~dp0.."
uv run --no-project --with "psycopg[binary]" --with pandas --with scipy python scripts\exportar_cifras_oficiales.py --fuente bd
uv run --no-project --with pandas python scripts\exportar_demografia_dane.py
uv run --no-project --with numpy --with shapely python scripts\generar_aede_oficial.py
pause
