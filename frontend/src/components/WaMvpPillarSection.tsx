import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Droplets, MapPin, Sprout, TrendingUp } from 'lucide-react';
import { RealBasemapStyle, RealLeafletMap, RealMapMarker } from './RealLeafletMap';

interface WaRow {
  [key: string]: string | null;
}

function useWaView(viewId: string, limit = 60) {
  const [data, setData] = useState<{
    rows?: WaRow[];
    total_rows?: number;
    geojson?: GeoJSON.FeatureCollection;
    status?: string;
  } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/wa-mvp/views/${encodeURIComponent(viewId)}?limit=${limit}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (!controller.signal.aborted) {
          setData(json);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [viewId, limit]);

  return { data, error };
}

export const WaMvpPillarSection: React.FC = () => {
  const [basemap, setBasemap] = useState<RealBasemapStyle>('dark');
  const hydroPoints = useWaView('hydro_points', 100);
  const efasMonthly = useWaView('efas_monthly', 12);
  const ndvi = useWaView('ndvi', 12);
  const annualStress = useWaView('annual_stress', 12);
  const scenarios = useWaView('scenario_results', 12);

  const markers = useMemo<RealMapMarker[]>(() => {
    const features = hydroPoints.data?.geojson?.features;
    if (!features) return [];
    const out: RealMapMarker[] = [];
    for (let i = 0; i < Math.min(200, features.length); i++) {
      const f = features[i];
      if (f.geometry?.type !== 'Point') continue;
      const [lng, lat] = f.geometry.coordinates;
      const props = (f.properties ?? {}) as Record<string, unknown>;
      const pid = String(props.point_id ?? props.id ?? i);
      out.push({
        id: `efas-pt-${pid}-${i}`,
        latLng: [lat, lng],
        color: '#38BDF8',
        radiusPx: 4,
        tooltip: `Point EFAS/GloFAS ${pid}`,
      });
    }
    return out;
  }, [hydroPoints.data]);

  return (
    <section className="space-y-6 pt-6 border-t border-[#E2DDD2]">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider text-[#0F5C5E]">
            Données réelles &amp; modèles · TERRAPULSE WA (P1–P9)
          </div>
          <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1A1917] mt-1">
            Hydrologie, végétation, stress hydrique &amp; scénarios
          </h2>
          <p className="text-xs text-[#5C5952] mt-1">
            Données issues de la passation WA MVP (expérimental / historique, non promu Gold).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-100 text-amber-900 border border-amber-300">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Non validé opérationnellement</span>
        </span>
      </div>

      {/* P1 Hydroclimate Map + EFAS Monthly */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E2DDD2] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1917]">
              <MapPin className="w-4 h-4 text-[#0F5C5E]" aria-hidden="true" />
              <span>P1 · Points hydrologiques candidats (EFAS / GloFAS)</span>
            </div>
            <span className="text-xs font-mono text-[#5C5952]">
              {markers.length > 0 ? `${markers.length} points` : hydroPoints.error ? 'Indisponible' : 'Chargement…'}
            </span>
          </div>
          <div className="rounded-lg overflow-hidden border border-[#E2DDD2]">
            <RealLeafletMap
              zoomedProvince={null}
              onSelectProvince={() => {}}
              basemapStyle={basemap}
              onChangeBasemapStyle={setBasemap}
              markers={markers}
              heightClass="h-[340px]"
            />
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E2DDD2] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1917]">
            <Droplets className="w-4 h-4 text-[#0F5C5E]" aria-hidden="true" />
            <span>P1 · Débits mensuels modélisés (EFAS)</span>
          </div>
          {efasMonthly.error ? (
            <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-lg">
              Données EFAS indisponibles.
            </div>
          ) : !efasMonthly.data?.rows ? (
            <div className="text-xs text-[#5C5952]">Chargement…</div>
          ) : (
            <div className="space-y-1.5 max-h-[320px] overflow-y-auto">
              {efasMonthly.data.rows.slice(0, 8).map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-[#FAF8F4] border border-[#E2DDD2] font-mono"
                >
                  <span className="text-[#1A1917]">
                    Pt {r.point_id ?? '—'} · {r.month ?? '—'}
                  </span>
                  <span className="text-[#0F5C5E] font-semibold">
                    {r.mean_m3s ?? '—'} m³/s
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* P2 NDVI, P4 Stress, P9 Scenarios */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-[#E2DDD2] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1917]">
            <Sprout className="w-4 h-4 text-[#0F5C5E]" aria-hidden="true" />
            <span>P2 · Végétation NDVI (échantillon)</span>
          </div>
          {ndvi.data?.rows ? (
            <div className="space-y-1.5 text-xs">
              {ndvi.data.rows.slice(0, 5).map((r, i) => (
                <div key={i} className="flex justify-between py-1 border-b border-[#E2DDD2] last:border-0">
                  <span className="text-[#5C5952]">
                    {r.province_name ?? r.province_code ?? '—'} ({r.period ?? '—'})
                  </span>
                  <span className="font-mono font-medium text-[#1A1917]">
                    {r.ndvi_mean ? Number(r.ndvi_mean).toFixed(3) : '—'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#5C5952]">{ndvi.error ? 'Indisponible' : 'Chargement…'}</div>
          )}
        </div>

        <div className="bg-white border border-[#E2DDD2] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1917]">
            <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <span>P4 · Profils de stress annuel</span>
          </div>
          {annualStress.data?.rows ? (
            <div className="space-y-1.5 text-xs">
              {annualStress.data.rows.slice(0, 5).map((r, i) => (
                <div key={i} className="flex justify-between py-1 border-b border-[#E2DDD2] last:border-0">
                  <span className="text-[#5C5952]">
                    {r.territory_id ?? '—'} · {r.year ?? '—'}
                  </span>
                  <span className="font-mono font-medium text-[#1A1917]">
                    {r.n_stress ?? '—'} / {r.n_months ?? '—'} mois
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#5C5952]">{annualStress.error ? 'Indisponible' : 'Chargement…'}</div>
          )}
        </div>

        <div className="bg-white border border-[#E2DDD2] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1A1917]">
            <TrendingUp className="w-4 h-4 text-[#0F5C5E]" aria-hidden="true" />
            <span>P9 · Scénarios synthétiques</span>
          </div>
          {scenarios.data?.rows ? (
            <div className="space-y-1.5 text-xs">
              {scenarios.data.rows.slice(0, 5).map((r, i) => (
                <div key={i} className="flex justify-between py-1 border-b border-[#E2DDD2] last:border-0">
                  <span className="text-[#5C5952] truncate max-w-[160px]">
                    {r.scenario_id ?? r.scenario ?? `Scénario ${i + 1}`}
                  </span>
                  <span className="font-mono font-medium text-[#0F5C5E]">
                    {r.status ?? 'synthétique'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-[#5C5952]">{scenarios.error ? 'Indisponible' : 'Chargement…'}</div>
          )}
        </div>
      </div>
    </section>
  );
};
