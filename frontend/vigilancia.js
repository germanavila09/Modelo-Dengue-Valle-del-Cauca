/* GeoSalud · Situación actual: clasificación municipal (Circular Conjunta 013 de 2023) y canal endémico de Bortman.
   Datos: vigilancia-data.js y geodata-data.js (scripts/exportar_cifras_oficiales.py, desde public.modelo_dengue). */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (typeof VIG_CLASIF === 'undefined' || typeof GEO_MUNI === 'undefined' || !window.GS) {
    $('corte').textContent = 'No se encontraron los datos (vigilancia-data.js / geodata-data.js).';
    return;
  }
  const { NIVELES, NV, fmt, casos, esc, NOMBRE, muestra, motivo, reducido, canalSVG, construirMapa, cssv, corte, notaCero } = GS;
  const META = VIG_META, anio = META.anio_actual;
  const SEMANAS = Object.keys(VIG_CLASIF).map(Number).sort((a, b) => a - b);
  const estado = { se: META.se_recomendada, mun: null, filtro: null };
  const hp = new URLSearchParams(location.hash.slice(1));
  if (SEMANAS.includes(+hp.get('se'))) estado.se = +hp.get('se');
  if (NOMBRE[hp.get('mun')]) estado.mun = hp.get('mun');

  /* Cabecera, controles y metodología */
  $('corte').textContent = corte(META, $('corte'));
  const sel = $('se');
  SEMANAS.forEach((s) => sel.add(new Option(`SE ${s}${s === META.se_max ? ' (incompleta)' : ''}`, s)));
  sel.addEventListener('change', () => pintar({ se: +sel.value }));
  $('se-ant').addEventListener('click', () => pintar({ se: estado.se - 1 }));
  $('se-sig').addEventListener('click', () => pintar({ se: estado.se + 1 }));
  $('imprimir').addEventListener('click', () => window.print());
  $('csv').addEventListener('click', descargarCSV);
  const c = META.canal;
  $('met').innerHTML = [
    ['Norma', c.norma],
    ['Método', `${c.metodo}: ln(x+1) por año, media geométrica = exp(media) − 1, IC 95 % = media ± t(0,975; n−1)·s/√n`],
    ['Años de referencia', c.anios_referencia.join(', ') + ' (2024 excluido por comportamiento epidémico)'],
    ['Evento', `SIVIGILA ${c.evento} (dengue), municipio de procedencia, semana de inicio de síntomas`],
    ['Ventana de análisis', 'Las 6 semanas que terminan en la semana clasificada'],
    ['Brote tipo II', 'Las 6 semanas de la ventana sobre el límite superior y tendencia creciente (las 3 últimas suman más casos que las 3 primeras)'],
    ['Brote tipo I', 'Al menos 3 de las últimas 5 semanas sobre el límite superior'],
    ['Alerta', 'Las 2 últimas semanas sobre la media geométrica'],
    ['Semana recomendada', META.nota_se],
    ['Fuente de casos', `${META.tabla} (${META.fuentes.join(', ')})`],
    ['Validación', 'Reproduce el informe oficial de la SE 44 de 2026: 42 de 42 municipios con la misma clasificación'],
  ].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  $('pie').textContent = `Fuente: ${META.tabla}. ${META.definicion_caso}; el canal y la clasificación usan solo el evento ${c.evento}. ` +
    `Población: ${META.poblacion_fuente}. Generado el ${META.generado}. Secretaría Departamental de Salud del Valle del Cauca.`;

  /* Mapa */
  const mapa = construirMapa($('mapa'), {
    etiqueta: 'Mapa de riesgo por municipio',
    onSelect: (cod) => pintar({ mun: cod }),
    onHover: (cod, el) => {
      const r = VIG_CLASIF[estado.se][cod], box = $('mapa').getBoundingClientRect(), b = el.getBoundingClientRect(), t = $('tip');
      t.textContent = `${NOMBRE[cod]} · ${NV[r.nivel].nombre} · ${casos(r.casos)} en la SE ${estado.se}`;
      t.style.left = `${b.left - box.left + b.width / 2}px`;
      t.style.top = `${b.top - box.top + b.height / 2}px`;
      t.classList.add('on');
    },
    onLeave: () => $('tip').classList.remove('on'),
  });
  const irDetalle = () => $('t-detalle').scrollIntoView({ behavior: reducido() ? 'auto' : 'smooth', block: 'start' });
  const totSE = (s) => Object.values(VIG_SERIE_210).reduce((a, v) => a + (v[s - 1] || 0), 0);

  /* Vista de entrada: canal endémico y datos generales del Valle del Cauca */
  function detalleValle(R, filas) {
    const D = VIG_DEPTO, r = D.clasif[estado.se], se = estado.se;
    $('t-detalle').textContent = 'Canal endémico del Valle del Cauca';
    const acum = (arr) => arr.slice(0, se).reduce((a, v) => a + (v || 0), 0);
    const actual = acum(D.serie_210);
    const ref = META.canal.anios_referencia.filter((y) => D.historico_210[y]).map((y) => acum(D.historico_210[y])).sort((a, b) => a - b);
    const mediana = ref.length ? (ref.length % 2 ? ref[(ref.length - 1) / 2] : (ref[ref.length / 2 - 1] + ref[ref.length / 2]) / 2) : null;
    const previo = D.historico_210[anio - 1] ? acum(D.historico_210[anio - 1]) : null;
    let racha = 0; for (let s = se; s >= SEMANAS[0] && D.clasif[s] && D.clasif[s].nivel !== 'DENTRO DE LO ESPERADO'; s--) racha++;
    const gAnio = GEODATA.filter((x) => x.año === anio);
    const sum = (k) => gAnio.reduce((a, x) => a + (x[k] || 0), 0);
    const top = [...filas].sort((a, b) => b.casos - a.casos).slice(0, 3), totS = filas.reduce((a, f) => a + f.casos, 0);
    const pct = (a, b) => (b ? fmt(a / b * 100, 0) : '—');
    const dato = (v, t) => `<div><b>${v}</b><span>${t}</span></div>`;
    return `<p style="margin:0;font-size:15px"><span class="nivel">${muestra(r.nivel)}<b>Valle del Cauca</b></span> · ${NV[r.nivel].nombre}: ${motivo(r)}.</p>` +
      `<p class="nota">SE ${se}: ${casos(r.casos)} de dengue (ficha 210) · media geométrica ${fmt(r.mg, 1)} · límite superior ${fmt(r.ls, 1)}. ` +
      `Canal con la suma de los 42 municipios, mismos años de referencia (${META.canal.anios_referencia.join(', ')}). La franja gris marca la ventana de 6 semanas.</p>` +
      canalSVG('76', se) +
      `<div class="datos-depto">` +
      dato(fmt(actual), `casos de dengue acumulados hasta la SE ${se} de ${anio}; ` + (previo != null && previo === mediana
        ? `${anio - 1} llevaba ${fmt(previo)}, que es además la mediana de los años de referencia`
        : [mediana != null ? `mediana de los años de referencia: ${fmt(mediana)}` : '', previo != null ? `${anio - 1}: ${fmt(previo)}` : ''].filter(Boolean).join('; '))) +
      dato(racha ? `${racha} ${racha === 1 ? 'semana' : 'semanas'}` : 'Ninguna', racha ? 'seguidas en alerta o brote para el departamento' : 'semana en alerta o brote: el departamento está dentro de lo esperado') +
      dato(`${pct(top.reduce((a, f) => a + f.casos, 0), totS)} %`, `de los casos de la SE ${se} están en ${top.map((f) => `${esc(f.nombre)} (${fmt(f.casos)})`).join(', ')}`) +
      dato(`${pct(sum('hospitalizados'), sum('conteo_dengue'))} %`, `de los casos de ${anio} fueron hospitalizados; ${pct(sum('menores_15'), sum('conteo_dengue'))} % son menores de 15 años (dengue y dengue grave)`) +
      `</div><p class="nota" style="margin-top:12px">Toque un municipio en el mapa o en la tabla para ver su canal.</p>` +
      `<a class="enlace-sala" href="prediccion.html#ver=valle">Ver la tendencia y el pronóstico del Valle →</a>`;
  }

  function pintar(cambio = {}) {
    Object.assign(estado, cambio);
    estado.se = Math.min(Math.max(estado.se, SEMANAS[0]), SEMANAS[SEMANAS.length - 1]);
    const R = VIG_CLASIF[estado.se];
    const filas = Object.entries(R).map(([cod, r]) => ({ cod, ...r, nombre: NOMBRE[cod] }))
      .sort((a, b) => NV[a.nivel].orden - NV[b.nivel].orden || b.casos - a.casos || a.nombre.localeCompare(b.nombre));
    history.replaceState(null, '', `#se=${estado.se}${estado.mun ? `&mun=${estado.mun}` : ''}`);
    sel.value = estado.se;
    $('se-ant').disabled = estado.se === SEMANAS[0];
    $('se-sig').disabled = estado.se === SEMANAS[SEMANAS.length - 1];

    const n = Object.fromEntries(NIVELES.map((x) => [x.id, filas.filter((f) => f.nivel === x.id)]));
    const sobre = n['BROTE TIPO II'].length + n['BROTE TIPO I'].length + n['ALERTA'].length;
    const lista = (arr) => arr.map((f) => f.nombre).join(', ');
    $('titulo').textContent = `En la semana ${estado.se}, ${sobre} de los 42 municipios superan lo esperado para dengue`;
    const lead = [];
    if (n['BROTE TIPO II'].length) lead.push(`${lista(n['BROTE TIPO II'])} ${n['BROTE TIPO II'].length === 1 ? 'está' : 'están'} en brote tipo II`);
    if (n['BROTE TIPO I'].length) lead.push(`${n['BROTE TIPO I'].length} en brote tipo I`);
    if (n['ALERTA'].length) lead.push(`${n['ALERTA'].length} en alerta`);
    $('lead').textContent = (lead.length ? lead.join(', ') + '. ' : '') +
      `El departamento registró ${fmt(totSE(estado.se))} casos de dengue con inicio de síntomas en la SE ${estado.se}` +
      (estado.se > 1 ? ` (${fmt(totSE(estado.se - 1))} en la anterior).` : '.') +
      (estado.se === META.se_max ? ' Esta semana todavía está incompleta por el retraso de notificación.' : '');

    const gAnio = GEODATA.filter((r) => r.año === anio);
    const casosAnio = gAnio.reduce((a, r) => a + r.conteo_dengue, 0), pobAnio = gAnio.reduce((a, r) => a + (r.población || 0), 0);
    const cifra = (v, t, s) => `<div class="cifra"><b>${v}</b><span>${t}</span><small>${s}</small></div>`;
    $('cifras').innerHTML =
      cifra(`${sobre} de 42`, 'municipios en brote o alerta', `semana ${estado.se} · Circular 013 de 2023`) +
      cifra(fmt(totSE(estado.se)), `casos de dengue en la SE ${estado.se}`, estado.se > 1 ? `${fmt(totSE(estado.se - 1))} en la SE ${estado.se - 1}` : '') +
      cifra(fmt(casosAnio), `casos en ${anio}`, `dengue y dengue grave hasta la SE ${META.se_max}`) +
      cifra(fmt(pobAnio ? casosAnio / pobAnio * 1e5 : null, 1), 'casos por 100.000 habitantes', `año ${anio} · población DANE`);

    Object.entries(mapa.caminos).forEach(([cod, el]) => {
      const r = R[cod];
      el.setAttribute('fill', cssv(NV[r.nivel].css));
      el.setAttribute('aria-label', `${NOMBRE[cod]}: ${NV[r.nivel].nombre}, ${casos(r.casos)}`);
      el.classList.toggle('sel', cod === estado.mun);
      el.style.opacity = estado.filtro && r.nivel !== estado.filtro ? '0.35' : '1';
    });
    $('leyenda').innerHTML = NIVELES.map((x) => `<button type="button" class="chip" data-nivel="${x.id}" aria-pressed="${estado.filtro === x.id}">` +
      `${muestra(x.id)}${x.nombre}<span class="n">${n[x.id].length}</span></button>`).join('');
    $('leyenda').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () =>
      pintar({ filtro: estado.filtro === b.dataset.nivel ? null : b.dataset.nivel })));

    if (!estado.mun && GS.hayDepto()) $('detalle').innerHTML = detalleValle(R, filas);
    else {
      const cod = estado.mun || filas[0].cod, r = R[cod];
      $('t-detalle').textContent = `Canal endémico de ${NOMBRE[cod]}`;
      $('detalle').innerHTML = (GS.hayDepto() ? '<button type="button" class="boton volver" id="volver">← Volver al Valle del Cauca</button>' : '') +
        `<p style="margin:0;font-size:15px"><span class="nivel">${muestra(r.nivel)}<b>${esc(NOMBRE[cod])}</b></span> · ` +
        `${NV[r.nivel].nombre}: ${motivo(r)}.</p>` +
        `<p class="nota">SE ${estado.se}: ${casos(r.casos)} · media geométrica ${fmt(r.mg, 2)} · límite superior ${fmt(r.ls, 2)}. La franja gris marca la ventana de 6 semanas.${notaCero(r)}</p>` +
        canalSVG(cod, estado.se) +
        `<a class="enlace-sala" href="municipio.html#mun=${cod}&se=${estado.se}">Abrir la sala situacional de ${esc(NOMBRE[cod])} →</a>`;
      const v = $('volver'); if (v) v.addEventListener('click', () => pintar({ mun: null }));
    }

    const ven = Array.from({ length: 6 }, (_, i) => estado.se - 5 + i);
    const conProb = GS.hayPronostico() && estado.se >= PRONOSTICO.meta.datos_hasta.se - 1 && filas.some((f) => GS.probLS(f.cod) != null);
    const celdaProb = (cod) => { const p = GS.probLS(cod); return p == null ? '<td>—</td>' : `<td class="${p >= 0.5 ? 'sobre' : ''}">${fmt(p * 100, 0)} %</td>`; };
    const visibles = filas.filter((f) => !estado.filtro || f.nivel === estado.filtro);
    $('nota-tabla').textContent = `${visibles.length} municipios${estado.filtro ? ' · ' + NV[estado.filtro].nombre : ''}. ` +
      'En la ventana, ▲ indica una semana por encima del límite superior.' +
      (conProb ? ` La última columna sale del pronóstico (${PRONOSTICO.meta.modelo}).` : '');
    $('tabla').innerHTML = `<thead><tr><th scope="col">Municipio</th><th scope="col">Nivel</th><th scope="col">Casos SE ${estado.se}</th>` +
      `<th scope="col">Media geom.</th><th scope="col">Lím. superior</th>${ven.map((s) => `<th scope="col">SE ${s}</th>`).join('')}` +
      `<th scope="col">Sobre LS (últ. 5)</th><th scope="col">Sobre media (últ. 2)</th><th scope="col">6 consecutivas</th><th scope="col">Tendencia</th>${conProb ? '<th scope="col" title="Máximo semanal de la probabilidad pronosticada de superar el límite superior en las próximas 4 semanas">Prob. de superar el LS (próx. 4 SE)</th>' : ''}</tr></thead><tbody>` +
      visibles.map((f) => `<tr data-cod="${f.cod}" class="${f.cod === estado.mun ? 'sel' : ''}">` +
        `<td><span class="nivel">${muestra(f.nivel)}<a href="municipio.html#mun=${f.cod}&se=${estado.se}" style="color:inherit">${esc(f.nombre)}</a></span></td><td>${NV[f.nivel].nombre}</td>` +
        `<td>${f.casos}</td><td>${fmt(f.mg, 2)}</td><td>${fmt(f.ls, 2)}</td>` +
        ven.map((s, i) => { const lsS = VIG_CANAL[f.cod].ls[s - 1], v = f.ventana[i];
          return `<td class="${v > lsS ? 'sobre' : ''}" title="Límite superior SE ${s}: ${fmt(lsS, 2)}">${v}</td>`; }).join('') +
        `<td>${f.se_sobre_ls_ult5}</td><td>${f.se_sobre_mg_ult2}</td><td>${f.seis_sobre_ls ? 'Sí' : 'No'}</td><td>${f.tendencia_creciente ? 'Creciente' : '—'}</td>${conProb ? celdaProb(f.cod) : ''}</tr>`).join('') +
      '</tbody>';
    $('tabla').querySelectorAll('tr[data-cod]').forEach((tr) => tr.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      pintar({ mun: tr.dataset.cod }); irDetalle();
    }));

    const mult = filas.filter((f) => f.nivel !== 'DENTRO DE LO ESPERADO' && (!estado.filtro || f.nivel === estado.filtro));
    $('multiplos').innerHTML = mult.length ? mult.map((f) => `<button type="button" class="mini" data-cod="${f.cod}" aria-pressed="${f.cod === estado.mun}">` +
      `<h3>${muestra(f.nivel)}${esc(f.nombre)}</h3><p>${NV[f.nivel].nombre} · ${casos(f.casos)} en la SE ${estado.se} · LS ${fmt(f.ls, 1)}</p>` +
      canalSVG(f.cod, estado.se, { w: 260, h: 110, ejes: false }) + '</button>').join('')
      : '<p class="nota">Ningún municipio en este nivel.</p>';
    $('multiplos').querySelectorAll('.mini').forEach((b) => b.addEventListener('click', () => { pintar({ mun: b.dataset.cod }); irDetalle(); }));
  }

  function descargarCSV() {
    const se = estado.se, R = VIG_CLASIF[se], ven = Array.from({ length: 6 }, (_, i) => se - 5 + i);
    const cab = ['CODIGO', 'MUNICIPIO', 'CLASIFICACION', `CASOS_SE${se}`, `MEDIA_GEOM_SE${se}`, `LIM_SUP_SE${se}`,
      ...ven.flatMap((s) => [`SE${s}_casos`, `SE${s}_lim_sup`]), 'SE_SOBRE_LIM_SUP_en_5', 'SE_SOBRE_MEDIA_en_2', '6_CONSEC_SOBRE_LIM_SUP', 'TENDENCIA_CRECIENTE'];
    const filas = Object.entries(R).sort((a, b) => NV[a[1].nivel].orden - NV[b[1].nivel].orden || b[1].casos - a[1].casos).map(([cod, r]) =>
      [cod, NOMBRE[cod], r.nivel, r.casos, r.mg, r.ls, ...ven.flatMap((s, i) => [r.ventana[i], VIG_CANAL[cod].ls[s - 1].toFixed(2)]),
        r.se_sobre_ls_ult5, r.se_sobre_mg_ult2, r.seis_sobre_ls ? 'SI' : 'NO', r.tendencia_creciente ? 'SI' : 'NO']);
    const txt = '﻿' + [cab, ...filas].map((f) => f.map((v) => String(v).replace('.', ',')).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = `clasificacion_municipal_SE${se}_${anio}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  pintar();
})();
