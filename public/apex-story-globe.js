/**
 * Apex Karting 3D — Interactive 3D World Tour Globe (Three.js)
 * Lightweight procedural equirectangular Earth texture (max 2048x1024),
 * Fresnel blue atmosphere halo, starfield, smooth quaternion focus to real
 * lat/lon, orbital flight arcs, and 3D red location pin with drop bounce
 * and pulsing radar rings. Zero external network assets.
 */
import * as THREE from 'three';

const TRACK_GEO = {
  valencia: { lat: 39.4859, lon: -0.6290, city: 'Cheste', country: 'España', flagCode: 'es' },
  lonato: { lat: 45.4533, lon: 10.4836, city: 'Lombardía del Garda', country: 'Italia', flagCode: 'it' },
  kristianstad: { lat: 56.0294, lon: 14.1567, city: 'Escania', country: 'Suecia', flagCode: 'se' },
  monza: { lat: 45.6156, lon: 9.2811, city: 'Lombardía', country: 'Italia', flagCode: 'it' },
  adria: { lat: 45.0528, lon: 12.0620, city: 'Véneto', country: 'Italia', flagCode: 'it' },
  genk: { lat: 50.9853, lon: 5.5653, city: 'Limburgo', country: 'Bélgica', flagCode: 'be' },
  sarno: { lat: 40.8225, lon: 14.6194, city: 'Sarno', country: 'Italia', flagCode: 'it' },
  zuera: { lat: 41.8692, lon: -0.7885, city: 'Zaragoza', country: 'España', flagCode: 'es' },
  monaco: { lat: 43.7347, lon: 7.4206, city: 'Montecarlo', country: 'Mónaco', flagCode: 'mc' },
  silverstone: { lat: 52.0786, lon: -1.0169, city: 'Northamptonshire', country: 'Reino Unido', flagCode: 'gb' },
  lampa: { lat: -33.2856, lon: -70.8758, city: 'Lampa', country: 'Chile', flagCode: 'cl' },
  lampa_kc2: { lat: -33.2450, lon: -70.8550, city: 'Lampa Diciembre', country: 'Chile', flagCode: 'cl' },
  km42: { lat: -33.4489, lon: -70.6693, city: 'Santiago', country: 'Chile', flagCode: 'cl' },
  spa: { lat: 50.4372, lon: 5.9714, city: 'Ardenas', country: 'Bélgica', flagCode: 'be' },
};

// Simplified accurate world polygons [lon, lat]
const LAND_POLYGONS = [
  // North America
  [[-168,66],[-162,70],[-140,70],[-126,69],[-110,69],[-94,69],[-82,63],[-78,56],[-64,59],[-55,51],[-60,46],[-66,44],[-70,42],[-74,40],[-76,35],[-80,32],[-81,25],[-83,29],[-90,29],[-97,26],[-96,19],[-87,21],[-84,15],[-83,10],[-78,8],[-82,8],[-85,11],[-92,15],[-102,18],[-106,24],[-112,29],[-117,32],[-122,37],[-124,43],[-124,49],[-132,54],[-140,59],[-152,60],[-160,56],[-165,61]],
  // Greenland
  [[-44,60],[-34,66],[-20,70],[-18,77],[-25,82],[-42,83],[-58,81],[-70,77],[-60,72],[-52,66]],
  // Baffin & Arctic islands
  [[-80,72],[-68,70],[-64,65],[-72,63],[-80,68]],
  // Cuba & Hispaniola
  [[-85,22],[-79,23],[-74,20],[-78,20],[-84,21]],
  [[-74,19],[-69,19],[-68,18],[-74,18]],
  // South America (detailed Chile/Andes/Argentina/Brazil)
  [[-78,9],[-74,11],[-68,11],[-60,8],[-50,0],[-44,-3],[-35,-6],[-38,-14],[-42,-23],[-48,-27],[-52,-33],[-58,-38],[-65,-42],[-67,-48],[-68,-55],[-72,-54],[-74,-49],[-73,-41],[-72,-35],[-71,-29],[-70,-22],[-71,-17],[-77,-12],[-81,-5],[-79,1],[-78,5]],
  // UK (Great Britain)
  [[-5.5,50.0],[-1.5,50.8],[1.7,51.2],[1.6,52.8],[0.1,53.4],[-0.6,54.8],[-1.8,55.8],[-1.9,57.5],[-3.2,58.6],[-5.2,58.4],[-5.7,56.5],[-4.8,55.0],[-3.2,54.0],[-4.8,53.3],[-5.2,51.7],[-4.2,51.1]],
  // Ireland
  [[-10.1,51.8],[-6.4,52.2],[-5.9,53.4],[-5.6,54.7],[-7.5,55.2],[-9.8,54.2],[-10.0,53.0]],
  // Iceland
  [[-24,64],[-20,66],[-14,66],[-14,64],[-20,63.5]],
  // Continental Europe (high detail around Spain, France, Italy, Benelux, Germany, Balkans, Greece)
  [[-9.2,37.0],[-8.9,39.5],[-9.1,42.0],[-8.0,43.5],[-4.5,43.4],[-1.8,43.4],[-1.2,44.8],[-2.1,46.8],[-4.6,48.1],[-2.0,49.5],[0.2,49.8],[2.5,51.1],[3.4,51.4],[4.8,52.8],[6.2,53.5],[8.5,53.9],[9.8,55.0],[8.3,56.4],[10.4,57.6],[11.0,55.5],[12.5,54.3],[14.2,53.9],[16.8,54.6],[19.5,54.5],[21.2,55.6],[24.0,57.0],[24.8,59.4],[28.0,59.8],[29.5,60.2],[24.0,60.6],[21.5,62.5],[22.0,64.8],[25.0,65.8],[21.5,65.8],[18.5,63.5],[17.8,60.8],[16.5,58.2],[14.4,56.0],[12.8,55.6],[11.8,57.5],[10.8,59.8],[8.0,58.1],[5.2,59.2],[5.0,61.6],[7.5,63.4],[11.0,65.0],[14.5,67.8],[19.0,69.8],[25.0,71.0],[30.5,69.8],[39.0,68.0],[42.0,66.5],[50.0,68.5],[60.0,68.0],[60.0,50.0],[48.0,46.5],[40.0,43.5],[38.0,44.5],[33.5,45.5],[29.5,46.0],[28.0,43.5],[27.6,41.2],[26.0,40.8],[24.0,39.8],[22.5,37.8],[21.0,38.0],[20.0,40.5],[19.0,42.5],[16.5,44.2],[14.0,45.6],[12.4,45.2],[12.8,43.8],[14.2,42.5],[16.2,41.6],[18.3,40.2],[17.2,39.8],[16.4,38.2],[15.7,38.1],[15.2,39.8],[13.8,41.0],[12.2,41.8],[10.4,43.6],[8.9,44.4],[7.5,43.7],[5.2,43.2],[3.1,42.5],[2.1,41.4],[0.5,40.5],[-0.3,39.4],[-0.7,37.6],[-2.2,36.7],[-5.4,36.0],[-7.4,37.0]],
  // Sicily
  [[12.5,37.9],[15.6,38.2],[15.1,36.7],[12.6,37.1]],
  // Sardinia
  [[8.2,40.9],[9.7,41.2],[9.5,39.0],[8.3,39.2]],
  // Corsica
  [[8.6,42.9],[9.5,42.9],[9.4,41.4],[8.7,41.6]],
  // Mallorca
  [[2.4,39.5],[3.4,39.8],[3.3,39.3],[2.5,39.3]],
  // Crete & Cyprus
  [[23.5,35.5],[26.2,35.3],[26.0,35.0],[23.6,35.1]],
  [[32.3,35.1],[34.5,35.6],[34.0,34.7],[32.4,34.7]],
  // Africa
  [[-17.2,14.8],[-16.4,20.8],[-13.2,27.5],[-9.6,32.0],[-6.0,35.6],[-1.0,35.5],[3.5,36.9],[8.5,37.0],[10.8,36.8],[11.2,33.5],[15.0,32.4],[20.0,32.6],[25.0,31.6],[32.0,31.4],[34.5,27.8],[38.0,20.5],[43.3,12.6],[51.2,11.6],[48.0,5.0],[41.5,0.0],[40.0,-6.0],[40.5,-13.0],[35.5,-20.0],[33.0,-26.5],[28.0,-32.5],[20.0,-34.8],[18.2,-33.2],[15.2,-26.5],[12.2,-17.0],[12.0,-8.0],[9.2,0.5],[8.5,4.2],[2.5,6.2],[-4.5,5.0],[-9.0,5.0],[-14.0,9.5]],
  // Madagascar
  [[44.2,-25.0],[47.0,-24.8],[49.8,-15.5],[49.2,-12.2],[46.2,-15.0],[44.0,-20.2]],
  // Asia + Middle East + India + SE Asia
  [[26.5,40.0],[30.0,41.5],[35.5,42.0],[41.0,41.5],[46.0,44.0],[52.0,47.0],[60.0,50.0],[60.0,68.0],[72.0,72.0],[95.0,75.0],[120.0,73.0],[145.0,71.0],[170.0,68.0],[178.0,65.0],[162.0,59.0],[160.0,52.0],[156.0,51.0],[142.0,55.0],[138.0,48.0],[130.0,42.0],[129.0,35.0],[126.0,37.0],[123.0,39.5],[121.0,34.5],[122.0,30.0],[118.0,24.0],[110.0,20.0],[108.0,16.0],[109.0,11.0],[104.5,10.0],[101.0,13.5],[100.5,8.0],[103.5,1.5],[100.0,5.5],[98.0,10.0],[97.5,16.0],[92.0,21.0],[88.0,22.0],[83.0,17.0],[80.0,11.0],[77.5,8.0],[73.5,15.0],[71.0,22.0],[66.5,25.0],[58.0,26.0],[52.0,27.0],[48.0,29.5],[51.5,25.0],[59.5,22.5],[53.0,16.5],[43.8,12.8],[40.5,20.0],[35.0,29.5],[34.5,31.5],[36.0,36.5],[32.0,36.5],[27.2,37.0]],
  // Japan
  [[130.0,31.0],[132.5,33.5],[136.5,34.5],[140.5,36.0],[142.0,40.0],[145.0,44.0],[141.0,45.0],[139.0,40.0],[135.5,35.5],[131.0,33.8]],
  // Sri Lanka
  [[79.7,7.5],[81.8,7.0],[80.6,5.9],[79.9,6.8]],
  // Philippines
  [[120.5,18.2],[122.5,17.5],[124.5,12.0],[126.0,7.0],[123.0,7.5],[121.5,13.5]],
  // Sumatra / Java / Borneo
  [[95.5,5.5],[100.0,2.5],[105.5,-5.5],[103.5,-5.5],[98.0,0.0]],
  [[105.8,-6.0],[114.2,-8.3],[114.0,-8.8],[105.8,-6.8]],
  [[109.5,1.5],[115.5,6.8],[119.0,2.0],[116.0,-3.5],[110.5,-2.5]],
  // New Guinea
  [[131.5,-1.5],[141.0,-3.0],[149.5,-9.5],[143.0,-8.8],[135.5,-4.5]],
  // Australia
  [[114.0,-22.0],[122.0,-17.5],[131.0,-12.0],[136.5,-12.5],[142.5,-11.0],[145.5,-16.0],[150.5,-22.0],[153.5,-28.0],[150.0,-36.0],[142.0,-38.2],[135.0,-34.5],[128.0,-32.0],[115.5,-34.0],[113.5,-26.5]],
  // Tasmania
  [[144.8,-40.8],[148.2,-41.0],[147.0,-43.4],[145.4,-42.8]],
  // New Zealand
  [[172.5,-34.5],[178.0,-37.5],[175.0,-41.5],[173.0,-39.5]],
  [[167.0,-46.0],[173.5,-41.5],[171.5,-44.0],[168.5,-46.5]],
  // Antarctica subtle polar rim
  [[-180,-72],[-120,-73],[-60,-68],[0,-70],[60,-69],[120,-67],[180,-72],[180,-90],[-180,-90]],
];

// Major glowing city clusters [lon, lat, radius, intensity]
const CITY_LIGHTS = [
  // Iberia
  [-3.70, 40.42, 7, 1.0], [-0.38, 39.47, 5.5, 0.95], [2.17, 41.39, 6, 0.95], [-0.88, 41.65, 4, 0.8], [-5.98, 37.39, 4.5, 0.8], [-9.14, 38.72, 4.5, 0.85], [-8.62, 41.15, 4, 0.7],
  // France & Monaco
  [2.35, 48.86, 8, 1.0], [4.83, 45.76, 5, 0.85], [5.37, 43.30, 5, 0.85], [7.42, 43.73, 4.5, 0.95], [-0.58, 44.84, 3.8, 0.7], [1.44, 43.60, 4, 0.75],
  // Italy
  [9.19, 45.46, 7.5, 1.0], [10.48, 45.45, 4.5, 0.85], [12.32, 45.44, 5, 0.88], [11.34, 44.49, 4.5, 0.8], [12.50, 41.90, 6.5, 0.95], [14.27, 40.85, 5.8, 0.9], [7.69, 45.07, 4.5, 0.82],
  // UK & Ireland
  [-0.12, 51.51, 8.5, 1.0], [-1.90, 52.49, 5.5, 0.88], [-2.24, 53.48, 5.5, 0.88], [-3.19, 55.95, 4, 0.75], [-6.26, 53.35, 4.5, 0.8],
  // Benelux & Germany & Switzerland
  [4.35, 50.85, 6.5, 0.95], [5.56, 50.98, 4.5, 0.82], [4.90, 52.37, 7, 1.0], [6.96, 50.94, 7, 0.95], [8.68, 50.11, 6, 0.9], [11.58, 48.14, 5.5, 0.88], [13.40, 52.52, 6.5, 0.92], [10.00, 53.55, 5, 0.85], [8.54, 47.37, 4.5, 0.85],
  // Scandinavia
  [12.57, 55.68, 5, 0.88], [14.15, 56.03, 3.8, 0.78], [11.97, 57.71, 4, 0.78], [18.07, 59.33, 5.5, 0.9], [10.75, 59.91, 4.5, 0.8], [24.94, 60.17, 4, 0.78],
  // Central/Eastern Europe
  [16.37, 48.21, 5, 0.86], [14.44, 50.08, 4.8, 0.85], [21.01, 52.23, 5.5, 0.86], [19.04, 47.50, 4.8, 0.82], [23.73, 37.98, 5, 0.82], [28.98, 41.01, 6.5, 0.94], [37.62, 55.76, 8, 0.95],
  // North Africa & Middle East
  [-7.59, 33.57, 4.5, 0.78], [3.06, 36.75, 4.5, 0.78], [10.18, 36.81, 4.2, 0.75], [31.24, 30.04, 7.5, 1.0], [32.6, 26.2, 3.5, 0.7], [46.68, 24.71, 5.5, 0.82], [55.27, 25.20, 6, 0.92], [35.2, 32.0, 5, 0.82],
  // Africa
  [3.38, 6.52, 5.5, 0.8], [28.05, -26.20, 6, 0.85], [18.42, -33.92, 4.5, 0.8], [36.82, -1.29, 4, 0.7],
  // Americas
  [-74.00, 40.71, 10, 1.0], [-87.63, 41.88, 7.5, 0.92], [-118.24, 34.05, 8.5, 0.98], [-80.19, 25.76, 6, 0.88], [-95.37, 29.76, 7, 0.9], [-122.42, 37.77, 6.5, 0.9], [-79.38, 43.65, 6.5, 0.9], [-99.13, 19.43, 8, 0.95],
  [-46.63, -23.55, 8.5, 0.98], [-43.17, -22.91, 6, 0.9], [-58.38, -34.60, 7.5, 0.94], [-70.67, -33.45, 7, 0.96], [-71.55, -33.05, 4, 0.8], [-77.04, -12.05, 5.5, 0.85], [-74.07, 4.71, 5.5, 0.82],
  // Asia & Oceania
  [72.88, 19.08, 8.5, 0.96], [77.21, 28.61, 9, 1.0], [88.36, 22.57, 7, 0.88], [100.50, 13.75, 6.5, 0.88], [103.82, 1.35, 6, 0.92], [114.17, 22.32, 8.5, 0.98], [121.47, 31.23, 9.5, 1.0], [116.41, 39.90, 9, 0.98], [126.98, 37.57, 7.5, 0.95], [139.69, 35.69, 9.5, 1.0], [135.50, 34.69, 6.5, 0.9],
  [151.21, -33.87, 5.5, 0.88], [144.96, -37.81, 5, 0.85], [115.86, -31.95, 4, 0.72],
];

// Deterministic PRNG for procedural grain/clouds/stars
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lonLatToCanvas(lon, lat, w, h) {
  const x = ((lon + 180) / 360) * w;
  const y = ((90 - lat) / 180) * h;
  return [x, y];
}

function latLonToVec3(lat, lon, r, target) {
  const latRad = THREE.MathUtils.degToRad(lat);
  const lonRad = THREE.MathUtils.degToRad(lon);
  target.set(
    r * Math.cos(latRad) * Math.cos(lonRad),
    r * Math.sin(latRad),
    -r * Math.cos(latRad) * Math.sin(lonRad)
  );
  return target;
}

function computeFocusQuat(lat, lon, outQuat) {
  // Slight visual vertical lift so pin sits nicely near center-upper of globe like mockup
  const latRad = THREE.MathUtils.degToRad(Math.max(-60, Math.min(68, lat * 0.86 - 3)));
  const lonRad = THREE.MathUtils.degToRad(lon);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -lonRad - Math.PI / 2);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), latRad);
  outQuat.multiplyQuaternions(qx, qy);
  return outQuat;
}

function buildEarthTexture(targetW = 2048) {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(42026);

  // 1. Deep sapphire ocean bathymetry gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, H);
  oceanGrad.addColorStop(0.0, '#0a1f44');
  oceanGrad.addColorStop(0.18, '#081d42');
  oceanGrad.addColorStop(0.45, '#0b2f63');
  oceanGrad.addColorStop(0.58, '#092857');
  oceanGrad.addColorStop(0.84, '#071b3d');
  oceanGrad.addColorStop(1.0, '#10254a');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle deep ocean current bands & sunlit scatter
  for (let i = 0; i < 65; i++) {
    const cx = rng() * W;
    const cy = rng() * H;
    const rx = 60 + rng() * 190;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(30,100,185,0.12)' : 'rgba(4,14,38,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
  }

  // Faint lat/lon graticule on ocean for subtle cartographic feel
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.055)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 75; lat += 15) {
    const [, y] = lonLatToCanvas(0, lat, W, H);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let lon = -150; lon <= 180; lon += 15) {
    const [x] = lonLatToCanvas(lon, 0, W, H);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Helper to trace all land polygons
  const tracePolys = () => {
    ctx.beginPath();
    for (const poly of LAND_POLYGONS) {
      poly.forEach(([lon, lat], idx) => {
        const [x, y] = lonLatToCanvas(lon, lat, W, H);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    }
  };

  // 2. Coastal shelf turquoise glow (layered soft strokes around landmasses)
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  tracePolys();
  ctx.strokeStyle = 'rgba(14, 116, 180, 0.34)';
  ctx.lineWidth = 22;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // 3. Base landmass clip & rich biome gradients
  ctx.save();
  tracePolys();
  ctx.clip();

  const landBase = ctx.createLinearGradient(0, 0, 0, H);
  landBase.addColorStop(0.0, '#364d5c'); // Arctic tundra
  landBase.addColorStop(0.18, '#28453a'); // Boreal green
  landBase.addColorStop(0.28, '#415c3e'); // Temperate Europe
  landBase.addColorStop(0.38, '#6e6a4a'); // Mediterranean olive/ochre
  landBase.addColorStop(0.46, '#947c5b'); // Sahara / Arabia
  landBase.addColorStop(0.55, '#2b4f34'); // Equatorial forest
  landBase.addColorStop(0.70, '#5a6342'); // Southern savanna
  landBase.addColorStop(0.84, '#3a4c3e'); // Southern temperate
  landBase.addColorStop(0.93, '#8da4be'); // Antarctica ice
  landBase.addColorStop(1.0, '#b5c8dc');
  ctx.fillStyle = landBase;
  ctx.fillRect(0, 0, W, H);

  // Regional biome patches (Sahara warmth, European emerald, Andes cool, Greenland ice)
  const biomes = [
    [12, 24, 240, 'rgba(182, 142, 92, 0.55)'],   // Sahara
    [45, 23, 140, 'rgba(176, 138, 90, 0.48)'],   // Arabia
    [-40, 74, 150, 'rgba(195, 218, 238, 0.65)'], // Greenland
    [10, 48, 120, 'rgba(66, 108, 62, 0.45)'],    // Central Europe lush
    [22, 62, 95, 'rgba(42, 78, 56, 0.42)'],      // Scandinavia
    [-60, -10, 170, 'rgba(30, 82, 46, 0.5)'],    // Amazon
    [132, -25, 130, 'rgba(168, 114, 72, 0.52)'], // Outback
    [-70, -34, 85, 'rgba(92, 110, 88, 0.35)'],   // Chile Andes
  ];
  for (const [lon, lat, rad, col] of biomes) {
    const [bx, by] = lonLatToCanvas(lon, lat, W, H);
    const g = ctx.createRadialGradient(bx, by, 8, bx, by, rad);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
  }

  // Subtle topographic relief texture speckles (gives organic satellite realism)
  for (let i = 0; i < 3600; i++) {
    const x = rng() * W;
    const y = rng() * H * 0.9;
    const r = 1.2 + rng() * 5.2;
    const dark = rng() > 0.48;
    ctx.fillStyle = dark ? 'rgba(8, 16, 26, 0.12)' : 'rgba(218, 204, 168, 0.08)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // 4. Crisp twilight coastal rim highlight
  ctx.save();
  ctx.lineJoin = 'round';
  tracePolys();
  ctx.strokeStyle = 'rgba(216, 206, 170, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // 5. Golden night city lights & subtle road network filaments
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Delicate amber connecting lines between nearby European clusters
  for (let i = 0; i < CITY_LIGHTS.length; i++) {
    const [lonA, latA] = CITY_LIGHTS[i];
    if (lonA < -12 || lonA > 32 || latA < 34 || latA > 62) continue;
    const [ax, ay] = lonLatToCanvas(lonA, latA, W, H);
    for (let j = i + 1; j < CITY_LIGHTS.length; j++) {
      const [lonB, latB] = CITY_LIGHTS[j];
      if (lonB < -12 || lonB > 32 || latB < 34 || latB > 62) continue;
      const d = Math.hypot(lonA - lonB, latA - latB);
      if (d > 1.5 && d < 9.5) {
        const [bx, by] = lonLatToCanvas(lonB, latB, W, H);
        ctx.strokeStyle = 'rgba(255, 210, 120, 0.12)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
  }
  for (const [lon, lat, radius, inten] of CITY_LIGHTS) {
    const [cx, cy] = lonLatToCanvas(lon, lat, W, H);
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, radius * 2.1);
    g.addColorStop(0, `rgba(255, 244, 196, ${0.85 * inten})`);
    g.addColorStop(0.35, `rgba(255, 196, 92, ${0.42 * inten})`);
    g.addColorStop(1, 'rgba(255, 150, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Scattered micro-lights around each metro
    const count = Math.round(6 + radius * 1.4);
    for (let k = 0; k < count; k++) {
      const ang = rng() * Math.PI * 2;
      const dist = rng() * radius * 1.8;
      ctx.fillStyle = rng() > 0.3 ? 'rgba(255, 232, 162, 0.65)' : 'rgba(255, 255, 230, 0.8)';
      ctx.fillRect(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 1.3, 1.3);
    }
  }
  ctx.restore();

  let uploadCanvas = canvas;
  if (targetW > 0 && targetW < W) {
    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = Math.round(targetW / 2);
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(canvas, 0, 0, out.width, out.height);
    uploadCanvas = out;
  }
  const tex = new THREE.CanvasTexture(uploadCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCloudsTexture() {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(91920);
  ctx.clearRect(0, 0, W, H);

  for (let i = 0; i < 110; i++) {
    const cx = rng() * W;
    const cy = 28 + rng() * (H - 56);
    const rx = 28 + rng() * 110;
    const ry = 10 + rng() * 34;
    const ang = (rng() - 0.5) * 0.45;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
    const a = 0.05 + rng() * 0.14;
    g.addColorStop(0, `rgba(220, 238, 255, ${a})`);
    g.addColorStop(0.55, `rgba(180, 214, 255, ${a * 0.45})`);
    g.addColorStop(1, 'rgba(180, 214, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildPinGroup(radius) {
  const pinGroup = new THREE.Group();
  const bodyGroup = new THREE.Group(); // animated for drop bounce

  // 1. Soft red contact glow on surface
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  const gg = gctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255, 80, 80, 0.85)');
  gg.addColorStop(0.35, 'rgba(239, 68, 68, 0.45)');
  gg.addColorStop(1, 'rgba(239, 68, 68, 0)');
  gctx.fillStyle = gg;
  gctx.fillRect(0, 0, 128, 128);
  const glowTex = new THREE.CanvasTexture(glowCanvas);
  glowTex.colorSpace = THREE.SRGBColorSpace;

  const baseGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.38),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  );
  baseGlow.position.z = 0.008;
  pinGroup.add(baseGlow);

  // 2. Pulsing concentric radar rings on tangent plane (XY plane, normal = +Z)
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const ringGeo = new THREE.RingGeometry(0.085, 0.103, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xfca5a5 : 0xef4444,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.z = 0.012 + i * 0.001;
    ring.userData.phase = i / 3;
    pinGroup.add(ring);
    rings.push(ring);
  }

  // 3. 3D Pin Anchor Drop (oriented along +Z = outward surface normal!)
  const collarMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.55,
  });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 12, 24), collarMat);
  collar.position.z = 0.012;
  bodyGroup.add(collar);

  // Pin teardrop profile via LatheGeometry (Y axis rotated to +Z)
  const pts = [
    new THREE.Vector2(0.002, 0.0),
    new THREE.Vector2(0.022, 0.05),
    new THREE.Vector2(0.055, 0.115),
    new THREE.Vector2(0.072, 0.16),
    new THREE.Vector2(0.068, 0.198),
    new THREE.Vector2(0.044, 0.228),
    new THREE.Vector2(0.002, 0.24),
  ];
  const dropGeo = new THREE.LatheGeometry(pts, 28);
  dropGeo.rotateX(Math.PI / 2); // align pin tip at z=0, bulb up along +Z
  const redMat = new THREE.MeshPhysicalMaterial({
    color: 0xe11d2e,
    emissive: 0x5f0a12,
    emissiveIntensity: 0.45,
    roughness: 0.18,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });
  const drop = new THREE.Mesh(dropGeo, redMat);
  bodyGroup.add(drop);

  // White bezel rim ring around pin head facing outward
  const innerWhite = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.038, 0.132, 24),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1, emissive: 0x334155, emissiveIntensity: 0.2 })
  );
  innerWhite.position.set(0, 0, 0.168);
  bodyGroup.add(innerWhite);

  const innerDot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.019, 0.019, 0.138, 20),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.25, metalness: 0.15, emissive: 0x7f1d1d, emissiveIntensity: 0.35 })
  );
  innerDot.position.set(0, 0, 0.168);
  bodyGroup.add(innerDot);

  // Scale proportional to globe radius (boosted slightly so the pin stands out clearly)
  pinGroup.scale.setScalar((radius / 1.55) * 1.24);
  pinGroup.add(bodyGroup);
  return { pinGroup, bodyGroup, rings, glowTex };
}

function buildFlightArcs(radius, ids) {
  const group = new THREE.Group();
  const ordered = ids.filter((id) => TRACK_GEO[id]);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const mid = new THREE.Vector3();

  for (let i = 0; i < ordered.length - 1; i++) {
    const g1 = TRACK_GEO[ordered[i]];
    const g2 = TRACK_GEO[ordered[i + 1]];
    latLonToVec3(g1.lat, g1.lon, radius, a);
    latLonToVec3(g2.lat, g2.lon, radius, b);
    const dist = a.distanceTo(b);
    const elev = radius + Math.min(0.45, dist * 0.26);
    mid.copy(a).add(b).normalize().multiplyScalar(elev);
    const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid.clone(), b.clone());
    const pts = curve.getPoints(36);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineDashedMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.32,
      dashSize: 0.045,
      gapSize: 0.035,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    group.add(line);
  }
  return group;
}

class StoryGlobeController {
  constructor(container) {
    this.container = container;
    this.disposed = false;
    this.rafId = 0;
    this.timeoutId = 0;
    this.lastTime = 0;
    this.elapsed = 0;
    this.activeTrackId = null;

    // Interaction state
    this.dragging = false;
    this.lastPointerX = 0;
    this.lastPointerY = 0;
    this.velYaw = 0;
    this.velPitch = 0;
    this.lastInteractAt = 0;
    this.isTransitioning = false;
    this.targetQuat = new THREE.Quaternion();
    this.pinDropT = 1; // 0 -> 1 drop animation
    this.hasPin = false;

    // Reusable math helpers (zero GC in loop)
    this._qYaw = new THREE.Quaternion();
    this._qPitch = new THREE.Quaternion();
    this._axisY = new THREE.Vector3(0, 1, 0);
    this._axisX = new THREE.Vector3(1, 0, 0);
    this._axisZ = new THREE.Vector3(0, 0, 1);
    this._pinPos = new THREE.Vector3();
    this._pinNormal = new THREE.Vector3();
    this._pinQuat = new THREE.Quaternion();
    this._camDir = new THREE.Vector3();

    this.initScene();
  }

  initScene() {
    const isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) || '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();
    this.isSoftwareGl = isSoftwareGl;
    const qp = window.__APEX_QUALITY__?.getProfile?.() || {
      tier: isSoftwareGl ? 'low' : 'high',
      antialias: !isSoftwareGl,
      globeTexWidth: isSoftwareGl ? 1024 : 2048,
      globeClouds: !isSoftwareGl,
      globeStars: isSoftwareGl ? 420 : 1100,
      globeSegsW: isSoftwareGl ? 36 : 64,
      globeSegsH: isSoftwareGl ? 24 : 48,
      globeDpr: isSoftwareGl ? 1 : 2,
    };
    this._qProfile = qp;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    this.camera.position.set(0, 0, 4.95);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl && Boolean(qp.antialias),
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, qp.globeDpr || 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);

    this.canvas = this.renderer.domElement;
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.touchAction = 'none';
    this.canvas.style.cursor = 'grab';
    this.container.appendChild(this.canvas);

    // Projected floating 📍 indicator synced to the active track pin
    this._pinLabelVec = new THREE.Vector3();
    this._pinWorldNorm = new THREE.Vector3();
    this._camDir = new THREE.Vector3();
    this.pinBadge = document.createElement('div');
    this.pinBadge.setAttribute('aria-hidden', 'true');
    this.pinBadge.style.cssText = 'position:absolute;left:0;top:0;z-index:3;pointer-events:none;transform:translate(-50%,-100%);display:none;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;background:rgba(10,16,30,0.88);border:1.5px solid rgba(248,113,113,0.82);box-shadow:0 6px 18px rgba(0,0,0,0.58),0 0 14px rgba(239,68,68,0.4);color:#fef2f2;font:700 11px/1.1 "Plus Jakarta Sans",sans-serif;white-space:nowrap;letter-spacing:0.02em;backdrop-filter:blur(6px);';
    this.container.appendChild(this.pinBadge);

    // WebGL context loss guard
    this._onContextLost = (e) => {
      e.preventDefault();
      this.stopLoop();
    };
    this._onContextRestored = () => {
      if (!this.disposed) this.startLoop();
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored);

    // Lighting rig (warm-white sun key, cool sky fill, blue atmospheric rim)
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x0b1630, 0.95);
    this.scene.add(hemi);

    const sunKey = new THREE.DirectionalLight(0xfff4df, 1.55);
    sunKey.position.set(-4.5, 2.8, 5.5);
    this.scene.add(sunKey);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(5.0, -1.5, -3.5);
    this.scene.add(rimLight);

    // Starfield (multi-size twinkling stars behind globe)
    this.starGroup = new THREE.Group();
    const starCount = qp.globeStars || 1100;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const rng = mulberry32(202612);
    for (let i = 0; i < starCount; i++) {
      const r = 16 + rng() * 24;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPositions[i * 3 + 2] = -Math.abs(r * Math.cos(phi)) - 2.0;

      const tint = rng();
      if (tint > 0.78) {
        starColors[i * 3] = 0.65; starColors[i * 3 + 1] = 0.85; starColors[i * 3 + 2] = 1.0;
      } else if (tint < 0.14) {
        starColors[i * 3] = 1.0; starColors[i * 3 + 1] = 0.92; starColors[i * 3 + 2] = 0.76;
      } else {
        starColors[i * 3] = 0.94; starColors[i * 3 + 1] = 0.96; starColors[i * 3 + 2] = 1.0;
      }
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.095,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.starGroup.add(this.stars);
    this.scene.add(this.starGroup);

    // Globe container offset slightly left-center so it balances the right event card
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    this.globeRadius = 1.56;
    this.globeGroup = new THREE.Group();
    this.stageGroup.add(this.globeGroup);

    // 1. Earth sphere
    this.earthTex = buildEarthTexture(qp.globeTexWidth || 2048);
    this.earthTex.anisotropy = qp.tier === 'low' ? 1 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy?.() || 1);
    const earthGeo = new THREE.SphereGeometry(this.globeRadius, qp.globeSegsW || 64, qp.globeSegsH || 48);
    const earthMat = new THREE.MeshStandardMaterial({
      map: this.earthTex,
      roughness: 0.76,
      metalness: 0.08,
      emissive: new THREE.Color(0x0b1a36),
      emissiveMap: this.earthTex,
      emissiveIntensity: 0.42,
    });
    this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.globeGroup.add(this.earthMesh);

    // 2. Subtle translucent drifting clouds layer
    this.cloudTex = buildCloudsTexture();
    const cloudGeo = new THREE.SphereGeometry(this.globeRadius * 1.012, 48, 36);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: this.cloudTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.cloudMesh.visible = Boolean(qp.globeClouds);
    this.globeGroup.add(this.cloudMesh);

    // 3. Inner Fresnel atmospheric blue rim on the planet surface
    const innerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float rim = 1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewPos)));
          float glow = pow(rim, 3.2) * 0.92;
          gl_FragColor = vec4(uColor, glow);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.innerAtmo = new THREE.Mesh(new THREE.SphereGeometry(this.globeRadius * 1.018, 48, 36), innerAtmoMat);
    this.globeGroup.add(this.innerAtmo);

    // 4. Outer atmospheric glow halo (BackSide Fresnel scattering)
    const outerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x3b82f6) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float rim = max(0.0, dot(normalize(-vNormal), normalize(vViewPos)));
          float intensity = pow(max(0.0, 0.72 - rim), 3.4) * 1.45;
          gl_FragColor = vec4(mix(vec3(0.18, 0.45, 1.0), uColor, rim), clamp(intensity, 0.0, 0.95));
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.outerAtmo = new THREE.Mesh(new THREE.SphereGeometry(this.globeRadius * 1.19, 48, 36), outerAtmoMat);
    this.stageGroup.add(this.outerAtmo);

    // 5. Delicate orbital flight arcs connecting racing locations
    this.flightArcs = buildFlightArcs(this.globeRadius * 1.006, [
      'lampa_kc2', 'lampa', 'lonato', 'kristianstad', 'adria', 'genk', 'valencia', 'monza', 'sarno', 'monaco', 'zuera', 'km42', 'silverstone', 'spa',
    ]);
    this.globeGroup.add(this.flightArcs);

    // 6. Small subtle cyan beacon dots on all other circuit coordinates
    this.dotGeo = new THREE.SphereGeometry(0.022, 12, 10);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75 });
    const dotPos = new THREE.Vector3();
    for (const [id, geo] of Object.entries(TRACK_GEO)) {
      const m = new THREE.Mesh(this.dotGeo, this.dotMat);
      latLonToVec3(geo.lat, geo.lon, this.globeRadius * 1.007, dotPos);
      m.position.copy(dotPos);
      m.userData.trackId = id;
      this.globeGroup.add(m);
    }

    // 7. Hero composite 3D red location pin + pulsing radar rings
    const pinParts = buildPinGroup(this.globeRadius);
    this.pinGroup = pinParts.pinGroup;
    this.pinBody = pinParts.bodyGroup;
    this.pinRings = pinParts.rings;
    this.pinGlowTex = pinParts.glowTex;
    this.pinGroup.visible = false;
    this.globeGroup.add(this.pinGroup);

    // Initial Europe framing
    computeFocusQuat(42, 4, this.globeGroup.quaternion);
    this.targetQuat.copy(this.globeGroup.quaternion);

    // Layout offset based on viewport aspect
    this.updateLayout();

    // Pointer drag controls (touch & mouse)
    this._onPointerDown = (e) => {
      this.dragging = true;
      this.isTransitioning = false;
      this.lastInteractAt = performance.now();
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.velYaw = 0;
      this.velPitch = 0;
      this.canvas.style.cursor = 'grabbing';
      try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    };
    this._onPointerMove = (e) => {
      if (!this.dragging) return;
      const rawDx = e.clientX - this.lastPointerX;
      const rawDy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.lastInteractAt = performance.now();

      const isRotated = Boolean(this.container?.closest?.('.landscape-forced'));
      const dx = isRotated ? rawDy : rawDx;
      const dy = isRotated ? -rawDx : rawDy;

      const sens = 0.0056;
      this.velYaw = dx * sens;
      this.velPitch = dy * sens;
      this._qYaw.setFromAxisAngle(this._axisY, this.velYaw);
      this._qPitch.setFromAxisAngle(this._axisX, this.velPitch);
      this.globeGroup.quaternion.premultiply(this._qYaw).premultiply(this._qPitch);
    };
    this._onPointerUp = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      this.lastInteractAt = performance.now();
      this.canvas.style.cursor = 'grab';
      try { this.canvas.releasePointerCapture(e.pointerId); } catch {}
    };

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);

    this._onResize = () => this.updateLayout();
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined' && this.container) {
      this._ro = new ResizeObserver(() => this.updateLayout());
      this._ro.observe(this.container);
    }
    this._onQualityChange = (ev) => {
      if (this.disposed || !this.renderer) return;
      const next = ev?.detail?.profile;
      if (!next) return;
      this._qProfile = next;
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, next.globeDpr || 1.5));
      if (this.cloudMesh) this.cloudMesh.visible = Boolean(next.globeClouds);
      this.updateLayout();
    };
    window.addEventListener('apex:quality-changed', this._onQualityChange);
    this._onBlur = () => {
      this.dragging = false;
      if (this.canvas) this.canvas.style.cursor = 'grab';
    };
    window.addEventListener('blur', this._onBlur);

    this._onVisChange = () => {
      if (document.hidden) this.stopLoop();
      else if (!this.disposed) this.startLoop();
    };
    document.addEventListener('visibilitychange', this._onVisChange);

    this.startLoop();
  }

  updateLayout() {
    if (this.disposed || !this.container) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);

    const aspect = width / height;
    const isLandscape = width >= 540 && aspect >= 1.12;
    const isCompactH = height <= 470;
    const isMedH = height <= 640;
    // Shift globe cleanly left into the enlarged open stage beside the slimmer Event Details card
    const cardWidthEst = isCompactH ? 196 : isMedH ? 216 : Math.min(248, Math.max(210, width * 0.195));
    const cardOffsetFrac = isLandscape ? Math.min(0.18, Math.max(0.08, (cardWidthEst * 0.46) / width)) : 0;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const camZ = isLandscape ? (isCompactH ? 4.85 : 4.65) : 5.15;
    this.camera.position.z = camZ;
    const visibleH = 2 * Math.tan(fovRad / 2) * camZ;
    const visibleW = visibleH * aspect;
    this.stageGroup.position.x = isLandscape ? -visibleW * cardOffsetFrac : 0;
    this.stageGroup.position.y = isLandscape ? (isCompactH ? 0.04 : 0.05) : 0.08;
    // Enlarge Earth cleanly now that header, event card, and bottom strip cards are smaller
    const targetSpanFrac = isCompactH ? 0.64 : isMedH ? 0.68 : 0.72;
    const byHeight = (visibleH * targetSpanFrac) / (this.globeRadius * 2.22);
    const byWidth = (visibleW * (isLandscape ? 0.62 : 0.86)) / (this.globeRadius * 2.22);
    const fitScale = Math.max(0.54, Math.min(1.24, Math.min(byHeight, byWidth)));
    this.stageGroup.scale.setScalar(fitScale);
  }

  focusTrack(trackId, immediate = false) {
    const geo = TRACK_GEO[trackId] || TRACK_GEO.lampa_kc2;
    if (!geo || this.disposed) return;

    const changed = this.activeTrackId !== trackId;
    this.activeTrackId = trackId;
    this.lastInteractAt = performance.now();

    // Position pin at real lat/lon on sphere surface, normal facing outward (+Z local of pinGroup)
    latLonToVec3(geo.lat, geo.lon, this.globeRadius * 1.003, this._pinPos);
    this._pinNormal.copy(this._pinPos).normalize();
    this.pinGroup.position.copy(this._pinPos);
    this._pinQuat.setFromUnitVectors(this._axisZ, this._pinNormal);
    this.pinGroup.quaternion.copy(this._pinQuat);
    this.pinGroup.visible = true;
    this.hasPin = true;
    if (this.pinBadge) {
      this.pinBadge.innerHTML = `<span style="font-size:13px;line-height:1">📍</span><span>${geo.city} · ${geo.country}</span>`;
    }

    // Trigger drop bounce when changing track
    if (changed || immediate) {
      this.pinDropT = immediate ? 1 : 0;
    }

    // Target quaternion faces selected country toward camera
    computeFocusQuat(geo.lat, geo.lon, this.targetQuat);
    this.velYaw = 0;
    this.velPitch = 0;
    if (immediate) {
      this.globeGroup.quaternion.copy(this.targetQuat);
      this.isTransitioning = false;
    } else {
      this.isTransitioning = true;
    }
  }

  startLoop() {
    if (this.rafId || this.timeoutId || this.disposed) return;
    this.lastTime = performance.now();
    const tick = (now) => {
      this.rafId = 0;
      if (this.disposed) return;
      const rawDt = (now - (this.lastTime || now)) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.elapsed += dt;

      // Cloud drift
      this.cloudMesh.rotation.y += dt * 0.012;
      // Subtle starfield drift
      this.stars.rotation.y += dt * 0.0035;

      // Globe rotation: transition to selected track -> inertia -> gentle idle spin
      if (this.isTransitioning && !this.dragging) {
        const k = 1 - Math.exp(-3.6 * dt);
        this.globeGroup.quaternion.slerp(this.targetQuat, k);
        const angleLeft = this.globeGroup.quaternion.angleTo(this.targetQuat);
        if (angleLeft < 0.004) {
          this.globeGroup.quaternion.copy(this.targetQuat);
          this.isTransitioning = false;
        }
      } else if (!this.dragging) {
        // Apply drag inertia
        if (Math.abs(this.velYaw) > 0.0001 || Math.abs(this.velPitch) > 0.0001) {
          this._qYaw.setFromAxisAngle(this._axisY, this.velYaw);
          this._qPitch.setFromAxisAngle(this._axisX, this.velPitch);
          this.globeGroup.quaternion.premultiply(this._qYaw).premultiply(this._qPitch);
          const damp = Math.exp(-5.0 * dt);
          this.velYaw *= damp;
          this.velPitch *= damp;
        } else if (performance.now() - this.lastInteractAt > 4200) {
          // Very slow idle spin only when nobody touches it
          this._qYaw.setFromAxisAngle(this._axisY, dt * 0.048);
          this.globeGroup.quaternion.premultiply(this._qYaw);
        }
      }

      // Pin drop bounce animation + pulsing concentric radar rings
      if (this.hasPin) {
        if (this.pinDropT < 1) {
          this.pinDropT = Math.min(1, this.pinDropT + dt * 2.1);
          // Ease out bounce along +Z normal
          const t = this.pinDropT;
          let dropOffset = 0;
          if (t < 0.62) {
            const p = t / 0.62;
            dropOffset = (1 - p * p) * 0.42;
          } else {
            const p = (t - 0.62) / 0.38;
            dropOffset = Math.sin(p * Math.PI) * 0.07 * (1 - p * 0.45);
          }
          this.pinBody.position.z = dropOffset;
          const sc = 0.72 + Math.min(1, t * 1.4) * 0.28;
          this.pinBody.scale.setScalar(sc);
        } else {
          // Gentle alive bob
          this.pinBody.position.z = Math.sin(this.elapsed * 3.0) * 0.012;
          this.pinBody.scale.setScalar(1);
        }

        // Expanding radar ripples
        for (let i = 0; i < this.pinRings.length; i++) {
          const ring = this.pinRings[i];
          const phase = (this.elapsed * 0.62 + ring.userData.phase) % 1;
          const s = 0.55 + phase * 3.4;
          ring.scale.setScalar(s);
          ring.material.opacity = (1 - phase) * (1 - phase) * 0.92;
        }
      }

      this.renderer.render(this.scene, this.camera);

      // Update projected floating 📍 badge over the 3D pin head when facing camera
      if (this.hasPin && this.pinBadge && this.canvas) {
        this.globeGroup.updateMatrixWorld();
        this._pinLabelVec.set(0, 0, 0.34);
        this.pinBody.localToWorld(this._pinLabelVec);
        this._pinWorldNorm.copy(this._pinLabelVec).sub(this.stageGroup.position).normalize();
        this._camDir.copy(this.camera.position).sub(this._pinLabelVec).normalize();
        const facing = this._pinWorldNorm.dot(this._camDir);
        if (facing > 0.12) {
          this._pinLabelVec.project(this.camera);
          const w = this.canvas.clientWidth || window.innerWidth;
          const h = this.canvas.clientHeight || window.innerHeight;
          const sx = (this._pinLabelVec.x * 0.5 + 0.5) * w;
          const sy = (-this._pinLabelVec.y * 0.5 + 0.5) * h;
          this.pinBadge.style.display = 'inline-flex';
          this.pinBadge.style.left = `${sx.toFixed(1)}px`;
          this.pinBadge.style.top = `${(sy - 8).toFixed(1)}px`;
          this.pinBadge.style.opacity = `${Math.min(1, (facing - 0.12) * 3.5).toFixed(2)}`;
        } else {
          this.pinBadge.style.display = 'none';
        }
      }

      if (this.isSoftwareGl) {
        this.timeoutId = window.setTimeout(() => {
          this.timeoutId = 0;
          this.rafId = requestAnimationFrame(tick);
        }, 75);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = 0;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    this.canvas?.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas?.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas?.removeEventListener('webglcontextrestored', this._onContextRestored);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('blur', this._onBlur);
    if (this._onQualityChange) window.removeEventListener('apex:quality-changed', this._onQualityChange);
    document.removeEventListener('visibilitychange', this._onVisChange);
    try { this._ro?.disconnect(); } catch {}
    this._ro = null;

    this.scene?.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          if (m.emissiveMap) m.emissiveMap.dispose();
          m.dispose();
        });
      }
    });
    this.earthTex?.dispose();
    this.cloudTex?.dispose();
    this.pinGlowTex?.dispose();
    this.renderer?.dispose();
    if (this.pinBadge?.parentNode) this.pinBadge.parentNode.removeChild(this.pinBadge);
    if (this.canvas?.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
}

function getTrackGeo(id) {
  return TRACK_GEO[id] || { lat: 39.4859, lon: -0.6290, city: 'Europa', country: 'FIA', flagCode: '' };
}

function renderFlagSvg(code, label = '', w = 20, h = 14) {
  const c = String(code || '').toLowerCase();
  const s = `width="${w}" height="${h}" viewBox="0 0 24 16" style="border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,0.28);flex-shrink:0;display:block" aria-label="${label}"`;
  if (c === 'es') return `<svg ${s}><rect width="24" height="16" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/></svg>`;
  if (c === 'it') return `<svg ${s}><rect width="8" height="16" fill="#009246"/><rect x="8" width="8" height="16" fill="#ffffff"/><rect x="16" width="8" height="16" fill="#ce2b37"/></svg>`;
  if (c === 'se') return `<svg ${s}><rect width="24" height="16" fill="#006aa7"/><rect x="7" width="3.5" height="16" fill="#fecc00"/><rect y="6.25" width="24" height="3.5" fill="#fecc00"/></svg>`;
  if (c === 'be') return `<svg ${s}><rect width="8" height="16" fill="#111827"/><rect x="8" width="8" height="16" fill="#fae042"/><rect x="16" width="8" height="16" fill="#ed2939"/></svg>`;
  if (c === 'mc') return `<svg ${s}><rect width="24" height="8" fill="#ce1126"/><rect y="8" width="24" height="8" fill="#ffffff"/></svg>`;
  if (c === 'gb') return `<svg ${s}><rect width="24" height="16" fill="#012169"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#fff" stroke-width="3"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#c8102e" stroke-width="1.4"/><path d="M12,0 V16 M0,8 H24" stroke="#fff" stroke-width="5"/><path d="M12,0 V16 M0,8 H24" stroke="#c8102e" stroke-width="2.6"/></svg>`;
  if (c === 'cl') return `<svg ${s}><rect width="24" height="8" fill="#ffffff"/><rect y="8" width="24" height="8" fill="#d52b1e"/><rect width="9" height="8" fill="#0039a6"/><polygon points="4.5,1.6 5.2,3.7 7.4,3.7 5.6,5 6.3,7 4.5,5.8 2.7,7 3.4,5 1.6,3.7 3.8,3.7" fill="#fff"/></svg>`;
  return `<svg ${s}><rect width="24" height="16" fill="#1e293b"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#94a3b8" stroke-width="2"/></svg>`;
}

window.__APEX_STORY_GLOBE__ = {
  TRACK_GEO,
  getTrackGeo,
  renderFlagSvg,
  mount(container, initialTrackId) {
    if (!container) return null;
    try {
      const ctrl = new StoryGlobeController(container);
      if (initialTrackId) ctrl.focusTrack(initialTrackId, true);
      return ctrl;
    } catch (err) {
      console.warn('Story globe WebGL unavailable:', err?.message || err);
      return null;
    }
  },
};
