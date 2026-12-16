"""
exportar_pronostico.py — Convierte la salida del modelo predictivo (CSV largo de cuantiles) en
frontend/pronostico-data.js, el archivo que GeoSalud lee para mostrar el pronóstico. Contrato: docs/PRONOSTICO.md.

Uso:
  Un modelo:     python scripts/exportar_pronostico.py --csv <salida.csv> --modelo "<nombre>" --version <v> [--validacion <json>] [--detalle <json>]
  Varios modelos (selector de la sección Pronóstico):
                 python scripts/exportar_pronostico.py --modelos <manifiesto.json>
     manifiesto = {"defecto": id, "orden": [ids], "contexto": {...},
                   "modelos": [{"id", "corto", "nombre", "version", "descripcion", "csv", "validacion", "detalle"}]}
     El modelo por defecto queda también en el nivel superior de PRONOSTICO (compatibilidad con las demás secciones);
     cada modelo queda en PRONOSTICO.modelos[id] con su meta, series, explicacion e historial.
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / 'frontend' / 'pronostico-data.js'
MUN_VALLE = {'76' + c for c in ('001 020 036 041 054 100 109 111 113 122 126 130 147 233 243 246 248 250 275 306 318 '
                                '364 377 400 403 497 520 563 606 616 622 670 736 823 828 834 845 863 869 890 892 895').split()}
MINIMOS = ['0.025', '0.25', '0.5', '0.75', '0.975']


def fallar(msg):
    sys.exit(f'ERROR: {msg}. No se escribió {DEST.name}.')


def construir(csv: str, modelo: str, version: str, validacion: str | None, detalle: str | None) -> dict:
    """Valida un CSV largo de cuantiles y devuelve {meta, series, **detalle}."""
    d = pd.read_csv(csv, dtype={'cod_mun': str})
    faltan = {'cod_mun', 'anio_origen', 'se_origen', 'horizonte', 'anio', 'se', 'cuantil', 'valor'} - set(d.columns)
    if faltan:
        fallar(f'faltan columnas {sorted(faltan)}')
    d['cuantil'] = d['cuantil'].astype(float).map(lambda x: f'{x:g}')
    malos = set(d.cod_mun) - MUN_VALLE - {'76'}
    if malos:
        fallar(f'códigos que no son municipios del Valle: {sorted(malos)[:10]}')
    if d[['anio_origen', 'se_origen']].drop_duplicates().shape[0] != 1:
        fallar('el archivo mezcla varias semanas de origen')
    cuantiles = sorted(d.cuantil.unique(), key=float)
    if not set(MINIMOS) <= set(cuantiles):
        fallar(f'faltan cuantiles mínimos {sorted(set(MINIMOS) - set(cuantiles))}')
    if (d.valor < 0).any():
        fallar('hay valores negativos')

    series = {}
    for cod, g in d.groupby('cod_mun'):
        hs = sorted(g.horizonte.unique())
        if hs != list(range(1, len(hs) + 1)):
            fallar(f'{cod}: los horizontes no son consecutivos desde 1')
        piv = g.pivot_table(index='horizonte', columns='cuantil', values='valor', aggfunc='first').reindex(columns=cuantiles)
        if piv.isna().any().any():
            fallar(f'{cod}: faltan cuantiles en algún horizonte')
        if (piv.diff(axis=1).iloc[:, 1:] < -1e-9).any().any():
            fallar(f'{cod}: los cuantiles se cruzan (no son crecientes)')
        sem = g.drop_duplicates('horizonte').sort_values('horizonte')
        s = {'anio': sem.anio.astype(int).tolist(), 'se': sem.se.astype(int).tolist(),
             'q': {q: [round(float(v), 2) for v in piv[q]] for q in cuantiles}}
        if 'p_ls' in g.columns and g.p_ls.notna().any():
            s['p_ls'] = [round(float(v), 3) for v in sem.p_ls]
        series[cod] = s

    meta = {'modelo': modelo, 'version': version, 'generado': date.today().isoformat(),
            'datos_hasta': {'anio': int(d.anio_origen.iloc[0]), 'se': int(d.se_origen.iloc[0])},
            'evento': '210', 'unidad': 'casos', 'cuantiles': cuantiles, 'horizonte_max': int(d.horizonte.max()),
            'municipios': len([c for c in series if c != '76']), 'incluye_departamento': '76' in series,
            'validacion': json.loads(Path(validacion).read_text(encoding='utf-8')) if validacion else None}
    det = json.loads(Path(detalle).read_text(encoding='utf-8')) if detalle else {}
    return {'meta': meta, 'series': series, **det}


def escribir(obj: dict) -> None:
    m = obj['meta']
    DEST.write_text(f'// GeoSalud · pronóstico — generado por scripts/exportar_pronostico.py — {m["generado"]}\n'
                    f'// Modelo: {m["modelo"]} v{m["version"]}; datos hasta la SE {m["datos_hasta"]["se"]} de {m["datos_hasta"]["anio"]}\n'
                    f'var PRONOSTICO = {json.dumps(obj, ensure_ascii=False, separators=(",", ":"))};\n', encoding='utf-8')
    print(f'{DEST.name}: {m["municipios"]} municipios, horizonte {m["horizonte_max"]} semanas, cuantiles {m["cuantiles"]}'
          + (f'; modelos {list(obj["modelos"])} (por defecto {obj["modelo_defecto"]})' if 'modelos' in obj else ''))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--csv')
    ap.add_argument('--modelo')
    ap.add_argument('--version')
    ap.add_argument('--validacion', help='JSON con métricas de validación (WIS, cobertura, etc.)')
    ap.add_argument('--detalle', help='JSON opcional con explicación por municipio y contexto (lo usa la sección Pronóstico)')
    ap.add_argument('--modelos', help='manifiesto JSON con varios modelos (ver el encabezado)')
    a = ap.parse_args()

    if a.modelos:
        man = json.loads(Path(a.modelos).read_text(encoding='utf-8'))
        mods = {}
        for m in man['modelos']:
            o = construir(m['csv'], m['nombre'], m['version'], m.get('validacion'), m.get('detalle'))
            o['meta'].update({'id': m['id'], 'corto': m['corto'], 'descripcion': m.get('descripcion', '')})
            mods[m['id']] = o
        origenes = {json.dumps(o['meta']['datos_hasta']) for o in mods.values()}
        if len(origenes) != 1:
            fallar('los modelos no tienen la misma semana de origen')
        defecto = man.get('defecto') or man['modelos'][0]['id']
        escribir({**mods[defecto], 'contexto': man.get('contexto', {}), 'modelo_defecto': defecto,
                  'orden': man.get('orden', list(mods)), 'modelos': mods})
        return
    if not (a.csv and a.modelo and a.version):
        fallar('use --csv, --modelo y --version (un modelo) o --modelos <manifiesto.json>')
    escribir(construir(a.csv, a.modelo, a.version, a.validacion, a.detalle))


if __name__ == '__main__':
    main()
