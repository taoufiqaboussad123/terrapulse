import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Compass,
  Info,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PROVINCES, ProvinceId } from '../data/ttaData';
import {
  COMMUNE_BUILDINGS_PROFILES,
  CommuneBuildingsProfile,
  OvertureBuildingSample,
  OverturePlaceSample,
  PROVINCE_GHSL_SUMMARIES,
  REGIONAL_OVERTURE_SUMMARY,
  ScenarioHorizon,
} from '../data/buildingsRegistryData';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import { growthUrl, useTerritorialResults, type GrowthResponse, type GrowthRow } from '../hooks/useTerritorialResults';
import { useProvinceZoom } from '../hooks/useProvinceZoom';
import { parcelCoordToLatLng } from '../utils/geoProjection';
import {
  MapViewType,
  RealBasemapStyle,
  RealLeafletMap,
  territoryIds,
} from './RealLeafletMap';

interface BuildingsMapWorkspaceProps {
  initialCommuneId?: string;
  mapType?: MapViewType;
  realBasemap?: RealBasemapStyle;
  onChangeRealBasemap?: (style: RealBasemapStyle) => void;
}

function formatConfidence(conf: number | null): string {
  if (conf === null) return 'Confiance non renseignée';
  return `Confiance ${formatNumberFr(conf, 2)}`;
}

function GrowthSummary({ row }: { row: GrowthRow }) {
  const hectares = (value: number | null) => value == null ? 'Indisponible' : formatNumberFr(value, 1) + ' ha';
  return (
    <dl className="bg-[#070C12] border border-white/10 rounded-lg p-3 space-y-1 text-xs">
      <div className="font-medium text-[#F2F0EA]">{row.name}</div>
      {[
        ['Surfaces nouvellement urbanisées', row.new_urban_ha],
        ['Terres végétalisées potentiellement exposées', row.green_at_risk_ha],
        ['Dont terres cultivées', row.cropland_at_risk_ha],
      ].map(([label, value]) => (
        <div key={String(label)} className="flex justify-between gap-3 text-[#CBD5E1]">
          <dt>{label}</dt><dd>{hectares(typeof value === 'number' ? value : null)}</dd>
        </div>
      ))}
    </dl>
  );
}

export const BuildingsMapWorkspace: React.FC<BuildingsMapWorkspaceProps> = ({
  initialCommuneId,
  mapType = 'polygon',
  realBasemap = 'dark',
  onChangeRealBasemap,
}) => {
  const [localBasemap, setLocalBasemap] = useState<RealBasemapStyle>(realBasemap);
  const effectiveBasemap = onChangeRealBasemap ? realBasemap : localBasemap;
  const handleBasemapChange = onChangeRealBasemap ?? setLocalBasemap;
  const [selectedCommuneId, setSelectedCommuneId] = useState<string>(
    initialCommuneId && COMMUNE_BUILDINGS_PROFILES.some((c) => c.id === initialCommuneId)
      ? initialCommuneId
      : 'c-gzenaya'
  );
  const [mapZoomMode, setMapZoomMode] = useState<'regional' | 'parcel'>('regional');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scenarioHorizon, setScenarioHorizon] = useState<ScenarioHorizon>('2030');
  const [showScenarioOverlay, setShowScenarioOverlay] = useState<boolean>(true);
  const [sideTab, setSideTab] = useState<'overture' | 'ghsl' | 'scenarios'>('overture');
  const [ghslScale, setGhslScale] = useState<'commune' | 'province' | 'region'>('commune');
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  const {
    zoomedProvince,
    zoomIntoProvince,
    zoomOutToRegion,
  } = useProvinceZoom({ enabled: mapZoomMode === 'regional' });

  const activeCommune: CommuneBuildingsProfile = useMemo(() => {
    return (
      COMMUNE_BUILDINGS_PROFILES.find((c) => c.id === selectedCommuneId) ??
      COMMUNE_BUILDINGS_PROFILES[0]
    );
  }, [selectedCommuneId]);

  const focusProvince = mapZoomMode === 'parcel' ? activeCommune.province : zoomedProvince;
  const outlookGeoId = focusProvince ? territoryIds[focusProvince] : 'ma:01';
  const liveScenario = scenarioHorizon === '2030' ? 'trend_2030' : 'trend_2040';
  const regionOutlook = useTerritorialResults<GrowthResponse>(growthUrl('region', scenarioHorizon));
  const provinceOutlook = useTerritorialResults<GrowthResponse>(focusProvince ? growthUrl('province', scenarioHorizon) : null);
  const communeOutlook = useTerritorialResults<GrowthResponse>(growthUrl('commune', scenarioHorizon));
  const [outlookCommuneId, setOutlookCommuneId] = useState('');
  const regionRow = regionOutlook.data?.outlook.find((row) => row.geo_id === 'ma:01');
  const outlookRow = focusProvince ? provinceOutlook.data?.outlook.find((row) => row.geo_id === outlookGeoId) : regionRow;
  const outlookLoading = focusProvince ? provinceOutlook.loading : regionOutlook.loading;
  const communes = communeOutlook.data?.outlook ?? [];
  const exposedCommunes = communes.filter((row) => (row.green_at_risk_ha ?? 0) > 0)
    .sort((a, b) => (b.green_at_risk_ha ?? 0) - (a.green_at_risk_ha ?? 0) || a.name.localeCompare(b.name, 'fr'))
    .slice(0, 6);
  const communeRow = communes.find((row) => row.geo_id === outlookCommuneId);
  const chooseOutlookCommune = (row: GrowthRow) => {
    setOutlookCommuneId(row.geo_id);
    setSideTab('scenarios');
    const province = PROVINCES.find(({ id }) => row.geo_id.startsWith(territoryIds[id] + '.'));
    if (province) handleZoomProvince(province.id);
  };

  const activeProvinceMeta = PROVINCES.find((p) => p.id === activeCommune.province)!;
  const activeProvinceGhsl = PROVINCE_GHSL_SUMMARIES[activeCommune.province];

  // Filter buildings & nearby places inside selected commune by search query
  const filteredBuildings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCommune.sampleBuildings.filter((b) => {
      if (
        q !== '' &&
        !b.label.toLowerCase().includes(q) &&
        !activeCommune.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeCommune, searchQuery]);

  const filteredPlaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCommune.samplePlaces.filter((p) => {
      if (
        q !== '' &&
        !p.name.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q) &&
        !activeCommune.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeCommune, searchQuery]);

  const activeBuilding: OvertureBuildingSample | null =
    filteredBuildings.find((b) => b.id === selectedBuildingId) ?? filteredBuildings[0] ?? null;
  const activePlace: OverturePlaceSample | null =
    filteredPlaces.find((p) => p.id === selectedPlaceId) ?? null;

  const handleSelectCommune = (id: string) => {
    setSelectedCommuneId(id);
    setSelectedBuildingId(null);
    setSelectedPlaceId(null);
  };

  const handleZoomProvince = (provId: ProvinceId) => {
    setMapZoomMode('regional');
    zoomIntoProvince(provId);
    if (activeCommune.province !== provId) {
      const provCommune = COMMUNE_BUILDINGS_PROFILES.find((c) => c.province === provId);
      if (provCommune) handleSelectCommune(provCommune.id);
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setShowScenarioOverlay(true);
    setScenarioHorizon('2030');
    setMapZoomMode('regional');
    zoomOutToRegion();
  };

  return (
    <div className="space-y-4">
      {/* Top Filter & Mode Control Bar */}
      <div className="bg-[#0D151D] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
            <Building2 className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            <span>
              Overture Maps · Empreintes et lieux · Croissance urbaine GHSL
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Map Zoom Toggle: Regional GHSL vs Overture Parcel Footprints */}
            <div className="flex items-center gap-1 bg-[#070C12] border border-white/10 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setMapZoomMode('regional')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mapZoomMode === 'regional'
                    ? 'bg-[#0F5C5E] text-white'
                    : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                }`}
              >
                <ZoomOut className="w-3 h-3" aria-hidden="true" />
                <span>Vue régionale GHSL</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMapZoomMode('parcel');
                  setSideTab('overture');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mapZoomMode === 'parcel'
                    ? 'bg-[#0F5C5E] text-white'
                    : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                }`}
              >
                <ZoomIn className="w-3 h-3" aria-hidden="true" />
                <span>Zoom empreintes Overture</span>
              </button>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-[#9AA5B4] hover:text-[#F2F0EA] bg-[#070C12] border border-white/10 rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Réinitialiser</span>
            </button>
          </div>
        </div>

        {/* Row 2: Search, Commune Selector, Future Scenario 2030 vs 2040 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10 text-xs">
          <div>
            <label htmlFor="bld-search" className="block text-[11px] text-[#9AA5B4] mb-1">
              Rechercher un bâtiment ou un lieu (POI)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2" aria-hidden="true" />
              <input
                id="bld-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ex. entrepôt, pharmacie, Medhub..."
                className="w-full bg-[#070C12] border border-white/15 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#F2F0EA] placeholder-[#64748B] focus:outline-none focus:border-[#5EEAD4]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="bld-commune" className="block text-[11px] text-[#9AA5B4] mb-1">
              Commune ou agglomération étudiée
            </label>
            <select
              id="bld-commune"
              value={selectedCommuneId}
              onChange={(e) => handleSelectCommune(e.target.value)}
              className="w-full bg-[#070C12] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F2F0EA] focus:outline-none focus:border-[#5EEAD4]"
            >
              {COMMUNE_BUILDINGS_PROFILES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.growthMode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[11px] text-[#9AA5B4] mb-1">
              Scénario futur modélisé (terres affectées)
            </span>
            <div className="flex items-center gap-1.5">
              <div className="flex flex-1 items-center gap-1 bg-[#070C12] border border-white/15 rounded-md p-0.5">
                {(['2030', '2040'] as ScenarioHorizon[]).map((hz) => (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => {
                      setScenarioHorizon(hz);
                      setShowScenarioOverlay(true);
                    }}
                    className={`flex-1 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                      scenarioHorizon === hz && showScenarioOverlay
                        ? 'bg-[#B45309] text-white'
                        : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    Scénario {hz}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowScenarioOverlay((s) => !s)}
                className={`px-2.5 py-1.5 text-[11px] rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showScenarioOverlay
                    ? 'bg-[#2B2112] border-[#F59E0B] text-[#FBBF24]'
                    : 'bg-[#070C12] border-white/10 text-[#9AA5B4]'
                }`}
              >
                {showScenarioOverlay ? 'Calque actif' : 'Masqué'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Spatial Canvas (Left) + 3-Tab Analytical Inspector (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Spatial Canvas */}
        <div className="lg:col-span-7 xl:col-span-8 relative rounded-xl border border-white/10 bg-[#070C12] overflow-hidden flex flex-col justify-between">
          {/* Top Provenance & Summary Readout */}
          <div className="p-4 border-b border-white/10 bg-[#0A1016]/90 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs">
              <div className="text-[#5EEAD4] font-medium">
                {activeCommune.name} · {activeProvinceMeta.name} · {activeCommune.growthMode}
              </div>
              <div className="text-[#CBD5E1] tabular-nums">
                Overture Maps ·{' '}
                <span className="text-[#FBBF24]">
                  Détection automatisée majoritaire · Date d&apos;observation inconnue
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {mapZoomMode === 'regional' && zoomedProvince ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={zoomOutToRegion}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[#070C12] text-[#E2E8F0] hover:border-[#5EEAD4] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                    <span>Vue régionale</span>
                  </button>
                </div>
              ) : mapZoomMode === 'regional' ? (
                <span className="text-[11px] text-[#5EEAD4]">
                  Cliquez une province pour voir le détail
                </span>
              ) : null}

                <div className="text-xs text-[#CBD5E1] tabular-nums text-right">
                  <p>
                    Projection {scenarioHorizon} ·{' '}
                    {outlookRow?.name ??
                      (focusProvince ? activeProvinceMeta.name : 'Ensemble TTA (8 provinces)')}
                  </p>
                  {outlookRow ? (
                    <p>{outlookRow.new_urban_ha == null ? 'Surface à urbaniser indisponible' : formatIntegerFr(outlookRow.new_urban_ha) + ' ha à urbaniser'}
                      {outlookRow.green_at_risk_ha != null && ' · ' + formatIntegerFr(outlookRow.green_at_risk_ha) + ' ha d’espaces verts exposés'}
                      {outlookRow.cropland_at_risk_ha != null && ' · ' + formatNumberFr(outlookRow.cropland_at_risk_ha, 1) + ' ha de cultures exposées'}
                    </p>
                  ) : (
                    <p>{outlookLoading ? 'Chargement…' : 'Projection indisponible'}</p>
                  )}
                </div>
            </div>
          </div>

          {/* Canvas Switch: Regional/Provincial GHSL + 100 m + Scenarios OR Parcel-Level Overture Footprints */}
          {mapZoomMode === 'regional' ? (
            <div className="relative">
                <RealLeafletMap
                  zoomedProvince={zoomedProvince}
                  showBasemap={mapType === 'real'}
                  showCommuneBoundaries
                  overture={{ scenario: showScenarioOverlay ? liveScenario : undefined }}
                  onSelectProvince={handleZoomProvince}
                  basemapStyle={effectiveBasemap}
                  onChangeBasemapStyle={handleBasemapChange}
                  showProvinceLabels={!zoomedProvince}
                  heightClass="h-[460px] sm:h-[520px]"
                />
              {/* Quick action button to zoom directly into selected commune footprints */}
              <div className="absolute top-3 right-3 z-[450]">
                <button
                  type="button"
                  onClick={() => {
                    setMapZoomMode('parcel');
                    setSideTab('overture');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0D151D]/95 border border-[#2DD4BF]/50 text-[#5EEAD4] hover:bg-[#0F5C5E] hover:text-white rounded-md transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Inspecter empreintes · {activeCommune.name.split(' (')[0]}</span>
                </button>
              </div>
            </div>
          ) : (
            /* PARCEL ZOOM VIEW: Overture Building Footprints & Nearby Places */
            <div className="relative flex-1 flex flex-col justify-between bg-[#080F16]">
              <div className="px-4 py-2.5 bg-[#0B131C] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#CBD5E1]">
                  Extrait parcellaire Overture : <strong className="text-[#F2F0EA]">{activeCommune.microContextLabel}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setMapZoomMode('regional')}
                  className="inline-flex items-center gap-1 text-[#5EEAD4] hover:underline cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Revenir à la vue régionale</span>
                </button>
              </div>

              <RealLeafletMap
                zoomedProvince={activeCommune.province}
                onSelectProvince={handleZoomProvince}
                basemapStyle={effectiveBasemap}
                onChangeBasemapStyle={handleBasemapChange}
                showBasemap={mapType === 'real'}
                showCommuneBoundaries
                showProvinceLabels={false}
                overture={{ scenario: showScenarioOverlay ? liveScenario : undefined, placeSearch: searchQuery }}
                heightClass="h-[400px] sm:h-[465px]"
                customBounds={[
                  parcelCoordToLatLng(0, 210, activeCommune.x, activeCommune.y),
                  parcelCoordToLatLng(320, 0, activeCommune.x, activeCommune.y),
                ]}
              />
            </div>
          )}

          {/* 8-Province Quick Zoom Bar + Legend Footer */}
          <div className="border-t border-white/10 bg-[#0D151D] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {PROVINCES.map((prov) => (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => handleZoomProvince(prov.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mapZoomMode === 'regional' && zoomedProvince === prov.id
                      ? 'bg-[#0F5C5E] text-white'
                      : 'bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {prov.name}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 text-[#CBD5E1]">
              <span><i className="mr-1 inline-block h-2 w-2 bg-[#FB7185]" />Bâtiments Overture</span>
              {showScenarioOverlay && <span><i className="mr-1 inline-block h-2 w-2 bg-[#A78BFA]" />Projection {scenarioHorizon}</span>}
            </div>
            <span className="text-[#9AA5B4]">
              {mapZoomMode === 'regional' && zoomedProvince
                ? 'Échap ou « Vue régionale » pour dézoomer'
                : 'Cliquez une province'}
            </span>
          </div>

        </div>

        {/* Right: 3-Tab Analytical Panel answering Questions 1–4 */}
        <aside className="lg:col-span-5 xl:col-span-4 bg-[#0D151D] border border-white/10 rounded-xl flex flex-col max-h-[690px]">
          <div className="grid grid-cols-3 border-b border-white/10 p-1 bg-[#070C12] rounded-t-xl shrink-0">
            <button
              type="button"
              onClick={() => setSideTab('overture')}
              className={`py-2 px-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'overture'
                  ? 'bg-[#0F5C5E] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Overture · Bâti &amp; lieux
            </button>
            <button
              type="button"
              onClick={() => setSideTab('ghsl')}
              className={`py-2 px-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'ghsl'
                  ? 'bg-[#0F5C5E] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              GHSL · Croissance
            </button>
            <button
              type="button"
              onClick={() => setSideTab('scenarios')}
              className={`py-2 px-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'scenarios'
                  ? 'bg-[#B45309] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Scénarios {scenarioHorizon}
            </button>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {/* TAB 1: Individual Buildings & Nearby Places (Overture Maps) */}
            {sideTab === 'overture' && (
              <>
                <div className="pb-3 border-b border-white/10 space-y-1.5">
                  <p className="text-[#CBD5E1]">Sur la carte, cliquez un lieu Overture pour consulter sa fiche.</p>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#5EEAD4] font-medium">
                      Fiches illustratives · {activeCommune.setting}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleZoomProvince(activeCommune.province)}
                      className="inline-flex items-center gap-1 text-[#9AA5B4] hover:text-[#5EEAD4] cursor-pointer"
                    >
                      <ZoomIn className="w-3 h-3" aria-hidden="true" />
                      <span>{activeProvinceMeta.name}</span>
                    </button>
                  </div>
                  <h2 className="font-serif text-lg font-medium text-[#F2F0EA] leading-snug">
                    {activeCommune.name}
                  </h2>
                  <div className="grid grid-cols-3 gap-2 pt-1.5 tabular-nums">
                    <div className="bg-[#070C12] border border-white/10 rounded p-2">
                      <div className="text-[10.5px] text-[#9AA5B4]">Empreintes</div>
                      <div className="font-mono text-sm font-medium text-[#F2F0EA]">
                        {formatIntegerFr(activeCommune.overtureBuildingsCount)}
                      </div>
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded p-2">
                      <div className="text-[10.5px] text-[#9AA5B4]">Lieux (POI)</div>
                      <div className="font-mono text-sm font-medium text-[#FBBF24]">
                        {formatIntegerFr(activeCommune.overturePlacesCount)}
                      </div>
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded p-2">
                      <div className="text-[10.5px] text-[#9AA5B4]">Détection auto.</div>
                      <div className="font-mono text-sm font-medium text-[#CBD5E1]">
                        {activeCommune.automatedSharePct}&nbsp;%
                      </div>
                    </div>
                  </div>
                </div>

                {/* Mandatory Provenance Caveat */}
                <div className="bg-[#231B10] border border-[#F59E0B]/40 rounded-md p-3 flex items-start gap-2 text-[11px] text-[#FDE68A]">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <strong>{activeCommune.automatedSharePct}&nbsp;% détection automatisée :</strong>{' '}
                    la date d&apos;observation de l&apos;extrait Overture est inconnue et les attributs
                    (hauteur, niveaux) restent souvent non renseignés.
                  </div>
                </div>

                {/* Selected Building Attributes Inspector */}
                {activeBuilding ? (
                  <div className="bg-[#070C12] border border-white/15 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-[#5EEAD4] font-medium">
                          Empreinte sélectionnée (Overture)
                        </div>
                        <div className="text-sm font-semibold text-[#F2F0EA] mt-0.5">
                          {activeBuilding.label}
                        </div>
                      </div>
                      {/* Miniature Ground Shape Preview */}
                      <svg viewBox="0 0 320 210" className="w-16 h-11 bg-[#0B121A] border border-white/10 rounded shrink-0">
                        <polygon
                          points={activeBuilding.polygonPoints}
                          fill="#2DD4BF"
                          fillOpacity="0.48"
                          stroke="#FFFFFF"
                          strokeWidth="4"
                        />
                      </svg>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-[11px] tabular-nums">
                      <div>
                        <span className="text-[#9AA5B4]">Emprise au sol :</span>{' '}
                        <span className="font-mono text-[#F2F0EA]">
                          {formatIntegerFr(activeBuilding.footprintAreaM2)} m²
                        </span>
                      </div>
                      <div>
                        <span className="text-[#9AA5B4]">Niveaux / hauteur :</span>{' '}
                        <span className="font-mono text-[#CBD5E1]">
                          {activeBuilding.floorsEstimate !== null
                            ? `${activeBuilding.floorsEstimate} niv.`
                            : 'Non renseigné'}{' '}
                          {activeBuilding.heightMeters !== null
                            ? `(${formatNumberFr(activeBuilding.heightMeters, 1)} m)`
                            : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#9AA5B4]">Provenance :</span>{' '}
                        <span className="text-[#E2E8F0]">{activeBuilding.detectionSource}</span>
                      </div>
                      <div>
                        <span className="text-[#9AA5B4]">Date :</span>{' '}
                        <span className="text-[#FBBF24]">{activeBuilding.observationDate}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#070C12] border border-white/10 rounded-lg p-3 text-[#FBBF24]">
                    Aucune empreinte échantillonnée ne correspond à cette recherche dans cet îlot.
                  </div>
                )}

                {/* Switchable Building Footprints List */}
                <div className="space-y-1.5">
                  <div className="font-medium text-[#E2E8F0]">
                    Empreintes cartographiées ({filteredBuildings.length})
                  </div>
                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                    {filteredBuildings.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setSelectedBuildingId(b.id);
                          setMapZoomMode('parcel');
                        }}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          activeBuilding?.id === b.id ? 'bg-[#0F5C5E]/35' : 'hover:bg-white/5'
                        }`}
                      >
                        <div>
                          <div className="font-medium text-[#E2E8F0]">{b.label}</div>
                          <div className="text-[10.5px] text-[#9AA5B4]">
                            {b.detectionSource}
                          </div>
                        </div>
                        <span className="font-mono text-[#CBD5E1] tabular-nums shrink-0">
                          {formatIntegerFr(b.footprintAreaM2)} m²
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Nearby Mapped Places (POIs with Name, Category, Confidence) */}
                <div className="space-y-1.5">
                  <div className="font-medium text-[#E2E8F0]">
                    Lieux et services à proximité ({filteredPlaces.length})
                  </div>
                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                    {filteredPlaces.length > 0 ? (
                      filteredPlaces.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => {
                            setSelectedPlaceId(pl.id);
                            setMapZoomMode('parcel');
                          }}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            activePlace?.id === pl.id ? 'bg-[#2B2112]' : 'hover:bg-white/5'
                          }`}
                        >
                          <div>
                            <div className="font-medium text-[#F2F0EA]">{pl.name}</div>
                            <div className="text-[10.5px] text-[#9AA5B4]">{pl.category}</div>
                          </div>
                          <span
                            className={`font-mono text-[10.5px] tabular-nums shrink-0 ${
                              pl.confidence === null ? 'text-[#94A3B8] italic' : 'text-[#5EEAD4]'
                            }`}
                          >
                            {formatConfidence(pl.confidence)}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-2.5 text-[#9AA5B4]">
                        Aucun lieu Overture correspondant à la recherche dans cet extrait.
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: GHSL Change Over Time, Expansion vs Densification & Population */}
            {sideTab === 'ghsl' && (
              <>
                {/* Scale Switcher: Commune vs Province vs Region */}
                <div className="flex items-center gap-1 p-1 bg-[#070C12] border border-white/10 rounded-lg">
                  {(
                    [
                      { id: 'commune', label: 'Commune' },
                      { id: 'province', label: 'Province' },
                      { id: 'region', label: 'Région TTA' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setGhslScale(sc.id)}
                      className={`flex-1 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        ghslScale === sc.id
                          ? 'bg-[#0F5C5E] text-white'
                          : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                      }`}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>

                {/* Surface & Volume Summary at Chosen Geographic Scale */}
                <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2 tabular-nums">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#5EEAD4] font-medium">
                      Surface &amp; volume bâtis GHSL ·{' '}
                      {ghslScale === 'commune'
                        ? activeCommune.name
                        : ghslScale === 'province'
                        ? activeProvinceMeta.name
                        : 'Ensemble TTA (8 provinces)'}
                    </span>
                  </div>

                  {ghslScale === 'commune' && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Surface bâtie 2015 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatIntegerFr(activeCommune.ghslSeries[1].builtSurfaceHa)} →{' '}
                          {formatIntegerFr(activeCommune.ghslSeries[3].builtSurfaceHa)} ha
                        </div>
                        <div className="font-mono text-[11px] text-[#5EEAD4]">
                          +{formatNumberFr(activeCommune.surfaceGrowth2015_2025Pct)}&nbsp;%
                        </div>
                      </div>
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Volume bâti 2015 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatNumberFr(activeCommune.ghslSeries[1].builtVolumeMm3, 1)} →{' '}
                          {formatNumberFr(activeCommune.ghslSeries[3].builtVolumeMm3, 1)} Mm³
                        </div>
                        <div className="font-mono text-[11px] text-[#FBBF24]">
                          +{formatNumberFr(activeCommune.volumeGrowth2015_2025Pct)}&nbsp;%
                        </div>
                      </div>
                    </div>
                  )}

                  {ghslScale === 'province' && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Surface bâtie 2015 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatIntegerFr(activeProvinceGhsl.builtSurface2015Ha)} →{' '}
                          {formatIntegerFr(activeProvinceGhsl.builtSurface2025Ha)} ha
                        </div>
                        <div className="font-mono text-[11px] text-[#5EEAD4]">
                          +
                          {formatNumberFr(
                            ((activeProvinceGhsl.builtSurface2025Ha -
                              activeProvinceGhsl.builtSurface2015Ha) /
                              activeProvinceGhsl.builtSurface2015Ha) *
                              100
                          )}
                          &nbsp;%
                        </div>
                      </div>
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Volume bâti 2015 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatNumberFr(activeProvinceGhsl.builtVolume2015Mm3, 1)} →{' '}
                          {formatNumberFr(activeProvinceGhsl.builtVolume2025Mm3, 1)} Mm³
                        </div>
                        <div className="font-mono text-[11px] text-[#FBBF24]">
                          Pop. 2014–24 : +{formatNumberFr(activeProvinceGhsl.popChange2014_2024Pct)}&nbsp;%
                        </div>
                      </div>
                    </div>
                  )}

                  {ghslScale === 'region' && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Surface bâtie 2000 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatIntegerFr(REGIONAL_OVERTURE_SUMMARY.ghslBuiltSurface2000Ha)} →{' '}
                          {formatIntegerFr(REGIONAL_OVERTURE_SUMMARY.ghslBuiltSurface2025Ha)} ha
                        </div>
                        <div className="font-mono text-[11px] text-[#5EEAD4]">
                          +21,9 % depuis 2015
                        </div>
                      </div>
                      <div>
                        <div className="text-[#9AA5B4] text-[11px]">Volume bâti 2015 → 2025</div>
                        <div className="font-mono text-sm text-[#F2F0EA]">
                          {formatNumberFr(REGIONAL_OVERTURE_SUMMARY.ghslBuiltVolume2015Mm3, 1)} →{' '}
                          {formatNumberFr(REGIONAL_OVERTURE_SUMMARY.ghslBuiltVolume2025Mm3, 1)} Mm³
                        </div>
                        <div className="font-mono text-[11px] text-[#FBBF24]">
                          +29,1 % en volume
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Question 3: Expansion vs Densification */}
                <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#E2E8F0]">
                      Étalement vs densification (2015–2025)
                    </span>
                    <span
                      className={`font-semibold text-[11px] ${
                        activeCommune.growthMode === 'Étalement périphérique'
                          ? 'text-[#FB923C]'
                          : activeCommune.growthMode === 'Densification intra-urbaine'
                          ? 'text-[#5EEAD4]'
                          : 'text-[#38BDF8]'
                      }`}
                    >
                      {activeCommune.growthMode}
                    </span>
                  </div>

                  {/* Stacked Proportion Bar */}
                  <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-white/10">
                    <div
                      className="bg-[#2DD4BF] h-full"
                      style={{ width: `${activeCommune.infillSharePct}%` }}
                      title={`Densification intra-urbaine : ${activeCommune.infillSharePct} %`}
                    />
                    <div
                      className="bg-[#FB923C] h-full"
                      style={{ width: `${activeCommune.outwardSharePct}%` }}
                      title={`Étalement vers l'extérieur : ${activeCommune.outwardSharePct} %`}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] tabular-nums">
                    <span className="text-[#5EEAD4]">
                      Densification interne : {activeCommune.infillSharePct}&nbsp;%
                    </span>
                    <span className="text-[#FB923C]">
                      Étalement externe : {activeCommune.outwardSharePct}&nbsp;%
                    </span>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-start gap-2 text-[11px] text-[#CBD5E1]">
                    <Compass className="w-3.5 h-3.5 text-[#5EEAD4] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <span className="text-[#9AA5B4]">Direction d&apos;expansion : </span>
                      {activeCommune.expansionDirection}
                    </div>
                  </div>
                </div>

                {/* Population alongside Built-Up Growth (2000–2025) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#E2E8F0]">
                      Bâti GHSL &amp; population (séries disponibles)
                    </span>
                    <span className="text-[10.5px] font-mono text-[#FBBF24] tabular-nums">
                      Pop. : +{formatNumberFr(activeCommune.populationGrowth2014_2024Pct)}&nbsp;%
                    </span>
                  </div>

                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10 tabular-nums">
                    {activeCommune.ghslSeries.map((pt) => (
                      <div
                        key={pt.year}
                        className="px-3 py-2 grid grid-cols-4 gap-2 items-center text-[11px]"
                      >
                        <span className="font-mono font-semibold text-[#F2F0EA]">{pt.year}</span>
                        <span className="font-mono text-[#5EEAD4] text-right">
                          {formatIntegerFr(pt.builtSurfaceHa)} ha
                        </span>
                        <span className="font-mono text-[#CBD5E1] text-right">
                          {formatNumberFr(pt.builtVolumeMm3, 1)} Mm³
                        </span>
                        <span
                          className={`font-mono text-right ${
                            pt.populationEst === null ? 'text-[#64748B] italic' : 'text-[#FBBF24]'
                          }`}
                        >
                          {pt.populationEst !== null
                            ? `${formatIntegerFr(Math.round(pt.populationEst / 1000))} k hab.`
                            : 'Non alignée'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {sideTab === 'scenarios' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#FDE68A]">
                  Scénario de tendance {scenarioHorizon}. Le rythme d’urbanisation 2000–2020 est prolongé. Résultat de recherche, en hectares de cellules urbanisées.
                </p>
                <label className="flex flex-col gap-1 text-xs text-[#CBD5E1]">
                  Commune du scénario
                  <select value={outlookCommuneId} onChange={(event) => {
                    const row = communes.find(({ geo_id }) => geo_id === event.target.value);
                    if (row) chooseOutlookCommune(row);
                    else setOutlookCommuneId('');
                  }} className="rounded border border-white/15 bg-[#070C12] p-2">
                    <option value="">Sélectionner une commune</option>
                    {[...communes].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((row) => (
                      <option key={row.geo_id} value={row.geo_id}>{row.name}</option>
                    ))}
                  </select>
                </label>
                {communeRow && <GrowthSummary row={communeRow} />}
                {regionRow && <GrowthSummary row={regionRow} />}
                {!regionRow && <p className="text-xs text-[#9AA5B4]">{regionOutlook.loading ? 'Chargement…' : 'Projection régionale indisponible.'}</p>}
                <p className="text-[11px] text-[#9AA5B4]">{regionOutlook.data?.source} · {regionOutlook.data?.method_version}</p>
              </div>
            )}
          </div>

          
        </aside>
      </div>

      {/* Bottom Analysis Strip: Urban Sprawl, Cropland Loss & Overture Data Gaps */}
      <div className="bg-[#0D151D] border border-white/10 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h2 className="font-serif text-base sm:text-lg font-medium text-[#F2F0EA]">
              Points de vigilance urbains, fonciers et agricoles
            </h2>
            <p className="text-xs text-[#9AA5B4] mt-0.5">
              Communes classées par surface de terres végétalisées potentiellement exposée au scénario {scenarioHorizon}. Les cultures sont incluses dans ce total.
            </p>
          </div>
        </div>
        {exposedCommunes.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {exposedCommunes.map((row) => (
              <button key={row.geo_id} type="button" onClick={() => chooseOutlookCommune(row)} className="text-left p-3 rounded-lg border border-white/10 bg-[#070C12] hover:border-[#5EEAD4]">
                <span className="flex items-center gap-2 text-sm text-[#F2F0EA]"><AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />{row.name}</span>
                <span className="mt-1 block text-xs text-[#FBBF24]">{formatNumberFr(row.green_at_risk_ha!, 1)} ha de terres végétalisées potentiellement exposées</span>
              </button>
            ))}
          </div>
        ) : <p className="text-xs text-[#9AA5B4]">{communeOutlook.loading ? 'Chargement…' : communeOutlook.data ? 'Aucune commune classable.' : 'Données du scénario indisponibles.'}</p>}
      </div>
    </div>
  );
};
