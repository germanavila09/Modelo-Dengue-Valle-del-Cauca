"""
GeoSalud · Índice de El Niño (ENSO) para el modelo de dengue.

Fuente: NOAA Climate Prediction Center (CPC), tablas oficiales por temporada de 3 meses (ERSSTv6):
  - RONI (Relative Oceanic Niño Index): índice oficial de NOAA desde febrero de 2026.
    https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/
  - ONI v6 (Oceanic Niño Index), el índice clásico, como alternativa.
    https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/oni/v6/
El CPC actualiza las tablas hacia el día 5 de cada mes; los valores recientes pueden cambiar
hasta dos meses después.

Salidas en bd/clima_satelital/:
  enso_mensual.csv  una fila por temporada (DJF … NDJ): roni, oni_v6, fase, fecha desde la que se conoce
  enso_semanal.csv  una fila por semana epidemiológica (2018-09 en adelante):
                      roni_conocido / oni_conocido = último valor PUBLICADO al cierre de la semana
                                                     (lo que se sabe al pronosticar: sin mirar el futuro)
                      temporada_conocida, meses_desfase = cuántos meses atrás está centrada esa temporada
                      roni_mes = valor de la temporada centrada en el mes de la semana (solo para análisis)

Uso:
  python actualizar_enso.py                 # descarga del CPC y regenera los dos archivos
  python actualizar_enso.py --sin-descarga  # solo regenera enso_semanal.csv desde enso_mensual.csv
"""
from __future__ import annotations

import argparse
import io
from datetime import date, timedelta
from pathlib import Path

import pandas as pd

LAB = Path(__file__).resolve().parents[3]
SALIDA = LAB / 'bd' / 'clima_satelital'
URLS = {'roni': 'https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/',
        'oni_v6': 'https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/oni/v6/index.php'}
TEMPORADAS = ['DJF', 'JFM', 'FMA', 'MAM', 'AMJ', 'MJJ', 'JJA', 'JAS', 'ASO', 'SON', 'OND', 'NDJ']
INICIO = date(2018, 9, 2)


def descargar(url: str) -> pd.DataFrame:
    """Tabla Year × temporada de una página del CPC (filas de encabezado repetidas se descartan)."""
    import urllib.request
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GeoSalud-ENSO'})
    html = urllib.request.urlopen(req, timeout=60).read().decode('utf-8', 'replace')
    try:
        todas = pd.read_html(io.StringIO(html))
    except ValueError:
        todas = []
    tablas = [t for t in todas if any(str(c).strip() == 'DJF' for c in t.iloc[0].tolist() + list(t.columns))]
    if not tablas:
        t = _tabla_desde_texto(html)
        if t is not None:
            return t
        raise SystemExit(f'No se encontró la tabla en {url}. Inicio de la respuesta:\n{html[:400]}\n'
                         'Puede agregar la temporada a mano en enso_mensual.csv y correr: actualizar_enso.py --sin-descarga')
    t = max(tablas, key=len)
    if 'DJF' not in [str(c).strip() for c in t.columns]:
        t.columns = [str(c).strip() for c in t.iloc[0]]
    t.columns = [str(c).strip() for c in t.columns]
    t = t[t.Year.astype(str).str.fullmatch(r'\d{4}')]
    largo = t.melt(id_vars='Year', value_vars=TEMPORADAS, var_name='temporada', value_name='valor')
    largo['valor'] = pd.to_numeric(largo.valor, errors='coerce')
    largo['anio'] = largo.Year.astype(int)
    return largo.dropna(subset=['valor'])[['anio', 'temporada', 'valor']]


def _tabla_desde_texto(html: str):
    """Respaldo: lee las celdas como texto (Year + 12 temporadas por fila), sin depender de la estructura de la tabla."""
    import re
    celdas = [re.sub(r'<[^>]+>|&nbsp;', ' ', c).strip() for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', html, flags=re.S | re.I)]
    filas = []
    for i, c in enumerate(celdas):
        if re.fullmatch(r'(19[5-9]\d|20\d\d)', c) and i + 12 < len(celdas) + 1:
            vals = celdas[i + 1:i + 13]
            if len(vals) == 12 and all(re.fullmatch(r'-?\d+(\.\d+)?|', v) for v in vals):
                filas += [{'anio': int(c), 'temporada': tmp, 'valor': float(v)} for tmp, v in zip(TEMPORADAS, vals) if v]
    return pd.DataFrame(filas) if filas else None


def fase(v):
    if pd.isna(v):
        return None
    return 'El Niño' if v >= 0.5 else 'La Niña' if v <= -0.5 else 'Neutral'


def mensual_desde_cpc() -> pd.DataFrame:
    partes = []
    for nombre, url in URLS.items():
        t = descargar(url).rename(columns={'valor': nombre})
        partes.append(t.set_index(['anio', 'temporada']))
        print(f'{nombre}: {len(t)} temporadas, última {t.anio.iloc[-1]}-{t.temporada.iloc[-1]}')
    d = pd.concat(partes, axis=1).reset_index()
    d = d[d.anio >= 2017]
    d['mes_centro'] = d.temporada.map({t: i + 1 for i, t in enumerate(TEMPORADAS)})
    d = d.sort_values(['anio', 'mes_centro'])
    d['fase_roni'] = d.roni.map(fase)
    d['publicado_desde'] = [publicado(a, m) for a, m in zip(d.anio, d.mes_centro)]
    return d[['anio', 'mes_centro', 'temporada', 'roni', 'oni_v6', 'fase_roni', 'publicado_desde']]


def publicado(anio: int, mes_centro: int) -> str:
    """El CPC publica una temporada el día 5 del mes siguiente a su último mes."""
    fin_a, fin_m = (anio + 1, 1) if mes_centro == 12 else (anio, mes_centro + 1)
    pub_a, pub_m = (fin_a + 1, 1) if fin_m == 12 else (fin_a, fin_m + 1)
    return f'{pub_a}-{pub_m:02d}-05'


def semana_epi(d: date) -> tuple[int, int]:
    anio = (d + timedelta(days=3)).year
    ene4 = date(anio, 1, 4)
    return anio, (d - (ene4 - timedelta(days=(ene4.weekday() + 1) % 7))).days // 7 + 1


def semanal(m: pd.DataFrame) -> pd.DataFrame:
    m = m.copy()
    m['pub'] = pd.to_datetime(m.publicado_desde).dt.date
    m['centro'] = [date(int(a), int(c), 15) for a, c in zip(m.anio, m.mes_centro)]
    hoy = date.today()
    filas, d = [], INICIO
    while d <= hoy:
        sabado = d + timedelta(days=6)
        conocidas = m[m.pub <= sabado]
        u = conocidas.iloc[-1] if len(conocidas) else None
        mie = d + timedelta(days=3)                       # el miércoles define año y mes de la semana
        cen = m[(m.anio == mie.year) & (m.mes_centro == mie.month)]
        a, s = semana_epi(d)
        filas.append({
            'inicio': d.isoformat(), 'anio': a, 'se': s,
            'roni_conocido': None if u is None else u.roni, 'oni_conocido': None if u is None else u.oni_v6,
            'temporada_conocida': None if u is None else f'{int(u.anio)}-{u.temporada}',
            'meses_desfase': None if u is None else (mie.year - int(u.anio)) * 12 + mie.month - int(u.mes_centro),
            'roni_mes': cen.roni.iloc[0] if len(cen) else None,
        })
        d += timedelta(weeks=1)
    return pd.DataFrame(filas)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--sin-descarga', action='store_true')
    a = ap.parse_args()
    SALIDA.mkdir(parents=True, exist_ok=True)
    if a.sin_descarga:
        m = pd.read_csv(SALIDA / 'enso_mensual.csv')
    else:
        m = mensual_desde_cpc()
        m.to_csv(SALIDA / 'enso_mensual.csv', index=False)
    s = semanal(m)
    s.to_csv(SALIDA / 'enso_semanal.csv', index=False)
    u = m.dropna(subset=['roni']).iloc[-1]
    print(f'enso_mensual.csv: {len(m)} temporadas · último RONI {int(u.anio)}-{u.temporada} = {u.roni:+.1f} ({u.fase_roni})')
    print(f'enso_semanal.csv: {len(s)} semanas · última conocida: {s.temporada_conocida.iloc[-1]} = {s.roni_conocido.iloc[-1]:+.1f}')


if __name__ == '__main__':
    main()
