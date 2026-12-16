"""
exportar_demografia_dane.py — Regenera frontend/demografia-data.js desde la serie municipal del DANE
(PPED-AreaSexoEdadMun-2018-2042_VP, actualizada el 30/07/2025), preparada en bd/poblacion/.

Reemplaza la exportación anterior, que venía de un tablero sin la columna de año y sumaba toda la serie
(Cali aparecía con 83 millones de habitantes). Conserva la estructura que usa geodata-app.js:
DEMO_MUN_TOTAL, DEMO_PIRAMIDE (grupos quinquenales) y DEMO_CICLOS (cursos de vida), por municipio y 'VALLE'.
La app reescala estas estructuras a la población del año elegido (GEODATA.población, también DANE).

Uso: python scripts/exportar_demografia_dane.py [--anio 2026]
"""
import argparse
import json
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
LAB = ROOT.parent.parent
SEXO_EDAD = LAB / 'bd' / 'poblacion' / 'poblacion_dane_valle_sexo_edad.csv'
MUNICIPAL = LAB / 'bd' / 'poblacion' / 'poblacion_dane_municipal.csv'
CICLOS = [(1, 'Primera infancia', 0, 5), (2, 'Infancia', 6, 11), (3, 'Adolescencia', 12, 17),
          (4, 'Juventud', 18, 28), (5, 'Adultez', 29, 59), (6, 'Vejez', 60, 200)]


def grupo_q(e):
    if e >= 85:
        return 'DE 85 y Más', 18
    a = (e // 5) * 5
    return f'DE {a:02d} A {a + 4:02d}', a // 5 + 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--anio', type=int, default=None, help='año de la estructura (por defecto el año actual)')
    a = ap.parse_args()
    anio = a.anio or date.today().year
    se = pd.read_csv(SEXO_EDAD, dtype={'cod': str})
    se = se[se.area.eq('total') & se.anio.eq(anio)]
    nombres = pd.read_csv(MUNICIPAL, dtype={'cod': str}).drop_duplicates('cod').set_index('cod').municipio.to_dict()
    se_valle = se.groupby(['sexo', 'edad'], as_index=False).poblacion.sum().assign(cod='VALLE')
    se = pd.concat([se[['cod', 'sexo', 'edad', 'poblacion']], se_valle], ignore_index=True)
    nombres['VALLE'] = 'Valle del Cauca (Total)'

    total, piramide, ciclos = {}, {}, {}
    for cod, g in se.groupby('cod'):
        m, f = int(g[g.sexo.eq('M')].poblacion.sum()), int(g[g.sexo.eq('F')].poblacion.sum())
        total[cod] = {'codigo_dane': cod, 'nombre': nombres.get(cod, cod), 'poblacion_total': m + f,
                      'poblacion_masculina': m, 'poblacion_femenina': f, 'pct_femenino': round(f / (m + f) * 100, 1)}
        q = g.assign(grupo=g.edad.map(lambda e: grupo_q(e)[0]), orden=g.edad.map(lambda e: grupo_q(e)[1]))
        q = q.groupby(['orden', 'grupo', 'sexo'], as_index=False).poblacion.sum().sort_values(['orden', 'sexo'], ascending=[True, False])
        piramide[cod] = [{'grupo_quinquenal': r.grupo, 'sexo': r.sexo, 'cantidad': int(r.poblacion),
                          'cantidad_piramide': -int(r.poblacion) if r.sexo == 'M' else int(r.poblacion), 'orden': int(r.orden)}
                         for r in q.itertuples()]
        ciclos[cod] = [{'ciclo_nombre': n, 'id_ciclo': i, 'sexo': s,
                        'cantidad': int(g[g.sexo.eq(s) & g.edad.between(lo, hi)].poblacion.sum())}
                       for i, n, lo, hi in CICLOS for s in ('M', 'F')]

    hoy = date.today().isoformat()
    js = [f'// ─── GEODATA SALUD — Datos demográficos · DANE ──────────────────────────────\n',
          f'// Generado por scripts/exportar_demografia_dane.py — {hoy}\n',
          f'// Fuente: DANE, PPED-AreaSexoEdadMun-2018-2042_VP (act. 30/07/2025), estructura del año {anio}.\n\n',
          f'var DEMO_META = {json.dumps({"fuente": "DANE PPED 2018-2042 (actualización 30/07/2025)", "anio_estructura": anio, "generado": hoy}, ensure_ascii=False)};\n',
          f'var DEMO_MUN_TOTAL = {json.dumps(total, ensure_ascii=False, indent=2)};\n\n',
          f'var DEMO_PIRAMIDE = {json.dumps(piramide, ensure_ascii=False)};\n\n',
          f'var DEMO_CICLOS = {json.dumps(ciclos, ensure_ascii=False)};\n']
    (ROOT / 'frontend' / 'demografia-data.js').write_text(''.join(js), encoding='utf-8')
    print(f'Estructura {anio}: {len(total) - 1} municipios + Valle; Valle = {total["VALLE"]["poblacion_total"]:,}; '
          f'Cali = {total["76001"]["poblacion_total"]:,}')


if __name__ == '__main__':
    main()
