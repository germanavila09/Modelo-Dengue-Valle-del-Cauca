"""
fuente_oficial.py — Fuente oficial de cifras de dengue para GeoSalud.

Única fuente de casos del observatorio: public.modelo_dengue (servidor obssalud), que consolida
la base depurada del INS 2019–2025, el SIVIGILA 2026 y su complemento (ver bd/modelo_dengue/).

Definiciones (acordadas para el observatorio):
  - Caso para cifras, mapas e incidencia: dengue + dengue grave (cod_eve 210 + 220), por municipio
    de PROCEDENCIA (cod_dpto_o = 76, código DIVIPOLA válido), semana epidemiológica de inicio de síntomas.
  - Canal endémico y clasificación (Circular 013/2023): solo cod_eve 210, igual que el informe oficial.

Dos maneras de leer, con el mismo resultado:
  - leer_bd(): consultas agregadas al servidor por el túnel (127.0.0.1:5433). Variables OBS_HOST, OBS_PORT,
    OBS_DB, OBS_USER y PGPASSWORD (o pgpass.conf). Nunca trae datos personales: solo GROUP BY.
  - leer_parquet(ruta): el archivo bd/modelo_dengue/modelo_dengue_<fecha>.parquet.
Devuelve dict con DataFrames: anual (cod, anio, ...), semanal (cod, anio, se, cod_eve, casos) y meta.
"""
from __future__ import annotations

import os
from pathlib import Path

import pandas as pd

FILTRO_SQL = "cod_dpto_o = '76' AND NOT flag_cod_mun_proce_invalido"

SQL_ANUAL = f"""
SELECT std_cod_mun_proce AS cod, std_anio AS anio,
       count(*) FILTER (WHERE cod_eve = '210') AS casos_210,
       count(*) FILTER (WHERE cod_eve = '220') AS casos_220,
       count(*) AS casos_total,
       count(*) FILTER (WHERE pac_hos_ = '1') AS hospitalizados,
       count(*) FILTER (WHERE uni_med_ IS DISTINCT FROM '1' OR (edad_ ~ '^[0-9]+$' AND edad_::int < 15)) AS menores_15,
       count(*) FILTER (WHERE sexo_ = 'F') AS mujeres,
       count(*) FILTER (WHERE sexo_ = 'M') AS hombres
FROM public.modelo_dengue WHERE {FILTRO_SQL}
GROUP BY 1, 2 ORDER BY 1, 2
"""
SQL_SEMANAL = f"""
SELECT std_cod_mun_proce AS cod, std_anio AS anio, std_se AS se, cod_eve, count(*) AS casos
FROM public.modelo_dengue WHERE {FILTRO_SQL} AND std_se BETWEEN 1 AND 53
GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4
"""
SQL_META = """
SELECT max(std_anio) AS anio_max,
       max(std_se) FILTER (WHERE std_anio = (SELECT max(std_anio) FROM public.modelo_dengue)) AS se_max,
       max(left(fec_not, 10)) FILTER (WHERE std_anio = (SELECT max(std_anio) FROM public.modelo_dengue)) AS fecha_not_max,
       string_agg(DISTINCT std_fuente, ',') AS fuentes, count(*) AS registros
FROM public.modelo_dengue
"""


def _meta_dict(m: pd.Series, origen: str) -> dict:
    return {
        'origen': origen,
        'tabla': 'public.modelo_dengue',
        'anio_max': int(m['anio_max']),
        'se_max': int(m['se_max']),
        'fecha_notificacion_max': str(m['fecha_not_max']),
        'fuentes': sorted(str(m['fuentes']).split(',')),
        'registros': int(m['registros']),
        'definicion_caso': 'Dengue + dengue grave (210+220) por municipio de procedencia, semana de inicio de síntomas',
        'definicion_canal': 'Dengue (210) por procedencia; Bortman, Circular Conjunta 013 de 2023',
    }


def leer_bd() -> dict:
    import psycopg  # solo se necesita en el modo servidor
    import getpass
    params = dict(host=os.getenv('OBS_HOST', '127.0.0.1'), port=int(os.getenv('OBS_PORT', '5433')),
                  dbname=os.getenv('OBS_DB', 'dengue'), user=os.getenv('OBS_USER', 'usuario_dengue'))
    if os.getenv('PGPASSWORD'):
        params['password'] = os.getenv('PGPASSWORD')
    elif not (Path(os.getenv('APPDATA', '')) / 'postgresql' / 'pgpass.conf').is_file():
        params['password'] = getpass.getpass(f"Contraseña de {params['user']} (no se muestra): ")
    with psycopg.connect(**params) as conn:
        conn.read_only = True
        q = lambda s: pd.read_sql(s, conn)
        anual, semanal, meta = q(SQL_ANUAL), q(SQL_SEMANAL), q(SQL_META).iloc[0]
    return {'anual': anual, 'semanal': semanal, 'meta': _meta_dict(meta, 'servidor obssalud')}


def leer_parquet(ruta: str | Path) -> dict:
    cols = ['cod_eve', 'cod_dpto_o', 'flag_cod_mun_proce_invalido', 'std_cod_mun_proce', 'std_anio', 'std_se',
            'pac_hos_', 'uni_med_', 'edad_', 'sexo_', 'fec_not', 'std_fuente']
    d = pd.read_parquet(ruta, columns=cols)
    anio_max = int(d.std_anio.max())
    meta = pd.Series({'anio_max': anio_max, 'se_max': d.loc[d.std_anio.eq(anio_max), 'std_se'].max(),
                      'fecha_not_max': d.loc[d.std_anio.eq(anio_max), 'fec_not'].dropna().str[:10].max(),
                      'fuentes': ','.join(sorted(d.std_fuente.unique())), 'registros': len(d)})
    v = d[d.cod_dpto_o.eq('76') & ~d.flag_cod_mun_proce_invalido].copy()
    edad = pd.to_numeric(v.edad_, errors='coerce')
    v['menor15'] = v.uni_med_.ne('1') | (edad < 15)
    g = v.groupby(['std_cod_mun_proce', 'std_anio'])
    anual = pd.DataFrame({
        'casos_210': g.cod_eve.apply(lambda s: (s == '210').sum()),
        'casos_220': g.cod_eve.apply(lambda s: (s == '220').sum()),
        'casos_total': g.size(),
        'hospitalizados': g.pac_hos_.apply(lambda s: (s == '1').sum()),
        'menores_15': g.menor15.sum(),
        'mujeres': g.sexo_.apply(lambda s: (s == 'F').sum()),
        'hombres': g.sexo_.apply(lambda s: (s == 'M').sum()),
    }).reset_index().rename(columns={'std_cod_mun_proce': 'cod', 'std_anio': 'anio'})
    s = v[v.std_se.between(1, 53)]
    semanal = (s.groupby(['std_cod_mun_proce', 'std_anio', 'std_se', 'cod_eve']).size().rename('casos').reset_index()
               .rename(columns={'std_cod_mun_proce': 'cod', 'std_anio': 'anio', 'std_se': 'se'}))
    for df in (anual, semanal):
        for c in df.columns:
            if c not in ('cod', 'cod_eve'):
                df[c] = df[c].astype(int)
    return {'anual': anual, 'semanal': semanal, 'meta': _meta_dict(meta, f'archivo {Path(ruta).name}')}
