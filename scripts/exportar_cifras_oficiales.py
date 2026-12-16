"""
exportar_cifras_oficiales.py — Regenera los datos del frontend de GeoSalud desde la fuente oficial
(public.modelo_dengue), sin datos personales.

  frontend/geodata-data.js   : GEODATA, RISK_MAP, DELTA_MAP, MUN_CATALOG con cifras oficiales; conserva
                               GEO_MUNI, CLIMADATA y las funciones auxiliares del archivo existente.
  frontend/vigilancia-data.js: VIG_META, GEOSALUD_WEEKLY (serie semanal validada), VIG_CANAL (canal oficial),
                               VIG_SERIE_210 y VIG_CLASIF (clasificación Circular 013 por semana);
                             VIG_DEPTO (canal, serie y clasificación del Valle del Cauca).

Uso:
  python scripts/exportar_cifras_oficiales.py --fuente bd                       (servidor, túnel abierto)
  python scripts/exportar_cifras_oficiales.py --fuente parquet --parquet <ruta>  (archivo consolidado)

Población: bd/poblacion/poblacion_dane_municipal.csv (cod,anio,poblacion) si existe (DANE); si no, la
población anterior del observatorio, marcada como PROVISIONAL en VIG_META / DATA_META.
"""
import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from src import fuente_oficial                                    # noqa: E402
from src.canal_endemico import ANIOS_REF_OFICIAL, bortman, clasificar  # noqa: E402

FRONT = ROOT / 'frontend'
LAB = ROOT.parent.parent
POB_DANE = LAB / 'bd' / 'poblacion' / 'poblacion_dane_municipal.csv'


def bloque(js: str, nombre: str) -> str:
    """Devuelve el literal JSON de `var NOMBRE = ...;` del archivo plantilla."""
    m = re.search(rf'var {nombre} = (.*?);[ \t]*\n(?=\s*(?:var |// |function |window\.))', js, re.S)
    if not m:
        raise SystemExit(f'No encontré var {nombre} en la plantilla')
    return m.group(1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fuente', choices=['bd', 'parquet'], required=True)
    ap.add_argument('--parquet')
    ap.add_argument('--plantilla', default=str(FRONT / 'geodata-data.js'))
    a = ap.parse_args()

    datos = fuente_oficial.leer_bd() if a.fuente == 'bd' else fuente_oficial.leer_parquet(a.parquet)
    anual, semanal, meta = datos['anual'], datos['semanal'], datos['meta']
    plantilla = Path(a.plantilla).read_text(encoding='utf-8')
    geodata_ant = pd.DataFrame(json.loads(bloque(plantilla, 'GEODATA')))
    catalogo = {m['code']: m for m in json.loads(bloque(plantilla, 'MUN_CATALOG'))}
    codigos = sorted(catalogo)
    anios = list(range(2019, meta['anio_max'] + 1))

    # ── Población
    if POB_DANE.is_file():
        pob = pd.read_csv(POB_DANE, dtype={'cod': str}).set_index(['cod', 'anio']).poblacion
        pob_fuente, pob_provisional = 'DANE, proyecciones municipales (CNPV 2018)', False
    else:
        pob = geodata_ant.set_index(['MPIO_CCDGO', 'año'])['población']
        pob_fuente, pob_provisional = 'PROVISIONAL: población anterior del observatorio (valle_mun), pendiente DANE', True

    an = anual.set_index(['cod', 'anio'])
    GEODATA = []
    for cod in codigos:
        for y in anios:
            r = an.loc[(cod, y)] if (cod, y) in an.index else None
            casos = int(r.casos_total) if r is not None else 0
            p = int(pob.get((cod, y), 0) or 0)
            GEODATA.append({
                'MPIO_CCDGO': cod, 'MPIO_CNMBR': catalogo[cod]['name'], 'año': y,
                'conteo_dengue': casos,
                'incidencia_dengue': round(casos / p * 1e5, 1) if p else None,
                'población': p, 'lat': catalogo[cod]['lat'], 'lng': catalogo[cod]['lng'],
                'casos_210': int(r.casos_210) if r is not None else 0,
                'casos_220': int(r.casos_220) if r is not None else 0,
                'hospitalizados': int(r.hospitalizados) if r is not None else 0,
                'menores_15': int(r.menores_15) if r is not None else 0,
            })
    gd = pd.DataFrame(GEODATA)

    # RISK_MAP y DELTA_MAP con la misma lógica de exportar_geodata.py
    def nivel(inc):
        return 'Crítico' if inc >= 600 else 'Alto' if inc >= 300 else 'Medio' if inc >= 100 else 'Bajo'
    rk = gd[gd['año'].between(2022, 2024)].groupby('MPIO_CCDGO').agg(inc_prom=('incidencia_dengue', 'mean'),
                                                                     mpio_cnmbr=('MPIO_CNMBR', 'first'))
    RISK_MAP = {c: {'nivel': nivel(r.inc_prom or 0), 'inc_prom': round(float(r.inc_prom or 0), 1), 'mpio_cnmbr': r.mpio_cnmbr}
                for c, r in rk.iterrows()}
    i23 = gd[gd['año'] == 2023].set_index('MPIO_CCDGO').incidencia_dengue.fillna(0)
    i24 = gd[gd['año'] == 2024].set_index('MPIO_CCDGO').incidencia_dengue.fillna(0)
    DELTA_MAP = {c: {'delta_pct': round((i24[c] - i23[c]) / i23[c] * 100, 1) if i23[c] > 0 else 0.0,
                     'inc_2023': float(i23[c]), 'inc_2024': float(i24[c])} for c in codigos}
    ult = meta['anio_max']
    for c in codigos:
        catalogo[c]['pop'] = int(pob.get((c, ult), catalogo[c].get('pop', 0)) or 0)
    MUN_CATALOG = sorted(catalogo.values(), key=lambda m: m['name'])

    hoy = date.today().isoformat()
    DATA_META = {**meta, 'generado': hoy, 'poblacion_fuente': pob_fuente, 'poblacion_provisional': pob_provisional}

    # ── geodata-data.js: reemplaza los bloques de datos y conserva GEO_MUNI, CLIMADATA y funciones
    cola = plantilla[plantilla.index('// ─── Query helpers'):] if '// ─── Query helpers' in plantilla else ''
    partes = [
        '// ─── GEODATA SALUD — Cifras oficiales · public.modelo_dengue ─────────────────\n',
        f'// Generado por scripts/exportar_cifras_oficiales.py — {hoy} — {meta["origen"]}\n\n',
        "var DATA_SOURCE = 'modelo_dengue';\n",
        f'var DATA_META = {json.dumps(DATA_META, ensure_ascii=False)};\n',
        f'var YEARS = {json.dumps(anios)};\n',
        f'\nvar GEO_MUNI = {bloque(plantilla, "GEO_MUNI")};\n',
        f'\nvar MUN_CATALOG = {json.dumps(MUN_CATALOG, ensure_ascii=False, indent=2)};\n',
        f'\nvar GEODATA = {json.dumps(GEODATA, ensure_ascii=False, indent=2)};\n',
        f'\nvar RISK_MAP = {json.dumps(RISK_MAP, ensure_ascii=False, indent=2)};\n',
        f'\nvar DELTA_MAP = {json.dumps(DELTA_MAP, ensure_ascii=False, indent=2)};\n',
        f'\nvar CLIMADATA = {bloque(plantilla, "CLIMADATA")};\n\n',
        cola,
    ]
    (FRONT / 'geodata-data.js').write_text(''.join(partes), encoding='utf-8')

    # ── vigilancia-data.js
    semanas_anio = {y: (53 if semanal[(semanal.anio == y) & (semanal.se == 53)].shape[0] else 52) for y in anios}
    tot = semanal.groupby(['cod', 'anio', 'se']).casos.sum()
    weekly = {}
    for cod in codigos:
        weekly[cod] = {}
        for y in anios:
            n = semanas_anio[y]
            arr = [int(tot.get((cod, y, s), 0)) for s in range(1, n + 1)]
            completo = y < ult
            if not completo:
                arr = [v if s <= meta['se_max'] else None for s, v in zip(range(1, n + 1), arr)]
            weekly[cod][str(y)] = {'cases': arr, 'complete': completo, 'validated': True,
                                   'source': 'public.modelo_dengue', 'cutoff': meta['fecha_notificacion_max']}
    s210 = semanal[(semanal.cod_eve == '210') & semanal.se.between(1, 52)]
    idx = pd.MultiIndex.from_product([codigos, range(1, 53)], names=['cod', 'se'])
    hist = (s210[s210.anio.isin(ANIOS_REF_OFICIAL)].pivot_table(index=['cod', 'se'], columns='anio', values='casos', aggfunc='sum')
            .reindex(idx).reindex(columns=ANIOS_REF_OFICIAL).fillna(0))
    canal = bortman(hist, ANIOS_REF_OFICIAL)
    VIG_CANAL = {c: {k: [round(float(v), 3) for v in canal.loc[c][k]] for k in ('li', 'mg', 'ls')} for c in codigos}
    act = s210[s210.anio == ult]
    VIG_SERIE_210 = {c: [int(act[(act.cod == c) & (act.se == s)].casos.sum()) if s <= meta['se_max'] else None
                         for s in range(1, 53)] for c in codigos}
    VIG_CLASIF = {}
    for se in range(6, min(meta['se_max'], 52) + 1):
        VIG_CLASIF[str(se)] = {c: clasificar({s: v for s, v in enumerate(VIG_SERIE_210[c], 1) if v is not None},
                                             canal.loc[c], se) for c in codigos}
    # Departamento: canal de Bortman sobre la suma de los 42 municipios (misma metodología y años de referencia)
    hist_d = hist.groupby(level='se').sum()
    hist_d.index = pd.MultiIndex.from_product([['76'], hist_d.index], names=['cod', 'se'])
    canal_d = bortman(hist_d, ANIOS_REF_OFICIAL)
    serie_d = [None if any(VIG_SERIE_210[c][s] is None for c in codigos) else sum(VIG_SERIE_210[c][s] for c in codigos) for s in range(52)]
    tot_d = s210.groupby(['anio', 'se']).casos.sum()
    VIG_DEPTO = {
        'cod': '76', 'nombre': 'Valle del Cauca',
        'canal': {k: [round(float(v), 3) for v in canal_d.loc['76'][k]] for k in ('li', 'mg', 'ls')},
        'serie_210': serie_d,
        'historico_210': {str(y): [int(tot_d.get((y, s), 0)) for s in range(1, 53)] for y in anios if y < ult},
        'clasif': {str(se): clasificar({s: v for s, v in enumerate(serie_d, 1) if v is not None}, canal_d.loc['76'], se)
                   for se in range(6, min(meta['se_max'], 52) + 1)},
    }
    VIG_META = {**DATA_META, 'anio_actual': ult, 'se_recomendada': meta['se_max'] - 1,
                'nota_se': 'La semana es de inicio de síntomas; la última semana con datos está incompleta por el retraso '
                           'de notificación, por eso se recomienda clasificar la anterior.',
                'canal': {'escenario': 'oficial', 'anios_referencia': ANIOS_REF_OFICIAL, 'evento': '210',
                          'metodo': 'Bortman (media geométrica, IC 95 %)', 'norma': 'Circular Conjunta Externa 013 de 2023'}}
    vj = [f'// ─── GeoSalud · Vigilancia semanal y canal endémico oficial — {hoy} — {meta["origen"]}\n',
          '// Solo agregados por municipio y semana; sin datos personales.\n',
          f'var VIG_META = {json.dumps(VIG_META, ensure_ascii=False)};\n',
          f'window.GEOSALUD_WEEKLY = {json.dumps(weekly, separators=(",", ":"))};\n',
          f'var VIG_CANAL = {json.dumps(VIG_CANAL, separators=(",", ":"))};\n',
          f'var VIG_SERIE_210 = {json.dumps(VIG_SERIE_210, separators=(",", ":"))};\n',
          f'var VIG_CLASIF = {json.dumps(VIG_CLASIF, ensure_ascii=False, separators=(",", ":"))};\n',
          f'var VIG_DEPTO = {json.dumps(VIG_DEPTO, ensure_ascii=False, separators=(",", ":"))};\n']
    (FRONT / 'vigilancia-data.js').write_text(''.join(vj), encoding='utf-8')

    tot_anio = gd.groupby('año').conteo_dengue.sum().to_dict()
    print(f'Fuente: {meta["origen"]} · corte SE {meta["se_max"]} de {ult} ({meta["fecha_notificacion_max"]})')
    print('Casos por año (210+220, procedencia):', tot_anio)
    print('Población:', pob_fuente)
    se_r = VIG_META['se_recomendada']
    print(f'Valle del Cauca SE {se_r}:', {k: VIG_DEPTO['clasif'][str(se_r)][k] for k in ('nivel', 'casos', 'mg', 'ls')})
    print(f'Clasificación SE {se_r}:', pd.Series([v["nivel"] for v in VIG_CLASIF[str(se_r)].values()]).value_counts().to_dict())


if __name__ == '__main__':
    main()
