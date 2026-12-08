import { useEffect, useState } from 'react';

export function useTerritorialResults<T>(url: string | null) {
  const [result, setResult] = useState<{ url: string; data?: T }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<T>;
      })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ url, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ url });
      });
    return () => controller.abort();
  }, [url]);

  return {
    data: result?.url === url ? result?.data : undefined,
    loading: Boolean(url && result?.url !== url),
  };
}

export interface GrowthRow {
  geo_id: string;
  name: string;
  new_urban_ha: number | null;
  green_at_risk_ha: number | null;
  cropland_at_risk_ha: number | null;
}

export interface GrowthResponse {
  outlook: GrowthRow[];
  source: string;
  method_version: string;
}

export interface AccessTerritory {
  geo_id: string;
  population_worldpop_2025: number | null;
  population_beyond_30min_primary_care: number | null;
  population_beyond_30min_walk_school: number | null;
  health_primary_time_median_min: number | null;
  hospital_time_median_min: number | null;
}

export function growthUrl(level: 'commune' | 'province' | 'region', horizon: '2030' | '2040') {
  return '/api/growth/outlook?geo_type=' + level + '&scenario=trend_' + horizon;
}
