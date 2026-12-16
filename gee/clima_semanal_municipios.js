/*
 * GeoSalud · Clima semanal por municipio para el modelo de dengue (Valle del Cauca)
 * --------------------------------------------------------------------------------
 * Pegar en el Code Editor de Google Earth Engine (code.earthengine.google.com).
 *
 * Qué hace:
 *   Para cada semana epidemiológica (domingo a sábado) desde el 2 sep 2018 hasta el
 *   21 nov 2026 (SE 46 de 2026) y para cada uno de los 42 municipios, calcula el clima
 *   PONDERADO POR POBLACIÓN (GHSL 2020): el valor de cada pixel pesa según cuánta gente
 *   vive en él, así la lluvia y la temperatura son las de donde vive la gente y no las
 *   del páramo. Las 17 semanas antes de la SE 1 de 2019 sirven para los rezagos.
 *
 * Fuentes:
 *   CHIRPS diario (UCSB-CHG/CHIRPS/DAILY) ........ lluvia_mm, dias_lluvia (> 1 mm)
 *   ERA5-Land diario (ECMWF/ERA5_LAND/DAILY_AGGR)  t_media, t_max, t_min, hr_media, lluvia_era5_mm
 *   MODIS MOD11A1 v061 ........................... lst_dia, lst_noche (temperatura de superficie)
 *   MODIS MOD13Q1 v061 ........................... ndvi (compuesto de 16 días que cubre la semana)
 *   GHSL GHS_POP 2020 ............................ pesos de población (agregados a 1 km)
 *
 * Antes de correr:
 *   1. Subir municipios_valle_dane.zip como asset de tabla (Assets → NEW → Shape files)
 *      con el nombre municipios_valle_dane. Campos: MPIO_CCDGO, MPIO_CNMBR.
 *   2. Cambiar ASSET abajo por la ruta de tu asset.
 *   3. Run → pestaña Tasks → RUN en las dos exportaciones. Quedan en Google Drive,
 *      carpeta GEE_clima_dengue:
 *        clima_semanal_municipios_valle.csv   (42 municipios × 429 semanas)
 *        estaticos_municipios_valle.csv       (altitud, población, área construida)
 *   4. Descargar los dos CSV a E:\laboratorio_TerrarIA\bd\clima_satelital\ y correr
 *      observatorios\geosalud\scripts\preparar_clima_semanal.py
 */

var ASSET = 'projects/TU_PROYECTO/assets/municipios_valle_dane';   // <-- cambiar
var MUN = ee.FeatureCollection(ASSET);

var INICIO = ee.Date('2018-09-02');   // domingo
var FIN = ee.Date('2026-11-22');      // domingo siguiente al cierre de la SE 46 de 2026
var ESCALA = 1000;                    // m; ERA5-Land ~9 km, CHIRPS ~5,5 km, MODIS 1 km
var CARPETA = 'GEE_clima_dengue';

// ── Pesos de población: GHSL 2020 (100 m) sumado a celdas de 1 km ─────────────────
var proy1k = ee.Projection('EPSG:4326').atScale(ESCALA);
var pob = ee.Image('JRC/GHSL/P2023A/GHS_POP/2020').select('population_count')
  .reduceResolution({reducer: ee.Reducer.sum().unweighted(), maxPixels: 1024})
  .reproject(proy1k).rename('w');

// Imagen vacía (enmascarada) para semanas sin datos de una fuente.
function vacia(nombre) { return ee.Image.constant(0).float().updateMask(ee.Image.constant(0)).rename(nombre); }
function siHay(col, fn, nombre) {
  return ee.Image(ee.Algorithms.If(col.size().gt(0), fn(col), vacia(nombre))).float().rename(nombre);
}

// ── Clima de una semana ───────────────────────────────────────────────────────────
var BANDAS = ['lluvia_mm', 'dias_lluvia', 'lluvia_era5_mm', 't_media', 't_max', 't_min', 'hr_media', 'lst_dia', 'lst_noche', 'ndvi'];

function climaSemana(d) {
  d = ee.Date(d);
  var f = d.advance(7, 'day');
  var chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').filterDate(d, f).select('precipitation');
  var era = ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR').filterDate(d, f);
  var lst = ee.ImageCollection('MODIS/061/MOD11A1').filterDate(d, f);
  var ndvi = ee.ImageCollection('MODIS/061/MOD13Q1').filterDate(d.advance(-15, 'day'), f).select('NDVI');

  var img = ee.Image.cat([
    siHay(chirps, function (c) { return c.sum(); }, 'lluvia_mm'),
    siHay(chirps, function (c) { return c.map(function (i) { return i.gt(1); }).sum(); }, 'dias_lluvia'),
    siHay(era, function (c) { return c.select('total_precipitation_sum').sum().multiply(1000); }, 'lluvia_era5_mm'),
    siHay(era, function (c) { return c.select('temperature_2m').mean().subtract(273.15); }, 't_media'),
    siHay(era, function (c) { return c.select('temperature_2m_max').mean().subtract(273.15); }, 't_max'),
    siHay(era, function (c) { return c.select('temperature_2m_min').mean().subtract(273.15); }, 't_min'),
    siHay(era, function (c) {
      // Humedad relativa diaria con la fórmula de Magnus a partir de temperatura y punto de rocío.
      return c.map(function (i) {
        var t = i.select('temperature_2m').subtract(273.15);
        var td = i.select('dewpoint_temperature_2m').subtract(273.15);
        var es = t.multiply(17.625).divide(t.add(243.04)).exp();
        var ea = td.multiply(17.625).divide(td.add(243.04)).exp();
        return ea.divide(es).multiply(100);
      }).mean();
    }, 'hr_media'),
    siHay(lst, function (c) { return c.select('LST_Day_1km').mean().multiply(0.02).subtract(273.15); }, 'lst_dia'),
    siHay(lst, function (c) { return c.select('LST_Night_1km').mean().multiply(0.02).subtract(273.15); }, 'lst_noche'),
    siHay(ndvi, function (c) { return c.mean().multiply(0.0001); }, 'ndvi')
  ]);

  // Numerador (valor × población) y denominador (población donde hay dato) por banda.
  var num = img.multiply(pob);
  var den = img.mask().multiply(pob).rename(BANDAS.map(function (b) { return b + '_w'; }));
  return num.addBands(den).set('inicio', d.format('YYYY-MM-dd'));
}

// ── Reducción por municipio y semana ─────────────────────────────────────────────
var nSem = FIN.difference(INICIO, 'week').round();
var semanas = ee.List.sequence(0, nSem.subtract(1)).map(function (k) {
  return INICIO.advance(ee.Number(k).multiply(7), 'day');
});

var tabla = ee.FeatureCollection(semanas.map(function (d) {
  var img = climaSemana(d);
  var inicio = img.get('inicio');
  return img.reduceRegions({collection: MUN, reducer: ee.Reducer.sum(), crs: 'EPSG:4326', scale: ESCALA, tileScale: 4})
    .map(function (ft) {
      var props = {inicio: inicio, cod_mun: ft.get('MPIO_CCDGO'), municipio: ft.get('MPIO_CNMBR')};
      BANDAS.forEach(function (b) {
        var n = ee.Number(ee.Algorithms.If(ft.get(b), ft.get(b), 0));
        var w = ee.Number(ee.Algorithms.If(ft.get(b + '_w'), ft.get(b + '_w'), 0));
        props[b] = ee.Algorithms.If(w.gt(0), n.divide(w), null);
      });
      props.pob_peso = ft.get('lluvia_mm_w');
      return ee.Feature(null, props);
    });
})).flatten();

Export.table.toDrive({
  collection: tabla, description: 'clima_semanal_municipios_valle', folder: CARPETA,
  fileNamePrefix: 'clima_semanal_municipios_valle', fileFormat: 'CSV',
  selectors: ['inicio', 'cod_mun', 'municipio'].concat(BANDAS)
});

// ── Variables fijas por municipio ────────────────────────────────────────────────
var dem = ee.Image('USGS/SRTMGL1_003').select('elevation').reproject(proy1k);
var construido = ee.Image('ESA/WorldCover/v200/2021').select('Map').eq(50)
  .reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 65536}).reproject(proy1k);

var estaticos = ee.Image.cat([
  dem.rename('elev_media'),
  dem.multiply(pob).rename('elev_num'), pob.rename('w'),
  dem.lt(1800).multiply(pob).rename('pob_bajo_1800'),
  construido.rename('pct_construido'),
  ee.Image.pixelArea().divide(1e6).rename('area_km2')
]);
var tablaEst = estaticos.select(['elev_num', 'w', 'pob_bajo_1800', 'area_km2'])
  .reduceRegions({collection: MUN, reducer: ee.Reducer.sum(), crs: 'EPSG:4326', scale: ESCALA, tileScale: 4});
tablaEst = estaticos.select(['elev_media', 'pct_construido'])
  .reduceRegions({collection: tablaEst, reducer: ee.Reducer.mean(), crs: 'EPSG:4326', scale: ESCALA, tileScale: 4})
  .map(function (ft) {
    var w = ee.Number(ft.get('w'));
    return ee.Feature(null, {
      cod_mun: ft.get('MPIO_CCDGO'), municipio: ft.get('MPIO_CNMBR'),
      area_km2: ft.get('area_km2'),
      elev_media: ft.get('elev_media'),                                  // altitud media del territorio (m)
      elev_pob: ee.Number(ft.get('elev_num')).divide(w),                 // altitud donde vive la gente (m)
      pct_pob_bajo_1800: ee.Number(ft.get('pob_bajo_1800')).divide(w).multiply(100),
      pct_construido: ee.Number(ft.get('pct_construido')).multiply(100), // % del área construida (WorldCover 2021)
      pob_ghsl_2020: w
    });
  });
Export.table.toDrive({
  collection: tablaEst, description: 'estaticos_municipios_valle', folder: CARPETA,
  fileNamePrefix: 'estaticos_municipios_valle', fileFormat: 'CSV',
  selectors: ['cod_mun', 'municipio', 'area_km2', 'elev_media', 'elev_pob', 'pct_pob_bajo_1800', 'pct_construido', 'pob_ghsl_2020']
});

// ── Vista previa: una semana en el mapa y el último dato disponible de cada fuente ──
var ultima = ee.Date('2026-11-15');
Map.centerObject(MUN, 8);
Map.addLayer(ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').filterDate(ultima.advance(-60, 'day'), ultima).sum().clip(MUN),
  {min: 0, max: 400, palette: ['white', '1F5F8B']}, 'Lluvia últimos 60 días (CHIRPS)');
Map.addLayer(MUN.style({color: '1B2420', fillColor: '00000000', width: 1}), {}, 'Municipios');
print('Semanas a exportar:', nSem);
print('Último día CHIRPS:', ee.Date(ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').sort('system:time_start', false).first().get('system:time_start')));
print('Último día ERA5-Land:', ee.Date(ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR').sort('system:time_start', false).first().get('system:time_start')));
print('Último día MOD11A1:', ee.Date(ee.ImageCollection('MODIS/061/MOD11A1').sort('system:time_start', false).first().get('system:time_start')));
print('Primeras filas:', tabla.limit(5));
