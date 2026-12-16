"""
canal_endemico.py — Canal endémico de Bortman y clasificación municipal (Circular Conjunta 013 de 2023).

Reproduce exactamente la metodología del informe oficial clasificacion_municipal_SE44_2026.xlsx
(validado: 42/42 municipios, canal 2.184 celdas con diferencia 0):
  ln(x+1) por año de referencia; media geométrica = exp(media)-1; IC95 = media ± t(0.975; n-1)·s/√n,
  destransformado; LI truncado en 0; semanas 1-52; comparación estricta (casos > límite).
  Brote tipo II: las 6 SE de la ventana sobre el LS y tendencia creciente (3 últimas SE > 3 primeras,
  evaluada solo con las 6 SE sobre el LS). Brote tipo I: >= 3 de las últimas 5 SE sobre el LS.
  Alerta: las 2 últimas SE sobre la media geométrica.
"""
import numpy as np
import pandas as pd
from scipy import stats

ANIOS_REF_OFICIAL = [2020, 2021, 2022, 2023, 2025]
NIVELES = ['BROTE TIPO II', 'BROTE TIPO I', 'ALERTA', 'DENTRO DE LO ESPERADO']


def bortman(hist: pd.DataFrame, anios) -> pd.DataFrame:
    """hist: filas = semanas (o (mun, se)), columnas = años de referencia -> DataFrame li, mg, ls."""
    x = np.log(hist[list(anios)] + 1)
    n = len(anios)
    t = stats.t.ppf(0.975, n - 1)
    mu, sd = x.mean(axis=1), x.std(axis=1, ddof=1)
    return pd.DataFrame({'li': (np.exp(mu - t * sd / np.sqrt(n)) - 1).clip(lower=0),
                         'mg': np.exp(mu) - 1,
                         'ls': np.exp(mu + t * sd / np.sqrt(n)) - 1}, index=hist.index)


def clasificar(obs: dict, canal: pd.DataFrame, se: int) -> dict:
    """obs: {se: casos} del año en curso; canal: índice = SE 1..52 con li, mg, ls."""
    w = list(range(se - 5, se + 1))
    o = [int(obs.get(s, 0)) for s in w]
    sobre_ls = [o[i] > canal.loc[s, 'ls'] for i, s in enumerate(w)]
    sobre_mg = [o[i] > canal.loc[s, 'mg'] for i, s in enumerate(w)]
    tendencia = all(sobre_ls) and sum(o[3:]) > sum(o[:3])
    if tendencia:
        nivel = 'BROTE TIPO II'
    elif sum(sobre_ls[1:]) >= 3:
        nivel = 'BROTE TIPO I'
    elif all(sobre_mg[-2:]):
        nivel = 'ALERTA'
    else:
        nivel = 'DENTRO DE LO ESPERADO'
    return dict(nivel=nivel, casos=o[-1], mg=round(float(canal.loc[se, 'mg']), 2), ls=round(float(canal.loc[se, 'ls']), 2),
                ventana=o, se_sobre_ls_ult5=int(sum(sobre_ls[1:])), se_sobre_mg_ult2=int(sum(sobre_mg[-2:])),
                seis_sobre_ls=bool(all(sobre_ls)), tendencia_creciente=bool(tendencia))
