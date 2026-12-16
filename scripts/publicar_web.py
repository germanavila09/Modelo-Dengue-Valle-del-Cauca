"""
GeoSalud · arma la carpeta para publicar en la web (Cloudflare Pages) SOLO con las 6 secciones nuevas.

Copia las páginas, sus scripts, el CSS y los datos agregados que usan (ningún microdato), y prepara el sitio:
  - la raíz (/) abre Situación (vigilancia.html), con _redirects;
  - quita el enlace a la versión anterior del observatorio (Geodata Salud.html), que no se publica;
  - pide a los buscadores no indexar el sitio (<meta robots>, robots.txt y cabecera X-Robots-Tag en _headers);
  - deja un zip listo para arrastrar en Cloudflare → Workers & Pages → el proyecto → Create deployment.

Uso (desde observatorios/geosalud):
    python scripts/publicar_web.py              → publicar_web/  y  publicar_web.zip
Volver a correrlo cada vez que se regeneren los datos o se cambie el frontend.
"""
from __future__ import annotations

import re
import shutil
import zipfile
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]          # observatorios/geosalud
FRONT = RAIZ / 'frontend'
DEST = RAIZ / 'publicar_web'
ZIP = RAIZ / 'publicar_web.zip'

PAGINAS = ['vigilancia', 'prediccion', 'municipio', 'territorio', 'determinantes', 'reportes']   # 27-11-2026: Predicción reemplaza a Pronóstico y Tendencias
COMUNES = ['geosalud.css', 'geosalud-comun.js']
DATOS = ['geodata-data.js', 'vigilancia-data.js', 'pronostico-data.js', 'demografia-data.js', 'aede_data.js']

NOINDEX = '<meta name="robots" content="noindex, nofollow">'
VERSION_ANTERIOR = re.compile(r'\s*<a href="Geodata Salud\.html">Versión anterior del observatorio</a>')


def main() -> None:
    if DEST.exists():
        shutil.rmtree(DEST)
    DEST.mkdir()
    archivos = [f'{p}.html' for p in PAGINAS] + [f'{p}.js' for p in PAGINAS] + COMUNES + DATOS
    faltan = [a for a in archivos if not (FRONT / a).exists()]
    if faltan:
        raise SystemExit(f'Faltan en frontend/: {faltan}')

    # Cada página solo puede pedir archivos que se publican (evita enlaces rotos en la web)
    publicados = set(archivos)
    for p in PAGINAS:
        html = (FRONT / f'{p}.html').read_text(encoding='utf-8')
        pedidos = {re.sub(r'\?.*$', '', x) for x in re.findall(r'(?:src|href)="([^"#:]+?\.(?:js|css|html)[^"]*)"', html)}
        rotos = pedidos - publicados - {'Geodata Salud.html'}
        if rotos:
            raise SystemExit(f'{p}.html pide archivos que no se publican: {sorted(rotos)}')
        html = VERSION_ANTERIOR.sub('', html)
        if 'name="robots"' not in html:
            html = html.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n{NOINDEX}', 1)
        (DEST / f'{p}.html').write_text(html, encoding='utf-8')
    for a in archivos:
        if not a.endswith('.html'):
            shutil.copy2(FRONT / a, DEST / a)

    redirecciones = ('/  /vigilancia  302\n/index.html  /vigilancia  302\n'
                     # Direcciones viejas: Pronóstico y Tendencias quedaron dentro de Predicción
                     '/pronostico  /prediccion  301\n/pronostico.html  /prediccion  301\n'
                     '/tendencias  /prediccion  301\n/tendencias.html  /prediccion  301\n')
    (DEST / '_redirects').write_text(redirecciones, encoding='utf-8')
    (DEST / '_headers').write_text('/*\n  X-Robots-Tag: noindex, nofollow\n', encoding='utf-8')
    (DEST / 'robots.txt').write_text('User-agent: *\nDisallow: /\n', encoding='utf-8')

    if ZIP.exists():
        ZIP.unlink()
    with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted(DEST.iterdir()):
            z.write(f, f.name)
    total = sum(f.stat().st_size for f in DEST.iterdir())
    print(f'{DEST.name}/: {len(list(DEST.iterdir()))} archivos, {total / 1e6:.1f} MB · {ZIP.name}: {ZIP.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
