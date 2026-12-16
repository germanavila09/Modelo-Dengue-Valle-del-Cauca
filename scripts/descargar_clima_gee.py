"""
GeoSalud · Descarga el clima semanal por municipio desde Google Earth Engine (sin assets ni Drive).

Hace lo mismo que gee/clima_semanal_municipios.js, pero desde Python y directo a un CSV:
para cada semana epidemiológica (domingo a sábado) y cada uno de los 42 municipios calcula el clima
PONDERADO POR POBLACIÓN (GHSL 2020), y luego corre preparar_clima_semanal.py.

    CHIRPS diario ............ lluvia_mm, dias_lluvia (> 1 mm)
    ERA5-Land diario ......... t_media, t_max, t_min, hr_media, lluvia_era5_mm
    MODIS MOD11A1 ............ lst_dia, lst_noche (temperatura de superficie)
    MODIS MOD13Q1 ............ ndvi
    Fijas: SRTM (altitud), WorldCover 2021 (% construido), GHSL 2020 (población)

Uso (Windows): doble clic en descargar_clima_gee.bat, o
    python descargar_clima_gee.py                         # proyecto por defecto, todo el periodo
    python descargar_clima_gee.py --proyecto mi-proyecto  # otro proyecto de Earth Engine
    python descargar_clima_gee.py --actualizar            # solo semanas nuevas (+ rehace las últimas 8)

La primera vez abre el navegador para autorizar Earth Engine con tu cuenta de Google.
Salida: bd/clima_satelital/clima_semanal_municipios_valle.csv y estaticos_municipios_valle.csv
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import date, timedelta
from pathlib import Path

import ee
import pandas as pd

AQUI = Path(__file__).resolve().parent
LAB = AQUI.parents[2]
SALIDA = LAB / 'bd' / 'clima_satelital'
GEOJSON = LAB / 'observatorios' / 'geosalud' / 'gee' / 'municipios_valle_dane.geojson'
PROYECTO = 'ee-geravilro0929'
INICIO = date(2018, 9, 2)          # domingo; 17 semanas antes de la SE 1 de 2019, para los rezagos
ESCALA = 1000
BANDAS = ['lluvia_mm', 'dias_lluvia', 'lluvia_era5_mm', 't_media', 't_max', 't_min', 'hr_media', 'lst_dia', 'lst_noche', 'ndvi']
ARCHIVO = 'clima_semanal_municipios_valle.csv'


def iniciar(proyecto: str) -> None:
    try:
        ee.Initialize(project=proyecto)
    except Exception:
        print('Autorizando Earth Engine (se abre el navegador)…')
        ee.Authenticate()
        ee.Initialize(project=proyecto)
    print(f'Earth Engine listo · proyecto {proyecto}')


def ultima_semana_cerrada(hoy: date) -> date:
    """Domingo de inicio de la última semana (domingo a sábado) que ya terminó antes de hoy."""
    sabado = hoy - timedelta(days=((hoy.weekday() - 5) % 7) or 7)
    return sabado - timedelta(days=6)


def preparar_ee():
    mun = ee.FeatureCollection(json.loads(GEOJSON.read_text(encoding='utf-8')))
    proy1k = ee.Projection('EPSG:4326').atScale(ESCALA)
    pob = (ee.Image('JRC/GHSL/P2023A/GHS_POP/2020').select('population_count')
           .reduceResolution(reducer=ee.Reducer.sum().unweighted(), maxPixels=1024)
           .reproject(proy1k).rename('w'))

    def vacia(n):
        return ee.Image.constant(0).float().updateMask(ee.Image.constant(0)).rename(n)

    def si_hay(col, fn, n):
        return ee.Image(ee.Algorithms.If(col.size().gt(0), fn(col), vacia(n))).float().rename(n)

    def hr(i):
        t = i.select('temperature_2m').subtract(273.15)
        td = i.select('dewpoint_temperature_2m').subtract(273.15)
        es = t.multiply(17.625).divide(t.add(243.04)).exp()
        ea = td.multiply(17.625).divide(td.add(243.04)).exp()
        return ea.divide(es).multiply(100)

    def clima_semana(d):
        d = ee.Date(d)
        f = d.advance(7, 'day')
        chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').filterDate(d, f).select('precipitation')
        era = ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR').filterDate(d, f)
        lst = ee.ImageCollection('MODIS/061/MOD11A1').filterDate(d, f)
        ndvi = ee.ImageCollection('MODIS/061/MOD13Q1').filterDate(d.advance(-15, 'day'), f).select('NDVI')
        img = ee.Image.cat([
            si_hay(chirps, lambda c: c.sum(), 'lluvia_mm'),
            si_hay(chirps, lambda c: c.map(lambda i: i.gt(1)).sum(), 'dias_lluvia'),
            si_hay(era, lambda c: c.select('total_precipitation_sum').sum().multiply(1000), 'lluvia_era5_mm'),
            si_hay(era, lambda c: c.select('temperature_2m').mean().subtract(273.15), 't_media'),
            si_hay(era, lambda c: c.select('temperature_2m_max').mean().subtract(273.15), 't_max'),
            si_hay(era, lambda c: c.select('temperature_2m_min').mean().subtract(273.15), 't_min'),
            si_hay(era, lambda c: c.map(hr).mean(), 'hr_media'),
            si_hay(lst, lambda c: c.select('LST_Day_1km').mean().multiply(0.02).subtract(273.15), 'lst_dia'),
            si_hay(lst, lambda c: c.select('LST_Night_1km').mean().multiply(0.02).subtract(273.15), 'lst_noche'),
            si_hay(ndvi, lambda c: c.mean().multiply(0.0001), 'ndvi'),
        ])
        num = img.multiply(pob)
        den = img.mask().multiply(pob).rename([b + '_w' for b in BANDAS])
        inicio = d.format('YYYY-MM-dd')

        def a_fila(ft):
            props = {'inicio': inicio, 'cod_mun': ft.get('MPIO_CCDGO'), 'municipio': ft.get('MPIO_CNMBR')}
            for b in BANDAS:
                n = ee.Number(ee.Algorithms.If(ft.get(b), ft.get(b), 0))
                w = ee.Number(ee.Algorithms.If(ft.get(b + '_w'), ft.get(b + '_w'), 0))
                props[b] = ee.Algorithms.If(w.gt(0), n.divide(w), None)
            return ee.Feature(None, props)

        return (num.addBands(den)
                .reduceRegions(collection=mun, reducer=ee.Reducer.sum(), crs='EPSG:4326', scale=ESCALA, tileScale=4)
                .map(a_fila))

    def estaticos():
        dem = ee.Image('USGS/SRTMGL1_003').select('elevation').reproject(proy1k)
        construido = (ee.Image('ESA/WorldCover/v200/2021').select('Map').eq(50)
                      .reduceResolution(reducer=ee.Reducer.mean(), maxPixels=65536).reproject(proy1k))
        sumas = (ee.Image.cat([dem.multiply(pob).rename('elev_num'), pob.rename('w'),
                               dem.lt(1800).multiply(pob).rename('pob_bajo_1800'),
                               ee.Image.pixelArea().divide(1e6).rename('area_km2')])
                 .reduceRegions(collection=mun, reducer=ee.Reducer.sum(), crs='EPSG:4326', scale=ESCALA, tileScale=4))
        medias = (ee.Image.cat([dem.rename('elev_media'), construido.rename('pct_construido')])
                  .reduceRegions(collection=sumas, reducer=ee.Reducer.mean(), crs='EPSG:4326', scale=ESCALA, tileScale=4))

        def fila(ft):
            w = ee.Number(ft.get('w'))
            return ee.Feature(None, {
                'cod_mun': ft.get('MPIO_CCDGO'), 'municipio': ft.get('MPIO_CNMBR'), 'area_km2': ft.get('area_km2'),
                'elev_media': ft.get('elev_media'), 'elev_pob': ee.Number(ft.get('elev_num')).divide(w),
                'pct_pob_bajo_1800': ee.Number(ft.get('pob_bajo_1800')).divide(w).multiply(100),
                'pct_construido': ee.Number(ft.get('pct_construido')).multiply(100), 'pob_ghsl_2020': w})
        return medias.map(fila)

    return clima_semana, estaticos


def traer(fc: ee.FeatureCollection) -> pd.DataFrame:
    df = ee.data.computeFeatures({'expression': fc, 'fileFormat': 'PANDAS_DATAFRAME'})
    return df.drop(columns=[c for c in ('geo',) if c in df.columns])


def descargar_semanas(clima_semana, semanas: list[date], bloque: int) -> pd.DataFrame:
    partes, i = [], 0
    while i < len(semanas):
        lote = semanas[i:i + bloque]
        fc = ee.FeatureCollection(ee.List([s.isoformat() for s in lote]).map(lambda d: clima_semana(d))).flatten()
        for intento in range(4):
            try:
                t0 = time.time()
                df = traer(fc)
                partes.append(df)
                print(f'  {lote[0]} a {lote[-1] + timedelta(days=6)}: {len(df)} filas ({time.time() - t0:.0f} s)')
                break
            except Exception as e:                                   # noqa: BLE001
                msg = str(e)
                if ('memory' in msg.lower() or 'timed out' in msg.lower()) and bloque > 2:
                    print(f'  bloque grande para Earth Engine ({msg[:80]}); lo parto en dos')
                    return pd.concat(partes + [descargar_semanas(clima_semana, semanas[i:], bloque // 2)], ignore_index=True)
                espera = 20 * (intento + 1)
                print(f'  error ({msg[:120]}); reintento en {espera} s')
                time.sleep(espera)
        else:
            raise SystemExit(f'No pude descargar {lote[0]}…{lote[-1]} tras 4 intentos')
        i += bloque
    return pd.concat(partes, ignore_index=True) if partes else pd.DataFrame()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--proyecto', default=PROYECTO, help=f'proyecto de Google Cloud con Earth Engine (por defecto {PROYECTO})')
    ap.add_argument('--hasta', type=date.fromisoformat, default=None, help='domingo de la última semana a descargar (por defecto, la última cerrada)')
    ap.add_argument('--actualizar', action='store_true', help='solo semanas nuevas; rehace las últimas 8 (CHIRPS y ERA5 se completan con retraso)')
    ap.add_argument('--bloque', type=int, default=26, help='semanas por solicitud (si Earth Engine se queja, se parte solo)')
    a = ap.parse_args()

    SALIDA.mkdir(parents=True, exist_ok=True)
    iniciar(a.proyecto)
    clima_semana, estaticos = preparar_ee()

    hasta = a.hasta or ultima_semana_cerrada(date.today())
    assert hasta.weekday() == 6, '--hasta debe ser un domingo'
    previo = pd.DataFrame()
    desde = INICIO
    ruta = SALIDA / ARCHIVO
    if a.actualizar and ruta.exists():
        previo = pd.read_csv(ruta, dtype={'cod_mun': str})
        desde = min(date.fromisoformat(previo.inicio.max()) - timedelta(weeks=7), hasta)
        previo = previo[previo.inicio < desde.isoformat()]
    semanas = [desde + timedelta(weeks=k) for k in range((hasta - desde).days // 7 + 1)]
    print(f'Descargando {len(semanas)} semanas ({semanas[0]} a {semanas[-1] + timedelta(days=6)}) × 42 municipios…')
    nuevo = descargar_semanas(clima_semana, semanas, a.bloque)

    d = pd.concat([previo, nuevo], ignore_index=True)
    d['cod_mun'] = d.cod_mun.astype(str).str.zfill(5)
    d = d.drop_duplicates(['cod_mun', 'inicio'], keep='last').sort_values(['inicio', 'cod_mun'])
    d[['inicio', 'cod_mun', 'municipio'] + BANDAS].to_csv(ruta, index=False)
    print(f'Clima semanal: {len(d)} filas → {ruta}')

    e = traer(estaticos())
    e['cod_mun'] = e.cod_mun.astype(str).str.zfill(5)
    e[['cod_mun', 'municipio', 'area_km2', 'elev_media', 'elev_pob', 'pct_pob_bajo_1800', 'pct_construido', 'pob_ghsl_2020']].to_csv(
        SALIDA / 'estaticos_municipios_valle.csv', index=False)
    print(f'Variables fijas: {len(e)} municipios')

    for col, nombre in [('UCSB-CHG/CHIRPS/DAILY', 'CHIRPS'), ('ECMWF/ERA5_LAND/DAILY_AGGR', 'ERA5-Land'), ('MODIS/061/MOD11A1', 'MODIS LST')]:
        ult = ee.Date(ee.ImageCollection(col).aggregate_max('system:time_start')).format('YYYY-MM-dd').getInfo()
        print(f'  Último día disponible en {nombre}: {ult}')

    subprocess.run([sys.executable, str(AQUI / 'preparar_clima_semanal.py'), '--carpeta', str(SALIDA)], check=True)


if __name__ == '__main__':
    main()
