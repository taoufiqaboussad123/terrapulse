import React, { useMemo, useState } from 'react';
import { territoryIds } from './RealLeafletMap';
import { useEducationMapData } from './useEducationMapData';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Footprints,
  Loader2,
  MapPinOff,
  RotateCcw,
  Search,
  ZoomIn,
} from 'lucide-react';
import { PROVINCES, ProvinceId } from '../data/ttaData';
import { PROVINCE_SERVICES_DATA } from '../data/territorialServicesData';
import {
  COMMUNE_ACCESS_PROFILES,
  SCHOOL_MAPPED_SITES,
  SchoolLevel,
  SchoolMappedSite,
  SchoolSector,
  estimateWalkingTimeMinutes,
} from '../data/educationRegistryData';
import { AccessWatchlist } from './AccessWatchlist';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import { useProvinceZoom } from '../hooks/useProvinceZoom';
import {
  MapViewType,
  RealBasemapStyle,
  RealLeafletMap,
  RealMapCircle,
  RealMapMarker,
} from './RealLeafletMap';

interface EducationMapWorkspaceProps {
  initialCommuneId?: string;
  initialSiteId?: string;
  mapType?: MapViewType;
  realBasemap?: RealBasemapStyle;
  onChangeRealBasemap?: (style: RealBasemapStyle) => void;
}

const LEVEL_FILTERS: ('all' | SchoolLevel)[] = [
  'all',
  'Primaire',
  'Collège',
  'Lycée qualifiant',
];

const SECTOR_FILTERS: ('all' | SchoolSector)[] = ['all', 'Public', 'Privé'];

const WALK_THRESHOLDS = [15, 20, 30, 45];

export const EducationMapWorkspace: React.FC<EducationMapWorkspaceProps> = ({
  initialCommuneId,
  initialSiteId,
  mapType = 'polygon',
  realBasemap = 'dark',
  onChangeRealBasemap,
}) => {
  const [localBasemap, setLocalBasemap] = useState<RealBasemapStyle>(realBasemap);
  const effectiveBasemap = onChangeRealBasemap ? realBasemap : localBasemap;
  const handleBasemapChange = onChangeRealBasemap ?? setLocalBasemap;
  const [levelFilter, setLevelFilter] = useState<'all' | SchoolLevel>('all');
  const [sectorFilter, setSectorFilter] = useState<'all' | SchoolSector>('all');
  const [sharedOnly, setSharedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [walkThresholdMin, setWalkThresholdMin] = useState<number>(20);
  const [referenceCommuneId, setReferenceCommuneId] = useState<string>(
    initialCommuneId || 'c-bab-berred'
  );
  const [selectedSiteId, setSelectedSiteId] = useState<string>(
    initialSiteId || 'site-bab-berred'
  );
  const [sideTab, setSideTab] = useState<'site' | 'access'>('site');
  const [showPop100mLayer, setShowPop100mLayer] = useState<boolean>(true);

  const {
    zoomedProvince,
    zoomedDetail,
    isLoadingDetail,
    animatedViewBox,
    zoomScale,
    zoomIntoProvince,
    zoomOutToRegion,
  } = useProvinceZoom();

  const rosterLevel = levelFilter === 'all' ? ''
    : { Primaire: 'primaire', Collège: 'collégial', 'Lycée qualifiant': 'qualifiant' }[levelFilter];
  const { analysis, cellsVisible, currentAccess, populationRaster, roster, sites, selectedSite, setSiteId } =
    useEducationMapData(zoomedProvince, rosterLevel, sectorFilter === 'all' ? '' : sectorFilter.toLowerCase(), String(walkThresholdMin));
  const calibratedScope = !zoomedProvince || Boolean(territoryIds[zoomedProvince]);
  const hasLiveAnalysis = Boolean(calibratedScope && analysis);
  const hasLiveRoster = Boolean(roster);
  const geographicMap = mapType === 'real' || hasLiveAnalysis || hasLiveRoster;
  const liveSites = sites.filter(({ listings }) =>
    (!sharedOnly || listings.length > 1) && listings.some(({ properties }) =>
      [properties.name, properties.name_ar, properties.address, properties.commune]
        .some((field) => field?.toLowerCase().includes(searchQuery.trim().toLowerCase())),
    ),
  );

  const accessAreaName = zoomedProvince
    ? PROVINCES.find(({ id }) => id === zoomedProvince)?.name
    : 'Tanger–Tétouan–Al Hoceïma';

  const referenceCommune =
    COMMUNE_ACCESS_PROFILES.find((c) => c.id === referenceCommuneId) ??
    COMMUNE_ACCESS_PROFILES[0];

  const evaluatedSites = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SCHOOL_MAPPED_SITES.map((site) => {
      const matchingListings = site.listings.filter((l) => {
        if (levelFilter !== 'all' && l.level !== levelFilter) return false;
        if (sectorFilter !== 'all' && l.sector !== sectorFilter) return false;
        if (
          q !== '' &&
          !l.name.toLowerCase().includes(q) &&
          !l.codeGresa.toLowerCase().includes(q) &&
          !site.commune.toLowerCase().includes(q) &&
          !site.siteName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });

      const passesShared = !sharedOnly || site.listings.length > 1;
      const matches = matchingListings.length > 0 && passesShared;
      const walkMin = estimateWalkingTimeMinutes(referenceCommune, site);

      return {
        site,
        matchingListings,
        matches,
        walkMin,
      };
    });
  }, [levelFilter, sectorFilter, sharedOnly, searchQuery, referenceCommune]);

  const matchingSites = useMemo(() => {
    return evaluatedSites.filter((e) => e.matches).sort((a, b) => a.walkMin - b.walkMin);
  }, [evaluatedSites]);

  const nearestMatch = matchingSites[0] ?? null;

  // Commune walking access stats against matching mapped sites
  const communeWalkStats = useMemo(() => {
    const pool = evaluatedSites.filter((e) => e.matches).map((e) => e.site);
    return COMMUNE_ACCESS_PROFILES.map((commune) => {
      if (pool.length === 0) {
        return {
          commune,
          nearestSite: null as SchoolMappedSite | null,
          walkMin: null as number | null,
          beyondSharePct: 100,
          beyondPop: commune.worldPop2025,
        };
      }

      let bestSite = pool[0];
      let bestMin = estimateWalkingTimeMinutes(commune, bestSite);
      for (let i = 1; i < pool.length; i++) {
        const w = estimateWalkingTimeMinutes(commune, pool[i]);
        if (w < bestMin) {
          bestMin = w;
          bestSite = pool[i];
        }
      }

      const ratio = bestMin / walkThresholdMin;
      let beyondSharePct = 0;
      if (ratio >= 1.5) {
        beyondSharePct = commune.setting === 'Rural' ? 88 : 68;
      } else if (ratio >= 1.0) {
        beyondSharePct = Math.round(42 + (ratio - 1) * 84);
      } else if (ratio >= 0.65) {
        beyondSharePct = Math.round((ratio - 0.55) * 60);
      } else {
        beyondSharePct = commune.setting === 'Rural' ? 14 : 5;
      }
      beyondSharePct = Math.max(0, Math.min(95, beyondSharePct));
      const beyondPop = Math.round((commune.worldPop2025 * beyondSharePct) / 100);

      return {
        commune,
        nearestSite: bestSite,
        walkMin: bestMin,
        beyondSharePct,
        beyondPop,
      };
    }).sort((a, b) => b.beyondSharePct - a.beyondSharePct || b.beyondPop - a.beyondPop);
  }, [evaluatedSites, walkThresholdMin]);

  const totalPopAnalyzed = communeWalkStats.reduce((acc, c) => acc + c.commune.worldPop2025, 0);
  const totalPopBeyond = communeWalkStats.reduce((acc, c) => acc + c.beyondPop, 0);
  const regionalBeyondShare =
    totalPopAnalyzed > 0 ? (totalPopBeyond / totalPopAnalyzed) * 100 : 0;

  const activeSite =
    SCHOOL_MAPPED_SITES.find((s) => s.id === selectedSiteId) ?? SCHOOL_MAPPED_SITES[0];
  const activeProvServices = PROVINCE_SERVICES_DATA[activeSite.province];

  const totalUnlocalizedTTA = Object.values(PROVINCE_SERVICES_DATA).reduce(
    (acc, p) => acc + p.education.unlocalizedCount,
    0
  );

  const handleZoomProvince = (provId: ProvinceId) => {
    zoomIntoProvince(provId);
    const currentRef = COMMUNE_ACCESS_PROFILES.find((c) => c.id === referenceCommuneId);
    if (!currentRef || currentRef.province !== provId) {
      const provCommune = COMMUNE_ACCESS_PROFILES.find((c) => c.province === provId);
      if (provCommune) setReferenceCommuneId(provCommune.id);
    }
    const currentSite = SCHOOL_MAPPED_SITES.find((s) => s.id === selectedSiteId);
    if (!currentSite || currentSite.province !== provId) {
      const provSite = SCHOOL_MAPPED_SITES.find((s) => s.province === provId);
      if (provSite) setSelectedSiteId(provSite.id);
    }
  };

  const resetFilters = () => {
    setLevelFilter('all');
    setSectorFilter('all');
    setSharedOnly(false);
    setSearchQuery('');
    zoomOutToRegion();
  };

  return (
    <div className="space-y-4">
      {/* Top School Filter Bar */}
      <div className="bg-[#0D151D] border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Level Filters */}
            <div className="flex flex-wrap items-center gap-1">
              {LEVEL_FILTERS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    levelFilter === lvl
                      ? 'bg-[#0F5C5E] border-[#2DD4BF] text-white'
                      : 'bg-[#070C12] border-white/10 text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  {lvl === 'all' ? 'Tous niveaux' : lvl}
                </button>
              ))}
            </div>

            {/* Sector Filters */}
            <div className="flex items-center gap-1 border-l border-white/10 pl-2">
              {SECTOR_FILTERS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSectorFilter(sec)}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sectorFilter === sec
                      ? 'bg-[#2B2112] border-[#FBBF24] text-[#FBBF24]'
                      : 'bg-[#070C12] border-white/10 text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  {sec === 'all' ? 'Public + Privé' : sec}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSharedOnly((s) => !s)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sharedOnly
                  ? 'bg-[#162834] border-[#5EEAD4] text-[#5EEAD4]'
                  : 'bg-[#070C12] border-white/10 text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Sites partagés (×2 / ×3) : {sharedOnly ? 'Uniquement' : 'Tous'}
            </button>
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

        {/* Row 2: Search, Reference Commune, Walking Threshold */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10 text-xs">
          <div>
            <label htmlFor="edu-search" className="block text-[11px] text-[#9AA5B4] mb-1">
              Rechercher un établissement, code GRESA ou commune
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2" aria-hidden="true" />
              <input
                id="edu-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ex. Kadi Ayad, Bab Berred, 06412P..."
                className="w-full bg-[#070C12] border border-white/15 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-[#F2F0EA] placeholder-[#64748B] focus:outline-none focus:border-[#5EEAD4]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edu-commune" className="block text-[11px] text-[#9AA5B4] mb-1">
              Commune de départ (marche à pied)
            </label>
            <select
              id="edu-commune"
              value={referenceCommuneId}
              onChange={(e) => setReferenceCommuneId(e.target.value)}
              className="w-full bg-[#070C12] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F2F0EA] focus:outline-none focus:border-[#5EEAD4]"
            >
              {COMMUNE_ACCESS_PROFILES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.setting})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[11px] text-[#9AA5B4] mb-1">
              Seuil de marche à pied (population)
            </span>
            <div className="flex items-center gap-1 bg-[#070C12] border border-white/15 rounded-md p-0.5">
              {WALK_THRESHOLDS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setWalkThresholdMin(t)}
                  className={`flex-1 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    walkThresholdMin === t
                      ? 'bg-[#0F5C5E] text-white'
                      : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  {t}m
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: School Map + 2-Tab Detail Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Dark School Map */}
        <div className="lg:col-span-7 xl:col-span-8 relative rounded-xl border border-white/10 bg-[#070C12] overflow-hidden flex flex-col justify-between">
          {/* Top Readout Banner */}
          <div className="p-4 border-b border-white/10 bg-[#0A1016]/90 flex flex-wrap items-center justify-between gap-3">
            {hasLiveAnalysis && analysis ? (
              <div role="status" className="space-y-1 text-xs text-[#CBD5E1]">
                <div className="font-medium text-[#5EEAD4]">{accessAreaName} · Marche modélisée · WorldPop 2024 calibré RGPH 2024</div>
                <p>{formatIntegerFr(analysis.territory.beyond_population)} habitants au-delà de {walkThresholdMin} min · {formatIntegerFr(analysis.territory.unknown_population - (analysis.territory.fallback_population ?? 0))} sans trajet résolu</p>
                <p className="text-purple-300">{formatIntegerFr(analysis.territory.fallback_population ?? 0)} habitants avec un itinéraire de repli · Accès piéton à vérifier</p>
                <p>{(cellsVisible && showPop100mLayer) ? '100 m : turquoise dans le seuil, orange au-delà, violet pour un accès piéton à vérifier, gris pour un trajet non résolu.' : 'Communes : du turquoise au rouge à mesure que la part au-delà du seuil augmente.'}</p>
                <p>OpenStreetMap · 4,5 km/h · {analysis.local_located_listings}/{analysis.local_roster_listings} inscriptions géolocalisées · Le secteur filtre les marqueurs.</p>
                {analysis.local_located_listings * 2 < analysis.local_roster_listings && (
                  <p className="text-[#FBBF24]">Couverture limitée du registre. Les temps utilisent les écoles géolocalisées.</p>
                )}
              </div>
            ) : calibratedScope && !currentAccess ? (
              <div role="status" className="space-y-1 text-xs text-[#CBD5E1]">
                <div className="font-medium text-[#5EEAD4]">{accessAreaName} · Marche modélisée · WorldPop 2024 calibré RGPH 2024</div>
                <p>Chargement des estimations…</p>
              </div>
            ) : nearestMatch ? (
              <div className="flex items-start gap-2.5 text-xs">
                <Footprints className="w-4 h-4 text-[#5EEAD4] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-[#9AA5B4]">
                    Site scolaire le plus proche depuis <strong className="text-[#F2F0EA]">{referenceCommune.name}</strong> :
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSiteId(nearestMatch.site.id);
                        setSideTab('site');
                      }}
                      className="font-semibold text-[#5EEAD4] hover:underline cursor-pointer text-left"
                    >
                      {nearestMatch.site.siteName}
                    </button>
                    <span className="font-mono text-[#FBBF24] tabular-nums">
                      ~{nearestMatch.walkMin} min à pied (modélisé)
                    </span>
                    <span className="text-[#CBD5E1]">
                      · {nearestMatch.matchingListings.length} unité(s) correspondante(s)
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 text-xs text-[#FBBF24]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold">
                    Aucun site cartographié ne correspond à ce filtre dans l&apos;instantané 2025.
                  </span>
                  <span className="text-[#CBD5E1] ml-1.5">
                    Note : {formatIntegerFr(totalUnlocalizedTTA)} fiches scolaires régionales restent sans coordonnées GPS.
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {zoomedProvince ? (
                <>
                  <button
                    type="button"
                    onClick={zoomOutToRegion}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-[#070C12] text-[#E2E8F0] hover:border-[#5EEAD4] text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                    <span>Vue régionale</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPop100mLayer((s) => !s)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      showPop100mLayer
                        ? 'bg-[#0F5C5E] border-[#2DD4BF] text-white'
                        : 'bg-[#070C12] border-white/10 text-[#9AA5B4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    {hasLiveAnalysis ? 'Accès 100 m' : 'Pop. 100 m'}
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-[#5EEAD4]">
                  Cliquez une province pour zoomer (100 m)
                </span>
              )}
              <div className="text-xs text-[#9AA5B4] tabular-nums">
                <strong className="text-[#F2F0EA] font-mono">{hasLiveRoster ? liveSites.length : matchingSites.length}</strong> sites ·{' '}
                <strong className="text-[#FBBF24] font-mono">
                  {hasLiveAnalysis ? (analysis?.territory.beyond_pct == null ? '—' : formatNumberFr(analysis.territory.beyond_pct) + ' %') : formatNumberFr(regionalBeyondShare) + ' %'}
                </strong>{' '}
                &gt; {walkThresholdMin} min
              </div>
            </div>
          </div>

          {zoomedProvince && isLoadingDetail && (
            <div className="px-4 py-1.5 bg-[#0B1722] border-b border-white/10 flex items-center gap-2 text-[11px] text-[#FBBF24]">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>
                Chargement des sites scolaires et de la densité 100 m ·{' '}
                {PROVINCES.find((p) => p.id === zoomedProvince)?.name}...
              </span>
            </div>
          )}

          {/* SVG School & Walking Access Map OR Real Geographic Leaflet Map */}
          {geographicMap ? (
            <RealLeafletMap
              zoomedProvince={zoomedProvince}
              showBasemap={mapType === 'real'}
              communeAccess={hasLiveAnalysis ? analysis?.communes : undefined}
              showCommuneAccessFill={!(cellsVisible && showPop100mLayer)}
              populationRaster={hasLiveAnalysis && showPop100mLayer ? populationRaster : undefined}
              onSelectProvince={handleZoomProvince}
              basemapStyle={effectiveBasemap}
              onChangeBasemapStyle={handleBasemapChange}
              showProvinceLabels={!zoomedProvince}
              heightClass="h-[460px] sm:h-[520px]"
              cells100m={
                !hasLiveAnalysis && zoomedDetail && showPop100mLayer && !isLoadingDetail
                  ? zoomedDetail.cells100m.map((cell) => ({
                      id: cell.id,
                      x: cell.x,
                      y: cell.y,
                      size: cell.size,
                      fillColor:
                        cell.habPerHa >= 110
                          ? '#5EEAD4'
                          : cell.habPerHa >= 35
                          ? '#14B8A6'
                          : '#0F4C5C',
                      fillOpacity: 0.18 + cell.intensity * 0.34,
                    }))
                  : []
              }
              circles={hasLiveAnalysis ? [] : communeWalkStats
                .filter(({ commune }) => !zoomedProvince || commune.province === zoomedProvince || commune.id === referenceCommuneId)
                .map(({ commune, walkMin, beyondSharePct }): RealMapCircle => {
                  const isOrigin = commune.id === referenceCommuneId;
                  const isWeak = walkMin === null || walkMin > walkThresholdMin;
                  return {
                    id: commune.id,
                    x: commune.x,
                    y: commune.y,
                    radiusMeters: Math.max(2400, Math.sqrt(commune.worldPop2025 / 1200) * 320),
                    fillColor: isWeak ? '#EA580C' : '#10B981',
                    fillOpacity: isWeak ? 0.22 : 0.14,
                    strokeColor: isOrigin ? '#FFFFFF' : isWeak ? '#FB923C' : '#34D399',
                    weight: isOrigin ? 2 : 1.1,
                    dashArray: isOrigin ? undefined : '3 3',
                    label: zoomedProvince && commune.province === zoomedProvince ? commune.name : undefined,
                    tooltip: `${commune.name} (${commune.setting}) · ${
                      walkMin !== null ? `${walkMin} min à pied` : 'aucun site'
                    } · ${beyondSharePct} % > ${walkThresholdMin} min`,
                    onClick: () => setReferenceCommuneId(commune.id),
                  };
                })}
              lines={
                !hasLiveAnalysis && nearestMatch
                  ? [
                      {
                        id: 'nearest-school-vector',
                        points: [
                          [referenceCommune.x, referenceCommune.y],
                          [nearestMatch.site.x, nearestMatch.site.y],
                        ],
                        color: '#FBBF24',
                        weight: 2.2,
                        dashArray: '6 4',
                        midLabel: `${nearestMatch.walkMin} min`,
                      },
                    ]
                  : []
              }
              markers={hasLiveRoster ? liveSites.map(({ id, latLng, listings }): RealMapMarker => ({
                id, latLng, color: '#5EEAD4', radiusPx: id === selectedSite?.id ? 7 : 4,
                badgeText: listings.length > 1 ? '×' + listings.length : undefined,
                onClick: () => { setSiteId(id); setSideTab('site'); },
              })) : evaluatedSites
                .filter((e) => e.matches)
                .map(({ site, matchingListings }): RealMapMarker => {
                  const isSelected = site.id === selectedSiteId;
                  const isShared = site.listings.length > 1;
                  const hasPrivate = matchingListings.some((l) => l.sector === 'Privé');
                  const hasPublic = matchingListings.some((l) => l.sector === 'Public');
                  const isOutsideZoom =
                    Boolean(zoomedProvince) &&
                    site.province !== zoomedProvince &&
                    nearestMatch?.site.id !== site.id;

                  const fillColor =
                    hasPrivate && !hasPublic ? '#FBBF24' : isShared ? '#5EEAD4' : '#38BDF8';

                  return {
                    id: site.id,
                    x: site.x,
                    y: site.y,
                    color: fillColor,
                    strokeColor: hasPrivate && hasPublic ? '#FBBF24' : '#0A1016',
                    shape: 'circle',
                    radiusPx: isShared ? 6.5 : 5,
                    isSelected,
                    opacity: isOutsideZoom ? 0.2 : 1,
                    label:
                      site.siteName.length > 26
                        ? `${site.siteName.slice(0, 24)}…`
                        : site.siteName,
                    showLabel: Boolean(zoomedProvince && site.province === zoomedProvince),
                    badgeText: isShared ? `×${site.listings.length}` : undefined,
                    tooltip: `${site.siteName} · ${site.commune} (${matchingListings.length} unité(s))`,
                    onClick: () => {
                      setSelectedSiteId(site.id);
                      setSideTab('site');
                    },
                  };
                })}
            />
          ) : (
          <svg
            viewBox={`${animatedViewBox[0]} ${animatedViewBox[1]} ${animatedViewBox[2]} ${animatedViewBox[3]}`}
            className="w-full h-[460px] sm:h-[520px] select-none"
            role="img"
            aria-label="Carte scolaire des établissements, sites partagés et accès pédestre"
          >
            <g stroke="#182432" strokeWidth={0.6 * zoomScale} strokeDasharray={`${3 * zoomScale} ${5 * zoomScale}`}>
              <line x1="70" y1="120" x2="740" y2="120" />
              <line x1="70" y1="240" x2="740" y2="240" />
              <line x1="70" y1="360" x2="740" y2="360" />
              <line x1="200" y1="20" x2="200" y2="520" />
              <line x1="400" y1="20" x2="400" y2="520" />
              <line x1="600" y1="20" x2="600" y2="520" />
            </g>

            {/* Spain shoreline */}
            <path
              d="M 100,20 L 420,20 L 408,42 L 352,66 L 315,64 L 260,54 L 185,36 L 100,25 Z"
              fill="#0E1721"
              stroke="#1E2C3B"
              strokeWidth={zoomScale}
            />
            <text x="275" y="88" fill="#4F6B88" fontSize={10 * zoomScale} fontStyle="italic">
              Détroit de Gibraltar
            </text>

            {/* 8 Clickable Province Polygons */}
            {PROVINCES.map((prov) => {
              const isZoomTarget = zoomedProvince === prov.id;
              const isDimmed = Boolean(zoomedProvince && !isZoomTarget);
              return (
                <path
                  key={prov.id}
                  d={prov.path}
                  fill={isZoomTarget ? '#0B1722' : '#0F1822'}
                  stroke={isZoomTarget ? '#5EEAD4' : '#233344'}
                  strokeWidth={(isZoomTarget ? 1.8 : 1) * zoomScale}
                  opacity={isDimmed ? 0.16 : 1}
                  className="cursor-pointer transition-opacity duration-300 hover:brightness-125"
                  onClick={() => handleZoomProvince(prov.id)}
                />
              );
            })}

            {/* Zoomed 100 m Population Micro-Grid Backdrop inside Selected Province */}
            <AnimatePresence mode="wait">
              {zoomedDetail && showPop100mLayer && !isLoadingDetail && (
                <motion.g
                  key={`edu-100m-${zoomedDetail.provinceId}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28 }}
                  pointerEvents="none"
                >
                  {zoomedDetail.cells100m.map((cell) => (
                    <rect
                      key={cell.id}
                      x={cell.x}
                      y={cell.y}
                      width={cell.size}
                      height={cell.size}
                      rx={0.5 * zoomScale}
                      fill={cell.habPerHa >= 110 ? '#5EEAD4' : cell.habPerHa >= 35 ? '#14B8A6' : '#0F4C5C'}
                      fillOpacity={0.12 + cell.intensity * 0.28}
                    />
                  ))}
                  {zoomedDetail.nuclei.map((nuc) => (
                    <text
                      key={nuc.id}
                      x={nuc.x}
                      y={nuc.y + 11 * zoomScale}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize={7.8 * zoomScale}
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {nuc.name}
                    </text>
                  ))}
                </motion.g>
              )}
            </AnimatePresence>

            {/* Commune Walking Access Grid Circles */}
            {communeWalkStats.map(({ commune, walkMin, beyondSharePct }) => {
              const isOrigin = commune.id === referenceCommuneId;
              const isInZoomed = !zoomedProvince || commune.province === zoomedProvince;
              if (!isInZoomed && !isOrigin) return null;
              const isWeak = walkMin === null || walkMin > walkThresholdMin;
              const radius =
                Math.max(7, Math.sqrt(commune.worldPop2025 / 1200) * 0.7) *
                (zoomedProvince ? Math.max(zoomScale * 1.45, 0.55) : 1);
              return (
                <g
                  key={commune.id}
                  className="cursor-pointer"
                  onClick={() => setReferenceCommuneId(commune.id)}
                >
                  <circle
                    cx={commune.x}
                    cy={commune.y}
                    r={radius}
                    fill={isWeak ? '#EA580C' : '#10B981'}
                    fillOpacity={isWeak ? 0.18 : 0.10}
                    stroke={isOrigin ? '#FFFFFF' : isWeak ? '#FB923C' : '#34D399'}
                    strokeWidth={(isOrigin ? 1.8 : 0.9) * zoomScale}
                    strokeDasharray={isOrigin ? 'none' : `${2 * zoomScale} ${2 * zoomScale}`}
                  >
                    <title>
                      {`${commune.name} (${commune.setting}) · ${
                        walkMin !== null ? `${walkMin} min à pied` : 'aucun site'
                      } · ${beyondSharePct} % > ${walkThresholdMin} min`}
                    </title>
                  </circle>
                  {isOrigin && <circle cx={commune.x} cy={commune.y} r={3 * zoomScale} fill="#FFFFFF" />}
                  {zoomedProvince && commune.province === zoomedProvince && (
                    <text
                      x={commune.x}
                      y={commune.y - radius - 4 * zoomScale}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize={9 * zoomScale}
                      fontWeight="500"
                      pointerEvents="none"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {commune.name}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Walking Vector to Nearest School Site */}
            {nearestMatch && (
              <g pointerEvents="none">
                <line
                  x1={referenceCommune.x}
                  y1={referenceCommune.y}
                  x2={nearestMatch.site.x}
                  y2={nearestMatch.site.y}
                  stroke="#FBBF24"
                  strokeWidth={1.8 * zoomScale}
                  strokeDasharray={`${5 * zoomScale} ${3 * zoomScale}`}
                />
                <text
                  x={(referenceCommune.x + nearestMatch.site.x) / 2}
                  y={(referenceCommune.y + nearestMatch.site.y) / 2 - 6 * zoomScale}
                  textAnchor="middle"
                  fill="#FBBF24"
                  fontSize={9.5 * zoomScale}
                  fontFamily="IBM Plex Mono, monospace"
                  style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                >
                  {nearestMatch.walkMin} min
                </text>
              </g>
            )}

            {/* Mapped School Site Markers */}
            {evaluatedSites.map(({ site, matchingListings, matches }) => {
              if (!matches) return null;
              const isSelected = site.id === selectedSiteId;
              const isShared = site.listings.length > 1;
              const hasPrivate = matchingListings.some((l) => l.sector === 'Privé');
              const hasPublic = matchingListings.some((l) => l.sector === 'Public');
              const isOutsideZoom =
                Boolean(zoomedProvince) &&
                site.province !== zoomedProvince &&
                nearestMatch?.site.id !== site.id;

              const fillColor =
                hasPrivate && !hasPublic ? '#FBBF24' : isShared ? '#5EEAD4' : '#38BDF8';
              const mScale = zoomedProvince ? Math.max(zoomScale * 1.35, 0.42) : 1;

              return (
                <g
                  key={site.id}
                  className="cursor-pointer"
                  opacity={isOutsideZoom ? 0.16 : 1}
                  onClick={() => {
                    setSelectedSiteId(site.id);
                    setSideTab('site');
                  }}
                >
                  {isSelected && (
                    <circle
                      cx={site.x}
                      cy={site.y}
                      r={13 * mScale}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={1.6 * mScale}
                    />
                  )}
                  <circle
                    cx={site.x}
                    cy={site.y}
                    r={(isShared ? 6.5 : 4.6) * mScale}
                    fill={fillColor}
                    stroke={hasPrivate && hasPublic ? '#FBBF24' : '#0A1016'}
                    strokeWidth={(hasPrivate && hasPublic ? 2 : 1.4) * mScale}
                  />
                  {isShared && (
                    <text
                      x={site.x + 8 * mScale}
                      y={site.y + 3 * mScale}
                      fill="#F8FAFC"
                      fontSize={9 * zoomScale}
                      fontFamily="IBM Plex Mono, monospace"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      ×{site.listings.length}
                    </text>
                  )}
                  {zoomedProvince && site.province === zoomedProvince && (
                    <text
                      x={site.x}
                      y={site.y - 8 * mScale}
                      textAnchor="middle"
                      fill={isSelected ? '#FFFFFF' : '#CBD5E1'}
                      fontSize={8.5 * zoomScale}
                      fontWeight={isSelected ? '600' : '500'}
                      pointerEvents="none"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {site.siteName.length > 26 ? `${site.siteName.slice(0, 24)}…` : site.siteName}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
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
                    zoomedProvince === prov.id
                      ? 'bg-[#0F5C5E] text-white'
                      : 'bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {prov.name}
                </button>
              ))}
            </div>
            <span className="text-[#9AA5B4]">
              {zoomedProvince ? 'Échap ou « Vue régionale » pour dézoomer' : 'Cliquez une province'}
            </span>
          </div>

          <div className="border-t border-white/10 bg-[#0D151D] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#9AA5B4]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]" /> Site public unique
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-[#5EEAD4]" /> Site partagé (×N unités)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FBBF24]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FBBF24]" /> Site privé
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FB923C]">
                <span className="w-2.5 h-2.5 rounded-full border border-dashed border-[#FB923C]" />{' '}
                Commune &gt; {walkThresholdMin} min à pied
              </span>
            </div>
            <span>{hasLiveRoster && roster ? formatIntegerFr(roster.unmapped_records) + ' fiches du registre sans coordonnées GPS' : formatIntegerFr(totalUnlocalizedTTA) + ' fiches régionales sans coordonnées GPS'}</span>
          </div>
        </div>

        {/* Right: 2-Tab Side Panel */}
        <aside className="lg:col-span-5 xl:col-span-4 bg-[#0D151D] border border-white/10 rounded-xl flex flex-col max-h-[680px]">
          <div className="grid grid-cols-2 border-b border-white/10 p-1 bg-[#070C12] rounded-t-xl shrink-0">
            <button
              type="button"
              onClick={() => setSideTab('site')}
              className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'site'
                  ? 'bg-[#0F5C5E] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Site &amp; établissements ({activeSite.listings.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('access')}
              className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'access'
                  ? 'bg-[#0F5C5E] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Accès pédestre &amp; comparatif
            </button>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {sideTab === 'site' && hasLiveRoster && selectedSite ? (
              <ul className="space-y-2 p-3 text-xs text-[#CBD5E1]">
                {selectedSite.listings.map(({ id, properties }) => (
                  <li key={id} className="rounded border border-white/10 p-2">
                    <div className="font-medium text-white">{properties.name || properties.name_ar}</div>
                    <div>{properties.level} · {properties.sector}</div>
                    <div>{[properties.address, properties.commune].filter(Boolean).join(' · ')}</div>
                  </li>
                ))}
              </ul>
            ) : sideTab === 'access' && hasLiveAnalysis && analysis ? (
              <div className="space-y-2 p-3 text-xs text-[#CBD5E1]">
                <p>Part de la population communale au-delà de {walkThresholdMin} min</p>
                <ol className="space-y-1">
                  {[...analysis.communes.features].sort((a, b) => (b.properties.beyond_pct ?? -1) - (a.properties.beyond_pct ?? -1)).map(({ id, properties }) => (
                    <li key={id} className="flex justify-between gap-2"><span>{properties.name}</span><span>{properties.beyond_pct === null ? 'Inconnue' : formatNumberFr(properties.beyond_pct) + ' %'}</span></li>
                  ))}
                </ol>
              </div>
            ) : sideTab === 'site' && hasLiveRoster ? (
              <p className="p-3 text-xs text-[#CBD5E1]">Sélectionnez un marqueur pour voir les établissements du registre.</p>
            ) : sideTab === 'site' ? (
              <>
                {/* Site Header */}
                <div className="pb-3 border-b border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#5EEAD4] font-medium">
                      {activeSite.listings.length > 1
                        ? `Site partagé (${activeSite.listings.length} unités)`
                        : 'Site unique'}
                    </span>
                    <span className="text-[#9AA5B4]">{activeSite.setting}</span>
                  </div>
                  <h2 className="font-serif text-lg font-medium text-[#F2F0EA] leading-snug">
                    {activeSite.siteName}
                  </h2>
                  <div className="text-[#9AA5B4] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Province :{' '}
                      <strong className="text-[#E2E8F0]">
                        {PROVINCES.find((p) => p.id === activeSite.province)?.name}
                      </strong>{' '}
                      · Commune : <strong className="text-[#E2E8F0]">{activeSite.commune}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleZoomProvince(activeSite.province)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#5EEAD4] hover:underline cursor-pointer shrink-0"
                    >
                      <ZoomIn className="w-3 h-3" aria-hidden="true" />
                      <span>Zoomer province</span>
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-[#5EEAD4] pt-0.5">
                    Source : {activeSite.sourceDate}
                  </div>
                </div>

                {/* Unlocalized listings warning for this commune/province */}
                {activeSite.unlocalizedCommuneCount > 0 && (
                  <div className="bg-[#231B10] border border-[#F59E0B]/40 rounded-md p-3 flex items-start gap-2 text-[11px] text-[#FDE68A]">
                    <MapPinOff className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong>{activeSite.unlocalizedCommuneCount} établissement(s)</strong> de cette
                      commune figurent au registre sans coordonnées GPS et n&apos;apparaissent pas
                      comme points sur la carte ({activeProvServices.education.unlocalizedCount} dans
                      toute la province).
                    </div>
                  </div>
                )}

                {activeSite.siteNote && (
                  <div className="bg-[#070C12] border border-white/10 rounded-md p-2.5 text-[11px] text-[#CBD5E1]">
                    {activeSite.siteNote}
                  </div>
                )}

                {/* Listings sharing this mapped site */}
                <div className="space-y-2">
                  <div className="font-medium text-[#E2E8F0]">
                    Unités administratives rattachées à ce site
                  </div>
                  <div className="space-y-2.5">
                    {activeSite.listings.map((unit) => (
                      <div
                        key={unit.codeGresa}
                        className="bg-[#070C12] border border-white/10 rounded-lg p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#F2F0EA]">{unit.name}</div>
                            <div className="text-[11px] text-[#9AA5B4] mt-0.5">
                              {unit.level} ·{' '}
                              <span
                                className={
                                  unit.sector === 'Privé' ? 'text-[#FBBF24]' : 'text-[#5EEAD4]'
                                }
                              >
                                {unit.sector}
                              </span>{' '}
                              · Code {unit.codeGresa}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px] tabular-nums">
                          <div>
                            <div className="text-[#9AA5B4]">Élèves</div>
                            <div className="font-mono text-[#F2F0EA]">
                              {unit.pupilsCount !== null
                                ? formatIntegerFr(unit.pupilsCount)
                                : 'Non renseigné'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#9AA5B4]">Classes</div>
                            <div
                              className={`font-mono ${
                                unit.classesCount === null
                                  ? 'text-[#F87171] italic'
                                  : 'text-[#F2F0EA]'
                              }`}
                            >
                              {unit.classesCount !== null
                                ? formatIntegerFr(unit.classesCount)
                                : 'Non renseigné'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[#9AA5B4]">Internat / Cantine</div>
                            <div className="font-mono text-[#CBD5E1]">
                              {unit.hasBoardingOrCanteen === null
                                ? 'Non renseigné'
                                : unit.hasBoardingOrCanteen
                                ? 'Oui'
                                : 'Non'}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Provincial Roster Context */}
                <div className="bg-[#070C12] border border-white/10 rounded-lg p-3 space-y-1.5 tabular-nums">
                  <div className="font-medium text-[#5EEAD4]">
                    Bilan provincial ({PROVINCES.find((p) => p.id === activeSite.province)?.name})
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9AA5B4]">Registre total (Public / Privé)</span>
                    <span className="font-mono text-[#F2F0EA]">
                      {activeProvServices.education.publicCount} pub. ·{' '}
                      {activeProvServices.education.privateCount} priv.
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9AA5B4]">Primaire / Collège / Lycée</span>
                    <span className="font-mono text-[#CBD5E1]">
                      {activeProvServices.education.byLevel.primaire} /{' '}
                      {activeProvServices.education.byLevel.college} /{' '}
                      {activeProvServices.education.byLevel.lycee}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9AA5B4]">Sites partagés / Sans GPS</span>
                    <span className="font-mono text-[#FBBF24]">
                      {activeProvServices.education.sharedSiteListings} partagés ·{' '}
                      {activeProvServices.education.unlocalizedCount} sans GPS
                    </span>
                  </div>
                </div>
              </>
            ) : (
              /* TAB 2: Walking Access & Matching Schools Comparison */
              <div className="space-y-5">
                <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#FBBF24] font-medium">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Population à plus de {walkThresholdMin} min à pied</span>
                  </div>
                  <div className="flex items-baseline justify-between tabular-nums">
                    <span className="font-mono text-2xl font-medium text-[#F2F0EA]">
                      {formatIntegerFr(totalPopBeyond)} hab.
                    </span>
                    <span className="font-mono text-sm text-[#FBBF24]">
                      {formatNumberFr(regionalBeyondShare)}&nbsp;% des communes suivies
                    </span>
                  </div>
                </div>

                {/* Weakest Walking Access Communes */}
                <div className="space-y-2">
                  <div className="font-medium text-[#E2E8F0]">
                    Communes les plus éloignées (cliquez pour recalculer)
                  </div>
                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                    {communeWalkStats.slice(0, 8).map((row) => {
                      const isOrigin = row.commune.id === referenceCommuneId;
                      return (
                        <button
                          key={row.commune.id}
                          type="button"
                          onClick={() => setReferenceCommuneId(row.commune.id)}
                          className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isOrigin ? 'bg-[#0F5C5E]/35' : 'hover:bg-white/5'
                          }`}
                        >
                          <div>
                            <div className="font-medium text-[#E2E8F0]">
                              {row.commune.name}{' '}
                              <span className="text-[10.5px] text-[#9AA5B4]">
                                ({row.commune.setting})
                              </span>
                            </div>
                            <div className="text-[10.5px] text-[#9AA5B4] tabular-nums">
                              {formatIntegerFr(row.beyondPop)} hab. &gt; {walkThresholdMin} min
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div
                              className={
                                row.walkMin === null || row.walkMin > walkThresholdMin
                                  ? 'text-[#FB923C]'
                                  : 'text-[#5EEAD4]'
                              }
                            >
                              {row.walkMin !== null ? `${row.walkMin} min` : '—'}
                            </div>
                            <div className="text-[10.5px] text-[#FBBF24]">
                              {row.beyondSharePct}&nbsp;%
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Matching Mapped Sites Comparison */}
                <div className="space-y-2">
                  <div className="font-medium text-[#E2E8F0]">
                    Sites scolaires correspondants ({matchingSites.length})
                  </div>
                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                    {matchingSites.map(({ site, matchingListings, walkMin }) => (
                      <button
                        key={site.id}
                        type="button"
                        onClick={() => {
                          setSelectedSiteId(site.id);
                          setSideTab('site');
                        }}
                        className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 cursor-pointer"
                      >
                        <div>
                          <div className="font-medium text-[#E2E8F0]">{site.siteName}</div>
                          <div className="text-[10.5px] text-[#9AA5B4]">
                            {site.commune} · {matchingListings.length} unité(s)
                          </div>
                        </div>
                        <div className="font-mono text-[#5EEAD4] tabular-nums shrink-0">
                          {walkMin} min
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          
        </aside>
      </div>

      <AccessWatchlist mode="school" onOpenProvince={handleZoomProvince} />
    </div>
  );
};
