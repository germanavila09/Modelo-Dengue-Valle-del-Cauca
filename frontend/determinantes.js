/* GeoSalud · Determinantes: población DANE, clima y entomología. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS) return;
  const { fmt, esc, NOMBRE, cssv, lineas, inicio, piramideSVG, MESES } = GS;
  const META = inicio(), anio = META.anio_actual;
  const CODS = Object.keys(NOMBRE).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const hp = new URLSearchParams(location.hash.slice(1));

  /* Población */
  const selP = $('pob-lugar');
  selP.add(new Option('Valle del Cauca', 'VALLE'));
  CODS.forEach((c) => selP.add(new Option(NOMBRE[c], c)));
  if (NOMBRE[hp.get('mun')]) selP.value = hp.get('mun');
  function poblacion() {
    const c = selP.value, L = (DEMO_PIRAMIDE[c] || []);
    const tot = L.reduce((a, r) => a + r.cantidad, 0), muj = L.filter((r) => r.sexo === 'F').reduce((a, r) => a + r.cantidad, 0);
    const may = L.filter((r) => r.orden >= 14).reduce((a, r) => a + r.cantidad, 0), men = L.filter((r) => r.orden <= 3).reduce((a, r) => a + r.cantidad, 0);
    $('nota-pob').textContent = `${c === 'VALLE' ? 'Valle del Cauca' : NOMBRE[c]}, ${DEMO_META.anio_estructura}: ${fmt(tot)} habitantes; ` +
      `${fmt(muj / tot * 100, 1)} % mujeres; ${fmt(men / tot * 100, 1)} % menores de 15 años; ${fmt(may / tot * 100, 1)} % de 65 o más. Fuente: ${DEMO_META.fuente}.`;
    $('piramide').innerHTML = piramideSVG(c);
  }
  selP.addEventListener('change', poblacion); poblacion();

  /* Clima: solo los municipios con datos */
  const conClima = [...new Set(CLIMADATA.map((r) => r.MPIO_CCDGO))].filter((c) => NOMBRE[c]).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const selC = $('clima-lugar');
  const ultimoAnio = (c) => Math.max(...CLIMADATA.filter((r) => r.MPIO_CCDGO === c).map((r) => r.año));
  conClima.forEach((c) => { const u = ultimoAnio(c); selC.add(new Option(`${NOMBRE[c]}${u < anio ? ` (hasta ${u})` : ''}`, c)); });
  selC.value = conClima.includes(hp.get('mun')) ? hp.get('mun') : conClima.includes('76001') ? '76001' : conClima[0];
  function clima() {
    const c = selC.value;
    const F = CLIMADATA.filter((r) => r.MPIO_CCDGO === c).sort((a, b) => a.año - b.año || a.mes - b.mes);
    const anios = [...new Set(F.map((r) => r.año))];
    const serie = (y, k) => Array.from({ length: 12 }, (_, i) => { const r = F.find((x) => x.año === y && x.mes === i + 1); return r && r[k] != null ? r[k] : null; });
    const color = (y) => (y === anio ? cssv('--ink') : y === anio - 1 ? cssv('--accent') : cssv('--rule'));
    const ord = (arr) => arr.sort((a, b) => (a.y >= anio - 1) - (b.y >= anio - 1) || a.y - b.y);
    const ejeX = MESES.map((m, i) => [i, m]);
    $('lluvia').innerHTML = lineas(ord(anios.map((y) => ({ y, valores: serie(y, 'total_precipitation'), color: color(y), ancho: y >= anio - 1 ? 2.2 : 1.1, etiqueta: String(y), rotulo: y >= anio - 1 ? String(y) : '' }))),
      { w: 560, h: 220, etiquetasX: ejeX, titulo: `Lluvia mensual en ${NOMBRE[c]}` });
    const T = F.filter((r) => r.mean_max_temperature != null || r.mean_min_temperature != null).slice(-24);
    $('temperatura').innerHTML = T.length < 2 ? `<p class="vacio">No hay datos de temperatura para ${esc(NOMBRE[c])}.</p>` : lineas([
      { valores: T.map((r) => r.mean_max_temperature), color: cssv('--n-b1'), ancho: 2, etiqueta: 'Máxima' },
      { valores: T.map((r) => r.mean_min_temperature), color: cssv('--accent'), ancho: 2, etiqueta: 'Mínima' },
    ], { w: 560, h: 200, fmtY: (v) => fmt(v, 0), titulo: `Temperatura en ${NOMBRE[c]}`,
      etiquetasX: T.map((r, i) => [i, r.mes === 1 || (i === 0 && r.mes < 11) ? `${MESES[r.mes - 1]} ${r.año}` : '']).filter((x) => x[1]) });
    const u = F[F.length - 1];
    const uL = [...F].reverse().find((r) => r.total_precipitation != null) || u;
    $('nota-clima').textContent = `Clima satelital de los ${conClima.length} municipios (lluvia: CHIRPS, completada con GSMaP ajustado donde CHIRPS aún no llega; temperatura: reanálisis ERA5-Land, que suele quedar por debajo de lo que miden las estaciones en los valles cálidos). ` +
      `${NOMBRE[c]}: ${anios[0]}–${u.año}; lluvia hasta ${MESES_L[uL.mes - 1]} de ${uL.año}, temperatura hasta ${MESES_L[u.mes - 1]} de ${u.año}. ` +
      `Lluvia: ${anios.includes(anio) ? `${anio} en negro, ` : ''}${anios.includes(anio - 1) ? `${anio - 1} en azul, ` : ''}años anteriores en gris.` +
      (T.length >= 2 ? ` Temperatura de los últimos ${T.length} meses con dato: máxima en naranja, mínima en azul.` : '');
  }
  if (conClima.length) { selC.addEventListener('change', clima); clima(); } else $('nota-clima').textContent = 'Sin datos de clima.';

  /* Tabla de población e incidencia */
  const filas = CODS.map((c) => {
    const g = GEODATA.find((r) => r.MPIO_CCDGO === c && r.año === anio) || {}, d = DEMO_MUN_TOTAL[c] || {};
    const L = DEMO_PIRAMIDE[c] || [], men = L.filter((r) => r.orden <= 3).reduce((a, r) => a + r.cantidad, 0);
    return { c, pob: g.población || d.poblacion_total, fem: d.pct_femenino, men15: d.poblacion_total ? men / d.poblacion_total * 100 : null, casos: g.conteo_dengue || 0, inc: g.incidencia_dengue || 0, clima: conClima.includes(c) };
  });
  let orden = { k: 'inc', desc: true };
  const cols = [['c', 'Municipio'], ['pob', `Población ${anio}`], ['fem', '% mujeres'], ['men15', '% menores de 15'], ['casos', `Casos ${anio}`], ['inc', 'Incidencia por 100.000'], ['clima', 'Clima']];
  function tabla() {
    const F = [...filas].sort((a, b) => { const va = orden.k === 'c' ? NOMBRE[a.c] : a[orden.k], vb = orden.k === 'c' ? NOMBRE[b.c] : b[orden.k];
      return (va > vb ? 1 : va < vb ? -1 : 0) * (orden.desc ? -1 : 1); });
    $('tabla-pob').innerHTML = `<caption class="nota" style="text-align:left">Toque un encabezado para ordenar. Incidencia de dengue y dengue grave por procedencia, ${anio} hasta la SE ${META.se_max}.</caption>` +
      `<thead><tr>${cols.map(([k, t]) => `<th scope="col" ${k === 'c' ? '' : 'class="num"'} aria-sort="${orden.k === k ? (orden.desc ? 'descending' : 'ascending') : 'none'}"><button type="button" data-k="${k}" class="orden">${t}${orden.k === k ? (orden.desc ? ' ▼' : ' ▲') : ''}</button></th>`).join('')}</tr></thead>` +
      `<tbody>${F.map((r) => `<tr><th scope="row"><a href="municipio.html#mun=${r.c}">${esc(NOMBRE[r.c])}</a></th><td class="num">${fmt(r.pob)}</td><td class="num">${r.fem == null ? '—' : fmt(r.fem, 1)}</td>` +
        `<td class="num">${r.men15 == null ? '—' : fmt(r.men15, 1)}</td><td class="num">${fmt(r.casos)}</td><td class="num">${fmt(r.inc, 1)}</td><td>${r.clima ? 'Sí' : '—'}</td></tr>`).join('')}</tbody>`;
    $('tabla-pob').querySelectorAll('button.orden').forEach((b) => b.addEventListener('click', () => {
      orden = { k: b.dataset.k, desc: orden.k === b.dataset.k ? !orden.desc : b.dataset.k !== 'c' }; tabla(); }));
  }
  tabla();
})();
