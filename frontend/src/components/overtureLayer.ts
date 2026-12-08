import L from 'leaflet';

export type GrowthScenario = 'trend_2030' | 'trend_2040';
export interface OvertureOptions {
  scenario?: GrowthScenario;
  placeSearch?: string;
}

type TileData = { tile_size: number } & (
  { kind: 'points'; points: number[] } | { kind: 'footprints'; footprints: number[][][] }
);
type Place = [number, number, string | null, string | null, number | null];
type Cell = [number, number, number, number, number, number, number, number];
const MIN_ZOOM = 11;
const DETAIL_ZOOM = 15;
const BUILDING_COLOR = '#FB7185';
const attribution = '© Overture Maps Foundation, OpenStreetMap, Microsoft, IGN España';

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('API ' + response.status);
  return response.json();
}

class OvertureTiles extends L.GridLayer {
  private pending = new WeakMap<HTMLElement, AbortController>();

  constructor() {
    super({ pane: 'overture-buildings', attribution, minZoom: MIN_ZOOM, maxZoom: 19, noWrap: true });
    this.on('tileunload', ({ tile }) => this.pending.get(tile)?.abort());
  }

  createTile(coords: L.Coords, done: L.DoneCallback) {
    const tile = document.createElement('canvas');
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    tile.width = this.getTileSize().x * ratio;
    tile.height = this.getTileSize().y * ratio;
    const controller = new AbortController();
    this.pending.set(tile, controller);
    read<TileData>('/api/buildings/tiles/' + [coords.z, coords.x, coords.y].join('/'), controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const context = tile.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        context.scale(tile.width / data.tile_size, tile.height / data.tile_size);
        context.fillStyle = BUILDING_COLOR;
        if (data.kind === 'points') {
          const size = [1, 1.3, 1.8, 2.6][coords.z - MIN_ZOOM] ?? 1;
          context.globalAlpha = 0.75;
          for (let i = 0; i < data.points.length; i += 2) {
            context.fillRect(data.points[i] - size / 2, data.points[i + 1] - size / 2, size, size);
          }
        } else {
          context.globalAlpha = 0.85;
          for (const polygon of data.footprints) {
            context.beginPath();
            for (const ring of polygon) {
              context.moveTo(ring[0], ring[1]);
              for (let i = 2; i < ring.length; i += 2) context.lineTo(ring[i], ring[i + 1]);
              context.closePath();
            }
            context.fill('evenodd');
          }
        }
        done(undefined, tile);
      })
      .catch((error: Error) => { if (!controller.signal.aborted) done(error, tile); })
      .finally(() => this.pending.delete(tile));
    return tile;
  }
}

export function attachOverture(
  map: L.Map, options: OvertureOptions, setStatus: (status: string) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const pane = (name: string, zIndex: string, interactive = true) => {
    const element = map.getPane(name) ?? map.createPane(name);
    element.style.zIndex = zIndex;
    if (!interactive) element.style.pointerEvents = 'none';
  };
  pane('overture-overview', '402', false);
  pane('overture-projections', '405', false);
  pane('overture-buildings', '430', false);
  pane('overture-places', '460');
  const tiles = new OvertureTiles().addTo(map);
  const places = L.layerGroup().addTo(map);
  const overview = L.layerGroup();
  const projections = L.featureGroup().addTo(map);
  const placesRenderer = L.svg({ pane: 'overture-places' }).addTo(map);
  const destinations = new Map<number, L.CircleMarker>();
  const query = options.placeSearch?.trim().toLowerCase();
  let inventory: { rows: Place[]; total_buildings: number; total_records: number } | undefined;
  let unavailable = false;
  let tileFailed = false;
  let growthFailed = false;
  let overviewStatus: 'loading' | 'ready' | 'error' = 'loading';
  let forecastCoarse: boolean | undefined;
  const format = (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 0 });

  const draw = () => {
    const zoom = map.getZoom();
    const coarse = zoom < MIN_ZOOM;
    const status = coarse ? (
      overviewStatus === 'ready' ? 'Bâtiments Overture par maille de 1 km.'
        : overviewStatus === 'error' ? 'Vue régionale des bâtiments indisponible.'
        : 'Chargement des bâtiments de la région…'
    )
      : zoom < DETAIL_ZOOM ? 'Points bâtis · Zoomez pour afficher les empreintes et les lieux.'
      : 'Empreintes bâties et lieux Overture.';
    const inventoryLabel = inventory
      ? ' ' + format(inventory.total_buildings) + ' empreintes et ' + format(inventory.total_records) + ' lieux dans la région.'
      : unavailable ? ' Inventaire des lieux indisponible.' : '';
    setStatus(status + inventoryLabel + (tileFailed ? ' Certaines tuiles sont indisponibles.' : '')
      + (growthFailed ? ' Données de croissance indisponibles.' : ''));
    if (coarse && overviewStatus === 'ready' && !map.hasLayer(overview)) overview.addTo(map);
    else if (!coarse && map.hasLayer(overview)) overview.remove();
    if (forecastCoarse !== coarse) {
      forecastCoarse = coarse;
      projections.setStyle({ weight: coarse ? 2 : 0.6 });
    }
    const bounds = map.getBounds().pad(0.12);
    inventory?.rows.forEach(([lon, lat, name, category, confidence], index) => {
      const visible = zoom >= DETAIL_ZOOM && bounds.contains([lat, lon])
        && (!query || [name, category].some((value) => value?.toLowerCase().includes(query)));
      const old = destinations.get(index);
      if (visible && !old) {
        const title = document.createElement('strong');
        title.textContent = name ?? 'Lieu sans nom';
        const info = document.createElement('div');
        info.textContent = [category?.replaceAll('_', ' '), confidence === null ? null : Math.round(confidence * 100) + ' % de confiance'].filter(Boolean).join(' · ');
        const popup = document.createElement('div');
        popup.append(title, info);
        const tooltip = document.createElement('span');
        tooltip.textContent = title.textContent;
        destinations.set(index, L.circleMarker([lat, lon], {
          pane: 'overture-places', renderer: placesRenderer, radius: 4, color: '#5EEAD4',
          fillColor: '#E2E8F0', fillOpacity: 0.88, weight: 1.5,
        }).bindPopup(popup).bindTooltip(tooltip).addTo(places));
      } else if (!visible && old) {
        places.removeLayer(old);
        destinations.delete(index);
      }
    });
  };
  tiles.on('tileerror', () => { tileFailed = true; draw(); });
  map.on('moveend zoomend', draw);
  draw();
  void read<NonNullable<typeof inventory>>('/api/buildings/places', signal)
    .then((data) => { if (!signal.aborted) { inventory = data; draw(); } })
    .catch(() => { if (!signal.aborted) { unavailable = true; draw(); } });
  const reportGrowthError = () => { if (!signal.aborted) { growthFailed = true; draw(); } };
  void read<{ rows: [number, number, number][] }>('/api/buildings/overview', signal)
    .then(({ rows }) => {
      if (signal.aborted) return;
      const renderer = L.canvas({ pane: 'overture-overview' }).addTo(overview);
      for (const [lon, lat, count] of rows) {
        L.circleMarker([lat, lon], {
          renderer, interactive: false, stroke: false, fillColor: BUILDING_COLOR,
          fillOpacity: 0.72, radius: Math.min(4.2, 0.9 + Math.log10(count + 1)),
        }).addTo(overview);
      }
      overviewStatus = 'ready';
      draw();
    })
    .catch(() => { if (!signal.aborted) { overviewStatus = 'error'; draw(); } });

  if (options.scenario) {
    void read<{ rows: Cell[] }>('/api/growth/cells?' + new URLSearchParams({ scenario: options.scenario }), signal)
      .then(({ rows }) => {
        if (signal.aborted) return;
        const renderer = L.canvas({ pane: 'overture-projections' }).addTo(projections);
        rows.forEach(([a, b, c, d, e, f, g, h]) => {
          L.polygon([[b, a], [d, c], [f, e], [h, g]], {
            renderer, interactive: false, color: '#A78BFA', weight: map.getZoom() < MIN_ZOOM ? 2 : 0.6, fillOpacity: 0.45,
          }).addTo(projections);
        });
      }).catch(reportGrowthError);
  }

  return () => {
    controller.abort();
    map.off('moveend zoomend', draw);
    tiles.remove();
    places.remove();
    placesRenderer.remove();
    overview.remove();
    projections.remove();
  };
}
