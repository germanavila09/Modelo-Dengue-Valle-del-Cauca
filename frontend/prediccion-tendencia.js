/* Hash compartido de la página Predicción: cada parte escribe solo sus claves */
window.GS_HASH = window.GS_HASH || ((o) => {
  const h = new URLSearchParams(location.hash.slice(1));
  Object.entries(o).forEach(([k, v]) => (v == null || v === '' ? h.delete(k) : h.set(k, v)));
  history.replaceState(null, '', `#${h.toString()}`);
});
/* GeoSalud · Predicción (parte de tendencia): series semanales año a año, total anual, comparación y espacio del pronóstico. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS) return;
  const { fmt, NOMBRE, cssv, lineas, barrasH, segmentado } = GS;
  const META = GS.inicio(), anio = META.anio_actual;
  const ANIOS = [...new Set(GEODATA.map((r) => r.año))].sort();
  const CODS = Object.keys(NOMBRE).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const hp = new URLSearchParams(location.hash.slice(1));
  const estado = { lugar: NOMBRE[hp.get('lugar')] ? hp.get('lugar') : '76', medida: hp.get('medida') === 'incidencia' ? 'incidencia' : 'casos', comparar: ANIOS.includes(+hp.get('comparar')) && +hp.get('comparar') !== anio ? +hp.get('comparar') : null };
  const ANCHO = innerWidth < 640 ? 560 : 1000;
  const nombreLugar = (c) => (c === '76' ? 'Valle del Cauca' : NOMBRE[c]);
  const sel = $('lugar');
  sel.add(new Option('Valle del Cauca (todos)', '76'));
  CODS.forEach((c) => sel.add(new Option(NOMBRE[c], c)));
  sel.addEventListener('change', () => pintar({ lugar: sel.value }));
  const selC = $('comparar');
  selC.add(new Option('Ningún año', ''));
  ANIOS.filter((y) => y !== anio).reverse().forEach((y) => selC.add(new Option(y === 2024 ? '2024 (epidemia)' : String(y), y)));
  selC.addEventListener('change', () => pintar({ comparar: selC.value ? +selC.value : null }));

  const pob = (c, y) => (c === '76' ? GEODATA.filter((r) => r.año === y).reduce((a, r) => a + (r.población || 0), 0) : (GEODATA.find((r) => r.MPIO_CCDGO === c && r.año === y) || {}).población);
  const semanal = (c, y) => {
    const W = window.GEOSALUD_WEEKLY, arr = c === '76'
      ? W['76001'][y].cases.map((_, i) => Object.values(W).reduce((a, m) => (m[y].cases[i] == null ? a : a + m[y].cases[i]), 0)).map((v, i) => (W['76001'][y].cases[i] == null ? null : v))
      : W[c][y].cases;
    if (estado.medida === 'casos') return arr;
    const p = pob(c, +y); return arr.map((v) => (v == null || !p ? null : v / p * 1e5));
  };
  const anual = (c, y) => { const f = c === '76' ? GEODATA.filter((r) => r.año === y) : GEODATA.filter((r) => r.MPIO_CCDGO === c && r.año === y);
    const cs = f.reduce((a, r) => a + r.conteo_dengue, 0), p = f.reduce((a, r) => a + (r.población || 0), 0);
    return estado.medida === 'casos' ? cs : (p ? cs / p * 1e5 : 0); };

  function pintar(cambio = {}) {
    const { externo, ...resto } = cambio;
    const nuevoLugar = resto.lugar && resto.lugar !== estado.lugar;
    Object.assign(estado, resto);
    GS_HASH({ lugar: estado.lugar, medida: estado.medida, comparar: estado.comparar || '' });
    if (nuevoLugar && !externo && estado.lugar !== '76') document.dispatchEvent(new CustomEvent('gs:lugar', { detail: { c: estado.lugar, origen: 'tendencia' } }));
    sel.value = estado.lugar; selC.value = estado.comparar || '';
    segmentado($('medidas'), [['casos', 'Casos'], ['incidencia', 'Por 100.000']], estado.medida, (v) => pintar({ medida: v }));
    const L = estado.lugar, nom = nombreLugar(L), unidad = estado.medida === 'casos' ? 'casos' : 'casos por 100.000 habitantes';
    const fmtY = estado.medida === 'casos' ? (v) => fmt(v) : (v) => fmt(v, v < 10 ? 1 : 0);
    $('t-sem').textContent = `Tendencia de ${nom}: casos por semana frente a lo habitual`;

    // semanal: el año en curso frente al rango histórico (años de referencia del canal), y opcionalmente un año elegido
    const ult = META.se_max, w26 = semanal(L, String(anio)), REF = META.canal.anios_referencia;
    const hist = REF.map((y) => semanal(L, String(y)));
    const col = (i) => hist.map((h) => h[i]).filter((v) => v != null).sort((a, b) => a - b);
    const lo = [], hi = [], med = [];
    const cuantil = (c, p) => { if (!c.length) return null; const k = (c.length - 1) * p, a = Math.floor(k); return c[a] + (c[Math.min(a + 1, c.length - 1)] - c[a]) * (k - a); };
    for (let i = 0; i < 52; i++) { const c = col(i); lo.push(cuantil(c, 0.25) ?? 0); hi.push(cuantil(c, 0.75) ?? 0); med.push(cuantil(c, 0.5)); }
    const series = [{ valores: med, color: cssv('--muted'), ancho: 1.4, punteada: true, etiqueta: 'Mediana de los años de referencia' }];
    const comp = estado.comparar ? semanal(L, String(estado.comparar)) : null;
    if (comp) series.push({ valores: comp, color: cssv('--accent'), ancho: 1.8, etiqueta: String(estado.comparar), rotulo: String(estado.comparar) });
    series.push({ valores: w26.map((v, i) => (i >= ult - 2 && i <= ult - 1 ? v : null)), color: cssv('--ink'), ancho: 2, punteada: true, etiqueta: `SE ${ult} incompleta` });
    series.push({ valores: w26.map((v, i) => (i < ult - 1 ? v : null)), color: cssv('--ink'), ancho: 2.8, etiqueta: String(anio), rotulo: String(anio) });
    $('semanal').innerHTML = lineas(series, { w: ANCHO, h: ANCHO < 1000 ? 340 : 300, titulo: `Casos semanales de ${nom}: ${anio} frente a años anteriores`, fmtY,
      bandas: [{ lo, hi, color: cssv('--accent-soft'), opacidad: 0.45, etiqueta: `Rango habitual (mitad central de ${REF.join(', ')})` }],
      etiquetasX: [[0, 'SE 1'], [9, '10'], [19, '20'], [29, '30'], [39, '40'], [51, '52']],
      tips: (i) => `SE ${i + 1}: ${w26[i] == null ? '' : `${anio} ${fmtY(w26[i])}${i === ult - 1 ? ' (incompleta)' : ''} · `}mediana ${fmtY(med[i])} · rango habitual ${fmtY(lo[i])}–${fmtY(hi[i])}` +
        (comp && comp[i] != null ? ` · ${estado.comparar} ${fmtY(comp[i])}` : '') });
    const lin = (c, d) => `<svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="${c}" stroke-width="2.4" ${d ? 'stroke-dasharray="4 3"' : ''}/></svg>`;
    $('leyenda-sem').innerHTML = `<span>${lin(cssv('--ink'))}${anio}</span><span>${lin(cssv('--ink'), 1)}SE ${ult} (incompleta)</span>` +
      `<span><i class="muestra" style="background:var(--accent-soft)"></i>Rango habitual (años de referencia del canal)</span><span>${lin(cssv('--muted'), 1)}Mediana</span>` +
      (comp ? `<span>${lin(cssv('--accent'))}${estado.comparar}</span>` : '');
    $('nota-sem').textContent = `${nom}, ${unidad} de dengue y dengue grave por semana de inicio de síntomas. La franja es el rango habitual de cada semana: ` +
      `la mitad central (percentiles 25 a 75) de ${REF.join(', ')}, los años de referencia del canal; 2024 se excluye por epidémico. En la SE ${ult - 1}, ${anio} lleva ${fmtY(w26[ult - 2])} frente a una mediana de ${fmtY(med[ult - 2])}` +
      `${w26[ult - 2] > hi[ult - 2] ? ', por encima del rango habitual' : ''}. La SE ${ult} está incompleta por el retraso de notificación.`;

    // total anual
    $('anual').innerHTML = barrasH(ANIOS.map((y) => ({ etiqueta: y === anio ? `${y} (a SE ${ult})` : String(y), valor: anual(L, y),
      color: y === anio ? cssv('--ink') : cssv('--accent') })), { ancho: 560, fmtV: estado.medida === 'casos' ? (v) => fmt(v) : (v) => fmt(v, 1) });
    $('nota-anual').textContent = `${nom}: ${unidad} por año.`;

    // comparación
    if (L === '76') {
      const top = CODS.map((c) => ({ c, v: (GEODATA.find((r) => r.MPIO_CCDGO === c && r.año === anio) || {}).incidencia_dengue || 0 }))
        .sort((a, b) => b.v - a.v).slice(0, 15);
      $('t-tcomp').textContent = `Municipios con mayor incidencia en ${anio}`;
      $('nota-tcomp').textContent = `Casos por 100.000 habitantes en ${anio}, hasta la SE ${ult}. Toque un nombre para ver su tendencia.`;
      $('comparacion').innerHTML = barrasH(top.map(({ c, v }) => ({ etiqueta: NOMBRE[c], valor: v, href: `prediccion.html#lugar=${c}&medida=${estado.medida}` })), { ancho: 560 });
      $('comparacion').querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); pintar({ lugar: a.getAttribute('href').split('lugar=')[1].split('&')[0] }); }));
    } else {
      const g = (c) => { const p = pob(c, anio), arr = GEOSALUD_WEEKLY;
        const v = c === '76' ? arr['76001'][anio].cases.map((_, i) => Object.values(arr).reduce((a, m) => a + (m[anio].cases[i] || 0), 0)) : arr[c][anio].cases;
        return v.map((x, i) => (i >= ult ? null : x / p * 1e5)); };
      $('t-tcomp').textContent = `${nom} frente al Valle, ${anio}`;
      $('nota-tcomp').textContent = 'Casos por 100.000 habitantes por semana. Así se compara un municipio con el departamento sin importar su tamaño.';
      $('comparacion').innerHTML = lineas([{ valores: g('76'), color: cssv('--muted'), ancho: 1.6, etiqueta: 'Valle', rotulo: 'Valle' },
        { valores: g(L), color: cssv('--accent'), ancho: 2.4, etiqueta: nom, rotulo: nom }],
      { w: 560, h: 240, titulo: `${nom} frente al Valle`, fmtY: (v) => fmt(v, 1), etiquetasX: [[0, '1'], [9, '10'], [19, '20'], [29, '30'], [39, '40'], [51, '52']] });
    }

  }
  /* Si se elige un municipio en el mapa o la tabla del pronóstico, la tendencia lo sigue */
  document.addEventListener('gs:lugar', (e) => {
    if (e.detail.origen === 'tendencia' || !NOMBRE[e.detail.c] || e.detail.c === estado.lugar) return;
    pintar({ lugar: e.detail.c, externo: true });
  });
  pintar();
})();
