"""
generar_aede_oficial.py — Recalcula el AEDE (I de Moran global y LISA, 999 permutaciones, vecindad Queen)
con las cifras oficiales: incidencia = casos 210+220 por procedencia (public.modelo_dengue) / población DANE,
tal como quedan en frontend/geodata-data.js tras exportar_cifras_oficiales.py.

Reutiliza el análisis de generar_aede_data.py (mismas funciones, semilla y permutaciones) y la geometría
municipal que ya trae aede_data.js; las vecindades Queen se calculan con shapely (distancia < 0,00001°,
igual que el ST_DWithin del script original). No necesita conexión a la base.

Uso: python scripts/generar_aede_oficial.py
"""
import json
import re
import sys
from datetime import date
from pathlib import Path

import numpy as np
from shapely.geometry import shape

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from generar_aede_data import PERMUTATIONS, SEED, analyze_year, build_weights  # noqa: E402

FRONT = ROOT / 'frontend'


def var_js(texto, nombre):
    m = re.search(rf'var {nombre} = (.*?);[ \t]*\r?\n', texto, re.S)
    return json.loads(m.group(1))


def main():
    geodata = var_js((FRONT / 'geodata-data.js').read_text(encoding='utf-8'), 'GEODATA')
    meta = var_js((FRONT / 'geodata-data.js').read_text(encoding='utf-8'), 'DATA_META')
    geojson = var_js((FRONT / 'aede_data.js').read_text(encoding='utf-8'), 'AEDE')['geojson']

    feats = geojson['features']
    codes = [f['properties']['mpio_ccdgo_full'] for f in feats]
    geoms = [shape(f['geometry']) for f in feats]
    pares = [{'codigo_a': codes[i], 'codigo_b': codes[j]}
             for i in range(len(codes)) for j in range(i + 1, len(codes))
             if geoms[i].distance(geoms[j]) < 0.00001]
    w = build_weights(codes, pares)
    cent = {c: g.representative_point() for c, g in zip(codes, geoms)}

    years = sorted({r['año'] for r in geodata})
    rng = np.random.default_rng(SEED)
    resultados, serie = {}, []
    for y in years:
        filas = [{'codigo': r['MPIO_CCDGO'], 'nombre': r['MPIO_CNMBR'], 'anio': y, 'poblacion': r['población'],
                  'casos': r['conteo_dengue'], 'incidencia': r['incidencia_dengue'] or 0,
                  'lat': round(cent[r['MPIO_CCDGO']].y, 5), 'lng': round(cent[r['MPIO_CCDGO']].x, 5)}
                 for r in geodata if r['año'] == y]
        res = analyze_year(filas, codes, w, rng)
        resultados[str(y)] = res
        serie.append({'año': y, **{k: res['moran'][k] for k in ('I', 'p', 'sig', 'z')}, 'EI': round(-1 / (len(codes) - 1), 5)})

    vecinos = {c: sorted({p['codigo_b'] for p in pares if p['codigo_a'] == c} | {p['codigo_a'] for p in pares if p['codigo_b'] == c})
               for c in codes}
    payload = {'anios': years, 'moran_serie': serie, 'resultados': resultados, 'geojson': geojson, 'vecinos': vecinos,
               'meta': {'fuente_casos': meta['tabla'], 'definicion': meta['definicion_caso'],
                        'poblacion': meta['poblacion_fuente'], 'corte_se': meta['se_max'],
                        'permutaciones': PERMUTATIONS, 'vecindad': 'Queen', 'generado': date.today().isoformat()}}
    (FRONT / 'aede_data.js').write_text(
        f'// aede_data.js — generado por scripts/generar_aede_oficial.py — {date.today().isoformat()}\n'
        f'// Casos: {meta["tabla"]} ({meta["definicion_caso"]}); población: {meta["poblacion_fuente"]}\n'
        f'var AEDE = {json.dumps(payload, ensure_ascii=False)};\n', encoding='utf-8')
    print(f'Vecindades Queen: {len(pares)} pares · {len(codes)} municipios')
    for s in serie:
        hh = [m['nombre'] for m in resultados[str(s["año"])]['municipios'] if m['lisa'] == 'HH']
        print(f"{s['año']}: I={s['I']:+.3f} p={s['p']:.3f} {'*' if s['sig'] else ' '}  HH: {', '.join(hh) or '—'}")


if __name__ == '__main__':
    main()
