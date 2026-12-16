/* GeoSalud · Predicción: tendencia y pronóstico de dengue en una sola sección.
   - Un mapa grande con la prioridad de los 42 municipios (o la situación de hoy).
   - Dos submódulos: Valle del Cauca o un municipio; la ficha y los gráficos siguen la selección.
   - Dos gráficos: semana a semana (canal endémico + pronóstico) y todo el periodo (2019 a hoy + validación + pronóstico).
   - Una sola escala en todo el observatorio: Esperado · Alerta · Brote, con los colores del canal (Circular 013).
     «Hoy» es la clasificación oficial; «Próximas 4 semanas» es la misma escala proyectada con el pronóstico,
     y la prioridad es ese nivel proyectado.
   Datos: pronostico-data.js (modelo/pronostico/publicar_pronostico.py → scripts/exportar_pronostico.py). */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS) return;
  const { fmt, esc, NOMBRE, NV, cssv, construirMapa, inicio, descargar, fecha, reducido, segmentado } = GS;
  const META = inicio(), ANIO = META.anio_actual;
  const seClas = META.se_recomendada;   // última semana con clasificación estable (la más reciente está incompleta)
  const pct = (v, d = 0) => `${fmt(v * 100, d)} %`;
  const signo = (v) => (v > 0.005 ? `+${fmt(v * 100, 0)} %` : v < -0.005 ? `−${fmt(Math.abs(v) * 100, 0)} %` : 'sin cambio');
  const anchoDe = (id, min = 300) => Math.max(min, Math.round($(id).clientWidth || 600));
  const nomLugar = (c) => (c === '76' ? 'el Valle del Cauca' : NOMBRE[c]);

  if (!GS.hayPronostico()) {
    $('titulo').textContent = 'Todavía no hay un pronóstico publicado.';
    $('aviso').innerHTML = '<p>Cuando el modelo publique <code>pronostico-data.js</code> (modelo/pronostico/publicar_pronostico.py), esta sección lo mostrará.</p>';
    return;
  }

  /* ── Escala única: los 4 niveles oficiales de la Circular 013 (Brote tipo II, Brote tipo I, Alerta, Dentro de lo esperado),
        con los mismos nombres y colores, para hoy y para la proyección de las próximas 4 semanas ── */
  const ACCION = {
    'BROTE TIPO II': 'Activar el plan de contingencia: control vectorial intensivo en los barrios con casos (eliminación de criaderos y control focalizado), alistar la red de servicios (triage, hidratación, camas de observación), búsqueda activa de casos y comunicación del riesgo.',
    'BROTE TIPO I': 'Activar o mantener el plan de contingencia: control vectorial en los barrios con casos, alistar la red de servicios, búsqueda activa de casos y comunicación del riesgo.',
    'ALERTA': 'Reforzar la vigilancia: revisar la notificación cada semana, eliminar criaderos donde hay casos, alertar a las IPS sobre el manejo clínico y reforzar los mensajes de prevención.',
    'DENTRO DE LO ESPERADO': 'Mantener la vigilancia rutinaria y la prevención permanente; revisar de nuevo con el próximo pronóstico.',
  };
  const INK = { 'BROTE TIPO II': '--n-b2-ink', 'BROTE TIPO I': '--n-b1-ink', 'ALERTA': '--n-al-ink', 'DENTRO DE LO ESPERADO': '--n-ok-ink' };
  const ESCALA = GS.NIVELES.map((n, k) => ({ id: n.id, nombre: n.nombre, css: n.css, ink: INK[n.id], orden: k, accion: ACCION[n.id] }));
  const ES = Object.fromEntries(ESCALA.map((x) => [x.id, x]));
  const nivelHoy = (c) => ((c === '76' ? (typeof VIG_DEPTO !== 'undefined' ? VIG_DEPTO.clasif[seClas] : null) : VIG_CLASIF[seClas][c]) || {}).nivel || 'DENTRO DE LO ESPERADO';
  const pMax = (c, series) => { const s = series[c]; return s && s.p_ls ? Math.max(...s.p_ls.slice(0, 4)) : 0; };
  const muestraNV = (n) => `<i class="muestra" style="background:var(${NV[n].css})"></i>`;
  const insignia = (id) => `<span class="insignia" style="background:var(${ES[id].css});color:var(${ES[id].ink});border-color:transparent">${ES[id].nombre}</span>`;

  /* ── Datos del modelo activo ── */
  const P = PRONOSTICO, CX = P.contexto || {};
  const IDS = GS.modelosPron(), MM = P.modelos || {}, DEF = P.modelo_defecto;
  /* ── Escala predictiva: el nivel oficial (Circular 013) proyectado semana a semana ──
     Se arman 99 escenarios de las próximas semanas con los cuantiles del pronóstico (el mismo cuantil en las 4 semanas:
     trayectorias coherentes, de la más baja a la más alta), se pegan a lo observado y a cada semana futura se le aplica
     la misma regla oficial de clasificación (src/canal_endemico.py). La SE más reciente, incompleta, se corrige por retraso. */
  const QK = ['0.025', '0.05', '0.1', '0.25', '0.5', '0.75', '0.9', '0.95', '0.975'];
  const UES = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);
  const ORDEN_NV = GS.NIVELES.map((n) => n.id);
  function clasificar(serie, C, se) {   // serie: casos por semana desde la SE 1 (índice se-1); misma regla que el informe oficial
    const w = [se - 5, se - 4, se - 3, se - 2, se - 1, se], o = w.map((x) => Math.round(serie[x - 1] || 0));
    const ls = w.map((x) => C.ls[(x - 1) % 52]), mg = w.map((x) => C.mg[(x - 1) % 52]);
    const sobreLS = o.map((v, i) => v > ls[i]), sobreMG = o.map((v, i) => v > mg[i]);   // comparación estricta, como el informe oficial
    if (sobreLS.every(Boolean) && o[3] + o[4] + o[5] > o[0] + o[1] + o[2]) return 'BROTE TIPO II';
    if (sobreLS.slice(1).filter(Boolean).length >= 3) return 'BROTE TIPO I';
    if (sobreMG[4] && sobreMG[5]) return 'ALERTA';
    return 'DENTRO DE LO ESPERADO';
  }
  const enCuantil = (q, i, u) => {
    const lv = QK.filter((k) => q[k]), xs = lv.map(Number);
    if (u <= xs[0]) return q[lv[0]][i];
    if (u >= xs[xs.length - 1]) return q[lv[lv.length - 1]][i];
    let k = 0; while (xs[k + 1] < u) k++;
    const t = (u - xs[k]) / (xs[k + 1] - xs[k]);
    return q[lv[k]][i] + (q[lv[k + 1]][i] - q[lv[k]][i]) * t;
  };
  const CACHE = {};
  function proyectar(c, series = P.series) {
    const key = `${c}|${series === P.series ? P.activo : Object.keys(MM).find((id) => MM[id].series === series)}`;
    if (CACHE[key]) return CACHE[key];
    const s = series[c], C = GS.canalDe(c);
    if (!s || !C) return (CACHE[key] = { nivel: nivelHoy(c), p: null, semanas: [], probs: [] });
    const ult = P.meta.datos_hasta.se, comp = (CX.completitud && CX.completitud['t-0']) || 1;
    const base = GS.serieDe(c).slice(0, ult).map((v) => v || 0);
    base[ult - 1] = base[ult - 1] / comp;   // semana incompleta, corregida por retraso
    const nF = s.se.length, cuenta = Array.from({ length: nF }, () => Object.fromEntries(ORDEN_NV.map((n) => [n, 0])));
    UES.forEach((u) => {
      const serie = base.concat(s.se.map((_, i) => enCuantil(s.q, i, u)));
      for (let i = 0; i < nF; i++) cuenta[i][clasificar(serie, C, ult + 1 + i)]++;
    });
    const probs = cuenta.map((x) => Object.fromEntries(ORDEN_NV.map((n) => [n, x[n] / UES.length])));
    const pAlMenos = (n) => Math.max(...probs.map((pr) => ORDEN_NV.slice(0, ORDEN_NV.indexOf(n) + 1).reduce((a, k) => a + pr[k], 0)));
    const nivel = ORDEN_NV.slice(0, 3).find((n) => pAlMenos(n) >= 0.5) || 'DENTRO DE LO ESPERADO';
    const p = nivel === 'DENTRO DE LO ESPERADO' ? 1 - pAlMenos('ALERTA') : pAlMenos(nivel);
    const semanas = probs.map((pr) => ORDEN_NV.reduce((a, n) => (pr[n] > pr[a] ? n : a), ORDEN_NV[3]));
    return (CACHE[key] = { nivel, p, semanas, probs, se: s.se });
  }
  /* Prioridad = nivel proyectado (el más alto con probabilidad de 50 % o más en alguna de las próximas 4 semanas) */
  const nivelFuturo = (c, series = P.series) => proyectar(c, series).nivel;
  const flecha = (hoy, fut) => { const d = ES[hoy].orden - ES[fut].orden; return d > 0 ? ['↑', 'sube', 'var(--n-b2)'] : d < 0 ? ['↓', 'baja', 'var(--accent)'] : ['=', 'se mantiene', 'var(--muted)']; };
  const tira = (pr) => `<span class="tira" aria-hidden="true">${pr.semanas.map((n, i) => `<i title="SE ${pr.se[i]}: ${esc(ES[n].nombre)} (${fmt(pr.probs[i][n] * 100, 0)} %)" style="background:var(${ES[n].css})"></i>`).join('')}</span>`;
  const CODS = Object.keys(NOMBRE).filter((c) => P.series[c]).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const pob = (c) => (c === '76' ? GEODATA.filter((r) => r.año === ANIO).reduce((a, r) => a + (r.población || 0), 0)
    : (GEODATA.find((r) => r.MPIO_CCDGO === c && r.año === ANIO) || {}).población);
  const hp = new URLSearchParams(location.hash.slice(1));
  const estado = { ver: hp.get('ver') === 'mun' && P.series[hp.get('mun')] ? 'mun' : 'valle', mun: P.series[hp.get('mun')] ? hp.get('mun') : null,
    capa: hp.get('capa') === 'hoy' ? 'hoy' : 'futuro', filtro: null, orden: 'prior', desc: false, nivel: GS.nivelPI(), buscar: '' };
  let M, S, EX, SE, filas, F, cuenta;
  function cargar() {
    M = P.meta; S = P.series; EX = P.explicacion || {}; SE = S['76'].se;
    filas = CODS.map((c) => {
      const e = EX[c] || {}, hab = pob(c), esp = e.esperado_4s ?? S[c].q['0.5'].reduce((a, v) => a + v, 0);
      const pr = proyectar(c);
      return { c, nombre: NOMBRE[c], prior: pr.nivel, pp: pr.p ?? 0, proy: pr, hoy: nivelHoy(c), p: pMax(c, S),
        notif: e.notificados_4s, esperado: esp, cambio: e.cambio_4s ?? 0, tasa: hab ? (esp / hab) * 1e5 : null };
    });
    F = Object.fromEntries(filas.map((f) => [f.c, f]));
    cuenta = Object.fromEntries(ESCALA.map((x) => [x.id, filas.filter((f) => f.prior === x.id)]));
    if (!estado.mun) estado.mun = [...filas].sort((a, b) => ES[a.prior].orden - ES[b.prior].orden || b.pp - a.pp || b.esperado - a.esperado)[0].c;
  }
  const rangoPI = (obj, nivel = estado.nivel) => { const [lo, hi] = GS.limitesPI(nivel); return obj && obj[lo] != null ? [obj[lo], obj[hi]] : null; };
  const lugar = () => (estado.ver === 'valle' ? '76' : estado.mun);

  /* ── Barra: submódulo (Valle / municipio), modelo, intervalo ── */
  const selMun = $('mun');
  CODS.forEach((c) => selMun.add(new Option(NOMBRE[c], c)));
  selMun.addEventListener('change', () => pintar({ ver: 'mun', mun: selMun.value }));
  function barra() {
    segmentado($('ver'), [['valle', 'Valle del Cauca'], ['mun', 'Municipio']], estado.ver, (v) => pintar({ ver: v }));
    selMun.value = estado.mun; selMun.style.opacity = estado.ver === 'valle' ? '.6' : '1';
    if (IDS.length > 1) {
      $('grupo-modelos').hidden = false;
      segmentado($('modelos'), IDS.map((id) => [id, esc(MM[id].meta.corto.replace(/ \(v1\.0\)/, '')) + (id === DEF ? '<small>publicado</small>' : '')]), P.activo, cambiarModelo);
    }
    segmentado($('niveles'), GS.nivelesDisponibles().map((n) => [String(n), `${n} %`]), String(estado.nivel), (v) => { estado.nivel = Number(v); GS.fijarNivelPI(estado.nivel); todo(); });
    $('barra-info').textContent = `Datos hasta la SE ${M.datos_hasta.se} de ${M.datos_hasta.anio}`;
    document.documentElement.style.setProperty('--barra-h', `${$('barra').offsetHeight}px`);
  }

  /* ── Mapa: prioridad (próximas 4 semanas) o situación de hoy, con la misma escala ── */
  const mapa = construirMapa($('mapa'), {
    ancho: 520, etiqueta: 'Mapa de prioridad por municipio',
    onSelect: (c) => pintar({ ver: 'mun', mun: c }),
    onHover: (c, el) => {
      const f = F[c]; if (!f) return;
      const box = $('mapa').getBoundingClientRect(), b = el.getBoundingClientRect(), t = $('tip');
      t.textContent = `${f.nombre}: hoy ${NV[f.hoy].nombre.toLowerCase()} → próximas 4 semanas ${ES[f.prior].nombre.toLowerCase()} · ${fmt(f.esperado, 0)} casos esperados`;
      t.style.left = `${b.left - box.left + b.width / 2}px`; t.style.top = `${b.top - box.top + b.height / 2}px`; t.classList.add('on');
    },
    onLeave: () => $('tip').classList.remove('on'),
  });
  /* Foco del mapa: al pasar a un municipio, el mapa se acerca a él (con sus vecinos de contexto) y lo rotula;
     al volver al Valle, se ve el departamento completo. Mantiene la proporción para que el recuadro no cambie de alto. */
  const VB0 = mapa.svg.getAttribute('viewBox').split(' ').map(Number), ASP = VB0[2] / VB0[3];
  mapa.svg.style.transition = 'none';
  const rotulo = document.createElementNS(GS.SVGNS, 'text');
  rotulo.setAttribute('text-anchor', 'middle'); rotulo.setAttribute('pointer-events', 'none');
  rotulo.setAttribute('style', `font-weight:700;fill:${cssv('--ink')};stroke:${cssv('--card')};stroke-width:3px;paint-order:stroke;vector-effect:non-scaling-stroke`);
  mapa.svg.appendChild(rotulo);
  let vbActual = [...VB0], anim = null;
  function enfocar() {
    const c = lugar();
    let dest = [...VB0];
    if (c !== '76' && mapa.caminos[c]) {
      const b = mapa.caminos[c].getBBox(), pad = Math.max(b.width, b.height) * 0.45 + 8;
      let w = b.width + 2 * pad, h = b.height + 2 * pad;
      if (w / h < ASP) w = h * ASP; else h = w / ASP;
      dest = [b.x + b.width / 2 - w / 2, b.y + b.height / 2 - h / 2, w, h];
      rotulo.textContent = NOMBRE[c];
      rotulo.setAttribute('x', (b.x + b.width / 2).toFixed(1));
      rotulo.setAttribute('y', (b.y - Math.max(4, w * 0.02)).toFixed(1));
      rotulo.setAttribute('font-size', (w * 0.045).toFixed(1));
    } else rotulo.textContent = '';
    GS.rotular(mapa, { escala: dest[2] / VB0[2], vista: dest, omitir: c !== '76' ? [c] : [] });
    mapa.svg.appendChild(rotulo);   // siempre encima de los municipios y de los rótulos
    const desde = [...vbActual], t0 = performance.now(), dur = reducido() ? 0 : 450;
    cancelAnimationFrame(anim);
    const paso = (t) => {
      const k = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3);
      vbActual = desde.map((v, i) => v + (dest[i] - v) * e);
      mapa.svg.setAttribute('viewBox', vbActual.map((v) => v.toFixed(2)).join(' '));
      if (k < 1) anim = requestAnimationFrame(paso);
    };
    anim = requestAnimationFrame(paso);
  }
  const grupoDe = (f) => (estado.capa === 'futuro' ? f.prior : f.hoy);
  $('volver').addEventListener('click', () => pintar({ ver: 'valle' }));
  function pintarMapa() {
    const fut = estado.capa === 'futuro';
    $('volver').hidden = estado.ver === 'valle';
    segmentado($('capa'), [['futuro', 'Próximas 4 semanas'], ['hoy', `Hoy (SE ${seClas})`]], estado.capa, (v) => pintar({ capa: v, filtro: null }));
    $('t-mapa').textContent = fut ? 'Prioridad de los 42 municipios' : `Situación de los 42 municipios en la SE ${seClas}`;
    $('nota-mapa').textContent = fut
      ? `Nivel oficial proyectado para las próximas 4 semanas (SE ${SE[0]} a ${SE[SE.length - 1]}) con la misma regla del canal endémico; ese nivel es la prioridad. Toque un municipio para verlo.`
      : `Clasificación oficial del canal endémico (Circular 013) en la SE ${seClas}, la última semana estable. Toque un municipio para verlo.`;
    Object.entries(mapa.caminos).forEach(([c, el]) => {
      const f = F[c]; if (!f) return;
      el.setAttribute('fill', cssv(fut ? ES[f.prior].css : NV[f.hoy].css));
      el.setAttribute('aria-label', `${f.nombre}: hoy ${NV[f.hoy].nombre}; próximas 4 semanas ${ES[f.prior].nombre}`);
      el.classList.toggle('sel', estado.ver === 'mun' && c === estado.mun);
      el.style.opacity = estado.filtro && grupoDe(f) !== estado.filtro ? '0.25' : estado.ver === 'mun' && c !== estado.mun ? '0.5' : '1';
    });
    const items = fut ? ESCALA.map((x) => [x.id, x.nombre, x.css, cuenta[x.id].length])
      : GS.NIVELES.map((n) => [n.id, n.nombre, n.css, filas.filter((f) => f.hoy === n.id).length]);
    $('leyenda').innerHTML = items.map(([id, nom, css, n]) => `<button type="button" class="chip" data-p="${esc(id)}" aria-pressed="${estado.filtro === id}">` +
      `<i class="muestra" style="background:var(${css})"></i>${esc(nom)}<span class="n">${n}</span></button>`).join('');
    $('leyenda').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => pintar({ filtro: estado.filtro === b.dataset.p ? null : b.dataset.p })));
  }
  $('regla').innerHTML =
    '<p><b>Una sola escala en todo el observatorio:</b> los cuatro niveles de la Circular 013 (Brote tipo II, Brote tipo I, Alerta y Dentro de lo esperado), con sus colores. ' +
    'Solo cambia el momento: <b>hoy</b> es la clasificación oficial de la última semana estable; <b>próximas 4 semanas</b> es el mismo nivel proyectado con el pronóstico.</p>' +
    '<p><b>Cómo se proyecta.</b> Con los cuantiles del pronóstico se arman 99 escenarios de las próximas 4 semanas, de los más bajos a los más altos; cada escenario se pega a los casos ya notificados ' +
    '(la última semana, incompleta, corregida por retraso) y a cada semana futura se le aplica la regla oficial: Brote tipo II, las 6 semanas de la ventana sobre el límite superior y en ascenso; ' +
    'Brote tipo I, 3 o más de las últimas 5 sobre el límite superior; Alerta, las 2 últimas sobre la media geométrica.</p>' +
    '<p><b>Nivel proyectado</b> es el más alto que alcanza el municipio con probabilidad de 50 % o más en alguna de las 4 semanas. La flecha dice si sube, baja o se mantiene frente a hoy, ' +
    'y la tira de 4 cuadros muestra el nivel más probable de cada semana.</p>' +
    '<p><b>Prioridad</b> es ese nivel proyectado: primero Brote tipo II, luego Brote tipo I, Alerta y Dentro de lo esperado; dentro de cada nivel, por probabilidad y casos esperados. ' +
    'Es un apoyo a la decisión: las acciones las define el equipo de ETV y vigilancia.</p>';

  /* ── Ficha de la selección (Valle o municipio) ── */
  const hecho = (etq, sub, valor, nota) => `<div class="hecho"><dt>${etq}${sub ? `<small>${sub}</small>` : ''}</dt><dd><b>${valor}</b>${nota ? `<small>${nota}</small>` : ''}</dd></div>`;
  function ficha() {
    const c = lugar(), e = EX[c] || {}, r = rangoPI(e.total_4s), hoy = nivelHoy(c), pr = proyectar(c), fut = pr.nivel, fl = flecha(hoy, fut), p = pMax(c, S);
    const esperado = e.esperado_4s ?? S[c].q['0.5'].reduce((a, v) => a + v, 0), hab = pob(c);
    $('sel-etq').textContent = c === '76' ? 'Valle del Cauca · 42 municipios' : `Municipio · ${NOMBRE[c]}`;
    $('titulo').textContent = `Se esperan unos ${fmt(esperado >= 100 ? Math.round(esperado / 10) * 10 : Math.round(esperado))} casos de dengue en ${nomLugar(c)} en las próximas 4 semanas`;
    $('par-niveles').innerHTML =
      `<div class="caja"><small>Hoy · SE ${seClas}</small><b>${muestraNV(hoy)}${esc(NV[hoy].nombre)}</b></div><span class="flecha" aria-hidden="true">→</span>` +
      `<div class="caja"><small>Proyectado SE ${SE[0]}–${SE[SE.length - 1]} · ${fl[1]}${pr.p != null ? ` · ${pct(pr.p)}` : ''}</small><b><i class="muestra" style="background:var(${ES[fut].css})"></i>${ES[fut].nombre}<span style="color:${fl[2]}">${fl[0]}</span></b>${pr.semanas.length ? tira(pr) : ''}</div>`;
    let h = hecho('Casos esperados', `SE ${SE[0]} a ${SE[SE.length - 1]}`, fmt(esperado, 0), r ? `${estado.nivel} %: entre ${fmt(r[0])} y ${fmt(r[1])}` : '') +
      hecho('Frente al ritmo actual', '', signo(e.cambio_4s ?? 0), e.reciente_semana != null ? `ahora unos ${fmt(e.reciente_semana, e.reciente_semana < 10 ? 1 : 0)} casos por semana` : '') +
      hecho('Probabilidad de superar el límite', 'la mayor de las 4 semanas', pct(p), (S[c].p_ls || []).slice(0, 4).map((v, i) => `SE ${SE[i]}: ${pct(v)}`).join(' · '));
    if (c === '76') {
      const roni = CX.roni;
      h += hecho('Municipios por nivel proyectado', 'de 42', ESCALA.map((x) => cuenta[x.id].length).join(' · '), 'brote II · brote I · alerta · esperado') +
        hecho(roni >= 0.5 ? 'El Niño (RONI, NOAA)' : roni <= -0.5 ? 'La Niña (RONI, NOAA)' : 'Índice El Niño (RONI)', '', roni == null ? '—' : `${roni > 0 ? '+' : ''}${fmt(roni, 1)}`,
          roni >= 1.5 ? 'evento fuerte; suele anteceder aumentos de dengue' : 'último valor publicado');
    } else {
      h += hecho('Por 100.000 habitantes', 'casos esperados en 4 semanas', hab ? fmt(esperado / hab * 1e5, 1) : '—', '');
    }
    $('ficha').innerHTML = h;
    $('accion').innerHTML = `<h3 class="sub"><span class="nivel"><i class="muestra" style="background:var(${ES[fut].css})"></i>Qué hacer${c === '76' ? ' en el departamento' : ` en ${esc(NOMBRE[c])}`}</span></h3>` +
      `<p class="lectura">${c === '76' ? `Priorizar los ${cuenta['BROTE TIPO II'].length + cuenta['BROTE TIPO I'].length} municipios proyectados en brote y los ${cuenta.ALERTA.length} en alerta (mapa y tabla). ` : ''}${esc(ES[fut].accion)}</p>` +
      (c === '76' ? '' : `<a class="enlace-sala" href="municipio.html#mun=${c}&se=${seClas}">Abrir la sala situacional de ${esc(NOMBRE[c])}</a>`);
  }

  /* ── Pronóstico de los modelos: abanico con la mediana de cada modelo entrenado, lectura y, al lado,
        la comparación de modelos (Valle) o por qué pronostica eso cada modelo (municipio) ── */
  function otrosModelos(c) {
    const yc = estado.comparar, lc = yc ? `<span><svg width="24" height="10" aria-hidden="true"><line x1="0" y1="5" x2="24" y2="5" stroke="${COLOR_COMP}" stroke-width="2.2"/></svg>${yc} en las mismas semanas</span>` : '';
    const lin = (col, a, guion) => `<svg width="24" height="10" aria-hidden="true"><line x1="0" y1="5" x2="24" y2="5" stroke="${col}" stroke-width="${a}"${guion ? ' stroke-dasharray="6 3"' : ''}/></svg>`;
    const base = `<span>${lin(cssv('--serie'), 2.2)}Observados (ficha ${esc(M.evento)})</span>${lc}<span>${lin(cssv('--z-limite'), 1.6, true)}Límite superior del canal</span>`;
    if (IDS.length < 2) return `<div class="zonas">${base}<span>${lin(cssv('--accent'), 2.4, true)}Pronóstico (mediana)</span><span><i class="muestra" style="background:var(--accent-soft)"></i>Intervalo del ${estado.nivel} %</span></div>`;
    return `<div class="zonas ley-modelos">${base}${IDS.map((id) => {
      const e = (MM[id].explicacion || {})[c] || {}, yo = id === P.activo;
      return `<span>${lin(GS.COLOR_MODELO[id], yo ? 3 : 1.8, yo)}${yo ? '<b>' : ''}${esc(MM[id].meta.corto)}: ${fmt(e.esperado_4s, 0)} casos${yo ? '</b>' : ''}</span>`;
    }).join('')}<span><i class="muestra" style="background:${GS.COLOR_MODELO[P.activo]};opacity:.3"></i>Intervalo del ${estado.nivel} % (${esc(MM[P.activo].meta.corto)})</span></div>`;
  }
  function pronostico() {
    const c = lugar(), s = S[c], q = s.q, nv = estado.nivel, [kLo, kHi] = GS.limitesPI(nv), ult = s.se.length - 1;
    const w = anchoDe('abanico');
    $('t-pron').textContent = `Pronóstico de los modelos · ${c === '76' ? 'Valle del Cauca' : NOMBRE[c]}`;
    $('n-pron').textContent = `Últimas 16 semanas y SE ${s.se[0]} a ${s.se[ult]} de ${s.anio[ult]}. ` +
      (estado.comparar ? `La línea ${NOMBRE_COLOR_COMP} es ${estado.comparar} en las mismas semanas. ` : '') +
      (IDS.length > 1 ? `Cada línea es la mediana de un modelo entrenado; la franja es el intervalo del modelo en pantalla (${MM[P.activo].meta.corto}), que se cambia en la barra o en la tabla de modelos. ` : '') +
      'Pase el cursor por cada semana.';
    const yc = estado.comparar, compS = yc ? semanalAnio(c, yc) : null;
    $('abanico').innerHTML = GS.abanicoSVG(c, { w, h: Math.round(Math.min(400, Math.max(260, w * 0.48))), nivel: nv, modelos: true,
      comparar: yc ? { anio: yc, valores: compS, color: COLOR_COMP } : null });
    $('ley-pron').innerHTML = otrosModelos(c);
    const lsF = s.se.map((x) => GS.canalDe(c).ls[Math.min(x, 52) - 1]), pV = pMax(c, S);
    $('lectura-pron').innerHTML =
      `Entre ${fmt(q['0.5'][0])} y ${fmt(q['0.5'][ult])} casos por semana${q['0.5'][ult] > q['0.5'][0] * 1.05 ? ', con tendencia a subir' : q['0.5'][ult] < q['0.5'][0] * 0.95 ? ', con tendencia a bajar' : ''}. ` +
      `Con ${nv} % de probabilidad, la SE ${s.se[0]} quedará entre ${fmt(q[kLo][0])} y ${fmt(q[kHi][0])}, y la SE ${s.se[ult]} entre ${fmt(q[kLo][ult])} y ${fmt(q[kHi][ult])}. ` +
      `La SE ${M.datos_hasta.se} (punteada) aún está incompleta. ` +
      `${c === '76' ? 'El Valle en conjunto' : NOMBRE[c]} tiene ${pV < 0.01 ? 'menos de 1 %' : `a lo sumo ${pct(pV)}`} de probabilidad de superar su límite superior (${fmt(Math.min(...lsF))} a ${fmt(Math.max(...lsF))} casos)` +
      (c === '76' ? ': el aumento se concentra en algunos municipios.' : '.') + (() => {
        if (!yc) return '';
        const mism = s.se.map((x) => (x <= 52 ? compS[x - 1] : null)), okC = mism.every((v) => v != null);
        const esp = (EX[c] || {}).esperado_4s ?? q['0.5'].reduce((a, v) => a + v, 0), ant = okC ? mism.reduce((a, v) => a + v, 0) : null, d = ant ? (esp - ant) / ant : null;
        return ant == null ? '' : ` <b>Frente a ${yc}${yc === 2024 ? ' (año epidémico)' : ''}:</b> en las SE ${s.se[0]} a ${s.se[ult]} de ese año hubo ${fmt(ant)} casos; para ${s.anio[ult]} se esperan unos ${fmt(esp, 0)}` +
          ` (${d >= 0 ? '+' : '−'}${fmt(Math.abs(d) * 100, 0)} %). Cambie el año en «Comparar con», en el gráfico semana a semana.`;
      })();
    $('pron-lado').innerHTML = c === '76' ? compModelos() : porQue(c, true);
    $('pron-lado').querySelectorAll('tr[data-modelo]').forEach((tr) => tr.addEventListener('click', () => cambiarModelo(tr.dataset.modelo)));
  }
  function compModelos() {
    if (IDS.length < 2) return `<h3 class="sub">Modelo en pantalla</h3><p class="nota">${esc(M.modelo)} (versión ${esc(M.version)}).</p>`;
    const nv = estado.nivel, [kLo, kHi] = GS.limitesPI(nv);
    const wis = IDS.map((id) => MM[id].meta.validacion?.wis ?? Infinity), mejor = Math.min(...wis), ref = MM[IDS[0]].meta.validacion || {};
    return '<h3 class="sub">Los modelos frente a frente</h3>' +
      `<div class="tabla-box sin-alto"><table><thead><tr><th scope="col" style="text-align:left">Modelo</th><th scope="col">Esperados</th><th scope="col">Intervalo ${nv} %</th>` +
      '<th scope="col">En brote</th><th scope="col">Error</th><th scope="col">Acierto</th></tr></thead><tbody>' +
      IDS.map((id, k) => {
        const m = MM[id], e = (m.explicacion || {})['76'] || {}, t = e.total_4s || {}, vv = m.meta.validacion || {};
        const nb = CODS.filter((cc) => nivelFuturo(cc, m.series).startsWith('BROTE')).length;
        return `<tr class="${id === P.activo ? 'sel' : ''}" data-modelo="${id}" style="cursor:pointer" title="Ver este modelo">` +
          `<th scope="row" style="text-align:left"><span class="nivel"><i class="muestra" style="background:${GS.COLOR_MODELO[id]}"></i>${esc(m.meta.corto)}</span></th>` +
          `<td><b>${fmt(e.esperado_4s, 0)}</b></td><td style="color:var(--muted)">${t[kLo] != null ? `${fmt(t[kLo])}–${fmt(t[kHi])}` : '—'}</td><td>${nb}</td>` +
          `<td>${wis[k] === mejor ? '<b>' : ''}${fmt(vv.wis, 2)}${wis[k] === mejor ? '</b>' : ''}</td>` +
          `<td>${(vv.cobertura_niveles_valle || {})[nv] != null ? `${fmt(vv.cobertura_niveles_valle[nv], 0)} %` : '—'}</td></tr>`;
      }).join('') + '</tbody></table></div>' +
      `<p class="nota">Mismos datos, mismo método de intervalos y misma validación (2022–2026). «En brote»: municipios que cada modelo deja en Brote para las próximas 4 semanas. ` +
      `«Error»: WIS promedio por municipio y semana (menor es mejor; repetir las últimas semanas da ${fmt(ref.wis_referencia, 2)}). ` +
      `«Acierto»: cuántas veces el intervalo del ${nv} % contuvo el total real del Valle (lo ideal: ${nv} %). Toque una fila para ver ese modelo en todo el tablero.</p>`;
  }
  function barrasFactores(fx0) {
    const fx = (fx0 || []).filter((x) => Math.abs(Math.log(x.factor)) > 0.03);
    if (!fx.length) return '<p class="nota">Ninguna variable mueve el pronóstico más de un 3 %.</p>';
    const mx = Math.max(...fx.map((x) => Math.abs(Math.log(x.factor))));
    return fx.map((x) => {
      const l = Math.log(x.factor), w = Math.abs(l) / mx * 50, sube = l > 0;
      return `<div class="factor"><span class="f-etq">${esc(x.etiqueta)}</span><span class="f-barra">` +
        `<i style="${sube ? 'left:50%' : `left:${50 - w}%`};width:${w}%;background:var(${sube ? '--n-b1' : '--accent'})"></i></span>` +
        `<span class="f-val">${sube ? '↑' : '↓'} ×${fmt(x.factor, x.factor < 10 ? 2 : 1)}</span></div>`;
    }).join('');
  }
  const NOTA_REG = 'Cuánto multiplica cada variable los casos esperados frente a un municipio en una semana promedio.';
  const NOTA_XGB = 'Cuánto multiplica cada variable el ritmo reciente corregido por retraso (contribuciones SHAP).';
  function porQue(c) {
    const e = EX[c] || {};
    const ciudad = `<p class="nota">En los municipios de 150 mil habitantes o más se repite el ritmo reciente corregido por retraso (unos ${fmt(e.reciente_semana, 0)} casos por semana): en la validación funcionó mejor que la regresión en las ciudades grandes.</p>`;
    if (e.metodo === 'ultimas_semanas') return `<h3 class="sub">Cómo se calculó</h3>${ciudad}`;
    if (e.metodo === 'regresion') return `<h3 class="sub">Por qué, según la regresión (a 2 semanas)</h3><p class="nota">${NOTA_REG}</p>${barrasFactores(e.factores)}`;
    if (e.metodo === 'xgboost') return `<h3 class="sub">Por qué, según XGBoost (a 2 semanas)</h3><p class="nota">${NOTA_XGB}</p>${barrasFactores(e.factores)}`;
    if (e.metodo === 'combinacion') {
      return '<h3 class="sub">Por qué (la combinación promedia los dos modelos)</h3>' + (e.partes || []).map((pt) =>
        (pt.metodo === 'ultimas_semanas' ? `<p class="nota" style="margin-top:10px"><b>${esc(pt.titulo)}.</b> Repite el ritmo reciente corregido (unos ${fmt(e.reciente_semana, 0)} casos por semana), porque es una ciudad grande.</p>`
          : `<p class="nota" style="margin-top:10px"><b>${esc(pt.titulo)}.</b> ${pt.metodo === 'xgboost' ? NOTA_XGB : NOTA_REG}</p>${barrasFactores(pt.factores)}`)).join('');
    }
    return '<p class="nota">Este modelo no publica la explicación por municipio.</p>';
  }

  /* ── Dibujante de gráficos: cada serie y cada franja con su índice de inicio ── */
  function grafico({ w, h, n, top, bandas = [], series = [], sombra = null, etiquetasX = [], tips = null, titulo = '' }) {
    const m = { t: 10, r: 46, b: 22, l: 4 }, iw = w - m.l - m.r, ih = h - m.t - m.b;
    const X = (i) => m.l + i / Math.max(1, n - 1) * iw, Y = (v) => m.t + ih - Math.min(Math.max(v, 0), top) / top * ih;
    let g = '';
    if (sombra) g += `<rect x="${X(sombra[0]).toFixed(1)}" y="${m.t}" width="${(X(sombra[1]) - X(sombra[0])).toFixed(1)}" height="${ih}" fill="${cssv('--rule-2')}"/>`;
    bandas.forEach((b) => {
      let tramo = [];
      const cerrar = () => {
        if (tramo.length > 1) {
          const a = tramo.map((i) => `${X(b.desde + i).toFixed(1)},${Y(b.hi[i]).toFixed(1)}`), c = tramo.map((i) => `${X(b.desde + i).toFixed(1)},${Y(b.lo[i]).toFixed(1)}`).reverse();
          g += `<path d="M${a.join('L')}L${c.join('L')}Z" fill="${b.color}" fill-opacity="${b.op ?? 1}"><title>${esc(b.etiqueta || '')}</title></path>`;
        }
        tramo = [];
      };
      b.lo.forEach((v, i) => { if (v != null && b.hi[i] != null) tramo.push(i); else cerrar(); }); cerrar();
    });
    const paso = (() => { const r = top / 4, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map((k) => k * p).find((k) => k >= r); })();
    for (let v = 0; v <= top; v += paso) g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" stroke="${cssv('--rule')}" stroke-opacity=".7"/><text x="${m.l + iw + 6}" y="${Y(v) + 4}" font-size="11" fill="${cssv('--muted')}">${fmt(v)}</text>`;
    series.forEach((s) => {
      const tramos = []; let t = [];
      s.valores.forEach((v, i) => { if (v == null) { if (t.length) tramos.push(t); t = []; } else t.push(`${X((s.desde || 0) + i).toFixed(1)},${Y(v).toFixed(1)}`); });
      if (t.length) tramos.push(t);
      tramos.forEach((tr) => { g += `<polyline points="${tr.join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.ancho || 1.5}" stroke-linejoin="round"${s.guion ? ` stroke-dasharray="${s.guion}"` : ''}><title>${esc(s.etiqueta || '')}</title></polyline>`; });
      if (s.puntos) s.valores.forEach((v, i) => { if (v != null) g += `<circle cx="${X((s.desde || 0) + i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3" fill="${s.color}" stroke="${cssv('--card')}"/>`; });
    });
    etiquetasX.forEach(([i, t]) => { g += `<text x="${X(i)}" y="${h - 4}" font-size="11" text-anchor="${i === 0 ? 'start' : i >= n - 1 ? 'end' : 'middle'}" fill="${cssv('--muted')}">${esc(t)}</text>`; });
    if (tips) for (let i = 0; i < n; i++) { const t = tips(i); if (t) g += `<rect x="${(X(i) - iw / n / 2).toFixed(1)}" y="${m.t}" width="${(iw / n).toFixed(1)}" height="${ih}" fill="transparent"><title>${esc(t)}</title></rect>`; }
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}">${g}</svg>`;
  }
  const linea = (col, a, guion) => `<svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="${col}" stroke-width="${a}"${guion ? ` stroke-dasharray="${guion}"` : ''}/></svg>`;
  const cuadro = (col, op = 1) => `<i class="muestra" style="background:${col};opacity:${op}"></i>`;
  const altoDe = (w) => Math.round(Math.min(360, Math.max(260, w * 0.5)));

  /* Gráfico 1: el año en curso semana a semana sobre el canal endémico, con el pronóstico de las próximas 4 semanas */
  function semanas() {
    const c = lugar(), C = GS.canalDe(c), s = S[c], q = s.q, nv = estado.nivel, [kLo, kHi] = GS.limitesPI(nv);
    const ult = M.datos_hasta.se, nF = s.se.length, n = Math.max(52, ult + nF), desdeF = ult;
    const obs = GS.serieDe(c).slice(0, ult);
    const ls = (i) => C.ls[i % 52], mg = (i) => C.mg[i % 52], li = (i) => C.li[i % 52], A = (f) => Array.from({ length: n }, (_, i) => f(i));
    const yc = estado.comparar, comp = yc ? semanalAnio(c, yc).slice(0, 52) : null;
    const top = Math.max(4, ...obs.filter((v) => v != null), ...A(ls), ...q[kHi], ...(comp || []).filter((v) => v != null)) * 1.1;
    const w = anchoDe('g1'), uObs = obs[ult - 1] ?? 0;
    const tipComp = (i) => (comp && i < 52 && comp[i] != null ? ` · ${yc}: ${fmt(comp[i])} casos` : '');
    $('g1').innerHTML = grafico({ w, h: altoDe(w), n, top, sombra: [ult - 1, n - 1], titulo: `${nomLugar(c)}: casos por semana en ${ANIO} sobre el canal endémico y pronóstico`,
      bandas: [
        { desde: 0, lo: A(ls), hi: Array(n).fill(top), color: cssv('--z-epidemica'), etiqueta: 'Zona epidémica (sobre el límite superior)' },
        { desde: 0, lo: A(mg), hi: A(ls), color: cssv('--z-alarma'), etiqueta: 'Zona de alarma' },
        { desde: 0, lo: A(li), hi: A(mg), color: cssv('--z-seguridad'), etiqueta: 'Zona de seguridad' },
        { desde: 0, lo: Array(n).fill(0), hi: A(li), color: cssv('--z-exito'), etiqueta: 'Zona de éxito' },
        { desde: desdeF - 1, lo: [uObs, ...q[kLo]], hi: [uObs, ...q[kHi]], color: cssv('--accent-soft'), op: 0.9, etiqueta: `Intervalo del ${nv} %` },
        ...(nv > 50 && q['0.25'] ? [{ desde: desdeF - 1, lo: [uObs, ...q['0.25']], hi: [uObs, ...q['0.75']], color: cssv('--accent'), op: 0.3, etiqueta: 'Intervalo del 50 %' }] : []),
      ],
      series: [
        { desde: 0, valores: A(ls), color: cssv('--z-limite'), ancho: 1, guion: '4 3', etiqueta: 'Límite superior del canal' },
        ...(comp ? [{ desde: 0, valores: comp, color: COLOR_COMP, ancho: 1.8, etiqueta: `${yc}, observado` }] : []),
        { desde: 0, valores: obs.slice(0, ult - 1), color: cssv('--serie'), ancho: 2.4, etiqueta: `${ANIO}, observado` },
        { desde: ult - 2, valores: obs.slice(ult - 2, ult), color: cssv('--serie'), ancho: 2.2, guion: '3 3', etiqueta: `SE ${ult}: incompleta por el retraso de notificación` },
        { desde: desdeF, valores: q['0.5'], color: cssv('--accent'), ancho: 2.4, guion: '6 3', puntos: true, etiqueta: 'Pronóstico (mediana)' },
      ],
      etiquetasX: [[0, 'SE 1'], [9, '10'], [19, '20'], [29, '30'], [ult - 1, `hoy · ${ult}`], [n - 1, n > 52 ? `${n - 52} (${ANIO + 1})` : String(n)]],
      tips: (i) => (i < ult ? `SE ${i + 1}: ${ANIO} ${fmt(obs[i])} casos${i === ult - 1 ? ' (incompleta)' : ''}${tipComp(i)} · límite superior ${fmt(ls(i), 1)}`
        : i - desdeF < nF ? `SE ${s.se[i - desdeF]}: mediana ${fmt(q['0.5'][i - desdeF], 0)} (${nv} %: ${fmt(q[kLo][i - desdeF], 0)}–${fmt(q[kHi][i - desdeF], 0)}) · prob. de superar el límite ${pct((s.p_ls || [])[i - desdeF] || 0)}${tipComp(i)}` : '') });
    $('t-g1').textContent = `Semana a semana · ${ANIO}${yc ? ` frente a ${yc}` : ''}`;
    $('n-g1').textContent = `${nomLugar(c).replace(/^el /, 'El ')}: casos de dengue por semana sobre su canal endémico (el de la clasificación de hoy) y el pronóstico de las SE ${s.se[0]} a ${s.se[nF - 1]}.${yc ? ` La línea ${NOMBRE_COLOR_COMP} es ${yc} en las mismas semanas${yc === 2024 ? ' (año epidémico)' : ''}.` : ''} Pase el cursor por cada semana.`;
    $('l-g1').innerHTML = `<span>${linea(cssv('--serie'), 2.4)}${ANIO}</span>${yc ? `<span>${linea(COLOR_COMP, 1.8)}${yc}</span>` : ''}<span>${linea(cssv('--accent'), 2.4, '6 3')}Pronóstico</span>` +
      `<span>${cuadro(cssv('--accent-soft'), 0.9)}Intervalo del ${nv} %</span><span>${linea(cssv('--z-limite'), 1.4, '4 3')}Límite superior</span>` +
      `<span>${cuadro(cssv('--z-exito'))}Éxito</span><span>${cuadro(cssv('--z-seguridad'))}Seguridad</span><span>${cuadro(cssv('--z-alarma'))}Alarma</span><span>${cuadro(cssv('--z-epidemica'))}Epidémica</span>`;
  }

  /* Gráfico 2: todo el periodo (2019 a hoy), lo que el modelo habría pronosticado (validación) y el pronóstico */
  const ANIOS = [...new Set(GEODATA.map((r) => r.año))].sort();
  const WK = window.GEOSALUD_WEEKLY || {};
  const semanalAnio = (c, y) => {
    if (y === ANIO) return GS.serieDe(c).slice(0, M.datos_hasta.se);
    if (c !== '76') return ((WK[c] || {})[y] || {}).cases || Array(52).fill(null);
    const base = (WK['76001'] || {})[y]; if (!base) return Array(52).fill(null);
    return base.cases.map((_, i) => Object.values(WK).reduce((a, m) => a + (((m[y] || {}).cases || [])[i] || 0), 0));
  };
  function periodo() {
    const c = lugar(), s = S[c], q = s.q, nv = estado.nivel, [kLo, kHi] = GS.limitesPI(nv), H = c === '76' ? P.historial : null;
    const obs = [], et = [], idx = {};
    ANIOS.forEach((y) => {
      et.push([obs.length, String(y)]);
      semanalAnio(c, y).slice(0, y === ANIO ? M.datos_hasta.se : 52).forEach((x, i) => { idx[`${y}-${i + 1}`] = obs.length; obs.push(x); });
    });
    const desdeF = obs.length, n = obs.length + s.se.length;
    const hv = (k) => { if (!H || !H[k]) return null; const arr = Array(desdeF).fill(null); H.se.forEach((se, i) => { const j = idx[`${H.anio[i]}-${se}`]; if (j != null) arr[j] = H[k][i]; }); return arr; };
    const hLo = H && H[`q${kLo}`] ? `q${kLo}` : 'q0.025', hHi = H && H[`q${kHi}`] ? `q${kHi}` : 'q0.975';
    const top = Math.max(4, ...obs.filter((v) => v != null), ...q[kHi], ...(H ? H[hHi] : [])) * 1.06;
    const w = anchoDe('g2'), v0 = H ? idx[`${H.anio[0]}-${H.se[0]}`] : null, mu = hv('mu');
    $('g2').innerHTML = grafico({ w, h: altoDe(w), n, top, sombra: v0 != null ? [v0, desdeF - 1] : null, titulo: `${nomLugar(c)}: casos por semana ${ANIOS[0]}–${ANIO} y pronóstico`,
      bandas: [
        ...(H ? [{ desde: 0, lo: hv(hLo), hi: hv(hHi), color: cssv('--accent-soft'), op: 0.6, etiqueta: `Validación: intervalo del ${nv} % pronosticado 2 semanas antes` }] : []),
        { desde: desdeF - 1, lo: [obs[desdeF - 1] ?? 0, ...q[kLo]], hi: [obs[desdeF - 1] ?? 0, ...q[kHi]], color: cssv('--accent-soft'), op: 0.95, etiqueta: `Pronóstico: intervalo del ${nv} %` },
      ],
      series: [
        { desde: 0, valores: obs, color: cssv('--serie'), ancho: 1.4, etiqueta: 'Observado' },
        ...(mu ? [{ desde: 0, valores: mu, color: cssv('--accent'), ancho: 1.3, etiqueta: 'Pronosticado 2 semanas antes (validación)' }] : []),
        { desde: desdeF, valores: q['0.5'], color: cssv('--accent'), ancho: 2.4, guion: '5 2', etiqueta: 'Pronóstico (mediana)' },
      ],
      etiquetasX: et,
      tips: (i) => {
        if (i >= desdeF) return `SE ${s.se[i - desdeF]}: mediana ${fmt(q['0.5'][i - desdeF], 0)} (${nv} %: ${fmt(q[kLo][i - desdeF], 0)}–${fmt(q[kHi][i - desdeF], 0)})`;
        const y = et.filter(([j]) => j <= i).pop();
        return `${y[1]} SE ${i - y[0] + 1}: ${fmt(obs[i])} casos${mu && mu[i] != null ? ` · el modelo esperaba ${fmt(mu[i], 0)}` : ''}`;
      } });
    $('t-g2').textContent = `Todo el periodo · ${ANIOS[0]}–${ANIO}`;
    $('n-g2').textContent = `${nomLugar(c).replace(/^el /, 'El ')}: casos por semana desde ${ANIOS[0]}, los años con que se entrenó el modelo, y el pronóstico al final. ` +
      (H ? 'La franja gris es el periodo de validación: la línea azul muestra lo que el modelo habría pronosticado 2 semanas antes, entrenado solo con los años anteriores.'
        : 'La validación semana a semana se publica solo para el total del Valle.');
    $('l-g2').innerHTML = `<span>${linea(cssv('--serie'), 2)}Observado</span>` + (H ? `<span>${linea(cssv('--accent'), 1.6)}Pronosticado 2 semanas antes</span><span>${cuadro(cssv('--rule-2'))}Validación</span>` : '') +
      `<span>${linea(cssv('--accent'), 2.4, '5 2')}Pronóstico</span><span>${cuadro(cssv('--accent-soft'), 0.9)}Intervalo del ${nv} %</span>`;
  }

  /* Comparación con años anteriores: un año elegido sobre el gráfico 1 y los casos por año */
  const COLOR_COMP = '#C0560F', NOMBRE_COLOR_COMP = 'naranja';
  const etAnio = (y) => (y === 2024 ? '2024 (epidemia)' : String(y));
  const selComp = $('comparar');
  selComp.add(new Option('Ningún año', ''));
  ANIOS.filter((y) => y !== ANIO).reverse().forEach((y) => selComp.add(new Option(etAnio(y), y)));
  estado.comparar = ANIOS.includes(+hp.get('comparar')) && +hp.get('comparar') !== ANIO ? +hp.get('comparar')
    : hp.has('comparar') ? null : (ANIOS.includes(ANIO - 1) ? ANIO - 1 : null);
  selComp.value = estado.comparar || '';
  selComp.addEventListener('change', () => { estado.comparar = selComp.value ? +selComp.value : null; escribirHash(); pronostico(); semanas(); anios(); });
  function anios() {
    const c = lugar(), ult = M.datos_hasta.se, nom = nomLugar(c).replace(/^el /, 'El ');
    const suma = (y, hasta) => semanalAnio(c, y).slice(0, hasta).reduce((a, v) => a + (v || 0), 0);
    const col = (y) => (y === ANIO ? cssv('--serie') : y === estado.comparar ? COLOR_COMP : cssv('--accent'));
    const w = Math.min(620, anchoDe('g-acum', 280)), fmtV = (v) => fmt(v);
    $('t-acum').textContent = `De la SE 1 a la SE ${ult} de cada año`;
    $('g-acum').innerHTML = GS.barrasH(ANIOS.map((y) => ({ etiqueta: etAnio(y), valor: suma(y, ult), color: col(y), nota: y === ANIO ? `la SE ${ult} todavía está incompleta` : `año completo: ${fmt(suma(y, 52))}` })), { ancho: w, fmtV });
    $('t-total').textContent = 'Año completo';
    $('g-total').innerHTML = GS.barrasH(ANIOS.map((y) => ({ etiqueta: y === ANIO ? `${y} (a la SE ${ult})` : etAnio(y), valor: suma(y, 52), color: col(y) })), { ancho: w, fmtV });
    const hoy = suma(ANIO, ult), antes = suma(ANIO - 1, ult), dif = antes ? (hoy - antes) / antes : null;
    $('n-anios').textContent = `${nom}: casos de dengue por año. A la izquierda, de la SE 1 a la SE ${ult} de cada año, para comparar ${ANIO} con los años anteriores en las mismas semanas; ` +
      `a la derecha, el total de cada año completo. En ${ANIO} van ${fmt(hoy)} casos` + (dif == null ? '.' : `; a esta altura de ${ANIO - 1} iban ${fmt(antes)} (${dif >= 0 ? '+' : '−'}${fmt(Math.abs(dif) * 100, 0)} %).`) +
      ` 2024 fue un año epidémico. ${estado.comparar ? `El año elegido para comparar (${estado.comparar}) va en ${NOMBRE_COLOR_COMP}.` : ''}`;
  }
  const escribirHash = () => history.replaceState(null, '', `#${new URLSearchParams({ ver: estado.ver, mun: estado.mun, capa: estado.capa, comparar: estado.comparar || '' })}`);

  /* ── Tabla de priorización ── */
  const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function tabla() {
    const COLS = [['nombre', 'Municipio'], ['prior', `Proyectado SE ${SE[0]}–${SE[SE.length - 1]} · prioridad`], ['hoy', `Hoy · SE ${seClas}`], ['notif', 'Últimas 4 SE'],
      ['esperado', `Esperados SE ${SE[0]}–${SE[SE.length - 1]}`], ['rango', `Intervalo ${estado.nivel} %`], ['cambio', 'Cambio'], ['tasa', 'Por 100 mil'], ['p', 'Prob. superar el límite']];
    const val = (f, k) => (k === 'prior' ? ES[f.prior].orden * 2 - f.pp : k === 'hoy' ? NV[f.hoy].orden : k === 'nombre' ? f.nombre : k === 'rango' ? f.esperado : f[k] ?? -1);
    const b = norm(estado.buscar.trim());
    const fijo = estado.ver === 'mun' ? estado.mun : null;
    const L = filas.filter((f) => f.c === fijo || ((!estado.filtro || grupoDe(f) === estado.filtro) && (!b || norm(f.nombre).includes(b)))).sort((a, c) => {
      if (a.c === fijo || c.c === fijo) return a.c === fijo ? -1 : 1;
      const va = val(a, estado.orden), vb = val(c, estado.orden);
      return ((va > vb ? 1 : va < vb ? -1 : 0) * (estado.desc ? -1 : 1)) || ES[a.prior].orden - ES[c.prior].orden || c.esperado - a.esperado;
    });
    $('tabla').innerHTML = `<thead><tr>${COLS.map(([k, t]) => `<th scope="col" ${['nombre', 'prior', 'hoy'].includes(k) ? 'style="text-align:left"' : ''} ` +
      `aria-sort="${estado.orden === k ? (estado.desc ? 'descending' : 'ascending') : 'none'}"><button type="button" class="orden" data-k="${k}">${t}${estado.orden === k ? (estado.desc ? ' ▼' : ' ▲') : ''}</button></th>`).join('')}</tr></thead>` +
      `<tbody>${L.map((f) => {
        const r = rangoPI((EX[f.c] || {}).total_4s);
        return `<tr data-cod="${f.c}" class="${estado.ver === 'mun' && f.c === estado.mun ? 'sel' : ''}" style="cursor:pointer">` +
          `<th scope="row" style="text-align:left"><a href="#ver=mun&mun=${f.c}">${esc(f.nombre)}</a></th>` +
          `<td style="text-align:left"><span class="proy">${insignia(f.prior)}<b class="fl" style="color:${flecha(f.hoy, f.prior)[2]}" title="${flecha(f.hoy, f.prior)[1]} frente a hoy">${flecha(f.hoy, f.prior)[0]}</b>${tira(f.proy)}<small>${pct(f.pp)}</small></span></td>` +
          `<td style="text-align:left"><span class="nivel">${muestraNV(f.hoy)}${esc(NV[f.hoy].nombre)}</span></td>` +
          `<td>${fmt(f.notif)}</td><td><b>${fmt(f.esperado, 0)}</b></td>` +
          `<td style="color:var(--muted)">${r ? `${fmt(r[0])}–${fmt(r[1])}` : '—'}</td>` +
          `<td class="${f.cambio > 0.05 ? 'sube' : f.cambio < -0.05 ? 'baja' : ''}">${signo(f.cambio)}</td>` +
          `<td>${f.tasa == null ? '—' : fmt(f.tasa, 1)}</td>` +
          `<td><span class="pbar${f.p >= 0.5 ? ' alto' : ''}" style="--p:${(f.p * 100).toFixed(0)}%"><i></i>${f.p >= 0.5 ? '<b>' : ''}${pct(f.p)}${f.p >= 0.5 ? '</b>' : ''}</span></td></tr>`;
      }).join('')}</tbody>`;
    $('tabla').querySelectorAll('button.orden').forEach((bt) => bt.addEventListener('click', () => {
      const k = bt.dataset.k; estado.desc = estado.orden === k ? !estado.desc : !['nombre', 'prior', 'hoy'].includes(k); estado.orden = k; tabla(); }));
    $('tabla').querySelectorAll('tbody tr').forEach((tr) => {
      const c = tr.dataset.cod;
      tr.addEventListener('click', (ev) => { ev.preventDefault(); pintar({ ver: 'mun', mun: c }); scrollTo({ top: 0, behavior: reducido() ? 'auto' : 'smooth' }); });
      tr.addEventListener('mouseenter', () => mapa.caminos[c]?.classList.add('sel'));
      tr.addEventListener('mouseleave', () => mapa.caminos[c]?.classList.toggle('sel', estado.ver === 'mun' && c === estado.mun));
    });
    if (fijo) $('tabla').closest('.tabla-box').scrollTop = 0;
    $('nota-tabla').textContent = `${fijo ? `${NOMBRE[fijo]} va primero (seleccionado). ` : ''}${L.length} de 42 municipios, ordenados por prioridad: el nivel oficial proyectado para las próximas 4 semanas (↑ sube, ↓ baja, = se mantiene frente a hoy; la tira es el nivel más probable de cada semana). ` +
      'Toque una fila para ver el municipio. «Hoy» es la clasificación oficial con la misma escala; «Últimas 4 SE» son los casos notificados (las semanas recientes aún se completan); ' +
      '«Cambio», frente al ritmo actual corregido por retraso; «Prob. superar el límite», la mayor de las 4 semanas.';
  }
  $('buscar').addEventListener('input', (ev) => { estado.buscar = ev.target.value; tabla(); });

  /* ── Modelos, confiabilidad y método (plegado) + aviso ── */
  function metodo() {
    const v = M.validacion || {};
    const COB = v.cobertura_niveles_valle || {}, pt = v.wis_relativo_por_tamano || {};
    $('confiabilidad').innerHTML = v.wis_relativo == null ? '' :
      `<p><b>Error ${fmt(Math.abs(1 - v.wis_relativo) * 100, 0)} % ${v.wis_relativo <= 1 ? 'menor' : 'mayor'}</b> que repetir las últimas semanas corregidas (WIS ${fmt(v.wis, 2)} frente a ${fmt(v.wis_referencia, 2)}). ` +
      `Por tamaño del municipio, a 2 semanas: ${Object.entries(pt).map(([g, r]) => `${g} ${signo(r - 1)}`).join('; ')}.</p>` +
      (Object.keys(COB).length ? `<p><b>¿Los intervalos tienen el ancho correcto?</b> Para el total del Valle: ${Object.entries(COB).map(([k, cc]) => `el del ${k} % acertó ${fmt(cc, 0)} %`).join(', ')}.</p>` : '') +
      `<p class="nota">${esc(v.nota || '')} La validación semana a semana del Valle se ve en el gráfico «Todo el periodo».</p>`;
    const lim = [
      ['Modelo', `${M.modelo} (versión ${M.version}), generado el ${fecha(M.generado)}.`],
      ['Qué predice', `Casos de dengue (ficha ${M.evento}) por municipio de procedencia y semana de inicio de síntomas, ${M.horizonte_max} semanas adelante, con intervalos del 50, 80, 90 y 95 %. El Valle es la suma de los 42 municipios.`],
      ['Datos', `Hasta la SE ${M.datos_hasta.se} de ${M.datos_hasta.anio}. Solo se usa lo notificado al cierre de cada semana; el modelo corrige el retraso de notificación.`],
      ['Escala', 'Esperado, Alerta y Brote: la de la Circular 013, igual en Situación y en Predicción. Hoy = clasificación oficial; próximas 4 semanas = el mismo nivel proyectado con escenarios del pronóstico y la regla oficial.'],
      ['Límite superior', 'El del canal endémico oficial de cada municipio y del Valle (Bortman), el mismo de la clasificación de la Circular 013.'],
      ['Limitaciones', 'No usa el clima ni El Niño: en la validación no mejoraron el pronóstico. La probabilidad de superar el límite sale del modelo y aún no se ha validado como alerta temprana.'],
      ['Uso', 'Apoyo a la decisión. Se actualiza con cada corte de datos. Explicación de los modelos: modelo/MODELOS.md.'],
    ];
    $('met').innerHTML = lim.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('');
    const H0 = P.historial, nH = H0 ? H0.obs.length : 0;
    const corto = H0 ? H0.obs.slice(-6).filter((o, i) => o > H0['q0.975'][nH - 6 + i]).length : 0;
    $('aviso').innerHTML =
      (corto >= 2 ? `<p><b>Léalo como un mínimo.</b> En ${corto} de las últimas 6 semanas evaluadas los casos del Valle superaron incluso el intervalo del 95 %: con casos en ascenso, el modelo se queda corto.</p>` : '') +
      `<p><b>Fuente de los datos.</b> ${esc(CX.aviso_datos || '')}</p>` +
      '<p>Apoyo a la decisión: las acciones las define el equipo de ETV y vigilancia con la Circular 013 y el plan de contingencia.</p>';
  }

  /* ── Pintar y cambiar ── */
  function graficos() { pronostico(); semanas(); periodo(); anios(); }
  function pintar(cambio = {}) {
    const antes = lugar();
    Object.assign(estado, cambio);
    escribirHash();
    barra(); pintarMapa(); tabla();
    if (lugar() !== antes) { ficha(); graficos(); enfocar(); }
  }
  function todo() { barra(); metodo(); ficha(); graficos(); pintarMapa(); tabla(); enfocar(); }
  function cambiarModelo(id) { if (!MM[id] || id === P.activo) return; GS.fijarModelo(id); cargar(); todo(); }

  $('descargar').addEventListener('click', () => descargar(`geosalud_prediccion_${M.datos_hasta.anio}_SE${M.datos_hasta.se}_${P.activo || 'modelo'}.csv`, [
    ['cod_mun', 'municipio', 'nivel_proyectado_prox_4SE', 'prob_nivel_proyectado', ...SE.map((s) => `nivel_mas_probable_SE${s}`), `nivel_hoy_SE${seClas}`, 'casos_notificados_ult4', 'casos_esperados_4s', 'cambio_vs_ritmo',
      'esperados_por_100mil', 'prob_max_superar_ls', 'modelo', ...SE.flatMap((s) => [`SE${s}_mediana`, `SE${s}_ic95_inf`, `SE${s}_ic95_sup`, `SE${s}_prob_ls`])],
    ...[...filas].sort((a, b) => ES[a.prior].orden - ES[b.prior].orden || b.pp - a.pp || b.esperado - a.esperado).map((f) => [f.c, f.nombre, ES[f.prior].nombre, +f.pp.toFixed(2), ...f.proy.semanas.map((n) => ES[n].nombre), NV[f.hoy].nombre,
      f.notif, +f.esperado.toFixed(1), +f.cambio.toFixed(3), f.tasa == null ? null : +f.tasa.toFixed(1), +f.p.toFixed(3), M.corto || M.modelo,
      ...SE.flatMap((s, i) => [S[f.c].q['0.5'][i], S[f.c].q['0.025'][i], S[f.c].q['0.975'][i], +((S[f.c].p_ls || [])[i] || 0).toFixed(3)])]),
  ]));
  addEventListener('resize', (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => { graficos(); document.documentElement.style.setProperty('--barra-h', `${$('barra').offsetHeight}px`); }, 200); }; })());

  cargar();
  todo();
})();
