import { useEffect, useMemo, useState } from 'react';
import type { ProvinceId } from '../data/ttaData';
import { PopulationRasterOverlay, territoryIds } from './RealLeafletMap';

export interface ChirpsTerritoryRow {
  geo_id: string;
  name: string;
  rainfall_mm: number | null;
  anomaly_pct: number | null;
  spi_3: number | null;
}

export interface ChirpsMonthlyResponse {
  source: string;
  unit: string;
  observation_type: string;
  is_official: boolean;
  period_start: string;
  period_end: string;
  available_periods: string[];
  bounds: [[number, number], [number, number]];
  scale: {
    min: number;
    max: number;
    breaks: number[];
    unit: string;
  };
  period_month: string;
  overlay_url: string;
  grid_stats: {
    day_count: number;
    valid_pixels: number;
    min_mm: number | null;
    max_mm: number | null;
    mean_mm: number | null;
  };
  regional_summary: {
    rainfall_mm: number | null;
    anomaly_pct: number | null;
    spi_3: number | null;
  };
  territories: ChirpsTerritoryRow[];
}

export interface ChirpsSeriesPoint {
  period_month: string;
  rainfall_mm: number | null;
  anomaly_pct: number | null;
  spi_3: number | null;
}

export interface ChirpsSeriesResponse {
  source: string;
  unit: string;
  observation_type: string;
  is_official: boolean;
  territory: {
    geo_id: string;
    name: string;
  };
  series: ChirpsSeriesPoint[];
}

function useJsonFetch<T>(url: string | null) {
  const [state, setState] = useState<{
    url: string;
    status: 'ready' | 'error';
    data: T | null;
  } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    async function load(endpoint: string) {
      try {
        const res = await fetch(endpoint, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data: T = await res.json();
        if (!controller.signal.aborted) {
          setState({ url: endpoint, status: 'ready', data });
        }
      } catch {
        if (!controller.signal.aborted) {
          setState({ url: endpoint, status: 'error', data: null });
        }
      }
    }
    void load(url);
    return () => controller.abort();
  }, [url]);

  if (!url) return { status: 'idle' as const, data: null };
  if (state?.url !== url) return { status: 'loading' as const, data: null };
  return { status: state.status, data: state.data };
}

export function useChirpsMapData(
  enabled: boolean,
  selectedPeriod: string | null,
  selectedProvince: ProvinceId | null
) {
  const monthlyUrl = enabled
    ? selectedPeriod
      ? `/api/chirps/monthly?${new URLSearchParams({ period_month: selectedPeriod })}`
      : '/api/chirps/monthly'
    : null;
  const monthly = useJsonFetch<ChirpsMonthlyResponse>(monthlyUrl);

  const selectedGeoId = selectedProvince ? territoryIds[selectedProvince] : null;
  const seriesUrl =
    enabled && selectedGeoId
      ? `/api/chirps/series?${new URLSearchParams({ geo_id: selectedGeoId })}`
      : null;
  const series = useJsonFetch<ChirpsSeriesResponse>(seriesUrl);

  const byProvince = useMemo(() => {
    const map: Partial<Record<ProvinceId, ChirpsTerritoryRow>> = {};
    if (!monthly.data) return map;
    const reverseGeo = Object.entries(territoryIds).reduce(
      (acc, [provId, geoId]) => {
        acc[geoId] = provId as ProvinceId;
        return acc;
      },
      {} as Record<string, ProvinceId>
    );
    for (const row of monthly.data.territories) {
      const provId = reverseGeo[row.geo_id];
      if (provId) map[provId] = row;
    }
    return map;
  }, [monthly.data]);

  const overlay: PopulationRasterOverlay | undefined = useMemo(() => {
    if (!enabled || !monthly.data) return undefined;
    return {
      url: monthly.data.overlay_url,
      bounds: monthly.data.bounds,
    };
  }, [enabled, monthly.data]);

  return {
    monthlyStatus: monthly.status,
    monthly: monthly.data,
    byProvince,
    overlay,
    seriesStatus: series.status,
    series: series.data,
  };
}
