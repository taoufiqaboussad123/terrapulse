import { attachOverture, OvertureOptions } from './overtureLayer';
import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PROVINCES, ProvinceId } from '../data/ttaData';
import {
  PROVINCE_GEO_BOUNDS,
  PROVINCE_GEO_POLYGONS,
  REGION_GEO_BOUNDS,
  svgToLatLng,
} from '../utils/geoProjection';

export const territoryIds: Record<ProvinceId, string> = {
  'tanger-assilah': 'ma:01.511',
  'fahs-anjra': 'ma:01.227',
  'mdiq-fnideq': 'ma:01.573',
  tetouan: 'ma:01.571',
  larache: 'ma:01.331',
  ouezzane: 'ma:01.405',
  chefchaouen: 'ma:01.151',
  'al-hoceima': 'ma:01.051',
};

export type MapViewType = 'polygon' | 'real';
export type RealBasemapStyle = 'dark' | 'satellite' | 'terrain';

export interface RealMapProvinceStyle {
  fillColor: string;
  fillOpacity?: number;
  strokeColor?: string;
  weight?: number;
  label?: string;
}

export interface RealMapCell100m {
  id: string;
  x: number;
  y: number;
  size: number;
  fillColor: string;
  fillOpacity: number;
  tooltip?: string;
}

export interface RealMapCircle {
  id: string;
  x: number;
  y: number;
  radiusMeters: number;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  weight: number;
  dashArray?: string;
  tooltip?: string;
  label?: string;
  onClick?: () => void;
}

export interface RealMapLine {
  id: string;
  points: [number, number][]; // SVG coords
  latLngs?: [number, number][];
  color: string;
  weight: number;
  dashArray?: string;
  opacity?: number;
  midLabel?: string;
  tooltip?: string;
}

export interface RealMapPolygon {
  id: string;
  latLngs: [number, number][];
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  weight: number;
  label?: string;
  onClick?: () => void;
}

export interface RealMapMarker {
  id: string;
  latLng?: [number, number];
  x?: number;
  y?: number;
  color: string;
  strokeColor?: string;
  shape?: 'circle' | 'square' | 'diamond' | 'ring';
  radiusPx: number;
  isSelected?: boolean;
  opacity?: number;
  label?: string;
  showLabel?: boolean;
  badgeText?: string;
  tooltip?: string;
  onClick?: () => void;
}

export interface PopulationRasterOverlay {
  url: string;
  bounds: [[number, number], [number, number]];
}

const PROVINCE_BORDER = '#5EEAD4';
const COMMUNE_BORDER = '#C4B5FD';
type CommuneFeatures = GeoJSON.FeatureCollection<GeoJSON.Geometry, { beyond_pct?: number | null }>;

interface RealLeafletMapProps {
  overture?: OvertureOptions;
  populationRaster?: PopulationRasterOverlay;
  communeAccess?: CommuneFeatures;
  showCommuneBoundaries?: boolean;
  showCommuneAccessFill?: boolean;
  zoomedProvince: ProvinceId | null;
  onSelectProvince: (provId: ProvinceId) => void;
  basemapStyle: RealBasemapStyle;
  onChangeBasemapStyle: (style: RealBasemapStyle) => void;
  provinceStyles?: Partial<Record<ProvinceId, RealMapProvinceStyle>>;
  showProvinceLabels?: boolean;
  showBasemap?: boolean;
  cells100m?: RealMapCell100m[];
  circles?: RealMapCircle[];
  lines?: RealMapLine[];
  polygons?: RealMapPolygon[];
  markers?: RealMapMarker[];
  customBounds?: [[number, number], [number, number]] | null;
  heightClass?: string;
  ariaLabel?: string;
}

const BASEMAP_TILES: Record<
  RealBasemapStyle,
  {
    url: string;
    attribution: string;
    maxNativeZoom: number;
    labelOverlayUrl?: string;
    labelMaxNativeZoom?: number;
    labelOpacity?: number;
  }
> = {
  dark: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap',
    maxNativeZoom: 16,
    labelOverlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    labelMaxNativeZoom: 15,
    labelOpacity: 0.92,
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery &amp; Boundaries',
    maxNativeZoom: 18,
    labelOverlayUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    labelMaxNativeZoom: 16,
    labelOpacity: 0.9,
  },
  terrain: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap',
    maxNativeZoom: 18,
  },
};

export const RealLeafletMap: React.FC<RealLeafletMapProps> = ({
  zoomedProvince,
  overture,
  populationRaster,
  communeAccess,
  showCommuneBoundaries = false,
  showCommuneAccessFill = true,
  onSelectProvince,
  basemapStyle,
  onChangeBasemapStyle,
  provinceStyles,
  showProvinceLabels = true,
  showBasemap = true,
  cells100m = [],
  circles = [],
  lines = [],
  polygons = [],
  markers = [],
  customBounds = null,
  heightClass = 'h-[460px] sm:h-[520px]',
  ariaLabel = 'Carte géographique réelle de Tanger-Tétouan-Al Hoceïma',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelTileLayerRef = useRef<L.TileLayer | null>(null);
  const provincesLayerRef = useRef<L.LayerGroup | null>(null);
  const grid100mLayerRef = useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const lastFlyKeyRef = useRef<string>('');

  const communeScope = showCommuneBoundaries
    ? (zoomedProvince ? territoryIds[zoomedProvince] : 'ma:01')
    : null;
  const [communeBoundaries, setCommuneBoundaries] = useState<{ scope: string; features: CommuneFeatures } | null>(null);
  const shownCommunes = communeAccess ?? (communeBoundaries?.scope === communeScope ? communeBoundaries?.features : undefined);
  const distinguishBoundaries = showCommuneBoundaries || Boolean(communeAccess);

  useEffect(() => {
    if (!communeScope) return;
    const controller = new AbortController();
    const scope = communeScope;
    const query = new URLSearchParams({ level: 'commune' });
    if (scope !== 'ma:01') query.set('parent_geo_id', scope);
    fetch('/api/geography/boundaries?' + query, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const features: CommuneFeatures = await response.json();
        if (!controller.signal.aborted) setCommuneBoundaries({ scope, features });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [communeScope]);

  const onSelectProvinceRef = useRef(onSelectProvince);
  onSelectProvinceRef.current = onSelectProvince;

  const liveBuildings = Boolean(overture);
  const growthScenario = overture?.scenario;
  const placeSearch = overture?.placeSearch;
  const [overtureStatus, setOvertureStatus] = useState('');

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      preferCanvas: true,
      minZoom: 7,
      maxZoom: 19,
    });

    const communePane = map.createPane('commune-boundaries');
    communePane.style.zIndex = '410';
    communePane.style.pointerEvents = 'none';
    map.createPane('province-boundaries').style.zIndex = '420';
    L.control.zoom({ position: 'bottomleft' }).addTo(map);
    map.fitBounds(REGION_GEO_BOUNDS, { padding: [18, 18], animate: false });

    canvasRendererRef.current = L.canvas({ padding: 0.35 });
    provincesLayerRef.current = L.layerGroup().addTo(map);
    grid100mLayerRef.current = L.layerGroup().addTo(map);
    overlayLayerRef.current = L.layerGroup().addTo(map);

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !liveBuildings) return;
    return attachOverture(mapRef.current, { scenario: growthScenario, placeSearch }, setOvertureStatus);
  }, [liveBuildings, growthScenario, placeSearch]);

  // Update basemap tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelTileLayerRef.current) {
      map.removeLayer(labelTileLayerRef.current);
      labelTileLayerRef.current = null;
    }

    if (!showBasemap) return;
    const spec = BASEMAP_TILES[basemapStyle] ?? BASEMAP_TILES.dark;
    tileLayerRef.current = L.tileLayer(spec.url, {
      attribution: spec.attribution,
      maxNativeZoom: spec.maxNativeZoom,
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current.bringToBack();

    if (spec.labelOverlayUrl) {
      labelTileLayerRef.current = L.tileLayer(spec.labelOverlayUrl, {
        maxNativeZoom: spec.labelMaxNativeZoom ?? spec.maxNativeZoom,
        maxZoom: 19,
        opacity: spec.labelOpacity ?? 0.9,
      }).addTo(map);
    }
  }, [basemapStyle, showBasemap]);

  // Smooth flyToBounds synchronized with zoomedProvince or customBounds
  const [boundaries, setBoundaries] = useState<GeoJSON.FeatureCollection | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/geography/boundaries?level=territory', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((data: GeoJSON.FeatureCollection) => {
        if (data.type === 'FeatureCollection') setBoundaries(data);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.warn('Territory boundaries unavailable', error);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const nextKey = customBounds
      ? `custom:${JSON.stringify(customBounds)}`
      : `prov:${zoomedProvince ?? 'region'}:${Boolean(boundaries)}`;

    if (lastFlyKeyRef.current === nextKey) return;
    const isInitial = lastFlyKeyRef.current === '';
    lastFlyKeyRef.current = nextKey;

    const territory = zoomedProvince && boundaries?.features.find(
      (feature) => feature.id === territoryIds[zoomedProvince],
    );
    const publishedBounds = territory ? L.geoJSON(territory).getBounds() : null;
    const targetBounds = customBounds
      ? customBounds
      : zoomedProvince
      ? publishedBounds ?? PROVINCE_GEO_BOUNDS[zoomedProvince]
      : REGION_GEO_BOUNDS;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isInitial || prefersReducedMotion) {
      map.fitBounds(targetBounds, { padding: [22, 22], animate: false });
    } else {
      map.flyToBounds(targetBounds, {
        padding: [26, 26],
        duration: 0.72,
        easeLinearity: 0.22,
      });
    }
  }, [zoomedProvince, customBounds, boundaries]);

  // Render clickable province boundaries
  useEffect(() => {
    const layerGroup = provincesLayerRef.current;
    if (!layerGroup) return;
    layerGroup.clearLayers();

    PROVINCES.forEach((prov) => {
      const style = provinceStyles?.[prov.id];
      const isZoomTarget = zoomedProvince === prov.id;
      const isDimmed = Boolean(zoomedProvince && !isZoomTarget);
      const polyCoords = PROVINCE_GEO_POLYGONS[prov.id];

      const options: L.PathOptions = {
        pane: distinguishBoundaries ? 'province-boundaries' : 'overlayPane',
        color: isZoomTarget || distinguishBoundaries ? PROVINCE_BORDER : style?.strokeColor ?? '#38BDF8',
        weight: isZoomTarget ? 2.4 : style?.weight ?? 1.2,
        opacity: isDimmed ? 0.24 : 0.85,
        fillColor: style?.fillColor ?? '#0F5C5E',
        fillOpacity: isZoomTarget ? 0.07 : isDimmed ? 0.04 : style?.fillOpacity ?? 0.14,
        dashArray: isZoomTarget || distinguishBoundaries ? undefined : '4 3',
      };
      const territory = boundaries?.features.find((feature) => feature.id === territoryIds[prov.id]);
      const poly = territory
        ? L.geoJSON(territory, { pane: options.pane, style: options })
        : L.polygon(polyCoords, options);

      poly.on('click', () => {
        onSelectProvinceRef.current(prov.id);
      });

      poly.on('mouseover', () => {
        if (!isZoomTarget) {
          poly.setStyle({ fillOpacity: isDimmed ? 0.12 : 0.24, weight: 2 });
        }
      });
      poly.on('mouseout', () => {
        poly.setStyle({
          fillOpacity: isZoomTarget ? 0.07 : isDimmed ? 0.04 : style?.fillOpacity ?? 0.14,
          weight: isZoomTarget ? 2.4 : style?.weight ?? 1.2,
        });
      });

      if (showProvinceLabels && !zoomedProvince) {
        const [cLat, cLng] = svgToLatLng(prov.labelPos[0], prov.labelPos[1]);
        const labelMarker = L.marker([cLat, cLng], {
          interactive: false,
          icon: L.divIcon({
            className: 'tta-prov-label-icon',
            html: `<div style="transform:translate(-50%,-50%);text-align:center;pointer-events:none;white-space:nowrap;text-shadow:0 1px 4px rgba(0,0,0,0.95),0 0 8px rgba(0,0,0,0.9);">
              <div style="color:#F8FAFC;font-size:11px;font-weight:600;">${prov.name}</div>
              ${
                style?.label
                  ? `<div style="color:#5EEAD4;font-size:9.5px;font-family:'IBM Plex Mono',monospace;">${style.label}</div>`
                  : ''
              }
            </div>`,
            iconSize: [0, 0],
          }),
        });
        layerGroup.addLayer(labelMarker);
      }

      layerGroup.addLayer(poly);
    });
  }, [zoomedProvince, provinceStyles, showProvinceLabels, boundaries, distinguishBoundaries]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !populationRaster) return;
    const overlay = L.imageOverlay(populationRaster.url, populationRaster.bounds, {
      opacity: 0.9,
      alt: 'Grille géographique',
    }).addTo(map);
    return () => { overlay.remove(); };
  }, [populationRaster]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !shownCommunes) return;
    const layer = L.geoJSON<{ beyond_pct?: number | null }>(shownCommunes, {
      interactive: false,
      pane: 'commune-boundaries',
      style: (feature) => {
        const share = feature?.properties.beyond_pct;
        return {
          color: COMMUNE_BORDER,
          weight: 1.2,
          opacity: 0.85,
          dashArray: '3 3',
          fillColor: share == null
            ? '#94A3B8'
            : ['#2DD4BF', '#EAB308', '#FB923C', '#DC2626'][Math.min(3, Math.floor(share / 25))],
          fillOpacity: communeAccess && showCommuneAccessFill ? 0.62 : 0,
        };
      },
    }).addTo(map);
    return () => { layer.remove(); };
  }, [shownCommunes, communeAccess, showCommuneAccessFill]);

  // Render 100 m cells on dedicated Canvas renderer
  useEffect(() => {
    const layerGroup = grid100mLayerRef.current;
    const renderer = canvasRendererRef.current;
    if (!layerGroup || !renderer) return;
    layerGroup.clearLayers();

    cells100m.forEach((cell) => {
      const [lat1, lng1] = svgToLatLng(cell.x, cell.y);
      const [lat2, lng2] = svgToLatLng(cell.x + cell.size, cell.y + cell.size);
      const rect = L.rectangle(
        [
          [Math.min(lat1, lat2), Math.min(lng1, lng2)],
          [Math.max(lat1, lat2), Math.max(lng1, lng2)],
        ],
        {
          renderer,
          stroke: false,
          fillColor: cell.fillColor,
          fillOpacity: cell.fillOpacity,
          interactive: Boolean(cell.tooltip),
        }
      );
      if (cell.tooltip) {
        rect.bindTooltip(cell.tooltip, { className: 'tta-map-tooltip', direction: 'top' });
      }
      layerGroup.addLayer(rect);
    });
  }, [cells100m]);

  // Render circles, lines, polygons (Overture footprints), and markers
  useEffect(() => {
    const layerGroup = overlayLayerRef.current;
    if (!layerGroup) return;
    layerGroup.clearLayers();

    // 1. Circles
    circles.forEach((c) => {
      const [lat, lng] = svgToLatLng(c.x, c.y);
      const circle = L.circle([lat, lng], {
        radius: c.radiusMeters,
        color: c.strokeColor,
        weight: c.weight,
        dashArray: c.dashArray,
        fillColor: c.fillColor,
        fillOpacity: c.fillOpacity,
      });
      if (c.tooltip) {
        circle.bindTooltip(c.tooltip, { className: 'tta-map-tooltip', direction: 'top' });
      }
      if (c.onClick) {
        circle.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          c.onClick?.();
        });
      }
      layerGroup.addLayer(circle);

      if (c.label) {
        const lbl = L.marker([lat, lng], {
          interactive: false,
          icon: L.divIcon({
            className: 'tta-circle-label',
            html: `<div style="transform:translate(-50%,-18px);white-space:nowrap;color:#F8FAFC;font-size:10px;font-weight:500;text-shadow:0 1px 4px rgba(0,0,0,0.95);">${c.label}</div>`,
            iconSize: [0, 0],
          }),
        });
        layerGroup.addLayer(lbl);
      }
    });

    // 2. Polygons (e.g. Overture footprints)
    polygons.forEach((p) => {
      const poly = L.polygon(p.latLngs, {
        color: p.strokeColor,
        weight: p.weight,
        fillColor: p.fillColor,
        fillOpacity: p.fillOpacity,
      });
      if (p.label) {
        poly.bindTooltip(p.label, { className: 'tta-map-tooltip', direction: 'top' });
      }
      if (p.onClick) {
        poly.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          p.onClick?.();
        });
      }
      layerGroup.addLayer(poly);
    });

    // 3. Vector Lines
    lines.forEach((ln) => {
      const latLngPts = ln.latLngs ?? ln.points.map(([x, y]) => svgToLatLng(x, y));
      const polyline = L.polyline(latLngPts, {
        color: ln.color,
        weight: ln.weight,
        dashArray: ln.dashArray,
        opacity: ln.opacity ?? 0.9,
      });
      if (ln.tooltip) {
        polyline.bindTooltip(ln.tooltip, { className: 'tta-map-tooltip', sticky: true, direction: 'top' });
      }
      layerGroup.addLayer(polyline);

      if (ln.midLabel && latLngPts.length >= 2) {
        const midLat = (latLngPts[0][0] + latLngPts[1][0]) / 2;
        const midLng = (latLngPts[0][1] + latLngPts[1][1]) / 2;
        const badge = L.marker([midLat, midLng], {
          interactive: false,
          icon: L.divIcon({
            className: 'tta-line-badge',
            html: `<div style="transform:translate(-50%,-50%);background:rgba(10,16,22,0.88);border:1px solid rgba(251,191,36,0.65);color:#FBBF24;padding:1px 5px;border-radius:4px;font-size:10px;font-family:'IBM Plex Mono',monospace;white-space:nowrap;">${ln.midLabel}</div>`,
            iconSize: [0, 0],
          }),
        });
        layerGroup.addLayer(badge);
      }
    });

    // 4. Interactive Markers
    markers.forEach((m) => {
      const coords: [number, number] = m.latLng
        ? m.latLng
        : svgToLatLng(m.x ?? 0, m.y ?? 0);

      const d = Math.max(8, m.radiusPx * 2);
      const borderCol = m.strokeColor ?? '#0A1016';
      const opacity = m.opacity ?? 1;
      const haloRing = m.isSelected
        ? `<div style="position:absolute;inset:-5px;border-radius:9999px;border:2px solid #FFFFFF;pointer-events:none;"></div>`
        : '';

      let shapeHtml = '';
      if (m.shape === 'diamond') {
        shapeHtml = `<div style="width:${d}px;height:${d}px;background:${m.color};border:1.5px solid ${borderCol};transform:rotate(45deg);border-radius:1.5px;"></div>`;
      } else if (m.shape === 'square') {
        shapeHtml = `<div style="width:${d}px;height:${d}px;background:${m.color};border:1.5px solid ${borderCol};border-radius:2px;"></div>`;
      } else if (m.shape === 'ring') {
        shapeHtml = `<div style="width:${d}px;height:${d}px;background:#0A1016;border:2px solid ${m.color};border-radius:9999px;"></div>`;
      } else {
        shapeHtml = `<div style="width:${d}px;height:${d}px;background:${m.color};border:1.5px solid ${borderCol};border-radius:9999px;"></div>`;
      }

      const badgeHtml = m.badgeText
        ? `<span style="position:absolute;left:${d + 4}px;top:-2px;color:#F8FAFC;font-size:10px;font-family:'IBM Plex Mono',monospace;font-weight:600;white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,0.95);">${m.badgeText}</span>`
        : '';

      const labelHtml =
        m.showLabel && m.label
          ? `<div style="position:absolute;left:50%;bottom:${d + 4}px;transform:translateX(-50%);color:${
              m.isSelected ? '#FFFFFF' : '#E2E8F0'
            };font-size:10px;font-weight:${
              m.isSelected ? '600' : '500'
            };white-space:nowrap;text-shadow:0 1px 4px rgba(0,0,0,0.95);pointer-events:none;">${m.label}</div>`
          : '';

      const icon = L.divIcon({
        className: 'tta-geo-marker',
        html: `<div style="position:relative;width:${d}px;height:${d}px;transform:translate(-50%,-50%);opacity:${opacity};cursor:pointer;">
          ${haloRing}
          ${shapeHtml}
          ${badgeHtml}
          ${labelHtml}
        </div>`,
        iconSize: [0, 0],
      });

      const marker = L.marker(coords, { icon });
      if (m.tooltip) {
        marker.bindTooltip(m.tooltip, { className: 'tta-map-tooltip', direction: 'top' });
      }
      if (m.onClick) {
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          m.onClick?.();
        });
      }
      layerGroup.addLayer(marker);
    });
  }, [circles, lines, polygons, markers]);

  return (
    <div className={`relative w-full ${heightClass} bg-[#070C12] overflow-hidden`}>
      <div ref={containerRef} className="w-full h-full z-0" role="region" aria-label={ariaLabel} />

      {liveBuildings && (
        <div role="status" className="pointer-events-none absolute left-3 top-3 z-[400] max-w-[80%] rounded bg-[#0A1016]/95 px-2 py-1 text-[11px] text-[#F2F0EA]">
          {overtureStatus}
        </div>
      )}

      {shownCommunes && (
        <div className="pointer-events-none absolute bottom-3 left-14 z-[400] flex flex-wrap gap-x-3 rounded bg-[#0A1016]/95 px-2 py-1 text-[11px] text-[#F2F0EA]">
          <span><i className="mr-1 inline-block w-4 align-middle border-t-2" style={{ borderColor: PROVINCE_BORDER }} />Provinces et préfectures</span>
          <span><i className="mr-1 inline-block w-4 align-middle border-t-2 border-dashed" style={{ borderColor: COMMUNE_BORDER }} />Communes</span>
        </div>
      )}

      {/* Basemap Style Selector (Sombre / Satellite / Rues & relief) */}
      {showBasemap && <div className="absolute bottom-3 right-3 z-[400] flex items-center gap-1 p-1 rounded-lg bg-[#0A1016]/92 backdrop-blur-md border border-white/15 shadow-lg">
        {(
          [
            { id: 'dark', label: 'Sombre' },
            { id: 'satellite', label: 'Satellite' },
            { id: 'terrain', label: 'Carte claire' },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChangeBasemapStyle(opt.id)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              basemapStyle === opt.id
                ? 'bg-[#0F5C5E] text-white'
                : 'text-[#CBD5E1] hover:text-white hover:bg-white/5'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>}
    </div>
  );
};
