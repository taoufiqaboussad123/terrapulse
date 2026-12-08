import { PROVINCES, ProvinceId } from './ttaData';

export interface PopulationNucleus {
  id: string;
  name: string;
  setting: 'Urbain dense' | 'Périurbain' | 'Bourg rural' | 'Douars dispersés';
  x: number;
  y: number;
  spread: number;
  peakHabPerHa: number; // hab / hectare (100 m x 100 m pixel)
  beyond30MinPct: number;
}

export interface Population100mCell {
  id: string;
  x: number;
  y: number;
  size: number;
  habPerHa: number;
  intensity: number; // 0..1
  nearestNucleus: string;
}

export interface ProvinceZoomDetail {
  provinceId: ProvinceId;
  viewBox: [number, number, number, number]; // [x, y, width, height] aligned to 670/500 aspect
  cells100m: Population100mCell[];
  nuclei: PopulationNucleus[];
  maxHabPerHa: number;
  medianHabPerHa: number;
  cellCount100m: number;
}

const TARGET_ASPECT = 670 / 500; // 1.34 matches main SVG container ratio

const PROVINCE_NUCLEI: Record<ProvinceId, PopulationNucleus[]> = {
  'tanger-assilah': [
    { id: 'n-ta-1', name: 'Médina, Marshan & Port', setting: 'Urbain dense', x: 224, y: 144, spread: 14, peakHabPerHa: 192, beyond30MinPct: 1.5 },
    { id: 'n-ta-2', name: 'Beni Makada & Souani', setting: 'Urbain dense', x: 238, y: 162, spread: 15, peakHabPerHa: 218, beyond30MinPct: 2.8 },
    { id: 'n-ta-3', name: 'Gzenaya, Boukhalef & TFZ', setting: 'Périurbain', x: 202, y: 168, spread: 14, peakHabPerHa: 146, beyond30MinPct: 7.4 },
    { id: 'n-ta-4', name: 'Aïn Dalia & Chrafate', setting: 'Périurbain', x: 214, y: 192, spread: 13, peakHabPerHa: 64, beyond30MinPct: 14.2 },
    { id: 'n-ta-5', name: 'Assilah & littoral Sud', setting: 'Urbain dense', x: 184, y: 204, spread: 11, peakHabPerHa: 94, beyond30MinPct: 6.1 },
    { id: 'n-ta-6', name: 'Dar Chaoui & Had Gharbia', setting: 'Douars dispersés', x: 248, y: 198, spread: 15, peakHabPerHa: 24, beyond30MinPct: 22.0 },
  ],
  'fahs-anjra': [
    { id: 'n-fa-1', name: 'Ksar Sghir & Tanger Med', setting: 'Périurbain', x: 306, y: 122, spread: 12, peakHabPerHa: 58, beyond30MinPct: 14.5 },
    { id: 'n-fa-2', name: 'Melloussa & TAC', setting: 'Périurbain', x: 292, y: 158, spread: 12, peakHabPerHa: 48, beyond30MinPct: 19.8 },
    { id: 'n-fa-3', name: 'Anjra (chef-lieu)', setting: 'Bourg rural', x: 324, y: 152, spread: 11, peakHabPerHa: 42, beyond30MinPct: 26.4 },
    { id: 'n-fa-4', name: 'Jouamaa & Taghramt', setting: 'Douars dispersés', x: 338, y: 134, spread: 13, peakHabPerHa: 22, beyond30MinPct: 38.2 },
  ],
  'mdiq-fnideq': [
    { id: 'n-mf-1', name: 'Fnideq centre & versants', setting: 'Urbain dense', x: 382, y: 132, spread: 10, peakHabPerHa: 164, beyond30MinPct: 4.1 },
    { id: 'n-mf-2', name: "M'diq & corniche", setting: 'Urbain dense', x: 392, y: 162, spread: 10, peakHabPerHa: 148, beyond30MinPct: 3.6 },
    { id: 'n-mf-3', name: 'Cabo Negro & Restinga', setting: 'Périurbain', x: 394, y: 180, spread: 9, peakHabPerHa: 84, beyond30MinPct: 8.2 },
    { id: 'n-mf-4', name: 'Allyene & Belyounech', setting: 'Douars dispersés', x: 370, y: 146, spread: 10, peakHabPerHa: 26, beyond30MinPct: 19.5 },
  ],
  tetouan: [
    { id: 'n-tt-1', name: 'Tétouan Médina & Ensanche', setting: 'Urbain dense', x: 358, y: 206, spread: 15, peakHabPerHa: 198, beyond30MinPct: 3.4 },
    { id: 'n-tt-2', name: 'Martil & Tétouan Shore', setting: 'Urbain dense', x: 388, y: 212, spread: 14, peakHabPerHa: 146, beyond30MinPct: 5.8 },
    { id: 'n-tt-3', name: 'Dar Ben Karrich & Zinat', setting: 'Périurbain', x: 314, y: 224, spread: 14, peakHabPerHa: 48, beyond30MinPct: 18.4 },
    { id: 'n-tt-4', name: 'Oued Laou & Azla', setting: 'Bourg rural', x: 422, y: 248, spread: 12, peakHabPerHa: 64, beyond30MinPct: 24.6 },
    { id: 'n-tt-5', name: 'Bni Hassan & reliefs Sud', setting: 'Douars dispersés', x: 362, y: 258, spread: 18, peakHabPerHa: 21, beyond30MinPct: 39.0 },
  ],
  larache: [
    { id: 'n-lr-1', name: 'Larache Ville & port', setting: 'Urbain dense', x: 168, y: 278, spread: 14, peakHabPerHa: 156, beyond30MinPct: 5.2 },
    { id: 'n-lr-2', name: 'Ksar El Kebir', setting: 'Urbain dense', x: 224, y: 342, spread: 15, peakHabPerHa: 162, beyond30MinPct: 7.8 },
    { id: 'n-lr-3', name: 'Laouamra & plaine Loukkos', setting: 'Bourg rural', x: 196, y: 308, spread: 16, peakHabPerHa: 46, beyond30MinPct: 23.5 },
    { id: 'n-lr-4', name: 'Sahel & Khémis Sahel', setting: 'Bourg rural', x: 192, y: 252, spread: 14, peakHabPerHa: 34, beyond30MinPct: 27.4 },
    { id: 'n-lr-5', name: 'Tatoft & Bni Arouss', setting: 'Douars dispersés', x: 256, y: 276, spread: 18, peakHabPerHa: 19, beyond30MinPct: 44.2 },
  ],
  chefchaouen: [
    { id: 'n-ch-1', name: 'Chefchaouen Médina & Ras El Ma', setting: 'Urbain dense', x: 388, y: 306, spread: 13, peakHabPerHa: 98, beyond30MinPct: 12.4 },
    { id: 'n-ch-2', name: 'Bab Taza & Derdara', setting: 'Bourg rural', x: 396, y: 336, spread: 14, peakHabPerHa: 40, beyond30MinPct: 36.8 },
    { id: 'n-ch-3', name: 'Bab Berred & corridor N2', setting: 'Bourg rural', x: 452, y: 326, spread: 15, peakHabPerHa: 44, beyond30MinPct: 48.5 },
    { id: 'n-ch-4', name: 'El Jebha & côte Est', setting: 'Bourg rural', x: 484, y: 288, spread: 12, peakHabPerHa: 34, beyond30MinPct: 46.2 },
    { id: 'n-ch-5', name: 'Tanakoub & Bni Faghloum', setting: 'Douars dispersés', x: 330, y: 324, spread: 18, peakHabPerHa: 17, beyond30MinPct: 54.0 },
  ],
  ouezzane: [
    { id: 'n-oz-1', name: 'Ouezzane Ville', setting: 'Urbain dense', x: 282, y: 426, spread: 14, peakHabPerHa: 122, beyond30MinPct: 9.8 },
    { id: 'n-oz-2', name: 'Zoumi & reliefs Nord-Est', setting: 'Douars dispersés', x: 330, y: 388, spread: 16, peakHabPerHa: 32, beyond30MinPct: 46.5 },
    { id: 'n-oz-3', name: 'Mokrisset & piémont Est', setting: 'Douars dispersés', x: 334, y: 426, spread: 15, peakHabPerHa: 28, beyond30MinPct: 49.2 },
    { id: 'n-oz-4', name: 'Masmouda & Asjen', setting: 'Douars dispersés', x: 244, y: 428, spread: 16, peakHabPerHa: 24, beyond30MinPct: 37.8 },
  ],
  'al-hoceima': [
    { id: 'n-ah-1', name: 'Al Hoceïma & littoral', setting: 'Urbain dense', x: 598, y: 286, spread: 13, peakHabPerHa: 146, beyond30MinPct: 6.4 },
    { id: 'n-ah-2', name: 'Ajdir & Imzouren', setting: 'Urbain dense', x: 586, y: 304, spread: 14, peakHabPerHa: 118, beyond30MinPct: 11.2 },
    { id: 'n-ah-3', name: 'Bni Bouayach (Nekor)', setting: 'Périurbain', x: 604, y: 326, spread: 13, peakHabPerHa: 74, beyond30MinPct: 16.8 },
    { id: 'n-ah-4', name: 'Targuist & Haut-Rif', setting: 'Bourg rural', x: 544, y: 344, spread: 14, peakHabPerHa: 58, beyond30MinPct: 38.4 },
    { id: 'n-ah-5', name: 'Issaguen & Ketama', setting: 'Douars dispersés', x: 526, y: 368, spread: 14, peakHabPerHa: 26, beyond30MinPct: 56.2 },
  ],
};

function parsePolygonPoints(pathStr: string): [number, number][] {
  const matches = pathStr.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g);
  const pts: [number, number][] = [];
  for (const m of matches) {
    pts.push([Number(m[1]), Number(m[2])]);
  }
  return pts;
}

function isPointInPolygon(px: number, py: number, polygon: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function deterministicHash(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function buildProvinceZoomDetail(provinceId: ProvinceId, pathStr: string): ProvinceZoomDetail {
  const poly = parsePolygonPoints(pathStr);
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const rawW = maxX - minX;
  const rawH = maxY - minY;

  // Pad around province polygon while enforcing exact 670/500 SVG aspect ratio
  const padFactor = 1.36;
  let vw = rawW * padFactor;
  let vh = rawH * padFactor;
  if (vw / vh > TARGET_ASPECT) {
    vh = vw / TARGET_ASPECT;
  } else {
    vw = vh * TARGET_ASPECT;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const viewBox: [number, number, number, number] = [
    Math.round((cx - vw / 2) * 10) / 10,
    Math.round((cy - vh / 2) * 10) / 10,
    Math.round(vw * 10) / 10,
    Math.round(vh * 10) / 10,
  ];

  // Adaptive fine step so every province shows ~140-260 crisp 100 m micro-cells inside its boundary
  const areaApprox = rawW * rawH;
  const step = areaApprox < 8500 ? 3.2 : areaApprox < 18000 ? 4.4 : 5.4;
  const cellSize = step * 0.84;

  const nuclei = PROVINCE_NUCLEI[provinceId];
  const cells: Population100mCell[] = [];

  for (let gx = minX + step * 0.5; gx <= maxX - step * 0.5; gx += step) {
    for (let gy = minY + step * 0.5; gy <= maxY - step * 0.5; gy += step) {
      if (!isPointInPolygon(gx, gy, poly)) continue;

      let bestVal = 0.6;
      let nearestName = nuclei[0].name;
      let bestWeight = -1;

      for (const nuc of nuclei) {
        const dx = gx - nuc.x;
        const dy = gy - nuc.y;
        const d2 = dx * dx + dy * dy;
        const s2 = nuc.spread * nuc.spread;
        const contrib = nuc.peakHabPerHa * Math.exp(-d2 / (1.45 * s2));
        bestVal += contrib;
        if (contrib > bestWeight) {
          bestWeight = contrib;
          nearestName = nuc.name;
        }
      }

      // Subtle natural micro-variation across 100 m grid pixels
      const jitter = 0.82 + deterministicHash(gx, gy) * 0.36;
      const habPerHa = Math.max(1, Math.round(bestVal * jitter));
      const intensity = Math.min(1, Math.log10(habPerHa + 1) / Math.log10(230));

      cells.push({
        id: `${provinceId}-${gx.toFixed(1)}-${gy.toFixed(1)}`,
        x: Number((gx - cellSize / 2).toFixed(2)),
        y: Number((gy - cellSize / 2).toFixed(2)),
        size: Number(cellSize.toFixed(2)),
        habPerHa,
        intensity: Number(intensity.toFixed(3)),
        nearestNucleus: nearestName,
      });
    }
  }

  const sortedVals = [...cells].map((c) => c.habPerHa).sort((a, b) => a - b);
  const maxHabPerHa = sortedVals[sortedVals.length - 1] ?? 0;
  const medianHabPerHa = sortedVals[Math.floor(sortedVals.length / 2)] ?? 0;

  return {
    provinceId,
    viewBox,
    cells100m: cells,
    nuclei,
    maxHabPerHa,
    medianHabPerHa,
    cellCount100m: cells.length,
  };
}

export const PROVINCE_100M_POPULATION: Record<ProvinceId, ProvinceZoomDetail> = PROVINCES.reduce(
  (acc, prov) => {
    acc[prov.id] = buildProvinceZoomDetail(prov.id, prov.path);
    return acc;
  },
  {} as Record<ProvinceId, ProvinceZoomDetail>
);
