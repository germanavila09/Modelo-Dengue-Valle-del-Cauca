"""
GeoSalud · reemplaza CLIMADATA en frontend/geodata-data.js con el clima satelital mensual de los 42 municipios.

Fuente: bd/clima_satelital/clima_semanal_valle.parquet (el mismo del modelo de dengue):
  - lluvia: CHIRPS; donde CHIRPS aún no llega, GSMaP v8 ajustado por municipio (lluvia_comb_mm);
  - temperatura máxima y mínima: ERA5-Land (reanálisis; promedio de las máximas y mínimas diarias);
  - humedad relativa media: ERA5-Land.
Cada semana se reparte en sus 7 días y se suma (lluvia) o promedia (temperatura) por mes calendario.
Un mes solo se publica si todos sus días tienen dato; si a la lluvia le faltan días, queda vacía ese mes.

Uso (desde observatorios/geosalud):   python scripts/exportar_clima_front.py
Correrlo después de preparar_clima_semanal.py y antes de publicar_web.py.
"""
from __future__ import annotations

import calendar
import json
import re
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parents[1]
LAB = RAIZ.parents[1]
FUENTE = LAB / 'bd' / 'clima_satelital' / 'clima_semanal_valle.parquet'
DESTINO = RAIZ / 'frontend' / 'geodata-data.js'
PATRON = re.compile(r'(var CLIMADATA = )(.*?)(;[ \t]*\n(?=\s*(?:var |// |function |window\.)))', re.S)


def r1(v):
    return None if pd.isna(v) else round(float(v), 1)


def main() -> None:
    S = pd.read_parquet(FUENTE)
    S['lluvia'] = S['lluvia_mm'].fillna(S['lluvia_comb_mm'])
    d = S.loc[S.index.repeat(7)].copy()
    d['dia'] = d['inicio'] + pd.to_timedelta(d.groupby(level=0).cumcount(), unit='D')
    d = d.drop_duplicates(['cod_mun', 'dia'])
    d['anio'], d['mes'] = d['dia'].dt.year, d['dia'].dt.month
    d['lluvia_dia'] = d['lluvia'] / 7
    g = d.groupby(['cod_mun', 'municipio', 'anio', 'mes']).agg(
        dias=('dia', 'nunique'), lluvia=('lluvia_dia', 'sum'), n_lluvia=('lluvia_dia', 'count'),
        tmax=('t_max', 'mean'), tmin=('t_min', 'mean'), n_t=('t_max', 'count'), hr=('hr_media', 'mean')).reset_index()
    g['dias_mes'] = [calendar.monthrange(a, m)[1] for a, m in zip(g.anio, g.mes)]
    g = g[(g.dias == g.dias_mes) & (g.anio >= 2019)]   # desde 2019, como el modelo
    g.loc[g.n_lluvia < g.dias_mes, 'lluvia'] = None
    g.loc[g.n_t < g.dias_mes, ['tmax', 'tmin', 'hr']] = None
    g = g.dropna(subset=['lluvia', 'tmax'], how='all').sort_values(['anio', 'mes', 'cod_mun'])

    filas = [{
        'MPIO_CCDGO': str(r.cod_mun), 'MPIO_CNMBR': r.municipio, 'año': int(r.anio), 'mes': int(r.mes),
        'total_precipitation': r1(r.lluvia), 'mean_max_temperature': r1(r.tmax), 'mean_min_temperature': r1(r.tmin),
        'mean_humidity': r1(r.hr), 'mean_max_humidity': None, 'mean_min_humidity': None,
    } for r in g.itertuples()]

    js = DESTINO.read_text(encoding='utf-8')
    if not PATRON.search(js):
        raise SystemExit('No encontré var CLIMADATA en geodata-data.js')
    js = PATRON.sub(lambda m: m.group(1) + json.dumps(filas, ensure_ascii=False, indent=2) + m.group(3), js, count=1)
    DESTINO.write_text(js, encoding='utf-8')

    ul = g.dropna(subset=['lluvia']).iloc[-1]
    ut = g.dropna(subset=['tmax']).iloc[-1]
    print(f'CLIMADATA: {len(filas)} meses-municipio · {g.cod_mun.nunique()} municipios · {g.anio.min()}–{g.anio.max()}')
    print(f'  último mes con lluvia: {int(ul.mes)}/{int(ul.anio)} · con temperatura: {int(ut.mes)}/{int(ut.anio)}')


if __name__ == '__main__':
    main()
