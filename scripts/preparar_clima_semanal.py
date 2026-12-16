"""
GeoSalud · Prepara el clima satelital semanal para el modelo de dengue.

Entrada (exportada desde Earth Engine con gee/clima_semanal_municipios.js):
    bd/clima_satelital/clima_semanal_municipios_valle.csv
    bd/clima_satelital/estaticos_municipios_valle.csv

Salida (en la misma carpeta):
    clima_semanal_valle.parquet / .csv   municipio × semana epidemiológica, con anomalías
    estaticos_municipios_valle_limpio.csv
    clima_semanal_valle_calidad.csv      cobertura por variable y año, y último dato por variable

Semana epidemiológica (INS / MMWR): de domingo a sábado; la semana 1 es la que contiene
el 4 de enero, de modo que el año epidemiológico es el del miércoles de la semana.

Anomalía = valor − promedio de esa semana epidemiológica en 2019–2025 para el municipio
(la "climatología" de cada municipio). Para la lluvia también se da la razón frente a lo normal.

Uso:
    python preparar_clima_semanal.py                    # rutas por defecto del laboratorio
    python preparar_clima_semanal.py --carpeta D:/otra/ruta
"""
from __future__ import annotations

import argparse
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[3]          # E:\laboratorio_TerrarIA
CARPETA = RAIZ / 'bd' / 'clima_satelital'
VARS = ['lluvia_mm', 'dias_lluvia', 'lluvia_era5_mm', 't_media', 't_max', 't_min', 'hr_media', 'lst_dia', 'lst_noche', 'ndvi']
RANGOS = {  # valores plausibles para el Valle del Cauca; fuera de esto se anulan y se cuentan
    'lluvia_mm': (0, 600), 'dias_lluvia': (0, 7), 'lluvia_era5_mm': (0, 600),
    't_media': (0, 40), 't_max': (0, 45), 't_min': (-5, 35), 'hr_media': (0, 100),
    'lst_dia': (5, 65), 'lst_noche': (0, 35), 'ndvi': (-0.2, 1),   # LST bajo 0 °C en el valle = nube mal filtrada
}
ANIOS_CLIMATOLOGIA = range(2019, 2026)
# lluvia_era5_mm: se conserva solo como referencia. En la revisión del 2026-11-26 dio 2 a 7 veces la lluvia de
# CHIRPS (p. ej. Palmira 7.268 mm/año frente a 1.099) y correlación semanal de 0,15 con CHIRPS: NO usar en el modelo.


def semana_epi(d: date) -> tuple[int, int]:
    """(año, semana) epidemiológicos de la semana que empieza el domingo d."""
    anio = (d + timedelta(days=3)).year                       # año del miércoles
    ene4 = date(anio, 1, 4)
    inicio_se1 = ene4 - timedelta(days=(ene4.weekday() + 1) % 7)  # domingo de la SE 1
    return anio, (d - inicio_se1).days // 7 + 1


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--carpeta', type=Path, default=CARPETA)
    a = ap.parse_args()
    c = a.carpeta

    d = pd.read_csv(c / 'clima_semanal_municipios_valle.csv', dtype={'cod_mun': str})
    d['cod_mun'] = d.cod_mun.str.zfill(5)
    d['inicio'] = pd.to_datetime(d.inicio).dt.date
    assert all(x.weekday() == 6 for x in d.inicio.unique()), 'Hay semanas que no empiezan en domingo'
    epi = {x: semana_epi(x) for x in d.inicio.unique()}
    d['anio'] = d.inicio.map(lambda x: epi[x][0])
    d['se'] = d.inicio.map(lambda x: epi[x][1])
    d['fin'] = d.inicio.map(lambda x: x + timedelta(days=6))

    # Control de calidad
    n_mun, n_sem = d.cod_mun.nunique(), d.inicio.nunique()
    dup = d.duplicated(['cod_mun', 'inicio']).sum()
    fuera = {}
    for v in VARS:
        d[v] = pd.to_numeric(d[v], errors='coerce')
        lo, hi = RANGOS[v]
        d[v] = d[v].where(~d[v].between(hi, hi + 1e-6), hi)           # 7,0000001 días → 7 (redondeo de punto flotante)
        m = d[v].notna() & ~d[v].between(lo, hi)
        fuera[v] = int(m.sum()); d.loc[m, v] = np.nan
    print(f'{n_mun} municipios × {n_sem} semanas = {len(d)} filas (esperadas {n_mun * n_sem}); duplicados: {dup}')
    print(f'Semanas: {min(epi.values())} a {max(epi.values())}')
    if any(fuera.values()):
        print('Valores fuera de rango anulados:', {k: v for k, v in fuera.items() if v})

    # Lluvia casi en tiempo real (GSMaP), si ya se exportó: rellena las semanas recientes sin CHIRPS
    g = c / 'lluvia_gsmap_semanal_municipios_valle.csv'
    if g.exists():
        gs = pd.read_csv(g, dtype={'cod_mun': str})
        gs['cod_mun'] = gs.cod_mun.str.zfill(5)
        gs['inicio'] = pd.to_datetime(gs.inicio).dt.date
        incompletas = gs.horas_gsmap < 150                                  # semana con menos de ~6 días de datos
        gs.loc[incompletas, ['lluvia_gsmap_gc_mm', 'lluvia_gsmap_mm']] = np.nan
        if incompletas.any():
            print(f'GSMaP: {gs.loc[incompletas, "inicio"].nunique()} semana(s) incompleta(s) descartada(s): '
                  f'{sorted(set(map(str, gs.loc[incompletas, "inicio"])))}')
        d = d.merge(gs[['cod_mun', 'inicio', 'lluvia_gsmap_gc_mm', 'lluvia_gsmap_mm']], on=['cod_mun', 'inicio'], how='left')
        # Ajuste a la escala de CHIRPS por municipio: razón de sumas en las semanas con ambas fuentes (2019–2025).
        # Se usa GSMaP solo satélite: en la revisión del 2026-11-26 siguió mejor a CHIRPS que la versión con
        # pluviómetros (correlación de la lluvia de 4 semanas 0,73 frente a 0,62).
        amb = d[d.anio.isin(ANIOS_CLIMATOLOGIA) & d.lluvia_mm.notna() & d.lluvia_gsmap_mm.notna()]
        sumas = amb.groupby('cod_mun')[['lluvia_mm', 'lluvia_gsmap_mm']].sum()
        razon = (sumas.lluvia_mm / sumas.lluvia_gsmap_mm.clip(lower=1e-6)).clip(0.2, 5)
        d['lluvia_gsmap_ajust_mm'] = d.lluvia_gsmap_mm * d.cod_mun.map(razon)
        d['lluvia_comb_mm'] = d.lluvia_mm.fillna(d.lluvia_gsmap_ajust_mm)
        d['lluvia_fuente'] = np.where(d.lluvia_mm.notna(), 'CHIRPS', np.where(d.lluvia_gsmap_ajust_mm.notna(), 'GSMaP ajustado', None))
        r = amb[['lluvia_mm', 'lluvia_gsmap_mm']].corr().iloc[0, 1]
        print(f'GSMaP: correlación semanal con CHIRPS {r:.2f}; razón CHIRPS/GSMaP por municipio: mediana {razon.median():.2f} '
              f'(rango {razon.min():.2f}–{razon.max():.2f}); semanas rellenadas con GSMaP: {int((d.lluvia_fuente == "GSMaP ajustado").sum() / d.cod_mun.nunique())}')
        for v in ['lluvia_gsmap_gc_mm', 'lluvia_gsmap_mm', 'lluvia_gsmap_ajust_mm', 'lluvia_comb_mm']:
            if v not in VARS:
                VARS.append(v)
    else:
        print('Sin GSMaP todavía: lluvia_comb_mm = CHIRPS')
        d['lluvia_comb_mm'] = d.lluvia_mm; d['lluvia_fuente'] = np.where(d.lluvia_mm.notna(), 'CHIRPS', None)
        VARS.append('lluvia_comb_mm')
    for v in VARS:
        RANGOS.setdefault(v, (0, 600))

    # Anomalías frente a la climatología 2019–2025 de cada municipio y semana
    base = d[d.anio.isin(ANIOS_CLIMATOLOGIA)]
    clim = base.groupby(['cod_mun', 'se'])[VARS].mean().add_suffix('_normal')
    d = d.join(clim, on=['cod_mun', 'se'])
    for v in VARS:
        d[f'anom_{v}'] = d[v] - d[f'{v}_normal']
    d['razon_lluvia'] = (d.lluvia_comb_mm + 1) / (d.lluvia_mm_normal + 1)
    d = d.drop(columns=[f'{v}_normal' for v in VARS])

    cols = ['cod_mun', 'municipio', 'anio', 'se', 'inicio', 'fin'] + VARS + [f'anom_{v}' for v in VARS] + ['razon_lluvia', 'lluvia_fuente']
    d = d[cols].sort_values(['cod_mun', 'inicio'])
    d['inicio'] = pd.to_datetime(d.inicio); d['fin'] = pd.to_datetime(d.fin)
    d.to_parquet(c / 'clima_semanal_valle.parquet', index=False)
    d.to_csv(c / 'clima_semanal_valle.csv', index=False, sep=';', decimal=',', encoding='utf-8-sig')

    # Cobertura por variable y año + último dato disponible
    cal = d.groupby('anio')[VARS].apply(lambda g: g.notna().mean().mul(100).round(1)).reset_index()
    ult = {v: d.loc[d[v].notna(), 'fin'].max().date() for v in VARS}
    ult_fila = {'anio': 'ultimo_dato', **{v: str(ult[v]) for v in VARS}}
    pd.concat([cal.astype(str), pd.DataFrame([ult_fila])]).to_csv(c / 'clima_semanal_valle_calidad.csv', index=False, sep=';')
    print('\nCobertura (% de municipio-semanas con dato):'); print(cal.set_index('anio').to_string())
    print('\nÚltimo día con dato por variable:'); [print(f'  {v:15s} {ult[v]}') for v in VARS]

    # Variables fijas
    e = c / 'estaticos_municipios_valle.csv'
    if e.exists():
        s = pd.read_csv(e, dtype={'cod_mun': str}); s['cod_mun'] = s.cod_mun.str.zfill(5)
        s['densidad_ghsl'] = s.pob_ghsl_2020 / s.area_km2
        s.round(3).to_csv(c / 'estaticos_municipios_valle_limpio.csv', index=False, sep=';', decimal=',', encoding='utf-8-sig')
        print(f'\nVariables fijas: {len(s)} municipios →', ', '.join(s.columns[2:]))
    print(f'\nListo: {c / "clima_semanal_valle.parquet"}')


if __name__ == '__main__':
    main()
