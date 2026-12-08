import { useEffect, useMemo, useState } from 'react';
import type { ProvinceId } from '../data/ttaData';
import { territoryIds } from './RealLeafletMap';

export type HealthAccessMode = 'primary_walk' | 'hospital_car';
export type HospitalCategoryLayer = 'hospital_regional' | 'hospital_provincial' | 'hospital_proximity';

interface FacilityPoint {
  id: string;
  geometry: { coordinates: [number, number] };
  properties: {
    source_facility_id: string;
    source_release_id: string;
    observation_period: string;
    facility_name: string;
    source_category: string;
    source_category_code?: string;
    source_network_code: string;
    source_network: string;
    source_province_code: string | null;
    geo_id: string | null;
  };
}

interface Registry {
  features: FacilityPoint[];
  total_records: number;
  unmapped_records: number;
}

type Resource = Record<string, string | number | null>;
interface FacilityDetails {
  facility: {
    source_commune: string | null;
    source_province: string | null;
    primary_care: Resource[] | null;
    technical_services: Resource[] | null;
    biomedical_equipment: Resource[] | null;
    mobility_resources: Resource[] | null;
    medical_staff: Resource[] | null;
    paramedical_staff: Resource[] | null;
    administrative_staff: Resource[] | null;
    technical_staff: Resource[] | null;
  };
}

interface HealthAccess {
  geo_id: string;
  bounds: [[number, number], [number, number]];
  territory: { beyond_pct: number | null; beyond_population: number; unknown_population: number };
  local_roster_listings: number;
  local_located_listings: number;
  communes: GeoJSON.FeatureCollection<GeoJSON.Geometry, { name: string; beyond_pct: number | null }>;
}

function useHealthResponse<T>(url: string | null) {
  const [result, setResult] = useState<{ url: string; data: T | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load(endpoint: string) {
      try {
        const response = await fetch(endpoint, { signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const data: T = await response.json();
        if (!controller.signal.aborted) setResult({ url: endpoint, data });
      } catch {
        if (!controller.signal.aborted) setResult({ url: endpoint, data: null });
      }
    }
    void load(url);
    return () => controller.abort();
  }, [url]);
  return result?.url === url ? result : null;
}

export function useHealthMapData(territory: ProvinceId | null, layer: HealthAccessMode | HospitalCategoryLayer, threshold: number) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const registry = useHealthResponse<Registry>('/api/health/facilities');
  const geoId = territory ? territoryIds[territory] : null;
  const facilities = useMemo(() => (registry?.data?.features ?? []).filter(({ properties }) =>
    !geoId || properties.geo_id === geoId || properties.geo_id?.startsWith(geoId + '.') ||
    (!properties.geo_id && properties.source_province_code?.padStart(3, '0') === geoId.split('.').at(-1)),
  ), [geoId, registry]);
  const selected = facilities.find(({ id }) => id === selectedId);
  const detailsUrl = selected ? '/api/health/facility-details?' + new URLSearchParams({
    source_facility_id: selected.properties.source_facility_id,
    source_release_id: selected.properties.source_release_id,
  }) : null;
  const details = useHealthResponse<FacilityDetails>(detailsUrl);
  const accessGeoId = territory ? geoId : 'ma:01';
  const calibratedScope = Boolean(accessGeoId);
  const cells = Boolean(geoId);
  const query = new URLSearchParams({ layer, threshold: String(threshold), geo_id: accessGeoId ?? '' }).toString();
  const base = '/api/health/calibrated-access/';
  const accessResult = useHealthResponse<HealthAccess>(calibratedScope ? base + 'summary?' + query : null);
  const access = accessResult?.data && accessResult.data.geo_id !== accessGeoId
    ? { ...accessResult, data: null }
    : accessResult;
  const overlay = useMemo(() => cells && access?.data
    ? { url: base + 'overlay.png?' + query, bounds: access.data.bounds }
    : undefined, [access, cells, query]);

  return { registry, facilities, selected, setSelectedId, details, calibratedScope, cells, access, overlay };
}

export function ministryCategory(code: string | undefined, name: string) {
  if (code === 'HR' || code === 'HIR' || /régional|interrégional/i.test(name) && /h[ôo]pital/i.test(name) && !/psychiat/i.test(name)) return 'Hôpital régional';
  if (code === 'HP' || /h[ôo]pital provincial/i.test(name)) return 'Hôpital provincial/préfectoral';
  if (code === 'HPr' || /h[ôo]pital de proximité/i.test(name)) return 'Hôpital de proximité';
  if (['CSR-1', 'CSR-2', 'CSU-1', 'CSU-2'].includes(code ?? '') || /^centre de santé (urbain|rural)/i.test(name)) return 'Centre de santé (CSU/CSR)';
  if (code === 'DR' || /dispensaire/i.test(name)) return 'Dispensaire rural';
  return 'Centre spécialisé';
}

export function isGeneralHospital(code: string | undefined, name: string) {
  if (code) return ['HIR', 'HR', 'HP', 'HPr'].includes(code);
  return /^h[ôo]s?pital (interrégional|régional|provincial|de proximité)/i.test(name);
}
