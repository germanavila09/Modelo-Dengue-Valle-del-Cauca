"""Revisa la base PostgreSQL configurada en el .env de geosalud y deja un informe de texto.

    python scripts/revisar_postgres.py            # imprime y guarda datos/insumos_espaciales/revision_postgres.txt
"""
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

import pandas as pd
from sqlalchemy import text

from src.config import DB_CONFIG
from src.db import crear_engine

SALIDA = RAIZ / "datos" / "insumos_espaciales" / "revision_postgres.txt"
pd.set_option("display.width", 220, "display.max_rows", 500, "display.max_colwidth", 60)


def q(conn, sql, **p):
    return pd.read_sql(text(sql), conn, params=p)


def main():
    out = []
    w = lambda *a: out.append(" ".join(str(x) for x in a))
    w(f"Servidor: {DB_CONFIG['host']}:{DB_CONFIG['port']}  base: {DB_CONFIG['database']}  usuario: {DB_CONFIG['user']}")
    try:
        engine = crear_engine()
        conn = engine.connect()
    except Exception as e:  # noqa: BLE001
        w("ERROR DE CONEXIÓN:", str(e).splitlines()[0])
        w("¿Está corriendo PostgreSQL? Si es el contenedor: docker compose up -d db")
        print("\n".join(out)); SALIDA.write_text("\n".join(out), encoding="utf-8"); sys.exit(1)
    with conn:
        w(conn.execute(text("SELECT version()")).scalar())
        w("Superusuario:", conn.execute(text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")).scalar(),
          "· puede crear en public:", conn.execute(text("SELECT has_schema_privilege(current_user, 'public', 'CREATE')")).scalar())
        w("\n== Extensiones ==")
        w(q(conn, "SELECT extname, extversion FROM pg_extension ORDER BY 1").to_string(index=False))
        disp = q(conn, "SELECT name, default_version FROM pg_available_extensions WHERE name IN ('postgis','pgrouting','postgis_raster')")
        w("Disponibles para instalar:", disp.to_dict("records"))
        w("\n== Bases de datos ==")
        w(q(conn, "SELECT datname, pg_size_pretty(pg_database_size(datname)) AS tamano FROM pg_database "
                  "WHERE NOT datistemplate ORDER BY pg_database_size(datname) DESC").to_string(index=False))
        w("\n== Tablas de la base actual ==")
        w(q(conn, """SELECT n.nspname AS esquema, c.relname AS tabla, c.reltuples::bigint AS filas_aprox,
                            pg_size_pretty(pg_total_relation_size(c.oid)) AS tamano
                     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                     WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog','information_schema')
                     ORDER BY pg_total_relation_size(c.oid) DESC""").to_string(index=False))
        if conn.execute(text("SELECT count(*) FROM pg_extension WHERE extname='postgis'")).scalar():
            w("\n== Capas con geometría ==")
            w(q(conn, "SELECT f_table_schema AS esquema, f_table_name AS tabla, f_geometry_column AS columna, type AS tipo, srid "
                      "FROM geometry_columns ORDER BY 1, 2").to_string(index=False))
        else:
            w("\nPostGIS NO está instalado en esta base. Para instalarlo: CREATE EXTENSION postgis;")
        w("\n== Tablas insumo_* ya cargadas ==")
        ins = q(conn, "SELECT schemaname, tablename FROM pg_tables WHERE tablename LIKE 'insumo\\_%' ORDER BY 1, 2")
        w(ins.to_string(index=False) if len(ins) else "ninguna")
    print("\n".join(out))
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text("\n".join(out), encoding="utf-8")
    print(f"\nInforme guardado en {SALIDA}")


if __name__ == "__main__":
    main()
