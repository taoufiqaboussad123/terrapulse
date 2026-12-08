import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Database, Layers, MapPin, Table as TableIcon } from 'lucide-react';
import { RealBasemapStyle, RealLeafletMap, RealMapMarker } from './RealLeafletMap';
import { WaMvpWorkspaces } from './WaMvpWorkspaces';

interface WaModule {
  id: string;
  name: string;
  visible_in_mvp: boolean;
  operational_validation: boolean;
  limitation: string;
}

interface WaViewMeta {
  view_id: string;
  module: string;
  visualization: string;
  status: string;
  path: string;
  columns: string[];
  available: boolean;
}

interface WaRegistryResponse {
  operational_validation: boolean;
  modules: WaModule[];
  views: WaViewMeta[];
}

interface WaViewDataResponse {
  view_id: string;
  module: string;
  visualization: string;
  status: string;
  columns?: string[];
  total_rows?: number;
  offset?: number;
  limit?: number;
  rows?: Record<string, string | null>[];
  geojson?: GeoJSON.FeatureCollection;
}

export const WaMvpExplorerView: React.FC<{ decisionOnly?: boolean }> = ({ decisionOnly = false }) => {
  const [registry, setRegistry] = useState<WaRegistryResponse | null>(null);
  const [registryStatus, setRegistryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [activeModuleId, setActiveModuleId] = useState<string>('P1');
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [viewData, setViewData] = useState<WaViewDataResponse | null>(null);
  const [viewStatus, setViewStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [territoryFilter, setTerritoryFilter] = useState<string>('');
  const [basemap, setBasemap] = useState<RealBasemapStyle>('dark');
  const [viewMode, setViewMode] = useState<'workspaces' | 'raw'>('workspaces');
  const showRawView = !decisionOnly && viewMode === 'raw';

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/wa-mvp/registry', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data: WaRegistryResponse = await res.json();
        if (!controller.signal.aborted) {
          setRegistry(data);
          setRegistryStatus('ready');
          const firstP1 = data.views.find((v) => v.module === 'P1' && v.available) ?? data.views[0];
          if (firstP1) setActiveViewId(firstP1.view_id);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegistryStatus('error');
      });
    return () => controller.abort();
  }, []);

  const moduleViews = useMemo(
    () => (registry?.views ?? []).filter((v) => v.module === activeModuleId),
    [registry, activeModuleId]
  );

  const activeModule = useMemo(
    () => (registry?.modules ?? []).find((m) => m.id === activeModuleId) ?? null,
    [registry, activeModuleId]
  );

  useEffect(() => {
    if (!showRawView || !activeViewId) return;
    const controller = new AbortController();
    setViewStatus('loading');
    const params = new URLSearchParams({ limit: '100', offset: '0' });
    if (territoryFilter.trim()) params.set('territory_id', territoryFilter.trim());
    fetch(`/api/wa-mvp/views/${encodeURIComponent(activeViewId)}?${params}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data: WaViewDataResponse = await res.json();
        if (!controller.signal.aborted) {
          setViewData(data);
          setViewStatus('ready');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setViewData(null);
          setViewStatus('error');
        }
      });
    return () => controller.abort();
  }, [showRawView, activeViewId, territoryFilter]);

  const mapMarkers = useMemo<RealMapMarker[]>(() => {
    if (!viewData?.geojson?.features) return [];
    const out: RealMapMarker[] = [];
    for (let i = 0; i < Math.min(300, viewData.geojson.features.length); i++) {
      const feat = viewData.geojson.features[i];
      if (feat.geometry?.type !== 'Point') continue;
      const [lng, lat] = feat.geometry.coordinates;
      const props = (feat.properties ?? {}) as Record<string, unknown>;
      const pid = String(props.point_id ?? props.id ?? i);
      out.push({
        id: `wa-pt-${pid}-${i}`,
        latLng: [lat, lng],
        color: '#38BDF8',
        radiusPx: 4,
        tooltip: `Point ${pid}`,
      });
    }
    return out;
  }, [viewData]);

  return (
    <main className="water-dashboard min-h-screen bg-[#0A1016] text-[#F2F0EA]">
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8 xl:px-10 space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-5 border-b border-white/10 pb-5">
        <div>
          <p className="text-xs uppercase tracking-[.2em] text-[#5EEAD4]">Observatoire territorial · Tanger–Tétouan–Al Hoceïma</p>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl">
            Eau et agriculture
          </h1>
          <p className="text-sm text-[#AAB6C4] mt-1">
            Données historiques et résultats expérimentaux sur les ressources en eau et l’agriculture.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!decisionOnly && (
            <div className="inline-flex rounded-lg border border-[#ffffff1a] bg-[#0A1016] p-1">
              <button
                onClick={() => setViewMode('workspaces')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                  viewMode === 'workspaces'
                    ? 'bg-[#0F5C5E] text-white shadow-sm'
                    : 'text-[#AAB6C4] hover:text-[#F2F0EA]'
                }`}
              >
                Espaces Décisionnels (5)
              </button>
              <button
                onClick={() => setViewMode('raw')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                  viewMode === 'raw'
                    ? 'bg-[#0F5C5E] text-white shadow-sm'
                    : 'text-[#AAB6C4] hover:text-[#F2F0EA]'
                }`}
              >
                Explorateur Brut (48 vues)
              </button>
            </div>
          )}
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[#2C2114] text-[#FDE68A] border border-[#FBBF24]/30">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Résultats expérimentaux</span>
          </span>
        </div>
      </header>

      {registryStatus === 'error' && (
        <div className="p-4 rounded-xl border border-[#FBBF24]/30 bg-[#2C2114] text-sm text-[#FDE68A]">
          Impossible de charger <code>/api/wa-mvp/registry</code>. Vérifiez que le backend est démarré.
        </div>
      )}

      {registryStatus === 'loading' && (
        <div className="p-6 rounded-xl border border-[#ffffff1a] bg-[#0D151D] text-sm text-[#AAB6C4]">
          Chargement du registre des 9 modules…
        </div>
      )}

      {registry && !showRawView && (
        <WaMvpWorkspaces
          viewsMeta={registry.views}
          territoryFilter={territoryFilter}
          onTerritoryFilterChange={setTerritoryFilter}
          onInspectRawView={decisionOnly ? undefined : (viewId, moduleId) => {
            setActiveModuleId(moduleId);
            setActiveViewId(viewId);
            setViewMode('raw');
          }}
        />
      )}

      {registry && showRawView && (
        <>
          {/* 9 Module Tabs */}
          <div className="flex flex-wrap gap-2">
            {registry.modules.map((mod) => {
              const active = mod.id === activeModuleId;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setActiveModuleId(mod.id);
                    const first =
                      registry.views.find((v) => v.module === mod.id && v.available) ??
                      registry.views.find((v) => v.module === mod.id);
                    setActiveViewId(first?.view_id ?? null);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F5C5E] text-white border-[#0F5C5E]'
                      : 'bg-[#0D151D] text-[#F2F0EA] border-[#ffffff1a] hover:border-[#0F5C5E]'
                  }`}
                >
                  <span className="font-mono font-semibold mr-1.5">{mod.id}</span>
                  <span>{mod.name}</span>
                </button>
              );
            })}
          </div>

          {activeModule && (
            <div className="p-4 rounded-xl bg-[#0D151D] border border-[#ffffff1a] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#F2F0EA]">
                <Layers className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
                <span>
                  <strong>{activeModule.id} — {activeModule.name} :</strong> {activeModule.limitation}
                </span>
              </div>
              <span className="font-mono text-[#AAB6C4]">{moduleViews.length} vues</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Views List */}
            <aside className="lg:col-span-4 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#AAB6C4] pb-2 border-b border-[#ffffff1a]">
                Vues du module {activeModuleId}
              </div>
              <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                {moduleViews.map((v) => {
                  const isSel = v.view_id === activeViewId;
                  return (
                    <button
                      key={v.view_id}
                      type="button"
                      onClick={() => setActiveViewId(v.view_id)}
                      className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-[#0F5C5E]/10 border-[#0F5C5E] text-[#F2F0EA]'
                          : 'bg-[#0A1016] border-[#ffffff1a] hover:border-[#0F5C5E]/50 text-[#F2F0EA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold">{v.view_id}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#0D151D] border border-[#ffffff1a] text-[10px] text-[#AAB6C4]">
                          {v.visualization}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#AAB6C4] mt-1 flex items-center justify-between">
                        <span>{v.status}</span>
                        {!v.available && <span className="text-[#FBBF24] font-medium">Indisponible</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* View Content */}
            <section className="lg:col-span-8 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#ffffff1a]">
                <div className="flex items-center gap-2">
                  {viewData?.geojson ? (
                    <MapPin className="w-4 h-4 text-[#5EEAD4]" aria-hidden="true" />
                  ) : (
                    <TableIcon className="w-4 h-4 text-[#5EEAD4]" aria-hidden="true" />
                  )}
                  <h2 className="font-mono text-base font-semibold text-[#F2F0EA]">
                    {activeViewId ?? '—'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={territoryFilter}
                    onChange={(e) => setTerritoryFilter(e.target.value)}
                    placeholder="Filtrer territory_id…"
                    className="px-2.5 py-1 text-xs rounded-md border border-[#ffffff1a] bg-[#0A1016] text-[#F2F0EA]"
                  />
                </div>
              </div>

              {viewStatus === 'loading' && (
                <div className="text-xs text-[#AAB6C4] py-8 text-center">Chargement de la vue…</div>
              )}

              {viewStatus === 'error' && (
                <div className="p-4 rounded-lg bg-[#2C2114] border border-[#FBBF24]/25 text-xs text-[#FDE68A]">
                  Fichier source indisponible pour <code>{activeViewId}</code>.
                </div>
              )}

              {viewStatus === 'ready' && viewData?.geojson && (
                <div className="rounded-lg overflow-hidden border border-[#ffffff1a]">
                  <RealLeafletMap
                    zoomedProvince={null}
                    onSelectProvince={() => {}}
                    basemapStyle={basemap}
                    onChangeBasemapStyle={setBasemap}
                    markers={mapMarkers}
                    heightClass="h-[460px]"
                  />
                </div>
              )}

              {viewStatus === 'ready' && viewData?.rows && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#AAB6C4]">
                    <span className="inline-flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {viewData.rows.length} lignes affichées sur {viewData.total_rows}
                      </span>
                    </span>
                    <span className="font-mono">{viewData.status}</span>
                  </div>
                  <div className="overflow-x-auto border border-[#ffffff1a] rounded-lg max-h-[440px]">
                    <table className="min-w-full text-xs text-left">
                      <thead className="bg-[#0A1016] border-b border-[#ffffff1a] sticky top-0">
                        <tr>
                          {(viewData.columns ?? []).map((col) => (
                            <th key={col} className="px-3 py-2 font-mono font-semibold text-[#F2F0EA] whitespace-nowrap">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ffffff1a]">
                        {viewData.rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-[#0A1016]">
                            {(viewData.columns ?? []).map((col) => (
                              <td key={col} className="px-3 py-1.5 font-mono text-[#F2F0EA] whitespace-nowrap">
                                {row[col] ?? <span className="text-[#9AA5B4]">—</span>}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}
      </div>
    </main>
  );
};
