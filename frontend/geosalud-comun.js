/* GeoSalud · funciones comunes de las secciones (niveles, formato, canal endémico, mapas).
   Requiere geodata-data.js (GEO_MUNI, MUN_CATALOG, GEODATA) y vigilancia-data.js (VIG_*). */
window.GS = (() => {
  'use strict';
  const NIVELES = [
    { id: 'BROTE TIPO II', nombre: 'Brote tipo II', css: '--n-b2' },
    { id: 'BROTE TIPO I', nombre: 'Brote tipo I', css: '--n-b1' },
    { id: 'ALERTA', nombre: 'Alerta', css: '--n-al' },
    { id: 'DENTRO DE LO ESPERADO', nombre: 'Dentro de lo esperado', css: '--n-ok' },
  ];
  const NV = Object.fromEntries(NIVELES.map((n, i) => [n.id, { ...n, orden: i }]));
  const SVGNS = 'http://www.w3.org/2000/svg';
  const cssv = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : n.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const casos = (n) => `${fmt(n)} ${n === 1 ? 'caso' : 'casos'}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NOMBRE = Object.fromEntries(MUN_CATALOG.map((m) => [m.code, m.name]));
  const muestra = (nivel) => `<i class="muestra" style="background:var(${NV[nivel].css})"></i>`;
  const motivo = (r) => r.nivel === 'BROTE TIPO II' ? 'las 6 semanas sobre el límite superior y tendencia creciente'
    : r.nivel === 'BROTE TIPO I' ? `${r.se_sobre_ls_ult5} de las últimas 5 semanas sobre el límite superior`
    : r.nivel === 'ALERTA' ? 'las 2 últimas semanas sobre la media geométrica' : 'sin las condiciones de alerta o brote';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const fecha = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number); return y ? `${d} ${MESES[m - 1]} ${y}` : iso; };
  const corte = (M, el) => {  // texto corto en la cabecera; el detalle va en el atributo title
    if (el) el.title = `Datos hasta la semana epidemiológica ${M.se_max} de ${M.anio_actual}; notificaciones recibidas hasta el ${fecha(M.fecha_notificacion_max)}`;
    return `Corte: SE ${M.se_max} · ${fecha(M.fecha_notificacion_max)}`;
  };
  const nivelTexto = (n) => (n === 'DENTRO DE LO ESPERADO' ? 'dentro de lo esperado' : 'en ' + NV[n].nombre.replace(/^B/, 'b').replace(/^A/, 'a'));
  const notaCero = (r) => (r.ls === 0 ? ' El límite superior es 0 porque el municipio casi no tuvo casos en los años de referencia: un solo caso ya cuenta como semana epidémica.' : '');
  const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Canal y serie 210 de un municipio o del departamento (cod '76', VIG_DEPTO). */
  const hayDepto = () => typeof VIG_DEPTO !== 'undefined';
  const canalDe = (cod) => (cod === '76' ? (hayDepto() ? VIG_DEPTO.canal : null) : VIG_CANAL[cod]);
  const serieDe = (cod) => (cod === '76' ? (hayDepto() ? VIG_DEPTO.serie_210 : VIG_SERIE_210['76001'].map((_, i) => Object.values(VIG_SERIE_210).reduce((a, x) => (x[i] == null ? null : a + x[i]), 0))) : VIG_SERIE_210[cod]);

  /* Canal endémico de Bortman: zonas pálidas, límite superior punteado, serie del año en tinta. */
  function canalSVG(cod, se, { w = 640, h = 240, ejes = true } = {}) {
    const C = canalDe(cod), S = serieDe(cod);
    const m = { t: 8, r: ejes ? 40 : 6, b: ejes ? 22 : 6, l: 4 };
    const iw = w - m.l - m.r, ih = h - m.t - m.b;
    const obs = S.filter((v) => v != null);
    const top = Math.max(4, ...C.ls, ...obs) * 1.12;
    const X = (s) => m.l + (s - 1) / 51 * iw, Y = (v) => m.t + ih - Math.min(v, top) / top * ih;
    const li = (s) => C.li[s - 1], mg = (s) => C.mg[s - 1], ls = (s) => C.ls[s - 1];
    const banda = (lo, hi) => {
      const a = [], b = [];
      for (let s = 1; s <= 52; s++) { a.push(`${X(s).toFixed(1)},${Y(hi(s)).toFixed(1)}`); b.unshift(`${X(s).toFixed(1)},${Y(lo(s)).toFixed(1)}`); }
      return `M${a.join('L')}L${b.join('L')}Z`;
    };
    let g = `<path d="${banda(() => top, ls)}" fill="${cssv('--z-epidemica')}"/>`;
    g += `<path d="${banda(ls, mg)}" fill="${cssv('--z-alarma')}"/>`;
    g += `<path d="${banda(mg, li)}" fill="${cssv('--z-seguridad')}"/>`;
    g += `<path d="${banda(li, () => 0)}" fill="${cssv('--z-exito')}"/>`;
    g += `<polyline points="${Array.from({ length: 52 }, (_, i) => `${X(i + 1).toFixed(1)},${Y(ls(i + 1)).toFixed(1)}`).join(' ')}" fill="none" stroke="${cssv('--z-limite')}" stroke-width="1" stroke-dasharray="${ejes ? '4 3' : '3 2'}"/>`;
    g += `<rect x="${X(se - 5).toFixed(1)}" y="${m.t}" width="${(X(se) - X(se - 5)).toFixed(1)}" height="${ih}" fill="${cssv('--ink')}" fill-opacity="0.07"/>`;
    if (ejes) {
      const paso = top > 200 ? 100 : top > 60 ? 20 : top > 20 ? 10 : top > 8 ? 2 : 1;
      for (let v = 0; v <= top; v += paso * Math.ceil(top / paso / 5)) {
        g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" stroke="${cssv('--rule')}" stroke-width="1"/>` +
          `<text x="${m.l + iw + 6}" y="${Y(v) + 4}" font-size="11" fill="${cssv('--muted')}">${v}</text>`;
      }
      [1, 10, 20, 30, 40, 52].forEach((s) => { g += `<text x="${X(s)}" y="${h - 4}" font-size="11" text-anchor="middle" fill="${cssv('--muted')}">${s}</text>`; });
    }
    const pts = S.map((v, i) => (v == null ? null : `${X(i + 1).toFixed(1)},${Y(v).toFixed(1)}`)).filter(Boolean);
    g += `<polyline points="${pts.join(' ')}" fill="none" stroke="${cssv('--serie')}" stroke-width="${ejes ? 2 : 1.6}" stroke-linejoin="round"/>`;
    if (S[se - 1] != null) g += `<circle cx="${X(se)}" cy="${Y(S[se - 1])}" r="${ejes ? 4.5 : 3}" fill="${cssv('--serie')}"/>`;
    if (ejes) {
      for (let s = 1; s <= 52; s++) {
        const v = S[s - 1];
        g += `<rect x="${(X(s) - iw / 104).toFixed(1)}" y="${m.t}" width="${(iw / 52).toFixed(1)}" height="${ih}" fill="transparent">` +
          `<title>SE ${s}: ${v == null ? 'sin datos' : casos(v)} · media ${fmt(mg(s), 1)} · límite superior ${fmt(ls(s), 1)}</title></rect>`;
      }
    }
    const r = cod === '76' ? VIG_DEPTO.clasif[se] : VIG_CLASIF[se][cod];
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Canal endémico de ${esc(cod === '76' ? 'Valle del Cauca' : NOMBRE[cod])}: ${casos(r.casos)} en la SE ${se}, límite superior ${fmt(r.ls, 1)}">${g}</svg>`;
  }

  /* Mapa municipal (proyección equirectangular corregida por latitud). Devuelve { svg, caminos }. */
  function construirMapa(contenedor, { ancho = 400, etiqueta = 'Mapa por municipio', onSelect, onHover, onLeave, interactivo = true, rotulos = true } = {}) {
    const feats = GEO_MUNI.features;
    const anillos = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    feats.forEach((f) => anillos(f.geometry).forEach((p) => p[0].forEach(([x, y]) => {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    })));
    const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180), s = ancho / ((x1 - x0) * k), alto = Math.round((y1 - y0) * s);
    const Pn = ([x, y]) => [(x - x0) * k * s, (y1 - y) * s];
    const P = (c) => Pn(c).map((v) => v.toFixed(1)).join(',');
    const geom = {};
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${ancho} ${alto}`);
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', etiqueta);
    const caminos = {};
    feats.forEach((f) => {
      const cod = f.properties.MPIO_CCDGO;
      const el = document.createElementNS(SVGNS, 'path');
      el.setAttribute('d', anillos(f.geometry).map((p) => p.map((r) => 'M' + r.map(P).join('L') + 'Z').join('')).join(''));
      el.dataset.cod = cod;
      geom[cod] = anillos(f.geometry).map((p) => p[0].map(Pn));
      if (interactivo) {
        el.setAttribute('tabindex', '0');
        if (onSelect) {
          el.addEventListener('click', () => onSelect(cod));
          el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(cod); } });
        }
        if (onHover) { el.addEventListener('pointerenter', () => onHover(cod, el)); el.addEventListener('focus', () => onHover(cod, el)); }
        if (onLeave) { el.addEventListener('pointerleave', onLeave); el.addEventListener('blur', onLeave); }
      } else {
        el.setAttribute('aria-hidden', 'true');
      }
      svg.appendChild(el);
      caminos[cod] = el;
    });
    contenedor.prepend(svg);
    const mapa = { svg, caminos, ancho, alto, geom };
    if (rotulos) rotular(mapa);
    return mapa;
  }

  /* ── Rótulos de municipio en los mapas ─────────────────────────────────
     Cada nombre va en el punto más holgado de su municipio (el más lejano a los bordes) y, si choca con otro,
     se prueba en otros puntos de su interior y luego alrededor; los municipios chicos se ubican primero.
     Los rótulos no reciben el mouse: el tooltip de cada mapa sigue igual. */
  const NOMBRE_CORTO = { '76111': 'Buga' };
  const areaAnillo = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  function dentro(r, x, y) {
    let d = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  function distBorde(r, x, y) {
    let m = Infinity;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j], [bx, by] = r[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
      const u = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
      m = Math.min(m, Math.hypot(x - ax - u * dx, y - ay - u * dy));
    }
    return m;
  }
  /* Puntos interiores candidatos, del más holgado al menos (rejilla sobre el polígono más grande del municipio). */
  function puntosInteriores(anillos) {
    const r = anillos.reduce((a, b) => (areaAnillo(b) > areaAnillo(a) ? b : a));
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    r.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    const n = 18, pts = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * j / n;
      if (dentro(r, x, y)) pts.push({ x, y, d: distBorde(r, x, y) });
    }
    if (!pts.length) pts.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, d: 0 });
    pts.sort((a, b) => b.d - a.d);
    /* Refina el mejor punto con una rejilla más fina a su alrededor */
    let best = pts[0], paso = Math.max(x1 - x0, y1 - y0) / n;
    for (let it = 0; it < 3; it++) {
      const c = best;
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
        const x = c.x + i * paso / 3, y = c.y + j * paso / 3;
        if (dentro(r, x, y)) { const d = distBorde(r, x, y); if (d > best.d) best = { x, y, d }; }
      }
      paso /= 3;
    }
    const sel = [best];
    sel.anillo = r;
    pts.forEach((p) => { if (sel.length < 10 && p.d > best.d * 0.35 && sel.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > best.d * 0.6)) sel.push(p); });
    return sel;
  }
  function partirNombre(t) {
    if (t.length <= 10 || !t.includes(' ')) return [t];
    let mejor = null;
    [...t.matchAll(/ /g)].forEach((m) => { const a = t.slice(0, m.index), b = t.slice(m.index + 1); const v = Math.max(a.length, b.length); if (!mejor || v < mejor.v) mejor = { v, l: [a, b] }; });
    return mejor.l;
  }
  function rotular(mapa, { cods = null, escala = 1, omitir = [], vista = null } = {}) {
    if (!mapa.geom) return;
    if (!mapa.puntos) { mapa.puntos = {}; Object.entries(mapa.geom).forEach(([c, a]) => { mapa.puntos[c] = puntosInteriores(a); }); }
    let g = mapa.rotulos;
    if (!g) {
      g = document.createElementNS(SVGNS, 'g');
      g.setAttribute('class', 'rotulos'); g.setAttribute('aria-hidden', 'true'); g.setAttribute('pointer-events', 'none');
      mapa.rotulos = g;
    }
    g.textContent = '';
    const vb = vista || (mapa.svg.getAttribute('viewBox') || `0 0 ${mapa.ancho} ${mapa.alto}`).split(' ').map(Number);
    /* Tamaño de letra fijado en píxeles de pantalla (7,5 a 12 px según el ancho del mapa) y llevado a unidades del mapa */
    const rw = mapa.svg.getBoundingClientRect().width;
    const px = rw ? Math.min(12, Math.max(7.5, rw / 40)) : null;
    const base = (px ? px * mapa.ancho / rw : Math.max(6.4, mapa.ancho / 54)) * escala;
    mapa.opcRotulos = { cods, escala, omitir, vista };
    if (!mapa.alRedimensionar) {
      let t0 = null, w0 = rw;
      mapa.alRedimensionar = () => { clearTimeout(t0); t0 = setTimeout(() => { const w = mapa.svg.getBoundingClientRect().width; if (w && Math.abs(w - w0) > 20) { w0 = w; rotular(mapa, mapa.opcRotulos); } }, 200); };
      window.addEventListener('resize', mapa.alRedimensionar);
    }
    const lista = (cods || Object.keys(mapa.geom)).filter((c) => mapa.geom[c] && !omitir.includes(c))
      .sort((a, b) => mapa.puntos[a][0].d - mapa.puntos[b][0].d);
    const puestos = [];
    const choca = (b) => puestos.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
    const fuera = (b) => b.x0 < vb[0] || b.y0 < vb[1] || b.x1 > vb[0] + vb[2] || b.y1 > vb[1] + vb[3];
    lista.forEach((c) => {
      const lineas = partirNombre(NOMBRE_CORTO[c] || NOMBRE[c] || c), pts = mapa.puntos[c];
      let elegido = null;
      for (const f of [1, 0.86, 0.74]) {
        const fs = base * f, w = Math.max(...lineas.map((l) => l.length)) * fs * 0.56 + fs * 0.3, h = lineas.length * fs * 1.02 + fs * 0.15;
        const caja = (x, y) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
        /* Candidatos: puntos interiores del municipio; corridos dentro del mismo municipio;
           y, solo si el municipio es muy chico para el nombre, justo al lado (para no rotular un vecino por error) */
        const cand = [], p0 = pts[0], an = pts.anillo;
        pts.forEach((p) => cand.push([p.x, p.y]));
        [[0, -0.5], [0, 0.5], [0.35, 0], [-0.35, 0], [0, -1], [0, 1], [0.6, 0], [-0.6, 0]].forEach(([dx, dy]) => {
          const x = p0.x + dx * w, y = p0.y + dy * h * 1.1;
          if (dentro(an, x, y)) cand.push([x, y]);
        });
        if (p0.d < fs * 1.2) [[0, -1], [0, 1], [1, 0], [-1, 0], [0.8, -0.8], [-0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]].forEach(([dx, dy]) =>
          cand.push([p0.x + dx * (w / 2 + p0.d + 1), p0.y + dy * (h / 2 + p0.d + 1)]));
        for (const [x, y] of cand) { const b = caja(x, y); if (!choca(b) && !fuera(b)) { elegido = { x, y, fs, b }; break; } }
        if (elegido) break;
      }
      if (!elegido) { const fs = base * 0.74, w = Math.max(...lineas.map((l) => l.length)) * fs * 0.56, h = lineas.length * fs; elegido = { x: pts[0].x, y: pts[0].y, fs, b: { x0: pts[0].x - w / 2, x1: pts[0].x + w / 2, y0: pts[0].y - h / 2, y1: pts[0].y + h / 2 } }; }
      puestos.push(elegido.b);
      const tx = document.createElementNS(SVGNS, 'text');
      tx.setAttribute('x', elegido.x.toFixed(1));
      tx.setAttribute('y', (elegido.y - (lineas.length - 1) * elegido.fs * 0.51).toFixed(1));
      tx.setAttribute('font-size', elegido.fs.toFixed(2));
      tx.setAttribute('stroke-width', (elegido.fs * 0.26).toFixed(2));   // halo proporcional a la letra
      tx.dataset.cod = c;
      lineas.forEach((l, i) => { const s = document.createElementNS(SVGNS, 'tspan'); s.setAttribute('x', elegido.x.toFixed(1)); if (i) s.setAttribute('dy', '1.02em'); s.textContent = l; tx.appendChild(s); });
      g.appendChild(tx);
    });
    mapa.svg.appendChild(g);   // siempre encima de los municipios y de otras capas
  }

  /* Encuadra el mapa en un grupo de municipios (por ejemplo, un municipio y sus vecinos). */
  function encuadrar(mapa, cods, margen = 10) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    cods.forEach((c) => { const b = mapa.caminos[c]?.getBBox(); if (b) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); } });
    if (x0 < Infinity) mapa.svg.setAttribute('viewBox', `${x0 - margen} ${y0 - margen} ${x1 - x0 + 2 * margen} ${y1 - y0 + 2 * margen}`);
  }


  /* ── Navegación común ─────────────────────────────────────────────────── */
  const SECCIONES = [['vigilancia.html', 'Situación'], ['prediccion.html', 'Predicción'], ['municipio.html', 'Municipios'], ['territorio.html', 'Territorio'],
    ['determinantes.html', 'Determinantes'], ['reportes.html', 'Reportes']];

  /* ── Escalas de color para capas continuas (una sola tinta; una divergente para cambios) ── */
  const SECUENCIAL = ['#E8EEF3', '#BCD0E0', '#86ADC9', '#4C84AD', '#1F5F8B', '#123E5E'];
  const DIVERGENTE = ['#2166AC', '#92C5DE', '#EEF0EC', '#F4A582', '#B2182B'];
  function cortesCuantiles(valores, n = 5) {
    const v = valores.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
    if (!v.length) return [];
    return Array.from({ length: n - 1 }, (_, i) => v[Math.floor((i + 1) * v.length / n)]);
  }
  const claseDe = (x, cortes) => { let i = 0; while (i < cortes.length && x > cortes[i]) i++; return i; };

  /* ── Gráfico de líneas genérico: series [{valores, color, ancho, etiqueta, punteada}] sobre X 1..n ── */
  function lineas(series, { w = 640, h = 240, xs = null, etiquetasX = null, titulo = '', fmtY = (v) => fmt(v), bandas = [], tips = null } = {}) {
    const n = Math.max(...series.map((s) => s.valores.length));
    const m = { t: 10, r: 44, b: 22, l: 4 }, iw = w - m.l - m.r, ih = h - m.t - m.b;
    const top = Math.max(1, ...series.flatMap((s) => s.valores.filter((v) => v != null)), ...bandas.flatMap((b) => b.hi.filter((v) => v != null))) * 1.1;
    const X = (i) => m.l + i / Math.max(1, n - 1) * iw, Y = (v) => m.t + ih - v / top * ih;
    const paso = (() => { const r = top / 4, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map((k) => k * p).find((k) => k >= r); })();
    let g = '';
    for (let v = 0; v <= top; v += paso) g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" stroke="${cssv('--rule')}"/><text x="${m.l + iw + 6}" y="${Y(v) + 4}" font-size="11" fill="${cssv('--muted')}">${fmtY(v)}</text>`;
    (etiquetasX || []).forEach(([i, t]) => { g += `<text x="${X(i)}" y="${h - 4}" font-size="11" text-anchor="${i === 0 ? 'start' : i >= n - 1 ? 'end' : 'middle'}" fill="${cssv('--muted')}">${t}</text>`; });
    bandas.forEach((b) => {   // franja entre lo[] y hi[] (rango histórico)
      const a = b.hi.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`), c = b.lo.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).reverse();
      g += `<path d="M${a.join('L')}L${c.join('L')}Z" fill="${b.color}" fill-opacity="${b.opacidad ?? 1}"><title>${esc(b.etiqueta || '')}</title></path>`;
    });
    series.forEach((s) => {
      const pts = s.valores.map((v, i) => (v == null ? null : `${X(i).toFixed(1)},${Y(v).toFixed(1)}`));
      const tramos = []; let t = [];
      pts.forEach((p) => { if (p) t.push(p); else if (t.length) { tramos.push(t); t = []; } }); if (t.length) tramos.push(t);
      tramos.forEach((tr) => { g += `<polyline points="${tr.join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.ancho || 1.5}" stroke-linejoin="round" ${s.punteada ? 'stroke-dasharray="4 3"' : ''}><title>${esc(s.etiqueta || '')}</title></polyline>`; });
      if (s.rotulo) { const i = s.valores.map((v, k) => (v == null ? -1 : k)).filter((k) => k >= 0).pop(); if (i >= 0) g += `<text x="${X(i) + 4}" y="${Y(s.valores[i]) - 4}" font-size="11" fill="${s.color === cssv('--rule') ? cssv('--muted') : s.color}">${esc(s.rotulo)}</text>`; }
    });
    if (tips) for (let i = 0; i < n; i++) { const t = tips(i); if (t) g += `<rect x="${(X(i) - iw / n / 2).toFixed(1)}" y="${m.t}" width="${(iw / n).toFixed(1)}" height="${ih}" fill="transparent"><title>${esc(t)}</title></rect>`; }
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(titulo)}">${g}</svg>`;
  }

  /* ── Barras horizontales: items [{etiqueta, valor, color, href, nota}] ── */
  function barrasH(items, { ancho = 640, fila = 26, fmtV = (v) => fmt(v, 1) } = {}) {
    const mx = Math.max(1, ...items.map((i) => i.valor)), lab = 150, h = items.length * fila + 6;
    const g = items.map((it, k) => {
      const y = 3 + k * fila, bw = it.valor / mx * (ancho - lab - 70);
      const txt = it.href ? `<a href="${it.href}"><text x="${lab - 8}" y="${y + fila / 2 + 4}" font-size="13" text-anchor="end" fill="${cssv('--ink')}" text-decoration="underline">${esc(it.etiqueta)}</text></a>`
        : `<text x="${lab - 8}" y="${y + fila / 2 + 4}" font-size="13" text-anchor="end" fill="${cssv('--ink')}">${esc(it.etiqueta)}</text>`;
      return `${txt}<rect x="${lab}" y="${y + 4}" width="${bw.toFixed(1)}" height="${fila - 10}" fill="${it.color || cssv('--accent')}" rx="2"><title>${esc(it.etiqueta)}: ${fmtV(it.valor)}${it.nota ? ' · ' + esc(it.nota) : ''}</title></rect>` +
        `<text x="${lab + bw + 6}" y="${y + fila / 2 + 4}" font-size="12" fill="${cssv('--muted')}">${fmtV(it.valor)}</text>`;
    }).join('');
    return `<svg viewBox="0 0 ${ancho} ${h}" role="img" aria-label="Gráfico de barras">${g}</svg>`;
  }

  /* ── Pronóstico (pronostico-data.js, ver docs/PRONOSTICO.md) ──────────── */
  const hayPronostico = () => typeof PRONOSTICO !== 'undefined' && PRONOSTICO && PRONOSTICO.series;
  /* Varios modelos publicados (PRONOSTICO.modelos): el elegido en la sección Pronóstico se recuerda en este navegador
     y se usa en TODAS las secciones; al cargar se copia al nivel superior de PRONOSTICO. */
  const COLOR_MODELO = { v10: '#2a78d1', xgb: '#0b9d86', comb: '#8b5cf6' };
  const modelosPron = () => (hayPronostico() && PRONOSTICO.modelos ? (PRONOSTICO.orden || Object.keys(PRONOSTICO.modelos)).filter((m) => PRONOSTICO.modelos[m]) : []);
  function modeloPron() {
    let v = null; try { v = localStorage.getItem('geosalud_modelo_pron'); } catch (e) { /* sin almacenamiento */ }
    const ids = modelosPron();
    return ids.includes(v) ? v : (hayPronostico() && PRONOSTICO.modelo_defecto) || ids[0] || null;
  }
  function aplicarModelo(id) {
    const m = hayPronostico() && PRONOSTICO.modelos && PRONOSTICO.modelos[id]; if (!m) return;
    ['meta', 'series', 'explicacion', 'historial'].forEach((k) => { if (m[k]) PRONOSTICO[k] = m[k]; });
    PRONOSTICO.activo = id;
  }
  function fijarModelo(id) { try { localStorage.setItem('geosalud_modelo_pron', id); } catch (e) { /* sin almacenamiento */ } aplicarModelo(id); }
  const esModeloPrueba = () => hayPronostico() && PRONOSTICO.modelos && PRONOSTICO.activo && PRONOSTICO.activo !== PRONOSTICO.modelo_defecto;
  if (hayPronostico() && PRONOSTICO.modelos) aplicarModelo(modeloPron());
  /* Probabilidad máxima de superar el LS en las próximas n semanas (null si el modelo no la publica) */
  const probLS = (cod, n = 4) => { if (!hayPronostico()) return null; const s = PRONOSTICO.series[cod];
    return s && s.p_ls ? Math.max(...s.p_ls.slice(0, n)) : null; };
  /* Panel de pronóstico reutilizable: abanico o aviso de pendiente */
  /* Intervalos de probabilidad publicados (como Mosqlimate/Infodengue): 50, 80, 90 y 95 %.
     El nivel elegido se recuerda en este navegador y aplica en todas las secciones. */
  const NIVELES_PI = { 50: ['0.25', '0.75'], 80: ['0.1', '0.9'], 90: ['0.05', '0.95'], 95: ['0.025', '0.975'] };
  const nivelesDisponibles = () => (hayPronostico() ? Object.keys(NIVELES_PI).map(Number)
    .filter((n) => NIVELES_PI[n].every((k) => PRONOSTICO.series['76'] && PRONOSTICO.series['76'].q[k])) : []);
  function nivelPI() {
    let v = null; try { v = Number(localStorage.getItem('geosalud_nivel_pi')); } catch (e) { /* sin almacenamiento */ }
    const disp = nivelesDisponibles(), ini = (hayPronostico() && PRONOSTICO.contexto && PRONOSTICO.contexto.nivel_inicial) || 80;
    return disp.includes(v) ? v : disp.includes(ini) ? ini : disp[disp.length - 1] || 95;
  }
  function fijarNivelPI(v) { try { localStorage.setItem('geosalud_nivel_pi', String(v)); } catch (e) { /* sin almacenamiento */ } }
  const limitesPI = (nivel) => NIVELES_PI[nivel] || NIVELES_PI[95];

  function panelPronostico(cod, { w = 640, h = 240 } = {}) {
    if (!hayPronostico()) return '<p style="margin:0">Pendiente del modelo predictivo. Cuando se publique <code>pronostico-data.js</code> ' +
      '(contrato en <code>docs/PRONOSTICO.md</code>), aquí aparecerán los casos esperados para las próximas semanas, con su intervalo de probabilidad.</p>';
    const P = PRONOSTICO.meta, pl = probLS(cod), nv = nivelPI();
    return `<p class="nota">Modelo ${esc(P.modelo)} v${esc(P.version)}${esModeloPrueba() ? ' (en prueba; se cambia en <a href="prediccion.html">Predicción</a>)' : ''} · datos hasta la SE ${P.datos_hasta.se} · franja clara: intervalo del ${nv} %` +
      `${nv > 50 ? ', franja oscura: 50 %' : ''}; mediana punteada azul; límite superior del canal en rojo (el nivel se cambia en la sección Pronóstico).` +
      `${pl == null ? '' : ` Probabilidad de superar el límite superior en alguna de las próximas 4 semanas (máximo semanal): <b>${fmt(pl * 100, 0)} %</b>.`}</p>` + abanicoSVG(cod, { w, h });
  }
  /* Abanico: últimas semanas observadas (evento del canal) + cuantiles pronosticados y límite superior del canal. */
  function abanicoSVG(cod, { w = 640, h = 240, semanasPrevias = 16, nivel = null, modelos = false, comparar = null } = {}) {
    // comparar: { anio, valores (casos por semana, índice SE-1), color } → otro año en las mismas semanas, para contrastar
    const P = PRONOSTICO.series[cod]; if (!P) return '<p class="vacio">El modelo no tiene pronóstico para este municipio.</p>';
    const nv = nivel || nivelPI(), [kLo, kHi] = limitesPI(nv);
    const obsSerie = serieDe(cod);
    const ult = PRONOSTICO.meta.datos_hasta.se, ini = Math.max(1, ult - semanasPrevias + 1);
    const obs = []; for (let s = ini; s <= ult; s++) obs.push({ s, v: obsSerie[s - 1] });
    const q = (k) => P.q[k] || [];
    // modelos: true → además de la banda y la mediana del modelo activo, la mediana de los demás modelos publicados,
    // cada uno con su color (el mismo de la leyenda "según cada modelo")
    const ids = modelos ? modelosPron().filter((id) => PRONOSTICO.modelos[id].series[cod]) : [];
    const varios = ids.length > 1, act = PRONOSTICO.activo;
    const cAct = varios ? (COLOR_MODELO[act] || cssv('--accent')) : cssv('--accent');
    const otros = varios ? ids.filter((id) => id !== act).map((id) => ({ id, v: PRONOSTICO.modelos[id].series[cod].q['0.5'],
      color: COLOR_MODELO[id], corto: PRONOSTICO.modelos[id].meta.corto })) : [];
    const n = obs.length + P.se.length;
    const cmpV = comparar ? [...obs.map((o) => o.s), ...P.se].map((s) => (s <= 52 ? comparar.valores[s - 1] ?? null : null)) : [];
    const m = { t: 10, r: 44, b: 22, l: 4 }, iw = w - m.l - m.r, ih = h - m.t - m.b;
    const lsF = canalDe(cod) ? P.se.map((s) => canalDe(cod).ls[Math.min(s, 52) - 1]) : [];
    const top = Math.max(4, ...obs.map((o) => o.v || 0), ...q(kHi), ...lsF, ...otros.flatMap((o) => o.v), ...cmpV.filter((v) => v != null)) * 1.1;
    const X = (i) => m.l + i / (n - 1) * iw, Y = (v) => m.t + ih - Math.min(v, top) / top * ih;
    const medio = iw / (n - 1) / 2;   // la franja cubre media semana a cada lado del pronóstico
    const banda = (lo, hi) => { if (!q(lo).length || !q(hi).length) return '';
      const xs = q(hi).map((_, i) => X(obs.length + i));
      xs[0] -= medio * 0.6; xs[xs.length - 1] += 0;
      const a = q(hi).map((v, i) => `${xs[i].toFixed(1)},${Y(v).toFixed(1)}`), b = q(lo).map((v, i) => `${xs[i].toFixed(1)},${Y(v).toFixed(1)}`).reverse();
      return `M${a.join('L')}L${b.join('L')}Z`; };
    let g = '';
    const paso = (() => { const r = top / 4, p = Math.pow(10, Math.floor(Math.log10(r))); return [1, 2, 5, 10].map((k) => k * p).find((k) => k >= r); })();
    for (let v = 0; v <= top; v += paso) g += `<line x1="${m.l}" x2="${m.l + iw}" y1="${Y(v)}" y2="${Y(v)}" stroke="${cssv('--rule')}"/><text x="${m.l + iw + 6}" y="${Y(v) + 4}" font-size="11" fill="${cssv('--muted')}">${fmt(v)}</text>`;
    g += `<rect x="${X(obs.length - 1)}" y="${m.t}" width="${iw - X(obs.length - 1) + m.l}" height="${ih}" fill="${cssv('--rule-2')}"/>`;
    g += varios ? `<path d="${banda(kLo, kHi)}" fill="${cAct}" fill-opacity="0.16"/>` : `<path d="${banda(kLo, kHi)}" fill="${cssv('--accent-soft')}" fill-opacity="0.6"/>`;
    if (nv > 50) g += `<path d="${banda('0.25', '0.75')}" fill="${cAct}" fill-opacity="${varios ? 0.26 : 0.35}"/>`;
    if (lsF.length) g += `<polyline points="${lsF.map((v, i) => `${X(obs.length + i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${cssv('--z-limite')}" stroke-dasharray="4 3"/>`;
    if (comparar) {
      const tr = []; let t = [];
      cmpV.forEach((v, i) => { if (v == null) { if (t.length) tr.push(t); t = []; } else t.push(`${X(i).toFixed(1)},${Y(v).toFixed(1)}`); }); if (t.length) tr.push(t);
      tr.forEach((p) => { g += `<polyline points="${p.join(' ')}" fill="none" stroke="${comparar.color}" stroke-width="2.2" stroke-linejoin="round"><title>${comparar.anio} en las mismas semanas</title></polyline>`; });
      cmpV.forEach((v, i) => { if (v != null && i >= obs.length) g += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6" fill="${comparar.color}" stroke="${cssv('--card')}" stroke-width="1"/>`; });
    }
    // la última semana observada está incompleta (retraso de notificación): ese tramo va punteado
    const pts = obs.map((o, i) => `${X(i).toFixed(1)},${Y(o.v || 0).toFixed(1)}`);
    g += `<polyline points="${pts.slice(0, -1).join(' ')}" fill="none" stroke="${cssv('--serie')}" stroke-width="2"/>`;
    g += `<polyline points="${pts.slice(-2).join(' ')}" fill="none" stroke="${cssv('--serie')}" stroke-width="2" stroke-dasharray="3 3"><title>SE ${ult}: semana incompleta por el retraso de notificación</title></polyline>`;
    const mediana = (v, color, ancho, r, guion) => `<polyline points="${v.map((x, i) => `${X(obs.length + i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${ancho}"${guion ? ` stroke-dasharray="${guion}"` : ''}/>` +
      v.map((x, i) => `<circle cx="${X(obs.length + i).toFixed(1)}" cy="${Y(x).toFixed(1)}" r="${r}" fill="${color}" stroke="${cssv('--card')}" stroke-width="1"/>`).join('');
    otros.forEach((o) => { g += mediana(o.v, o.color, 1.8, 2.6, null); });
    if (q('0.5').length) g += mediana(q('0.5'), cAct, varios ? 2.8 : 2, varios ? 3.6 : 3, '6 3');
    const etiquetas = [...obs.map((o) => o.s), ...P.se];
    const sep = iw / (n - 1), choca = (i) => sep < 28 && Math.abs(i - (obs.length - 1)) === 1;   // no encimar la última semana observada
    etiquetas.forEach((s, i) => { if ((i % 4 === 0 && !choca(i)) || i === obs.length - 1 || i === n - 1) g += `<text x="${X(i)}" y="${h - 4}" font-size="11" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" fill="${cssv('--muted')}">${s}</text>`; });
    P.se.forEach((s, i) => { g += `<rect x="${(X(obs.length + i) - iw / n / 2).toFixed(1)}" y="${m.t}" width="${(iw / n).toFixed(1)}" height="${ih}" fill="transparent"><title>SE ${s}: ${varios ? `${PRONOSTICO.modelos[act].meta.corto} ` : 'mediana '}${fmt(q('0.5')[i], 0)} casos (intervalo del ${nv} %: ${fmt(q(kLo)[i], 0)}–${fmt(q(kHi)[i], 0)})${otros.map((o) => ` · ${o.corto} ${fmt(o.v[i], 0)}`).join('')}${P.p_ls ? ' · prob. de superar el límite ' + fmt(P.p_ls[i] * 100, 0) + ' %' : ''}${comparar && cmpV[obs.length + i] != null ? ` · ${comparar.anio}: ${fmt(cmpV[obs.length + i])}` : ''}</title></rect>`; });
    if (comparar) obs.forEach((o, i) => { g += `<rect x="${(X(i) - iw / n / 2).toFixed(1)}" y="${m.t}" width="${(iw / n).toFixed(1)}" height="${ih}" fill="transparent"><title>SE ${o.s}: ${fmt(o.v)} casos${o.s === ult ? ' (incompleta)' : ''} · ${comparar.anio}: ${cmpV[i] == null ? 'sin dato' : fmt(cmpV[i])}</title></rect>`; });
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Pronóstico de casos para ${esc(cod === '76' ? 'el Valle del Cauca' : NOMBRE[cod])}, intervalo del ${nv} %">${g}</svg>`;
  }

  /* ── Pirámide de población (DEMO_PIRAMIDE, DANE) ── */
  function piramideSVG(cod) {
    const L = (typeof DEMO_PIRAMIDE !== 'undefined' && DEMO_PIRAMIDE[cod]) || [];
    if (!L.length) return '<p class="vacio">Sin datos de población.</p>';
    const grupos = [...new Set(L.map((r) => r.orden))].sort((a, b) => b - a);
    const val = (o, s) => (L.find((r) => r.orden === o && r.sexo === s) || {}).cantidad || 0;
    const nombre = (o) => (L.find((r) => r.orden === o) || {}).grupo_quinquenal.replace('DE ', '').replace(' A ', '–').replace(' y Más', '+');
    const mx = Math.max(...L.map((r) => r.cantidad)) || 1, w = 600, fh = 15, h = grupos.length * fh + 30, cx = w / 2, half = cx - 50;
    let g = '';
    grupos.forEach((o, i) => {
      const y = 6 + i * fh, hm = val(o, 'M') / mx * half, hf = val(o, 'F') / mx * half;
      g += `<rect x="${(cx - 26 - hm).toFixed(1)}" y="${y}" width="${hm.toFixed(1)}" height="${fh - 3}" fill="${cssv('--accent')}"><title>Hombres ${nombre(o)}: ${fmt(val(o, 'M'))}</title></rect>`;
      g += `<rect x="${cx + 26}" y="${y}" width="${hf.toFixed(1)}" height="${fh - 3}" fill="${cssv('--accent-soft')}"><title>Mujeres ${nombre(o)}: ${fmt(val(o, 'F'))}</title></rect>`;
      g += `<text x="${cx}" y="${y + fh - 5}" font-size="10" text-anchor="middle" fill="${cssv('--muted')}">${nombre(o)}</text>`;
    });
    g += `<text x="${cx - 30}" y="${h - 6}" font-size="12" text-anchor="end" fill="${cssv('--ink')}">Hombres</text><text x="${cx + 30}" y="${h - 6}" font-size="12" fill="${cssv('--ink')}">Mujeres</text>`;
    return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Pirámide de población de ${esc(cod === 'VALLE' ? 'el Valle del Cauca' : NOMBRE[cod])}">${g}</svg>`;
  }

  /* Cabecera (corte) y pie (fuentes) comunes */
  function inicio() {
    const M = VIG_META, el = document.getElementById('corte'), pie = document.getElementById('pie');
    if (el) el.textContent = corte(M, el);
    if (pie) pie.textContent = `Fuente: ${M.tabla} (base depurada del INS 2019–2025 y SIVIGILA 2026). ${M.definicion_caso}. ` +
      `Población: ${M.poblacion_fuente}. Generado el ${fecha(M.generado)}. Secretaría Departamental de Salud del Valle del Cauca.`;
    return M;
  }
  /* Grupo de botones excluyentes (segmentado) */
  function segmentado(cont, opciones, actual, alCambiar) {
    cont.innerHTML = opciones.map(([v, t]) => `<button type="button" class="boton" data-v="${v}" aria-pressed="${v === actual}" style="${v === actual ? 'background:var(--ink);color:var(--card)' : ''}">${t}</button>`).join('');
    cont.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => alCambiar(b.dataset.v)));
  }
  function descargar(nombre, filas) {
    const txt = '﻿' + filas.map((f) => f.map((v) => (v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : `"${String(v).replace(/"/g, '""')}"`)).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
    a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return { COLOR_MODELO, modelosPron, modeloPron, fijarModelo, esModeloPrueba, NIVELES_PI, nivelesDisponibles, nivelPI, fijarNivelPI, limitesPI, canalDe, serieDe, hayDepto, probLS, panelPronostico, inicio, segmentado, descargar, piramideSVG, SECCIONES, SECUENCIAL, DIVERGENTE, cortesCuantiles, claseDe, lineas, barrasH, hayPronostico, abanicoSVG, NIVELES, NV, SVGNS, cssv, fmt, casos, esc, NOMBRE, muestra, motivo, reducido, MESES, fecha, corte, nivelTexto, notaCero, canalSVG, construirMapa, encuadrar, rotular };
})();
