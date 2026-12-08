import { PROVINCES, ProvinceId } from '../data/ttaData';

/**
 * Calibrated geographic anchor pairs mapping schematic SVG coordinates (x, y)
 * in the 800x540 Strait+TTA frame to real WGS84 [lat, lng] coordinates.
 */
interface GeoAnchor {
  x: number;
  y: number;
  lat: number;
  lng: number;
}

const GEO_ANCHORS: GeoAnchor[] = [
  { x: 224, y: 146, lat: 35.776, lng: -5.804 }, // Tanger Centre & Port
  { x: 174, y: 214, lat: 35.465, lng: -6.035 }, // Assilah
  { x: 302, y: 118, lat: 35.885, lng: -5.504 }, // Tanger Med / Ksar Sghir
  { x: 324, y: 152, lat: 35.676, lng: -5.524 }, // Anjra
  { x: 382, y: 132, lat: 35.849, lng: -5.354 }, // Fnideq
  { x: 392, y: 162, lat: 35.686, lng: -5.325 }, // M'diq
  { x: 358, y: 206, lat: 35.578, lng: -5.368 }, // Tétouan
  { x: 422, y: 248, lat: 35.448, lng: -5.088 }, // Oued Laou
  { x: 168, y: 278, lat: 35.193, lng: -6.156 }, // Larache
  { x: 224, y: 342, lat: 35.002, lng: -5.904 }, // Ksar El Kebir
  { x: 388, y: 306, lat: 35.169, lng: -5.264 }, // Chefchaouen
  { x: 454, y: 326, lat: 35.008, lng: -4.938 }, // Bab Berred
  { x: 282, y: 426, lat: 34.797, lng: -5.582 }, // Ouezzane
  { x: 544, y: 344, lat: 34.938, lng: -4.316 }, // Targuist
  { x: 598, y: 288, lat: 35.247, lng: -3.932 }, // Al Hoceïma
];

function baseAffineLatLng(x: number, y: number): [number, number] {
  const lat = 36.28 - y * 0.00348;
  const lng = -6.92 + x * 0.00498;
  return [lat, lng];
}

const ANCHOR_RESIDUALS = GEO_ANCHORS.map((a) => {
  const [bLat, bLng] = baseAffineLatLng(a.x, a.y);
  return {
    x: a.x,
    y: a.y,
    dLat: a.lat - bLat,
    dLng: a.lng - bLng,
  };
});

/**
 * Smooth IDW-corrected projection from SVG (x, y) -> real WGS84 [lat, lng].
 * Preserves local neighborhood topology while pinning cities & coastlines to real GPS locations.
 */
export function svgToLatLng(x: number, y: number): [number, number] {
  const [baseLat, baseLng] = baseAffineLatLng(x, y);
  let wSum = 0;
  let dLatSum = 0;
  let dLngSum = 0;

  for (const r of ANCHOR_RESIDUALS) {
    const dx = x - r.x;
    const dy = y - r.y;
    const dist2 = dx * dx + dy * dy;
    if (dist2 < 0.01) {
      return [baseLat + r.dLat, baseLng + r.dLng];
    }
    const w = 1 / (dist2 + 1200);
    wSum += w;
    dLatSum += w * r.dLat;
    dLngSum += w * r.dLng;
  }

  return [
    Number((baseLat + dLatSum / wSum).toFixed(5)),
    Number((baseLng + dLngSum / wSum).toFixed(5)),
  ];
}

/**
 * Projects a local 320x210 Overture parcel-view coordinate around a commune's real geo center.
 */
export function parcelCoordToLatLng(
  px: number,
  py: number,
  communeSvgX: number,
  communeSvgY: number
): [number, number] {
  const [cLat, cLng] = svgToLatLng(communeSvgX, communeSvgY);
  const lat = cLat - ((py - 105) / 210) * 0.012;
  const lng = cLng + ((px - 160) / 320) * 0.022;
  return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
}

export function parseSvgPolygonToLatLngs(pathStr: string): [number, number][] {
  const matches = pathStr.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g);
  const pts: [number, number][] = [];
  for (const m of matches) {
    pts.push(svgToLatLng(Number(m[1]), Number(m[2])));
  }
  return pts;
}

export const PROVINCE_GEO_POLYGONS: Record<ProvinceId, [number, number][]> = PROVINCES.reduce(
  (acc, prov) => {
    acc[prov.id] = parseSvgPolygonToLatLngs(prov.path);
    return acc;
  },
  {} as Record<ProvinceId, [number, number][]>
);

export const PROVINCE_GEO_BOUNDS: Record<ProvinceId, [[number, number], [number, number]]> =
  PROVINCES.reduce(
    (acc, prov) => {
      const poly = PROVINCE_GEO_POLYGONS[prov.id];
      const lats = poly.map((p) => p[0]);
      const lngs = poly.map((p) => p[1]);
      acc[prov.id] = [
        [Math.min(...lats), Math.min(...lngs)],
        [Math.max(...lats), Math.max(...lngs)],
      ];
      return acc;
    },
    {} as Record<ProvinceId, [[number, number], [number, number]]>
  );

export const REGION_GEO_BOUNDS: [[number, number], [number, number]] = [
  [34.56, -6.36],
  [35.98, -3.74],
];
