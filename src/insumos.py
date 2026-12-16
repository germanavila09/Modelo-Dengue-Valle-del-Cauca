"""Lectura de los insumos espaciales del modelo de dengue (viviendas, manzanas, hexágonos, CM/CP).

Lee de PostGIS si la tabla `insumo_*` existe; si no, del shapefile original (INSUMOS_SHP_DIR).
Catálogo y descripción de campos: datos/insumos_espaciales/README.md

    from src.insumos import leer_insumo
    viv = leer_insumo("huella_viviendas", cod_dane=76670)             # San Pedro
    hexs = leer_insumo("hexagonos_valle", bbox=(-76.25, 3.98, -76.2, 4.02))
"""
import os
from pathlib import Path

import geopandas as gpd

ORIGEN = Path(os.getenv("INSUMOS_SHP_DIR", r"G:\Mi unidad\03_GOBERNACION\IA\Modelo_dengue\SHP"))
ESQUEMA = os.getenv("INSUMOS_DB_SCHEMA", "public")
ARCHIVOS = {
    "huella_viviendas": "viviendas_valle/huella_viviendas.shp",
    "manzanas_valle": "manzanas_valle.shp",
    "hexagonos_valle": "Hexagonos_valle.shp",
    "cm_cp_ues": "CM_CP_UES.shp",
}
# columna con el código DIVIPOLA del municipio en cada shapefile original (None: no tiene)
_COL_MPIO_SHP = {"huella_viviendas": None, "manzanas_valle": "MPIO_CDPMP", "hexagonos_valle": None, "cm_cp_ues": "Código_MU"}


def _desde_postgis(nombre, cod_dane, bbox):
    from sqlalchemy import text
    from .db import crear_engine
    engine = crear_engine()
    tabla = f"insumo_{nombre}"
    with engine.connect() as c:
        if c.execute(text("SELECT to_regclass(:t)"), {"t": f"{ESQUEMA}.{tabla}"}).scalar() is None:
            return None
        tiene_cod = c.execute(text("SELECT count(*) FROM information_schema.columns WHERE table_schema = :e "
                                   "AND table_name = :t AND column_name = 'cod_dane'"), {"e": ESQUEMA, "t": tabla}).scalar()
    cond, par = [], {}
    if cod_dane is not None:
        if not tiene_cod:
            raise ValueError(f"{tabla} no tiene cod_dane; filtre con bbox o cruce con insumo_hexagonos_reparto")
        cond.append("cod_dane = %(cod)s"); par["cod"] = int(cod_dane)
    if bbox is not None:
        cond.append("geom && ST_MakeEnvelope(%(x0)s, %(y0)s, %(x1)s, %(y1)s, 4326)")
        par.update(x0=bbox[0], y0=bbox[1], x1=bbox[2], y1=bbox[3])
    sql = f'SELECT * FROM "{ESQUEMA}"."{tabla}"' + (" WHERE " + " AND ".join(cond) if cond else "")
    return gpd.read_postgis(sql, engine, geom_col="geom", params=par)


def leer_insumo(nombre, cod_dane=None, bbox=None, fuente="auto"):
    """Devuelve un GeoDataFrame en EPSG:4326. `fuente`: 'auto', 'postgis' o 'shp'."""
    if nombre not in ARCHIVOS:
        raise KeyError(f"Insumo desconocido: {nombre}. Disponibles: {list(ARCHIVOS)}")
    if fuente in ("auto", "postgis"):
        try:
            g = _desde_postgis(nombre, cod_dane, bbox)
        except Exception:
            if fuente == "postgis":
                raise
            g = None
        if g is not None:
            return g
        if fuente == "postgis":
            raise RuntimeError(f"La tabla insumo_{nombre} no existe; ejecute scripts/cargar_insumos_espaciales.py")
    g = gpd.read_file(ORIGEN / ARCHIVOS[nombre], bbox=bbox)
    if g.crs is not None and g.crs.to_epsg() != 4326:
        g = g.to_crs(4326)
    if cod_dane is not None:
        col = _COL_MPIO_SHP[nombre]
        if col is None:
            raise ValueError(f"El shapefile de {nombre} no trae código DIVIPOLA; filtre con bbox o lea desde PostGIS")
        g = g[g[col].astype(str).str.lstrip("0") == str(int(cod_dane))]
    return g
