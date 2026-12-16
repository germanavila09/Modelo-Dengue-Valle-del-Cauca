/* GeoSalud · Territorio: un solo mapa con capas (nivel semanal, incidencia, casos, cambio interanual, agrupamiento LISA). */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS) return;
  const { NIVELES, NV, fmt, casos, esc, NOMBRE, muestra, construirMapa, cssv, SECUENCIAL, DIVERGENTE, cortesCuantiles, claseDe, barrasH, segmentado, inicio } = GS;
  const META = inicio(), anio = META.anio_actual;
  const SEMANAS = Object.keys(VIG_CLASIF).map(Number).sort((a, b) => a - b);
  const ANIOS = [...new Set(GEODATA.map((r) => r.año))].sort();
  const CAPAS = [['nivel', 'Nivel semanal'], ['incidencia', 'Incidencia'], ['casos', 'Casos'], ['cambio', 'Cambio anual'], ['lisa', 'Agrupamiento']];
  const LISA = { HH: ['Alto rodeado de alto', '#8C2D04'], HL: ['Alto rodeado de bajo', '#F4A582'], LH: ['Bajo rodeado de alto', '#92C5DE'], LL: ['Bajo rodeado de bajo', '#2166AC'], NS: ['Sin agrupamiento significativo', '#E3E6E0'] };
  const hp = new URLSearchParams(location.hash.slice(1));
  const estado = { capa: CAPAS.some(([c]) => c === hp.get('capa')) ? hp.get('capa') : 'nivel', se: META.se_recomendada, anio: anio };
  const fila = (cod, y) => GEODATA.find((r) => r.MPIO_CCDGO === cod && r.año === y) || {};

  const mapa = construirMapa($('mapa'), {
    ancho: 520, etiqueta: 'Mapa de municipios del Valle del Cauca',
    onSelect: (cod) => { location.href = `municipio.html#mun=${cod}&se=${estado.se}`; },
    onHover: (cod, el) => { const box = $('mapa').getBoundingClientRect(), b = el.getBoundingClientRect(), t = $('tip');
      t.textContent = `${NOMBRE[cod]} · ${valorTexto(cod)}`; t.style.left = `${b.left - box.left + b.width / 2}px`; t.style.top = `${b.top - box.top + b.height / 2}px`; t.classList.add('on'); },
    onLeave: () => $('tip').classList.remove('on'),
  });
  const circulos = document.createElementNS(GS.SVGNS, 'g');
  circulos.setAttribute('aria-hidden', 'true');
  mapa.svg.appendChild(circulos);
  if (mapa.rotulos) mapa.svg.appendChild(mapa.rotulos);   // los nombres quedan encima de los círculos

  const valor = (cod) => {
    if (estado.capa === 'nivel') return VIG_CLASIF[estado.se][cod].nivel;
    if (estado.capa === 'incidencia') return fila(cod, estado.anio).incidencia_dengue;
    if (estado.capa === 'casos') return fila(cod, estado.anio).conteo_dengue;
    if (estado.capa === 'cambio') { const a = fila(cod, estado.anio).incidencia_dengue, b = fila(cod, estado.anio - 1).incidencia_dengue; return b ? (a - b) / b * 100 : null; }
    const m = AEDE.resultados[String(estado.anio)]?.municipios.find((x) => x.codigo === cod); return m ? m.lisa : 'NS';
  };
  const valorTexto = (cod) => {
    const v = valor(cod);
    if (estado.capa === 'nivel') return `${NV[v].nombre} · ${casos(VIG_CLASIF[estado.se][cod].casos)} en la SE ${estado.se}`;
    if (estado.capa === 'incidencia') return `${fmt(v, 1)} por 100.000 en ${estado.anio}`;
    if (estado.capa === 'casos') return `${casos(v)} en ${estado.anio}`;
    if (estado.capa === 'cambio') return v == null ? 'sin dato' : `${v > 0 ? '+' : ''}${fmt(v, 0)} % frente a ${estado.anio - 1}`;
    return LISA[v][0];
  };

  function pintar(cambio = {}) {
    Object.assign(estado, cambio);
    if (estado.capa === 'cambio' && estado.anio === ANIOS[0]) estado.anio = ANIOS[1];
    history.replaceState(null, '', `#capa=${estado.capa}`);
    segmentado($('capas'), CAPAS, estado.capa, (v) => pintar({ capa: v }));
    const sel = $('periodo');
    sel.innerHTML = '';
    if (estado.capa === 'nivel') {
      $('lbl-periodo').textContent = 'Semana';
      SEMANAS.forEach((s) => sel.add(new Option(`SE ${s}${s === META.se_max ? ' (incompleta)' : ''}`, s)));
      sel.value = estado.se; sel.onchange = () => pintar({ se: +sel.value });
    } else {
      $('lbl-periodo').textContent = 'Año';
      ANIOS.filter((y) => estado.capa !== 'cambio' || y > ANIOS[0]).forEach((y) => sel.add(new Option(y === anio ? `${y} (hasta la SE ${META.se_max})` : y, y)));
      sel.value = estado.anio; sel.onchange = () => pintar({ anio: +sel.value });
    }
    const cods = Object.keys(mapa.caminos), vals = Object.fromEntries(cods.map((c) => [c, valor(c)]));
    let leyenda = '', color = () => cssv('--n-ok'), nota = '', rank = [];
    circulos.innerHTML = '';
    if (estado.capa === 'nivel') {
      color = (c) => cssv(NV[vals[c]].css);
      leyenda = NIVELES.map((x) => `<div class="chip" style="cursor:default">${muestra(x.id)}${x.nombre}<span class="n">${cods.filter((c) => vals[c] === x.id).length}</span></div>`).join('');
      nota = `Clasificación de la Circular 013 de 2023 en la SE ${estado.se}. Toque un municipio para abrir su sala situacional.`;
      rank = cods.filter((c) => vals[c] !== 'DENTRO DE LO ESPERADO').sort((a, b) => NV[vals[a]].orden - NV[vals[b]].orden || VIG_CLASIF[estado.se][b].casos - VIG_CLASIF[estado.se][a].casos)
        .map((c) => ({ etiqueta: NOMBRE[c], valor: VIG_CLASIF[estado.se][c].casos, color: cssv(NV[vals[c]].css), href: `municipio.html#mun=${c}&se=${estado.se}`, nota: NV[vals[c]].nombre }));
    } else if (estado.capa === 'incidencia' || estado.capa === 'casos') {
      if (estado.capa === 'incidencia') {
        const cortes = cortesCuantiles(cods.map((c) => vals[c]), 5);
        color = (c) => (vals[c] == null ? cssv('--n-ok') : SECUENCIAL[claseDe(vals[c], cortes) + 1]);
        const lim = [0, ...cortes];
        leyenda = lim.map((l, i) => `<div class="chip" style="cursor:default"><i class="muestra" style="background:${SECUENCIAL[i + 1]}"></i>${i < cortes.length ? `${fmt(l, 0)} – ${fmt(cortes[i], 0)}` : `más de ${fmt(l, 0)}`}</div>`).join('');
        nota = `Casos de dengue y dengue grave por 100.000 habitantes en ${estado.anio}, en cinco grupos con igual número de municipios. Población: DANE.`;
      } else {
        color = () => cssv('--rule-2');
        const mx = Math.max(...cods.map((c) => vals[c] || 0)) || 1;
        cods.forEach((c) => { const b = mapa.caminos[c].getBBox(), r = Math.sqrt((vals[c] || 0) / mx) * 34;
          if (r > 0) circulos.insertAdjacentHTML('beforeend', `<circle cx="${b.x + b.width / 2}" cy="${b.y + b.height / 2}" r="${r.toFixed(1)}" fill="${cssv('--accent')}" fill-opacity="0.55" stroke="${cssv('--card')}"/>`); });
        leyenda = [mx, mx / 4, mx / 16].map((v) => `<div class="chip" style="cursor:default"><svg width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="${(Math.sqrt(v / mx) * 18).toFixed(1)}" fill="${cssv('--accent')}" fill-opacity="0.55"/></svg>${casos(Math.round(v))}</div>`).join('');
        nota = `Casos de dengue y dengue grave en ${estado.anio}: el área de cada círculo es proporcional a los casos.`;
      }
      rank = cods.filter((c) => vals[c] != null).sort((a, b) => vals[b] - vals[a]).slice(0, 12)
        .map((c) => ({ etiqueta: NOMBRE[c], valor: vals[c], href: `municipio.html#mun=${c}&se=${estado.se}` }));
    } else if (estado.capa === 'cambio') {
      const cl = (v) => (v == null ? -1 : v < -50 ? 0 : v < -10 ? 1 : v <= 10 ? 2 : v <= 100 ? 3 : 4);
      color = (c) => (vals[c] == null ? cssv('--n-ok') : DIVERGENTE[cl(vals[c])]);
      leyenda = ['Bajó más de 50 %', 'Bajó entre 10 y 50 %', 'Estable (±10 %)', 'Subió entre 10 y 100 %', 'Subió más de 100 %']
        .map((t, i) => `<div class="chip" style="cursor:default"><i class="muestra" style="background:${DIVERGENTE[i]}"></i>${t}<span class="n">${cods.filter((c) => cl(vals[c]) === i).length}</span></div>`).join('');
      nota = `Cambio de la incidencia de ${estado.anio} frente a ${estado.anio - 1}.${estado.anio === anio ? ` Ojo: ${anio} va solo hasta la SE ${META.se_max}.` : ''}`;
      rank = cods.filter((c) => vals[c] != null).sort((a, b) => vals[b] - vals[a]).slice(0, 12)
        .map((c) => ({ etiqueta: NOMBRE[c], valor: Math.max(0, vals[c]), href: `municipio.html#mun=${c}&se=${estado.se}`, nota: `${fmt(vals[c], 0)} %` }));
    } else {
      color = (c) => LISA[vals[c]][1];
      leyenda = Object.entries(LISA).map(([k, [t, col]]) => `<div class="chip" style="cursor:default"><i class="muestra" style="background:${col}"></i>${t}<span class="n">${cods.filter((c) => vals[c] === k).length}</span></div>`).join('');
      const mo = AEDE.moran_serie.find((m) => m.año === estado.anio);
      nota = `LISA con vecindad Queen y 999 permutaciones (p < 0,05) sobre la incidencia de ${estado.anio}. I de Moran global: ${fmt(mo.I, 3)} (p = ${fmt(mo.p, 3)})${mo.sig ? ', significativo' : ', no significativo'}.`;
      rank = cods.filter((c) => vals[c] !== 'NS').map((c) => ({ etiqueta: NOMBRE[c], valor: fila(c, estado.anio).incidencia_dengue || 0, color: LISA[vals[c]][1], href: `municipio.html#mun=${c}&se=${estado.se}`, nota: LISA[vals[c]][0] }));
    }
    Object.entries(mapa.caminos).forEach(([c, el]) => { el.setAttribute('fill', color(c)); el.setAttribute('aria-label', `${NOMBRE[c]}: ${valorTexto(c)}`); });
    $('leyenda').innerHTML = leyenda;
    $('nota-capa').textContent = nota;
    const fv = estado.capa === 'nivel' || estado.capa === 'casos' ? (v) => fmt(v, 0) : estado.capa === 'cambio' ? (v) => `${fmt(v, 0)} %` : (v) => fmt(v, 1);
    $('ranking').innerHTML = rank.length ? barrasH(rank, { ancho: 520, fmtV: fv }) : '<p class="vacio">Ningún municipio en esta capa.</p>';
    $('t-mapa').textContent = CAPAS.find(([k]) => k === estado.capa)[1];
    $('lead').textContent = 'Un solo mapa con las capas del observatorio. Elija la capa y el periodo; toque un municipio para abrir su sala situacional.';
  }
  pintar();
})();
