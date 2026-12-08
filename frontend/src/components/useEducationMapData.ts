import { useEffect, useMemo, useState } from 'react';
import type { ProvinceId } from '../data/ttaData';
import { territoryIds } from './RealLeafletMap';

interface SchoolListing {
  id: string;
  geometry: { coordinates: [number, number] };
  properties: {
    name: string | null;
    name_ar: string | null;
    level: string;
    sector: string;
    address: string | null;
    commune: string | null;
  };
}

interface SchoolRoster {
  release_id: string;
  total_records: number;
  unmapped_records: number;
  features: SchoolListing[];
}

interface SchoolSite {
  id: string;
  latLng: [number, number];
  listings: SchoolListing[];
}

interface AccessMetrics {
  population: number;
  beyond_population: number;
  unknown_population: number;
  fallback_population?: number;
  beyond_pct: number | null;
}

interface AccessSummary {
  geo_id: string;
  bounds: [[number, number], [number, number]];
  territory: AccessMetrics;
  local_roster_listings: number;
  local_located_listings: number;
  communes: GeoJSON.FeatureCollection<GeoJSON.Geometry, AccessMetrics & { name: string }>;
}

export function useEducationMapData(
  territory: ProvinceId | null, level: string, sector: string, threshold: string,
) {
  const [siteId, setSiteId] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; roster: SchoolRoster | null } | null>(null);
  const [access, setAccess] = useState<{ url: string; data: AccessSummary | null } | null>(null);
  const layers: Record<string, string> = { '': 'all', primaire: 'primary', collégial: 'middle', qualifiant: 'secondary' };
  const geoId = territory ? territoryIds[territory] : 'ma:01';
  const accessParams = new URLSearchParams({ layer: layers[level], threshold, geo_id: geoId });
  const accessRoot = '/api/education/calibrated-access/';
  const accessUrl = threshold && geoId ? accessRoot + 'summary?' + accessParams : '';
  const currentAccess = accessUrl && access?.url === accessUrl ? access : null;
  const analysis = currentAccess?.data;
  const cellsVisible = Boolean(territory && analysis);
  const populationRaster = useMemo(() => cellsVisible && analysis
    ? { url: accessRoot + 'overlay.png?' + accessParams, bounds: analysis.bounds }
    : undefined, [cellsVisible, analysis, accessParams.toString()]);

  useEffect(() => {
    if (!accessUrl) return;
    const controller = new AbortController();
    async function loadAccess() {
      try {
        const response = await fetch(accessUrl, { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const data: AccessSummary = await response.json();
        if (data.geo_id !== geoId) throw new Error('Unexpected access geography');
        if (!controller.signal.aborted) setAccess({ url: accessUrl, data });
      } catch {
        if (!controller.signal.aborted) setAccess({ url: accessUrl, data: null });
      }
    }
    void loadAccess();
    return () => controller.abort();
  }, [accessUrl, geoId]);

  const filters = new URLSearchParams();
  if (territory) filters.set('territory_geo_id', territoryIds[territory]);
  if (level) filters.set('level', level);
  if (sector) filters.set('sector', sector);
  const url = '/api/education/schools?' + filters.toString();
  const current = result?.url === url ? result : null;
  const roster = current?.roster ?? null;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const data: SchoolRoster = await response.json();
        if (controller.signal.aborted) return;
        setResult({ url, roster: data });
      } catch {
        if (!controller.signal.aborted) setResult({ url, roster: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [url]);

  const sites = useMemo(() => {
    const byCoordinates = new Map<string, SchoolSite>();
    for (const listing of roster?.features ?? []) {
      const [longitude, latitude] = listing.geometry.coordinates;
      const id = longitude + ',' + latitude;
      const site = byCoordinates.get(id);
      if (site) site.listings.push(listing);
      else byCoordinates.set(id, { id, latLng: [latitude, longitude], listings: [listing] });
    }
    return [...byCoordinates.values()];
  }, [roster]);

  return {
    currentAccess, analysis, cellsVisible, populationRaster, roster, sites,
    selectedSite: sites.find((entry) => entry.id === siteId),
    setSiteId,
  };
}
