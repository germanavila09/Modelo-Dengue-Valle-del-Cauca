/* GeoSalud · Sala situacional municipal: la situación de dengue de un municipio en una sola pantalla.
   Datos: geodata-data.js, vigilancia-data.js, demografia-data.js (DANE) y aede_data.js. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS || typeof VIG_CLASIF === 'undefined') { $('corte').textContent = 'No se encontraron los datos.'; return; }
  const { NIVELES, NV, fmt, casos, esc, NOMBRE, muestra, motivo, canalSVG, construirMapa, encuadrar, cssv, corte, nivelTexto, notaCero, MESES } = GS;
  const META = VIG_META, anio = META.anio_actual;
  const SEMANAS = Object.keys(VIG_CLASIF).map(Number).sort((a, b) => a - b);
  const CODS = Object.keys(NOMBRE).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const estado = { mun: '76147', se: META.se_recomendada };
  const hp = new URLSearchParams(location.hash.slice(1));
  if (NOMBRE[hp.get('mun')]) estado.mun = hp.get('mun');
  if (SEMANAS.includes(+hp.get('se'))) estado.se = +hp.get('se');

  $('corte').textContent = corte(META, $('corte'));
  const selMun = $('mun'), selSe = $('se');
  CODS.forEach((c) => selMun.add(new Option(NOMBRE[c], c)));
  SEMANAS.forEach((s) => selSe.add(new Option(`SE ${s}${s === META.se_max ? ' (incompleta)' : ''}`, s)));
  selMun.addEventListener('change', () => pintar({ mun: selMun.value }));
  selSe.addEventListener('change', () => pintar({ se: +selSe.value }));
  $('se-ant').addEventListener('click', () => pintar({ se: estado.se - 1 }));
  $('se-sig').addEventListener('click', () => pintar({ se: estado.se + 1 }));
  $('imprimir').addEventListener('click', () => window.print());
  window.addEventListener('hashchange', () => {
    const p = new URLSearchParams(location.hash.slice(1));
    if (NOMBRE[p.get('mun')] && p.get('mun') !== estado.mun) pintar({ mun: p.get('mun') });
  });
  $('pie').textContent = `Fuente: ${META.tabla}. ${META.definicion_caso}; canal y clasificación con el evento ${META.canal.evento} ` +
    `(Bortman, años ${META.canal.anios_referencia.join(', ')}; ${META.canal.norma}). Población: ${META.poblacion_fuente}. Generado el ${META.generado}.`;

  const valleAnual = {};
  GEODATA.forEach((r) => { const v = (valleAnual[r.año] ??= { c: 0, p: 0 }); v.c += r.conteo_dengue; v.p += r.población || 0; });
  const fila = (cod, y) => GEODATA.find((r) => r.MPIO_CCDGO === cod && r.año === y) || {};
  const pct = (a, b) => (b ? a / b * 100 : null);

  /* Mapa de vecinos (no interactivo; la lista lleva los enlaces) */
  const mini = construirMapa($('mini-mapa'), { ancho: 400, etiqueta: 'Municipio y sus vecinos', interactivo: false });

  function barrasAnual(cod) {
    const anios = Object.keys(valleAnual).map(Number).sort();
    const w = 600, h = 230, m = { t: 22, r: 8, b: 26, l: 8 }, iw = w - m.l - m.r, ih = h - m.t - m.b;
    const val = anios.map((y) => fila(cod, y).incidencia_dengue ?? 0), vv = anios.map((y) => valleAnual[y].p ? valleAnual[y].c / valleAnual[y].p * 1e5 : 0);
    const top = Math.max(...val, ...vv) * 1.1 || 1, bw = iw / anios.length;
    const Y = (v) => m.t + ih - v / top * ih;
    let g = `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="${cssv('--rule')}"/>`;
    anios.forEach((y, i) => {
      const x = m.l + i * bw, bx = x + bw * 0.2, bwid = bw * 0.6;
      g += `<rect x="${bx.toFixed(1)}" y="${Y(val[i]).toFixed(1)}" width="${bwid.toFixed(1)}" height="${(Y(0) - Y(val[i])).toFixed(1)}" fill="${cssv('--accent')}" rx="2">` +
        `<title>${y}: ${fmt(val[i], 1)} por 100.000 (${casos(fila(cod, y).conteo_dengue || 0)}) · Valle ${fmt(vv[i], 1)}</title></rect>`;
      g += `<line x1="${(x + bw * 0.12).toFixed(1)}" x2="${(x + bw * 0.88).toFixed(1)}" y1="${Y(vv[i]).toFixed(1)}" y2="${Y(vv[i]).toFixed(1)}" stroke="${cssv('--ink')}" stroke-width="2"/>`;
      g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(Math.min(Y(val[i]), Y(vv[i])) - 6).toFixed(1)}" font-size="11" text-anchor="middle" fill="${cssv('--ink')}">${fmt(val[i], 0)}</text>`;
      g += `<text x="${(x + bw / 2).toFixed(1)}" y="${h - 6}" font-size="12" text-anchor="middle" fill="${cssv('--muted')}">${y}${y === anio ? '*' : ''}</text>`;
    });
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Incidencia anual de ${esc(NOMBRE[cod])} frente al Valle del Cauca">${g}</svg>` +
      `<p class="nota">* ${anio} hasta la SE ${META.se_max}. Valle ${anio}: ${fmt(vv[vv.length - 1], 1)} por 100.000.</p>`;
  }

  function contexto(cod) {
    const partes = [];
    if (typeof AEDE !== 'undefined') {
      const nomL = { HH: 'alto rodeado de alto', LL: 'bajo rodeado de bajo', HL: 'alto rodeado de bajo', LH: 'bajo rodeado de alto', NS: 'sin agrupamiento significativo' };
      const serie = AEDE.anios.map((y) => ({ y, m: AEDE.resultados[String(y)].municipios.find((x) => x.codigo === cod) }));
      const act = serie[serie.length - 1].m;
      partes.push(`<div><h3 style="margin:0 0 4px;font-size:15px">Agrupamiento espacial (LISA)</h3><p class="nota" style="font-size:14px;color:var(--ink)">` +
        `En ${anio}: <b>${nomL[act.lisa]}</b> (incidencia del municipio ${fmt(act.incidencia, 1)}; promedio de sus vecinos ${fmt(act.lag, 1)}).</p>` +
        `<p class="nota">Años con agrupamiento significativo: ${serie.filter((s) => s.m.lisa !== 'NS').map((s) => `${s.y} (${s.m.lisa})`).join(', ') || 'ninguno'}.</p></div>`);
    }
    const climaTodo = (typeof CLIMADATA !== 'undefined' ? CLIMADATA : []).filter((r) => r.MPIO_CCDGO === cod && r.total_precipitation != null).sort((a, b) => a.año - b.año || a.mes - b.mes);
    const clima = climaTodo.slice(-12);
    if (clima.length) {
      const w = 600, h = 110, bw = w / 12, mx = Math.max(...clima.map((r) => r.total_precipitation || 0)) || 1;
      const g = clima.map((r, i) => `<rect x="${(i * bw + 3).toFixed(1)}" y="${(90 - (r.total_precipitation || 0) / mx * 80).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${((r.total_precipitation || 0) / mx * 80).toFixed(1)}" fill="${cssv('--accent-soft')}"><title>${MESES[r.mes - 1]} ${r.año}: ${fmt(r.total_precipitation, 0)} mm · máx. ${fmt(r.mean_max_temperature, 1)} °C</title></rect>` +
        `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${h - 4}" font-size="10" text-anchor="middle" fill="${cssv('--muted')}">${MESES[r.mes - 1]}</text>`).join('');
      const u = clima[clima.length - 1];
      partes.push(`<div><h3 style="margin:0 0 4px;font-size:15px">Lluvia de los últimos 12 meses</h3><p class="nota">Hasta ${MESES[u.mes - 1]} ${u.año}: ${fmt(u.total_precipitation, 0)} mm en el último mes; temperatura máxima media ${fmt(u.mean_max_temperature, 1)} °C. Satélite: lluvia CHIRPS/GSMaP, temperatura ERA5-Land.</p>` +
        `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Precipitación mensual de los últimos 12 meses">${g}</svg></div>`);
    } else {
      partes.push(`<div><h3 style="margin:0 0 4px;font-size:15px">Clima</h3><p class="nota">Todavía no hay datos de clima satelital para este municipio.</p></div>`);
    }
    partes.push(`<div><h3 style="margin:0 0 4px;font-size:15px">Riesgo entomológico</h3><p class="nota">Índice de pupas por persona, viviendas y manzanas en el módulo de entomología.</p>` +
      `<a class="enlace-sala" href="https://riesgo-entomologico-valle.pages.dev" rel="noopener">Abrir el riesgo entomológico →</a></div>`);
    return partes.join('');
  }

  function pintar(cambio = {}) {
    Object.assign(estado, cambio);
    estado.se = Math.min(Math.max(estado.se, SEMANAS[0]), SEMANAS[SEMANAS.length - 1]);
    const cod = estado.mun, nom = NOMBRE[cod], r = VIG_CLASIF[estado.se][cod];
    history.replaceState(null, '', `#mun=${cod}&se=${estado.se}`);
    document.title = `${nom} · Sala situacional · GeoSalud`;
    selMun.value = cod; selSe.value = estado.se;
    $('se-ant').disabled = estado.se === SEMANAS[0];
    $('se-sig').disabled = estado.se === SEMANAS[SEMANAS.length - 1];

    // racha de semanas fuera de lo esperado
    let racha = 0;
    for (let s = estado.se; s >= SEMANAS[0] && VIG_CLASIF[s][cod].nivel !== 'DENTRO DE LO ESPERADO'; s--) racha++;
    $('titulo').textContent = nom;
    $('insignia').innerHTML = `${muestra(r.nivel)}${NV[r.nivel].nombre} · SE ${estado.se}`;
    $('lead').textContent = `En la SE ${estado.se}, ${nom} está ${nivelTexto(r.nivel)}: ${motivo(r)}. ` +
      (racha > 1 ? `Lleva ${racha} semanas seguidas en alerta o brote (desde la SE ${estado.se - racha + 1}). ` : '') +
      (estado.se === META.se_max ? 'Esta semana todavía está incompleta.' : '');

    const S = VIG_SERIE_210[cod], f = fila(cod, anio), v = valleAnual[anio];
    const cifra = (val, t, s) => `<div class="cifra"><b>${val}</b><span>${t}</span><small>${s}</small></div>`;
    $('cifras').innerHTML =
      cifra(fmt(S[estado.se - 1]), `casos de dengue en la SE ${estado.se}`, estado.se > 1 ? `${fmt(S[estado.se - 2])} en la SE ${estado.se - 1} · límite superior ${fmt(r.ls, 1)}` : '') +
      cifra(fmt(f.conteo_dengue), `casos en ${anio}`, `${casos(f.casos_220 || 0).replace('casos', 'graves').replace('caso', 'grave')} · hasta la SE ${META.se_max}`) +
      cifra(fmt(f.incidencia_dengue, 1), 'casos por 100.000 habitantes', `Valle: ${fmt(v.p ? v.c / v.p * 1e5 : null, 1)} · población ${fmt(f.población)}`) +
      cifra(`${fmt(pct(f.hospitalizados, f.conteo_dengue), 0)} %`, 'de los casos hospitalizados', `${fmt(pct(f.menores_15, f.conteo_dengue), 0)} % en menores de 15 años`);

    $('nota-canal').textContent = `SE ${estado.se}: ${casos(r.casos)} · media geométrica ${fmt(r.mg, 2)} · límite superior ${fmt(r.ls, 2)}. La franja gris es la ventana de 6 semanas.${notaCero(r)}`;
    $('canal').innerHTML = canalSVG(cod, estado.se);

    const cuenta = Object.fromEntries(NIVELES.map((x) => [x.id, 0]));
    $('historia').innerHTML = SEMANAS.map((s) => {
      const n = VIG_CLASIF[s][cod].nivel; cuenta[n]++;
      return `<span role="listitem" class="${s === estado.se ? 'actual' : ''}" style="background:var(${NV[n].css});color:var(${NV[n].css}-ink)" ` +
        `title="SE ${s}: ${NV[n].nombre} · ${casos(VIG_CLASIF[s][cod].casos)}" aria-label="SE ${s}: ${NV[n].nombre}">${s % 5 === 0 ? s : ''}</span>`;
    }).join('');
    $('nota-historia').textContent = `Cada casilla es una semana de ${anio} (SE ${SEMANAS[0]} a ${SEMANAS[SEMANAS.length - 1]}); el borde marca la semana elegida.`;
    $('resumen-historia').innerHTML = NIVELES.map((x) => `<span>${muestra(x.id)}${x.nombre}: ${cuenta[x.id]} semanas</span>`).join('');

    $('anual').innerHTML = barrasAnual(cod);

    const vec = (AEDE.vecinos || {})[cod] || [];
    Object.entries(mini.caminos).forEach(([c, el]) => {
      const x = VIG_CLASIF[estado.se][c];
      el.setAttribute('fill', cssv(NV[x.nivel].css));
      let ti = el.querySelector('title');
      if (!ti) { ti = document.createElementNS(GS.SVGNS, 'title'); el.appendChild(ti); }
      ti.textContent = `${NOMBRE[c]} · ${NV[x.nivel].nombre} · ${casos(x.casos)} en la SE ${estado.se}`;
      el.classList.toggle('foco', c === cod);
      el.classList.toggle('lejos', c !== cod && !vec.includes(c));
    });
    encuadrar(mini, [cod, ...vec]);
    GS.rotular(mini, { cods: [cod, ...vec], escala: mini.svg.viewBox.baseVal.width / mini.ancho });
    $('vecinos').innerHTML = vec.length ? vec.map((c) => { const x = VIG_CLASIF[estado.se][c];
      return `<li><a href="#mun=${c}&se=${estado.se}">${muestra(x.nivel)}${esc(NOMBRE[c])}<small>${NV[x.nivel].nombre} · ${casos(x.casos)}</small></a></li>`; }).join('')
      : '<li class="nota">Sin vecinos dentro del Valle del Cauca.</li>';

    const T = (typeof DEMO_MUN_TOTAL !== 'undefined' && DEMO_MUN_TOTAL[cod]) || null;
    $('nota-poblacion').textContent = T ? `${fmt(T.poblacion_total)} habitantes en ${typeof DEMO_META !== 'undefined' ? DEMO_META.anio_estructura : anio}: ` +
      `${fmt(100 - T.pct_femenino, 1)} % hombres y ${fmt(T.pct_femenino, 1)} % mujeres. Fuente: DANE.` : '';
    $('piramide').innerHTML = GS.piramideSVG(cod);
    $('contexto').innerHTML = contexto(cod);
    $('pronostico').innerHTML = GS.panelPronostico(cod, innerWidth < 640 ? { w: 560, h: 320 } : { w: 1000, h: 260 });
  }

  pintar();
})();
