import { useEffect, useMemo, useState } from 'react';
import type { ProvinceId } from '../data/ttaData';
import { territoryIds } from './RealLeafletMap';

export interface NightlightsScale {
  min: number;
  max: number;
  breaks: number[];
  unit: string;
}

export interface NightlightsTerritoryRow {
  geo_id: string;
  territory_id: string;
  name: string;
  wb_adm2_code: string;
  period_month: string;
  year: number;
  month: number;
  ntl_mean: number;
  ntl_mean_screened: number | null;
  quality_screen: boolean;
  ntl_quality_prop_0_good: number;
  ntl_yoy_diff: number | null;
  ntl_3m_trailing_mean: number | null;
  ntl_screened_yoy_diff: number | null;
  source_available_at: string | null;
  geometry_status: string;
  source_name: string;
  source_unit: string;
}

export interface NightlightsRegionalSummary {
  territory_count: number;
  accepted_count: number;
  rejected_count: number;
  mean_good_share: number;
  mean_unscreened_radiance: number;
  mean_screened_radiance: number | null;
}

export interface NightlightsMonthlyResponse {
  source: string;
  source_unit: string;
  unit: string;
  geometry_status: string;
  observation_type: string;
  is_official: boolean;
  quality_threshold: number;
  period_start: string;
  period_end: string;
  latest_valid_period?: string;
  available_periods: string[];
  scale: NightlightsScale;
  period_month: string;
  regional_summary: NightlightsRegionalSummary;
  territories: NightlightsTerritoryRow[];
}

export interface NightlightsSeriesPoint {
  period_month: string;
  year: number;
  month: number;
  ntl_mean: number;
  ntl_mean_screened: number | null;
  quality_screen: boolean;
  ntl_quality_prop_0_good: number;
  ntl_yoy_diff: number | null;
  ntl_3m_trailing_mean: number | null;
  ntl_screened_yoy_diff: number | null;
  source_available_at: string | null;
}

export interface NightlightsSeriesResponse {
  source: string;
  unit: string;
  geometry_status: string;
  observation_type: string;
  is_official: boolean;
  quality_threshold: number;
  scale: NightlightsScale;
  territory: {
    geo_id: string;
    territory_id: string;
    name: string;
    wb_adm2_code: string;
    observations: number;
    accepted: number;
    rejected: number;
    mean_good_share: number;
  };
  series: NightlightsSeriesPoint[];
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

export function useNightlightsMapData(
  enabled: boolean,
  selectedPeriod: string | null,
  selectedProvince: ProvinceId | null
) {
  const monthlyUrl = enabled
    ? selectedPeriod
      ? `/api/nightlights/monthly?${new URLSearchParams({ period_month: selectedPeriod })}`
      : '/api/nightlights/monthly'
    : null;
  const monthly = useJsonFetch<NightlightsMonthlyResponse>(monthlyUrl);

  const selectedGeoId = selectedProvince ? territoryIds[selectedProvince] : null;
  const seriesUrl =
    enabled && selectedGeoId
      ? `/api/nightlights/series?${new URLSearchParams({ geo_id: selectedGeoId })}`
      : null;
  const series = useJsonFetch<NightlightsSeriesResponse>(seriesUrl);

  const byProvince = useMemo(() => {
    const map: Partial<Record<ProvinceId, NightlightsTerritoryRow>> = {};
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
      if (provId) {
        map[provId] = row;
      }
    }
    return map;
  }, [monthly.data]);

  return {
    monthlyStatus: monthly.status,
    monthly: monthly.data,
    byProvince,
    seriesStatus: series.status,
    series: series.data,
  };
}
