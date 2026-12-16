/* GeoSalud · Reportes: enlaces a los informes imprimibles y descargas CSV de los agregados. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  if (!window.GS) return;
  const { fmt, esc, NOMBRE, inicio, descargar, hayPronostico, fecha, NV } = GS;
  const META = inicio(), anio = META.anio_actual;
  const CODS = Object.keys(NOMBRE).sort((a, b) => NOMBRE[a].localeCompare(NOMBRE[b], 'es'));
  const SES = Object.keys(VIG_CLASIF).map(Number).sort((a, b) => b - a);

  /* Informes */
  const selS = $('rep-se'), selM = $('rep-mun');
  SES.forEach((s) => selS.add(new Option(`SE ${s} de ${anio}${s === META.se_recomendada ? ' (recomendada)' : s === META.se_max ? ' (incompleta)' : ''}`, s)));
  selS.value = META.se_recomendada;
  CODS.forEach((c) => selM.add(new Option(NOMBRE[c], c)));
  const enlaces = () => {
    $('ir-semanal').href = `vigilancia.html#se=${selS.value}`;
    $('ir-municipal').href = `municipio.html#mun=${selM.value}&se=${selS.value}`;
  };
  selS.addEventListener('change', enlaces); selM.addEventListener('change', enlaces); enlaces();

  /* Descargas */
  const hoy = META.generado.replace(/-/g, '');
  const D = [
    ['Clasificación municipal, todas las semanas', `Nivel según la Circular 013 de 2023 para cada municipio en las SE ${SES[SES.length - 1]} a ${SES[0]} de ${anio}.`,
      `geosalud_clasificacion_${anio}_${hoy}.csv`, () => [['anio', 'se', 'cod_mun', 'municipio', 'nivel', 'casos_210', 'media_geometrica', 'limite_superior', 'semanas_sobre_ls_ult5', 'semanas_sobre_mg_ult2', 'seis_sobre_ls', 'tendencia_creciente'],
        ...[...SES].reverse().flatMap((s) => CODS.map((c) => { const k = VIG_CLASIF[s][c] || {};
          return [anio, s, c, NOMBRE[c], k.nivel ? NV[k.nivel].nombre : '', k.casos, k.mg, k.ls, k.se_sobre_ls_ult5, k.se_sobre_mg_ult2, k.seis_sobre_ls ? 'sí' : 'no', k.tendencia_creciente ? 'sí' : 'no']; }))]],
    ['Casos por semana', 'Dengue y dengue grave por municipio de procedencia y semana de inicio de síntomas, 2019 en adelante.',
      `geosalud_casos_semanales_${hoy}.csv`, () => [['cod_mun', 'municipio', 'anio', 'se', 'casos'],
        ...CODS.flatMap((c) => Object.entries(GEOSALUD_WEEKLY[c]).flatMap(([y, o]) => o.cases.map((v, i) => (v == null ? null : [c, NOMBRE[c], +y, i + 1, v])).filter(Boolean)))]],
    ['Resumen anual por municipio', 'Casos (210 y 220), hospitalizados, menores de 15 años, población DANE e incidencia por 100.000.',
      `geosalud_resumen_anual_${hoy}.csv`, () => [['cod_mun', 'municipio', 'anio', 'casos', 'casos_210', 'casos_220', 'hospitalizados', 'menores_15', 'poblacion', 'incidencia_100mil'],
        ...[...GEODATA].sort((a, b) => a.MPIO_CCDGO.localeCompare(b.MPIO_CCDGO) || a.año - b.año).map((r) => [r.MPIO_CCDGO, NOMBRE[r.MPIO_CCDGO] || r.MPIO_CNMBR, r.año, r.conteo_dengue, r.casos_210, r.casos_220, r.hospitalizados, r.menores_15, r.población, r.incidencia_dengue])]],
    ['Canal endémico', `Límite inferior, media geométrica y límite superior por semana (Bortman; años de referencia ${META.canal.anios_referencia.join(', ')}).`,
      `geosalud_canal_endemico_${anio}.csv`, () => [['cod_mun', 'municipio', 'se', 'limite_inferior', 'media_geometrica', 'limite_superior'],
        ...CODS.flatMap((c) => VIG_CANAL[c].mg.map((_, i) => [c, NOMBRE[c], i + 1, VIG_CANAL[c].li[i], VIG_CANAL[c].mg[i], VIG_CANAL[c].ls[i]]))]],
  ];
  if (hayPronostico()) {
    const P = PRONOSTICO.meta;
    D.push(['Pronóstico', `Modelo ${P.modelo} v${P.version}, datos hasta la SE ${P.datos_hasta.se} de ${P.datos_hasta.anio}; cuantiles ${P.cuantiles.join(', ')}.`,
      `geosalud_pronostico_${P.datos_hasta.anio}_SE${P.datos_hasta.se}.csv`, () => {
        const qs = P.cuantiles.map(String);
        return [['cod_mun', 'lugar', 'horizonte', 'anio', 'se', ...qs.map((q) => `q${q}`), 'prob_superar_ls'],
          ...Object.entries(PRONOSTICO.series).flatMap(([c, s]) => s.se.map((se, i) => [c, c === '76' ? 'Valle del Cauca' : NOMBRE[c], i + 1, s.anio[i] ?? s.anio, se, ...qs.map((q) => (s.q[q] || [])[i]), s.p_ls ? s.p_ls[i] : null]))];
      }]);
  }
  $('descargas').innerHTML = D.map(([t, d, f], i) => `<div class="fila" style="justify-content:space-between;align-items:center;gap:16px;border-top:1px solid var(--rule-2);padding-top:10px">` +
    `<div><b>${esc(t)}</b><br><span class="nota">${esc(d)}</span></div><button type="button" class="boton" data-i="${i}">Descargar <span class="nota">${esc(f)}</span></button></div>`).join('') +
    (hayPronostico() ? '' : '<p class="nota">El pronóstico aparecerá aquí cuando el modelo predictivo publique <code>pronostico-data.js</code>.</p>');
  $('descargas').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const [, , f, filas] = D[+b.dataset.i]; descargar(f, filas()); }));

  /* Fuentes y definiciones */
  const M = [
    ['Caso de dengue', META.definicion_caso + '. Las cifras de casos e incidencia suman dengue (210) y dengue grave (220).'],
    ['Canal endémico', `${META.definicion_canal}. ${META.canal.metodo}; años de referencia ${META.canal.anios_referencia.join(', ')} (2024 se excluye por epidémico). Semanas 1 a 52.`],
    ['Clasificación', 'Brote tipo II: las seis semanas de la ventana sobre el límite superior y tendencia creciente. Brote tipo I: al menos 3 de las últimas 5 semanas sobre el límite superior. Alerta: las 2 últimas semanas sobre la media geométrica. Comparación estricta (casos mayores que el límite).'],
    ['Semana', META.nota_se],
    ['Base de datos', `${META.tabla}, ${fmt(META.registros)} registros; fuentes: ${META.fuentes.join(', ')}. Corte: SE ${META.se_max} de ${META.anio_max}, notificación hasta el ${fecha(META.fecha_notificacion_max)}.`],
    ['Población', `${META.poblacion_fuente}. Estructura por sexo y edad: ${typeof DEMO_META !== 'undefined' ? DEMO_META.fuente : 'DANE PPED 2018-2042'}.`],
    ['Incidencia', 'Casos por 100.000 habitantes con la población DANE del mismo año; la del Valle se calcula sumando casos y población de los 42 municipios.'],
    ['Datos personales', 'El observatorio solo publica agregados por municipio y semana; no contiene microdatos.'],
  ];
  $('met').innerHTML = M.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join('');
})();
