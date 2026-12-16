"""
Carga los insumos espaciales del modelo de dengue (carpeta SHP) a PostgreSQL/PostGIS.

Capas (todas quedan en EPSG:4326, geometría `geom` MULTIPOLYGON, índice GIST):

  tabla                         origen                                             filas aprox.
  insumo_huella_viviendas       viviendas_valle/huella_viviendas.shp               1.206.358
  insumo_manzanas_valle         manzanas_valle.shp  (MGN DANE + CNPV 2018)            42.784
  insumo_hexagonos_valle        Hexagonos_valle.shp (hexágonos de ~200 m)            605.583
  insumo_cm_cp_ues              CM_CP_UES.shp (cabeceras y centros poblados UES)         231
  insumo_hexagonos_reparto      Hexagonos_valle_reparto.csv (hexágono × municipio)   618.019
  insumo_conteo_edificaciones   viviendas_valle/valle_conteo_edificaciones_por_municipio.csv  42

  Opcionales (--extra):
  insumo_hexagonos_2025         Hexagonos.shp (versión anterior, 618.080)
  insumo_valle_mun              valle_mun.shp (42 municipios × 8 años; ya existe public.valle_mun)

Uso (con el túnel a obssalud abierto y el .env de geosalud apuntando a 127.0.0.1:5433 / dengue):

    python scripts/cargar_insumos_espaciales.py --simular          # lee y valida, no escribe
    python scripts/cargar_insumos_espaciales.py                    # carga las capas que falten
    python scripts/cargar_insumos_espaciales.py --capas insumo_cm_cp_ues insumo_manzanas_valle
    python scripts/cargar_insumos_espaciales.py --reemplazar       # borra y vuelve a cargar
    python scripts/cargar_insumos_espaciales.py --verificar        # solo compara conteos

La carpeta de origen se toma de --origen, de la variable INSUMOS_SHP_DIR o del valor por defecto.
No sobrescribe tablas existentes salvo con --reemplazar, y nunca toca tablas que no empiecen por `insumo_`.
"""
import argparse
import os
import re
import sys
import time
import unicodedata
from pathlib import Path

import geopandas as gpd
import pandas as pd
import pyogrio
from shapely.geometry import MultiPolygon

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

ORIGEN_DEFECTO = r"G:\Mi unidad\03_GOBERNACION\IA\Modelo_dengue\SHP"
SRID = 4326
LOTE = 50_000

DANE = {
    "ALCALA": 76020, "ANDALUCIA": 76036, "ANSERMANUEVO": 76041, "ARGELIA": 76054, "BOLIVAR": 76100,
    "BUENAVENTURA": 76109, "GUADALAJARA DE BUGA": 76111, "BUGALAGRANDE": 76113, "CAICEDONIA": 76122,
    "CALI": 76001, "CALIMA": 76126, "CANDELARIA": 76130, "CARTAGO": 76147, "DAGUA": 76233,
    "EL AGUILA": 76243, "EL CAIRO": 76246, "EL CERRITO": 76248, "EL DOVIO": 76250, "FLORIDA": 76275,
    "GINEBRA": 76306, "GUACARI": 76318, "JAMUNDI": 76364, "LA CUMBRE": 76377, "LA UNION": 76400,
    "LA VICTORIA": 76403, "OBANDO": 76497, "PALMIRA": 76520, "PRADERA": 76563, "RESTREPO": 76606,
    "RIOFRIO": 76616, "ROLDANILLO": 76622, "SAN PEDRO": 76670, "SEVILLA": 76736, "TORO": 76823,
    "TRUJILLO": 76828, "TULUA": 76834, "ULLOA": 76845, "VERSALLES": 76863, "VIJES": 76869,
    "YOTOCO": 76890, "YUMBO": 76892, "ZARZAL": 76895,
}


def sin_tildes(s):
    return unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()


def col_sql(nombre):
    """Nombre de columna seguro: minúsculas, sin tildes ni símbolos."""
    n = re.sub(r"[^a-z0-9]+", "_", sin_tildes(nombre).lower()).strip("_")
    return ("c_" + n) if (not n or n[0].isdigit()) else n


def normalizar_columnas(df):
    nuevos, vistos = {}, set()
    for c in df.columns:
        if c == "geometry":
            continue
        n = col_sql(c)
        while n in vistos or n in ("geom", "gid"):
            n += "_"
        vistos.add(n)
        nuevos[c] = n
    return df.rename(columns=nuevos)


def cod_dane_por_nombre(serie):
    return serie.map(lambda s: DANE.get(sin_tildes(s).upper().strip())).astype("Int64")


# ---- ajustes propios de cada capa (después de normalizar los nombres de columna) ----
def aj_viviendas(g):
    g = g.rename(columns={"cod_mpio": "cod_gee"})  # código interno de Earth Engine, no es DIVIPOLA
    g.insert(1, "cod_dane", cod_dane_por_nombre(g["municipio"]))
    return g


def aj_manzanas(g):
    g["cod_dane"] = pd.to_numeric(g["mpio_cdpmp"], errors="coerce").astype("Int64")
    return g


def aj_cm_cp(g):
    g["cod_dane"] = pd.to_numeric(g["codigo_mu"], errors="coerce").astype("Int64")
    return g


CAPAS = {
    "insumo_huella_viviendas": dict(archivo="viviendas_valle/huella_viviendas.shp", ajuste=aj_viviendas, indices=["cod_dane"],
                                    comentario="Huellas de edificaciones Open Buildings v3 (GEE), confianza >= 0,65. Fuente: Modelo_satelital."),
    "insumo_manzanas_valle": dict(archivo="manzanas_valle.shp", ajuste=aj_manzanas, indices=["cod_dane", "cod_dane_a"],
                                  comentario="Manzanas del Marco Geoestadístico Nacional (DANE) con variables del CNPV 2018."),
    "insumo_hexagonos_valle": dict(archivo="Hexagonos_valle.shp", ajuste=None, indices=["id"],
                                   comentario="Malla de hexágonos de ~200 m (≈3,45 ha) del Valle del Cauca."),
    "insumo_cm_cp_ues": dict(archivo="CM_CP_UES.shp", ajuste=aj_cm_cp, indices=["cod_dane"],
                             comentario="Cabeceras municipales (CM) y centros poblados (CP) del muestreo UES."),
    "insumo_hexagonos_reparto": dict(archivo="Hexagonos_valle_reparto.csv", tabular=True, indices=["id", "mpio_ccdgo"],
                                     comentario="Porcentaje de cada hexágono que cae en cada municipio."),
    "insumo_conteo_edificaciones": dict(archivo="viviendas_valle/valle_conteo_edificaciones_por_municipio.csv", tabular=True, indices=[],
                                        quitar=["system_index", "geo"],
                                        comentario="Conteo de huellas Open Buildings por municipio y umbral de confianza."),
}
EXTRA = {
    "insumo_hexagonos_2025": dict(archivo="Hexagonos.shp", ajuste=None, indices=["id"],
                                  comentario="Versión anterior de la malla de hexágonos (agosto de 2025)."),
    "insumo_valle_mun": dict(archivo="valle_mun.shp", ajuste=None, indices=["mpio_ccdgo"],
                             comentario="Municipios × año con población, casos e incidencia (copia del shapefile; ver public.valle_mun)."),
}


def a_multipoligono(g):
    simples = g.geometry.geom_type == "Polygon"
    if simples.any():
        g.loc[simples, g.geometry.name] = [MultiPolygon([p]) for p in g.geometry[simples]]
    return g


def lotes_espaciales(ruta, n):
    for ini in range(0, n, LOTE):
        yield pyogrio.read_dataframe(ruta, skip_features=ini, max_features=LOTE)


def preparar(g, cfg):
    g = normalizar_columnas(g)
    if cfg.get("ajuste"):
        g = cfg["ajuste"](g)
    if g.crs is None:
        raise ValueError("la capa no declara sistema de referencia (.prj)")
    if g.crs.to_epsg() != SRID:
        g = g.to_crs(SRID)
    g = g[~g.geometry.isna() & ~g.geometry.is_empty].copy()
    g = a_multipoligono(g)
    return g.rename_geometry("geom")


def cargar_capa(tabla, cfg, origen, engine, esquema, simular, reemplazar):
    from sqlalchemy import text
    ruta = origen / cfg["archivo"]
    if not ruta.exists():
        print(f"  [omitida] no existe {ruta}")
        return None
    t0 = time.time()
    if not simular:
        with engine.connect() as c:
            existe = c.execute(text("SELECT to_regclass(:t)"), {"t": f"{esquema}.{tabla}"}).scalar() is not None
        if existe and not reemplazar:
            print(f"  [ya existe] {esquema}.{tabla}; use --reemplazar para volver a cargarla")
            return None
    escritas, columnas = 0, None
    if cfg.get("tabular"):
        df = normalizar_columnas(pd.read_csv(ruta))
        df = df.drop(columns=[c for c in cfg.get("quitar", []) if c in df.columns])
        n, columnas = len(df), list(df.columns)
        if not simular:
            df.to_sql(tabla, engine, schema=esquema, if_exists="replace", index=False, chunksize=20_000, method="multi")
        escritas = len(df)
    else:
        info = pyogrio.read_info(ruta)
        n = info["features"]
        if len(info["fields"]) == 0:
            print(f"  [aviso] {ruta.name} no trae atributos (¿falta el .dbf?)")
        primero = True
        for g in lotes_espaciales(ruta, n):
            g = preparar(g, cfg)
            columnas = list(g.columns)
            if not simular:
                g.to_postgis(tabla, engine, schema=esquema, if_exists="replace" if primero else "append", index=False)
            primero = False
            escritas += len(g)
            print(f"    {escritas:>9,} / {n:,}", end="\r", flush=True)
    if not simular:
        with engine.begin() as c:
            if not cfg.get("tabular"):
                # geoalchemy2 suele crear el índice espacial al crear la tabla; solo se crea si falta
                hay = c.execute(text("SELECT count(*) FROM pg_indexes WHERE schemaname = :e AND tablename = :t "
                                     "AND indexdef ILIKE '%using gist%'"), {"e": esquema, "t": tabla}).scalar()
                if not hay:
                    c.execute(text(f'CREATE INDEX {tabla}_geom_gix ON "{esquema}"."{tabla}" USING GIST (geom)'))
            for col in cfg["indices"]:
                if col in columnas:
                    c.execute(text(f'CREATE INDEX IF NOT EXISTS {tabla}_{col}_ix ON "{esquema}"."{tabla}" ("{col}")'))
            c.execute(text(f'COMMENT ON TABLE "{esquema}"."{tabla}" IS :c'), {"c": cfg["comentario"]})
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as c:
            c.execute(text(f'ANALYZE "{esquema}"."{tabla}"'))
    print(f"  {'[simulada]' if simular else '[cargada] '} {tabla}: {escritas:,} de {n:,} filas, {len(columnas)} columnas, {time.time() - t0:.0f} s")
    if escritas != n:
        print(f"    aviso: {n - escritas:,} filas sin geometría quedaron fuera")
    return escritas


def verificar(capas, origen, engine, esquema):
    from sqlalchemy import text
    filas = []
    for tabla, cfg in capas.items():
        ruta = origen / cfg["archivo"]
        n_src = (sum(1 for _ in open(ruta, encoding="utf-8", errors="ignore")) - 1) if cfg.get("tabular") else pyogrio.read_info(ruta)["features"]
        with engine.connect() as c:
            if c.execute(text("SELECT to_regclass(:t)"), {"t": f"{esquema}.{tabla}"}).scalar() is None:
                n_db, srid = None, None
            else:
                n_db = c.execute(text(f'SELECT count(*) FROM "{esquema}"."{tabla}"')).scalar()
                srid = None if cfg.get("tabular") else c.execute(text(f'SELECT Find_SRID(:e, :t, \'geom\')'), {"e": esquema, "t": tabla}).scalar()
        filas.append(dict(tabla=tabla, origen=n_src, postgres=n_db, srid=srid,
                          estado="sin cargar" if n_db is None else ("OK" if n_db == n_src else "DIFERENTE")))
    print(pd.DataFrame(filas).to_string(index=False))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--origen", default=os.getenv("INSUMOS_SHP_DIR", ORIGEN_DEFECTO))
    ap.add_argument("--esquema", default=os.getenv("INSUMOS_DB_SCHEMA", "public"))
    ap.add_argument("--capas", nargs="*", help="Tablas a cargar (por defecto, todas las principales)")
    ap.add_argument("--extra", action="store_true", help="Incluir Hexagonos.shp y valle_mun.shp")
    ap.add_argument("--simular", action="store_true", help="Leer y validar sin escribir en la base")
    ap.add_argument("--reemplazar", action="store_true", help="Borrar y recargar las tablas insumo_ que ya existan")
    ap.add_argument("--verificar", action="store_true", help="Solo comparar conteos origen vs. PostgreSQL")
    a = ap.parse_args()

    origen = Path(a.origen)
    if not origen.is_dir():
        sys.exit(f"No existe la carpeta de origen: {origen}")
    capas = {**CAPAS, **(EXTRA if a.extra else {})}
    if a.capas:
        desconocidas = [c for c in a.capas if c not in {**CAPAS, **EXTRA}]
        if desconocidas:
            sys.exit(f"Capas desconocidas: {desconocidas}. Disponibles: {list({**CAPAS, **EXTRA})}")
        capas = {k: {**CAPAS, **EXTRA}[k] for k in a.capas}

    engine = None
    if not a.simular:
        from sqlalchemy import text
        from src.config import DB_CONFIG
        from src.db import crear_engine
        engine = crear_engine()
        with engine.connect() as c:
            base, usuario = c.execute(text("SELECT current_database(), current_user")).one()
            postgis = c.execute(text("SELECT extversion FROM pg_extension WHERE extname='postgis'")).scalar()
            puede = c.execute(text("SELECT has_schema_privilege(current_user, :e, 'CREATE')"), {"e": a.esquema}).scalar()
        print(f"Conectado a {DB_CONFIG['host']}:{DB_CONFIG['port']} / {base} como {usuario} · PostGIS {postgis}")
        if postgis is None:
            sys.exit("La base no tiene la extensión PostGIS.")
        if a.verificar:
            return verificar(capas, origen, engine, a.esquema)
        if not puede:
            sys.exit(f"El usuario {usuario} no puede crear tablas en el esquema {a.esquema}. Pida al administrador:\n"
                     f"  GRANT CREATE ON SCHEMA {a.esquema} TO {usuario};")
    print(f"Origen: {origen}\n")
    for tabla, cfg in capas.items():
        print(f"{tabla}  ←  {cfg['archivo']}")
        cargar_capa(tabla, cfg, origen, engine, a.esquema, a.simular, a.reemplazar)
    if not a.simular:
        print()
        verificar(capas, origen, engine, a.esquema)


if __name__ == "__main__":
    main()
