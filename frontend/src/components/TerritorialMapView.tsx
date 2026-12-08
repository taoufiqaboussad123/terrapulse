import { growthUrl, useTerritorialResults, type GrowthResponse, type AccessTerritory } from '../hooks/useTerritorialResults';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  ArrowLeft,
  ArrowRight,
  Building2,
  Cloud,
  CloudRain,
  Flame,
  Factory,
  Globe2,
  GraduationCap,
  HeartPulse,
  Layers,
  Map as MapIcon,
  Pause,
  Play,
  Sprout,
  Sun,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  MONTHLY_SERIES,
  PILLAR_LIST,
  PROVINCES,
  ProvinceId,
  getProvinceValueAtMonth,
} from '../data/ttaData';
import {
  PROVINCE_SERVICES_DATA,
} from '../data/territorialServicesData';
import {
  PROVINCE_100M_POPULATION,
} from '../data/population100mData';
import { useEconomyPageData, type EconomyPageData } from '../data/EconomyPageDataContext';
import {
  formatIntegerFr,
  formatMonthFr,
  formatNumberFr,
  formatPercentFr,
} from '../utils/formatters';
import { HealthMapWorkspace } from './HealthMapWorkspace';
import { EducationMapWorkspace } from './EducationMapWorkspace';
import { BuildingsMapWorkspace } from './BuildingsMapWorkspace';
import { IndustryPortObservatory } from './IndustryPortObservatory';
import { EmployeeMobilityObservatory } from './EmployeeMobilityObservatory';
import { NightlightsSidePanel } from './NightlightsSidePanel';
import { ChirpsSidePanel } from './ChirpsSidePanel';
import {
  NightlightsMonthlyResponse,
  NightlightsTerritoryRow,
  useNightlightsMapData,
} from './useNightlightsMapData';
import {
  ChirpsMonthlyResponse,
  useChirpsMapData,
} from './useChirpsMapData';
import {
  MapViewType,
  RealBasemapStyle,
  RealLeafletMap,
  PopulationRasterOverlay,
  territoryIds,
  RealMapCircle,
  RealMapLine,
  RealMapMarker,
  RealMapProvinceStyle,
} from './RealLeafletMap';

const REGION_VIEWBOX: [number, number, number, number] = [70, 20, 670, 500];

export type MapLayerId =
  | 'viirs'
  | 'chirps'
  | 'no2'
  | 'ndvi'
  | 'ais'
  | 'industry-port'
  | 'employee-flows'
  | 'population'
  | 'sante'
  | 'education'
  | 'batiments';

type MapThemeGroup = 'economic' | 'services';

interface TerritorialMapViewProps {
  initialLayer?: MapLayerId;
  initialCommuneId?: string;
  initialFacilityId?: string;
}

const LAYERS: {
  id: MapLayerId;
  group: MapThemeGroup;
  label: string;
  source: string;
  unit: string;
  icon: React.FC<{ className?: string }>;
  legendMin: string;
  legendMax: string;
  legendColors: string[];
}[] = [
  {
    id: 'viirs',
    group: 'economic',
    label: 'Lumières nocturnes',
    source: 'NASA Black Marble / World Bank Space2Stats (moy. ADM2)',
    unit: 'nW/cm²/sr',
    icon: Sun,
    legendMin: 'Faible (< 0,5)',
    legendMax: 'Élevé (≥ 7,5)',
    legendColors: ['#1C222D', '#523C15', '#9C6B19', '#E09F24', '#FFE08A'],
  },
  {
    id: 'chirps',
    group: 'economic',
    label: 'Pluie CHIRPS',
    source: 'CHIRPS v3.0 RNL (0,05° / ~5 km)',
    unit: 'mm / mois',
    icon: CloudRain,
    legendMin: 'Sec (≤ 0,5)',
    legendMax: 'Intense (≥ 120)',
    legendColors: ['#0C4A6E', '#0284C7', '#38BDF8', '#2DD4BF', '#E0F2FE'],
  },
  {
    id: 'no2',
    group: 'economic',
    label: 'Panaches NO₂',
    source: 'Copernicus Sentinel-5P',
    unit: 'µmol/m²',
    icon: Flame,
    legendMin: 'Fond (< 20)',
    legendMax: 'Élevé (> 75)',
    legendColors: ['#10252C', '#115E59', '#0D9488', '#D97706', '#F59E0B'],
  },
  {
    id: 'ndvi',
    group: 'economic',
    label: 'Végétation NDVI',
    source: 'MODIS / Sentinel-2',
    unit: 'indice 0–1',
    icon: Sprout,
    legendMin: 'Stress hydrique (0,18)',
    legendMax: 'Dense (0,70)',
    legendColors: ['#5C3D24', '#8F6B36', '#657C3C', '#2D7A4D', '#10B981'],
  },
  {
    id: 'ais',
    group: 'economic',
    label: 'Densité maritime',
    source: 'IMF PortWatch & AIS',
    unit: 'navires / jour',
    icon: Anchor,
    legendMin: 'Trafic modéré',
    legendMax: 'Corridor dense',
    legendColors: ['#0F293A', '#0E5B74', '#0EA5E9', '#38BDF8', '#E0F2FE'],
  },
  {
    id: 'industry-port',
    group: 'economic',
    label: 'Industrie & ports',
    source: 'HCP CEE 2023–2024 · ANP S1 2026 · sites Tanger Med Zones',
    unit: 'emplois industriels permanents / sites portuaires',
    icon: Factory,
    legendMin: 'LQ < 0,5 · sous-représentée',
    legendMax: 'LQ ≥ 1,5 · spécialisée',
    legendColors: ['#142638', '#164E63', '#0F766E', '#2DD4BF', '#FBBF24'],
  },
  {
    id: 'employee-flows',
    group: 'economic',
    label: 'Flux d’employés & pression mobilité',
    source: 'HCP RGPH 2024 · CEE 2023–2024 · WorldPop 100 m · CNER · OSM · VIIRS / NO₂',
    unit: 'flux gravitaires estimés · emplois formels',
    icon: Users,
    legendMin: 'Flux estimé faible',
    legendMax: 'Flux estimé élevé',
    legendColors: ['#164E63', '#0EA5A4', '#FBBF24', '#FB923C', '#FDE68A'],
  },
  {
    id: 'population',
    group: 'services',
    label: 'Population 1 km / 100 m',
    source: 'Vue régionale 1 km · WorldPop 2024 calibré RGPH 2024',
    unit: 'hab./km² ou hab./ha',
    icon: Users,
    legendMin: 'Rurale',
    legendMax: 'Très dense',
    legendColors: ['#132B3A', '#0F5C5E', '#14B8A6', '#5EEAD4', '#FEF08A'],
  },
  {
    id: 'sante',
    group: 'services',
    label: 'Santé & isochrones',
    source: 'Registre Ministère Santé (observé) · Trajets & candidats (modélisés)',
    unit: 'min de trajet',
    icon: HeartPulse,
    legendMin: '< 15 min',
    legendMax: '> 45 min',
    legendColors: ['#0D9488', '#2DD4BF', '#F59E0B', '#EA580C', '#DC2626'],
  },
  {
    id: 'education',
    group: 'services',
    label: 'Éducation',
    source: 'Registre scolaire (sites partagés & non localisés signalés)',
    unit: 'min à pied',
    icon: GraduationCap,
    legendMin: '< 12 min',
    legendMax: '> 30 min',
    legendColors: ['#10B981', '#34D399', '#FBBF24', '#F97316', '#EF4444'],
  },
  {
    id: 'batiments',
    group: 'services',
    label: 'Bâtiments & GHSL',
    source: 'Overture Maps (~770k bâtis, 16k lieux) · GHSL historique & scénarios 2030/2040',
    unit: 'ha / Mm³ bâtis',
    icon: Building2,
    legendMin: 'Densification',
    legendMax: 'Étalement +44 %',
    legendColors: ['#1E293B', '#334155', '#0F5C5E', '#D97706', '#FDE68A'],
  },
];

const industryKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/gi, '').toLowerCase();
const industryLqColor = (lq: number) => lq >= 1.5 ? '#FBBF24' : lq >= 1 ? '#2DD4BF' : lq >= 0.5 ? '#0F766E' : '#142638';

const URBAN_LIGHT_NODES: {
  name: string;
  x: number;
  y: number;
  baseRadius: number;
  intensity: number;
  province: ProvinceId;
}[] = [
  { name: 'Tanger Centre & Port', x: 224, y: 146, baseRadius: 28, intensity: 1.0, province: 'tanger-assilah' },
  { name: 'TFZ / Gzenaya', x: 204, y: 168, baseRadius: 22, intensity: 0.92, province: 'tanger-assilah' },
  { name: 'Assilah', x: 174, y: 214, baseRadius: 12, intensity: 0.48, province: 'tanger-assilah' },
  { name: 'Tanger Med & Ksar Sghir', x: 302, y: 120, baseRadius: 27, intensity: 1.05, province: 'fahs-anjra' },
  { name: 'Tanger Automotive City', x: 288, y: 158, baseRadius: 19, intensity: 0.86, province: 'fahs-anjra' },
  { name: 'Fnideq', x: 380, y: 126, baseRadius: 14, intensity: 0.65, province: 'mdiq-fnideq' },
  { name: "M'diq", x: 392, y: 162, baseRadius: 15, intensity: 0.72, province: 'mdiq-fnideq' },
  { name: 'Tétouan & Martil', x: 368, y: 204, baseRadius: 25, intensity: 0.88, province: 'tetouan' },
  { name: 'Tétouan Shore', x: 386, y: 218, baseRadius: 14, intensity: 0.72, province: 'tetouan' },
  { name: 'Larache', x: 166, y: 278, baseRadius: 16, intensity: 0.62, province: 'larache' },
  { name: 'Ksar El Kebir', x: 224, y: 344, baseRadius: 15, intensity: 0.58, province: 'larache' },
  { name: 'Chefchaouen', x: 388, y: 306, baseRadius: 13, intensity: 0.46, province: 'chefchaouen' },
  { name: 'Ouezzane', x: 282, y: 428, baseRadius: 13, intensity: 0.44, province: 'ouezzane' },
  { name: 'Al Hoceïma & Imzouren', x: 598, y: 288, baseRadius: 20, intensity: 0.70, province: 'al-hoceima' },
];

const MILESTONES: { ym: string; label: string }[] = [
  { ym: '2019-06', label: '2019' },
  { ym: '2020-04', label: 'COVID 2020' },
  { ym: '2023-05', label: 'Sécheresse 2023' },
  { ym: '2025-08', label: 'Marhaba 2025' },
  { ym: '2026-10', label: 'Oct. 2026' },
];

const VIIRS_MILESTONES: { period: string; label: string }[] = [
  { period: '2012-01-01', label: '2012' },
  { period: '2015-06-01', label: '2015' },
  { period: '2019-06-01', label: '2019' },
  { period: '2020-04-01', label: 'COVID 2020' },
  { period: '2023-05-01', label: 'Sécheresse 2023' },
  { period: '2025-10-01', label: 'Oct. 2025' },
  { period: '2025-12-01', label: 'Déc. 2025' },
];

const CHIRPS_MILESTONES: { period: string; label: string }[] = [
  { period: '1981-01-01', label: '1981' },
  { period: '1995-01-01', label: '1995' },
  { period: '2010-01-01', label: '2010' },
  { period: '2020-04-01', label: '2020' },
  { period: '2023-05-01', label: 'Sécheresse 2023' },
  { period: '2026-10-01', label: 'Oct. 2026' },
];

const DEFAULT_VIIRS_BREAKS = [0.5, 1.5, 3.5, 7.5];

function getNightlightsValue(
  row: NightlightsTerritoryRow | undefined,
  screenedOnly: boolean
): number | null {
  if (!row) return null;
  return screenedOnly ? row.ntl_mean_screened : row.ntl_mean;
}

export const TerritorialMapView: React.FC<TerritorialMapViewProps> = (props) => {
  const { data, loading, error } = useEconomyPageData();
  if (!data) return <div role="status" className="min-h-screen bg-[#0A1016] p-10 text-[#AAB6C4]">{loading ? 'Chargement des couches économiques…' : `Données cartographiques indisponibles : ${error}`}</div>;
  return <TerritorialMapViewData {...props} economyPageData={data} />;
};

const TerritorialMapViewData: React.FC<TerritorialMapViewProps & { economyPageData: EconomyPageData }> = ({
  initialLayer,
  initialCommuneId,
  initialFacilityId,
  economyPageData,
}) => {
  const economyResults = economyPageData.economyResults;
  const employeeFlows = economyPageData.employeeFlows;
  const industryPortDiagnostics = economyPageData.industryPortDiagnostics;
  const industryRows = economyResults.industryPort.industry.provinces;
  const industrialJobsByProvince = new Map(industryRows.map((row: any) => [industryKey(row.province), row]));
  const getIndustrialJobs = (provinceName: string) => industrialJobsByProvince.get(industryKey(provinceName));
  const industryDiagnosticByProvince = new Map(industryPortDiagnostics.provinces.map((row: any) => [industryKey(row.province), row]));
  const getIndustryDiagnostic = (provinceName: string) => industryDiagnosticByProvince.get(industryKey(provinceName));
  const isServicesDefault =
    initialLayer === 'population' ||
    initialLayer === 'sante' ||
    initialLayer === 'education' ||
    initialLayer === 'batiments';
  const [themeGroup, setThemeGroup] = useState<MapThemeGroup>(
    isServicesDefault ? 'services' : 'economic'
  );
  const [activeLayer, setActiveLayer] = useState<MapLayerId>(initialLayer || 'viirs');
  const [monthIdx, setMonthIdx] = useState<number>(MONTHLY_SERIES.length - 1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedProvince, setSelectedProvince] = useState<ProvinceId | null>('fahs-anjra');
  const [mapType, setMapType] = useState<MapViewType>('polygon');
  const [realBasemap, setRealBasemap] = useState<RealBasemapStyle>('dark');
  const [selectedShift, setSelectedShift] = useState<'06:00' | '14:00' | '22:00'>('06:00');
  const [fuelShockPct, setFuelShockPct] = useState<0 | 10 | 20>(0);
  const [shiftSharePct, setShiftSharePct] = useState(33);
  const [flowLimit, setFlowLimit] = useState<10 | 20 | 40>(20);
  const [showCommuneOrigins, setShowCommuneOrigins] = useState(true);
  const [showFuelStations, setShowFuelStations] = useState(true);

  // Live NASA Black Marble nightlights state (2012-2025)
  const isViirs = activeLayer === 'viirs';
  const [viirsPeriod, setViirsPeriod] = useState<string | null>(null);
  const [viirsScreenedOnly, setViirsScreenedOnly] = useState<boolean>(false);
  const nightlights = useNightlightsMapData(isViirs, viirsPeriod, selectedProvince);
  const [cachedViirsMonthly, setCachedViirsMonthly] =
    useState<NightlightsMonthlyResponse | null>(null);
  useEffect(() => {
    if (nightlights.monthly) {
      setCachedViirsMonthly(nightlights.monthly);
    }
  }, [nightlights.monthly]);
  const activeViirsMonthly = nightlights.monthly ?? cachedViirsMonthly;
  const activeViirsByProvince = useMemo(() => {
    if (nightlights.monthly) return nightlights.byProvince;
    if (!cachedViirsMonthly) return {};
    const reverseGeo = Object.entries(territoryIds).reduce(
      (acc, [provId, geoId]) => {
        acc[geoId] = provId as ProvinceId;
        return acc;
      },
      {} as Record<string, ProvinceId>
    );
    const map: Partial<Record<ProvinceId, NightlightsTerritoryRow>> = {};
    for (const row of cachedViirsMonthly.territories) {
      const provId = reverseGeo[row.geo_id];
      if (provId) map[provId] = row;
    }
    return map;
  }, [nightlights.monthly, nightlights.byProvince, cachedViirsMonthly]);
  const viirsPeriods = activeViirsMonthly?.available_periods ?? [];
  const activeViirsPeriod = viirsPeriod ?? activeViirsMonthly?.period_month ?? null;
  const viirsMonthIdx =
    activeViirsPeriod && viirsPeriods.length > 0
      ? Math.max(0, viirsPeriods.indexOf(activeViirsPeriod))
      : Math.max(0, viirsPeriods.length - 1);
  const viirsBreaks = activeViirsMonthly?.scale.breaks ?? DEFAULT_VIIRS_BREAKS;

  // Live CHIRPS v3.0 RNL rainfall state (1981-2026)
  const isChirps = activeLayer === 'chirps';
  const [chirpsPeriod, setChirpsPeriod] = useState<string | null>(null);
  const chirps = useChirpsMapData(isChirps, chirpsPeriod, selectedProvince);
  const [cachedChirpsMonthly, setCachedChirpsMonthly] =
    useState<ChirpsMonthlyResponse | null>(null);
  useEffect(() => {
    if (chirps.monthly) {
      setCachedChirpsMonthly(chirps.monthly);
    }
  }, [chirps.monthly]);
  const activeChirpsMonthly = chirps.monthly ?? cachedChirpsMonthly;
  const chirpsPeriods = activeChirpsMonthly?.available_periods ?? [];
  const activeChirpsPeriod = chirpsPeriod ?? activeChirpsMonthly?.period_month ?? null;
  const chirpsMonthIdx =
    activeChirpsPeriod && chirpsPeriods.length > 0
      ? Math.max(0, chirpsPeriods.indexOf(activeChirpsPeriod))
      : Math.max(0, chirpsPeriods.length - 1);
  const hasLiveChirpsRaster = Boolean(isChirps && chirps.overlay);

  // Population 1 km -> 100 m province zoom state & smooth camera interpolation
  const [zoomedProvince, setZoomedProvince] = useState<ProvinceId | null>(null);
  const [popResolutionMode, setPopResolutionMode] = useState<'100m' | '1km'>('100m');
  const [animatedViewBox, setAnimatedViewBox] =
    useState<[number, number, number, number]>(REGION_VIEWBOX);
  const viewBoxRef = useRef<[number, number, number, number]>(REGION_VIEWBOX);

  const rasterProvince = activeLayer === 'population' && popResolutionMode === '100m'
    ? zoomedProvince
    : null;
  const isPopulation = activeLayer === 'population';
  const rasterGeoId = rasterProvince ? territoryIds[rasterProvince] : 'ma:01';
  const rasterUrl = isPopulation ? '/api/population/experimental/' + rasterGeoId : null;
  const rasterResolution = rasterProvince ? '100 m' : '1 km';
  const [raster, setRaster] = useState<{
    endpoint: string;
    status: 'ready' | 'unavailable' | 'error';
    overlay?: PopulationRasterOverlay;
    metadata?: { name: string; population: number; class_breaks: [number, number] };
  } | null>(null);
  const currentRaster = raster && raster.endpoint === rasterUrl ? raster : null;
  const hasLiveRaster = Boolean(currentRaster?.status === 'ready' && currentRaster.overlay);
  const isEmployeeFlows = activeLayer === 'employee-flows';
  const useGeographicMap = mapType === 'real' || hasLiveRaster || hasLiveChirpsRaster || activeLayer === 'industry-port' || isEmployeeFlows;

  useEffect(() => {
    if (isEmployeeFlows || activeLayer === 'industry-port') setMapType('real');
  }, [activeLayer, isEmployeeFlows]);

  useEffect(() => {
    if (!rasterUrl) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function loadRaster(endpoint: string) {
      const options = { signal: controller.signal };
      try {
        const metadata = await fetch(endpoint + '/metadata', options);
        if (controller.signal.aborted) return;
        if (metadata.status === 404) {
          setRaster({ endpoint, status: 'unavailable' });
          return;
        }
        if (!metadata.ok) throw new Error(String(metadata.status));
        const { bounds, name, population, class_breaks } = await metadata.json();
        if (!Number.isFinite(population) || !Array.isArray(class_breaks) || class_breaks.length !== 2) {
          throw new Error('Incomplete calibrated raster metadata');
        }
        const image = await fetch(endpoint + '/overlay.png', options);
        if (!image.ok) throw new Error(String(image.status));
        const blob = await image.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setRaster({
          endpoint, status: 'ready', overlay: { url: objectUrl, bounds },
          metadata: { name, population, class_breaks: [class_breaks[0], class_breaks[1]] },
        });
      } catch {
        if (!controller.signal.aborted) setRaster({ endpoint, status: 'error' });
      }
    }
    void loadRaster(rasterUrl);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setRaster(null);
    };
  }, [rasterUrl]);

  const currentRecord = MONTHLY_SERIES[monthIdx];
  const layerMeta = LAYERS.find((l) => l.id === activeLayer)!;
  const visibleLayers = LAYERS.filter((l) => l.group === themeGroup);
  const isIndustryPort = activeLayer === 'industry-port';
  const isDecisionLayer = isIndustryPort || isEmployeeFlows;
  const industryData = economyResults.industryPort.industry;
  const portData = economyResults.industryPort.ports;
  const flowStats = employeeFlows.observed;
  const shiftPeakJobs = Math.round(flowStats.ceeIndustrialJobs * shiftSharePct / 100);
  const workplaceByProvince = new Map(employeeFlows.workplaces.map((row) => [industryKey(row.province), row]));

  const zoomOutToRegion = () => {
    setZoomedProvince(null);
  };

  const zoomIntoProvince = (provId: ProvinceId) => {
    setSelectedProvince(provId);
    setZoomedProvince(provId);
    setPopResolutionMode('100m');
  };

  const switchThemeGroup = (group: MapThemeGroup) => {
    setThemeGroup(group);
    setIsPlaying(false);
    zoomOutToRegion();
    setActiveLayer(group === 'economic' ? 'viirs' : 'population');
  };

  // Smoothly animate SVG viewBox whenever zoomedProvince or activeLayer changes
  const targetViewBox = useMemo<[number, number, number, number]>(() => {
    if (activeLayer === 'population' && zoomedProvince) {
      return PROVINCE_100M_POPULATION[zoomedProvince].viewBox;
    }
    return REGION_VIEWBOX;
  }, [activeLayer, zoomedProvince]);

  useEffect(() => {
    const startBox = [...viewBoxRef.current] as [number, number, number, number];
    const endBox = targetViewBox;
    if (
      Math.abs(startBox[0] - endBox[0]) < 0.2 &&
      Math.abs(startBox[1] - endBox[1]) < 0.2 &&
      Math.abs(startBox[2] - endBox[2]) < 0.2 &&
      Math.abs(startBox[3] - endBox[3]) < 0.2
    ) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      viewBoxRef.current = endBox;
      setAnimatedViewBox(endBox);
      return;
    }

    let rafId = 0;
    const duration = 520;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = Math.min(1, (now - startTime) / duration);
      // Smooth quintic-like ease-out curve
      const eased = 1 - Math.pow(1 - elapsed, 3.5);
      const next: [number, number, number, number] = [
        startBox[0] + (endBox[0] - startBox[0]) * eased,
        startBox[1] + (endBox[1] - startBox[1]) * eased,
        startBox[2] + (endBox[2] - startBox[2]) * eased,
        startBox[3] + (endBox[3] - startBox[3]) * eased,
      ];
      viewBoxRef.current = next;
      setAnimatedViewBox(next);
      if (elapsed < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [targetViewBox]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && zoomedProvince && activeLayer === 'population') {
        zoomOutToRegion();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedProvince, activeLayer]);

  useEffect(() => {
    return () => {
      };
  }, []);

  const zoomScale = animatedViewBox[2] / REGION_VIEWBOX[2];

  useEffect(() => {
    if (!isPlaying) return;
    if (isChirps) {
      if (chirpsPeriods.length === 0) {
        setIsPlaying(false);
        return;
      }
      const timer = window.setInterval(() => {
        const nextIdx = chirpsMonthIdx + 1;
        if (nextIdx >= chirpsPeriods.length) {
          setIsPlaying(false);
          return;
        }
        setChirpsPeriod(chirpsPeriods[nextIdx]);
      }, 240);
      return () => window.clearInterval(timer);
    }
    if (isViirs) {
      if (viirsPeriods.length === 0) {
        setIsPlaying(false);
        return;
      }
      const timer = window.setInterval(() => {
        const nextIdx = viirsMonthIdx + 1;
        if (nextIdx >= viirsPeriods.length) {
          setIsPlaying(false);
          return;
        }
        setViirsPeriod(viirsPeriods[nextIdx]);
      }, 240);
      return () => window.clearInterval(timer);
    }
    const timer = window.setInterval(() => {
      setMonthIdx((prev) => {
        if (prev >= MONTHLY_SERIES.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 170);
    return () => window.clearInterval(timer);
  }, [isPlaying, isViirs, viirsMonthIdx, viirsPeriods, isChirps, chirpsMonthIdx, chirpsPeriods]);

  const provinceMetrics = useMemo(() => {
    return PROVINCES.map((prov) => {
      const val = getProvinceValueAtMonth(prov.id, currentRecord.ym);
      const services = PROVINCE_SERVICES_DATA[prov.id];
      return { meta: prov, services, ...val };
    });
  }, [currentRecord.ym]);

  const accessOutlook = useTerritorialResults<{ territories: AccessTerritory[] }>(
    themeGroup === 'services' ? '/api/access/territories?geo_type=province' : null,
  );
  const builtOutlook = useTerritorialResults<GrowthResponse>(
    themeGroup === 'services' ? growthUrl('province', '2030') : null,
  );
  const accessByGeo = new Map(accessOutlook.data?.territories.map((row) => [row.geo_id, row]));
  const builtByGeo = new Map(builtOutlook.data?.outlook.map((row) => [row.geo_id, row]));
  const formatResult = (value: number | null | undefined, unit: string) =>
    value == null ? 'Indisponible' : formatIntegerFr(value) + ' ' + unit;

  const activeProvDetail = selectedProvince
    ? provinceMetrics.find((p) => p.meta.id === selectedProvince) ?? null
    : null;
  const selectedWorkplace = activeProvDetail
    ? workplaceByProvince.get(industryKey(activeProvDetail.meta.name))
    : undefined;
  const selectedIndustryDiagnostic = activeProvDetail
    ? getIndustryDiagnostic(activeProvDetail.meta.name)
    : undefined;
  const selectedIndustryRow = isIndustryPort && activeProvDetail
    ? industryRows.find((row) => industryKey(row.province) === industryKey(activeProvDetail.meta.name))
    : undefined;

  const getProvinceFill = (provId: ProvinceId) => {
    if (activeLayer === 'viirs' || activeLayer === 'chirps') {
      return '#101821';
    }

    const stat = provinceMetrics.find((p) => p.meta.id === provId);
    if (!stat) return '#111A24';

    if (activeLayer === 'ndvi') {
      const localNdvi =
        currentRecord.drivers.ndviLoukkos -
        stat.meta.droughtSensitivity * (currentRecord.pillars.agriculture < 96 ? 0.09 : 0.02) +
        (stat.meta.id === 'chefchaouen' ? 0.04 : 0);
      if (localNdvi < 0.28) return '#5E4124';
      if (localNdvi < 0.36) return '#7E6133';
      if (localNdvi < 0.45) return '#3E6B42';
      if (localNdvi < 0.54) return '#226947';
      return '#125B41';
    }

    if (activeLayer === 'population') {
      const density = stat.services.population.worldPop2025 / stat.meta.areaKm2;
      if (density > 800) return '#134E4A';
      if (density > 200) return '#11414A';
      if (density > 130) return '#132E40';
      return '#0F1C2A';
    }

    if (activeLayer === 'no2') {
      const no2Weight = stat.meta.weights.industrie + stat.meta.weights.commerce * 0.5;
      return no2Weight > 0.42 ? '#152A36' : '#0F1A24';
    }

    if (activeLayer === 'ais') {
      return stat.meta.maritimeSensitivity > 0.5 ? '#12202D' : '#0E1721';
    }

    if (activeLayer === 'industry-port') {
      const row = getIndustryDiagnostic(stat.meta.name);
      return row ? industryLqColor(row.industryLq) : '#101821';
    }

    return '#101821';
  };

  const viirsScale = currentRecord.drivers.viirsRadiance / 25.0;
  const no2Scale = currentRecord.drivers.no2Column / 46.5;
  const aisScale = currentRecord.drivers.portCalls / 1180;

  return (
    <div className="bg-[#0A1016] text-[#F2F0EA] min-h-[calc(100vh-65px)] flex flex-col">
      {/* Top Map Control Bar */}
      <div className="border-b border-white/10 bg-[#0D151D]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 py-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Layers className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
              <div>
                <h1 className="font-serif text-base sm:text-lg font-medium text-[#F2F0EA]">
                  Carte territoriale du détroit et des 8 provinces
                </h1>
                <p className="text-xs text-[#9AA5B4]">
                  {layerMeta.source} · Unité : {layerMeta.unit}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Map Type Switcher: Polygon Shape vs Real Geographic Map */}
              <div
                className="flex items-center gap-1 p-1 bg-[#070B10] border border-white/10 rounded-lg"
                role="group"
                aria-label="Type de carte"
              >
                <button
                  type="button"
                  disabled={isEmployeeFlows || isIndustryPort}
                  onClick={() => setMapType('polygon')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    mapType === 'polygon'
                      ? 'bg-[#0F5C5E] text-white'
                      : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Polygones</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapType('real')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mapType === 'real'
                      ? 'bg-[#0F5C5E] text-white'
                      : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Carte réelle</span>
                </button>
              </div>

              {/* Domain group switcher: Signaux économiques vs Territoire & services */}
              <div className="flex items-center gap-1 p-1 bg-[#070B10] border border-white/10 rounded-lg">
                <button
                  type="button"
                  onClick={() => switchThemeGroup('economic')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    themeGroup === 'economic'
                      ? 'bg-white/15 text-[#5EEAD4]'
                      : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  Signaux économiques (2019–2026)
                </button>
                <button
                  type="button"
                  onClick={() => switchThemeGroup('services')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    themeGroup === 'services'
                      ? 'bg-white/15 text-[#5EEAD4]'
                      : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  Population, services &amp; bâti
                </button>
              </div>
            </div>
          </div>

          {/* Layer Tabs + Layer-specific Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Couches cartographiques"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#070B10] border border-white/10 rounded-lg"
            >
              {visibleLayers.map((layer) => {
                const Icon = layer.icon;
                const active = activeLayer === layer.id;
                return (
                  <button
                    key={layer.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setActiveLayer(layer.id);
                      if (layer.id !== 'population') {
                        zoomOutToRegion();
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#0F5C5E] text-white'
                        : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{layer.label}</span>
                  </button>
                );
              })}
            </div>

            {/* VIIRS Quality Filter Strip */}
            {isViirs && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <div className="flex items-center gap-1 bg-[#070B10] border border-white/10 rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => setViirsScreenedOnly(false)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      !viirsScreenedOnly
                        ? 'bg-[#9C6B19] text-white'
                        : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    Brut (tel quel)
                  </button>
                  <button
                    type="button"
                    onClick={() => setViirsScreenedOnly(true)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      viirsScreenedOnly
                        ? 'bg-[#0F5C5E] text-white'
                        : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                    }`}
                  >
                    Filtré qualité (≥ 80 %)
                  </button>
                </div>
              </div>
            )}

            {/* Population 1km <-> 100m Quick Province Zoom Bar */}
            {activeLayer === 'population' && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {zoomedProvince ? (
                  <>
                    <button
                      type="button"
                      onClick={zoomOutToRegion}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/15 bg-[#070B10] text-[#E2E8F0] hover:border-[#5EEAD4] font-medium cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                      <span>Vue régionale (1 km)</span>
                    </button>

                    <div className="flex items-center gap-1 bg-[#070B10] border border-white/10 rounded-md p-0.5">
                      <button
                        type="button"
                        onClick={() => setPopResolutionMode('100m')}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          popResolutionMode === '100m'
                            ? 'bg-[#0F5C5E] text-white'
                            : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                        }`}
                      >
                        Grille 100 m
                      </button>
                      <button
                        type="button"
                        onClick={() => setPopResolutionMode('1km')}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          popResolutionMode === '1km'
                            ? 'bg-[#0F5C5E] text-white'
                            : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
                        }`}
                      >
                        Grille 1 km
                      </button>
                    </div>
                  </>
                ) : (
                  <span className="text-[#9AA5B4] px-2">
                    Cliquez sur une province pour charger la grille 100 m
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Spatial Viewport + Side Panel */}
      {activeLayer === 'sante' ? (
        <div className="flex-1 relative max-w-[1360px] w-full mx-auto px-4 sm:px-8 py-4">
          <HealthMapWorkspace
            initialCommuneId={initialCommuneId}
            initialFacilityId={initialFacilityId}
            mapType={mapType}
            realBasemap={realBasemap}
            onChangeRealBasemap={setRealBasemap}
          />
        </div>
      ) : activeLayer === 'education' ? (
        <div className="flex-1 relative max-w-[1360px] w-full mx-auto px-4 sm:px-8 py-4">
          <EducationMapWorkspace
            initialCommuneId={initialCommuneId}
            mapType={mapType}
            realBasemap={realBasemap}
            onChangeRealBasemap={setRealBasemap}
          />
        </div>
      ) : activeLayer === 'batiments' ? (
        <div className="flex-1 relative max-w-[1360px] w-full mx-auto px-4 sm:px-8 py-4">
          <BuildingsMapWorkspace
            initialCommuneId={initialCommuneId}
            mapType={mapType}
            realBasemap={realBasemap}
            onChangeRealBasemap={setRealBasemap}
          />
        </div>
      ) : (
      <div className={`flex-1 relative w-full mx-auto py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-5 items-stretch ${isDecisionLayer ? 'max-w-none px-3 xl:px-6' : 'max-w-[1360px] px-4 sm:px-8'}`}>
        {/* Dark Map Canvas */}
        <div
          className={`relative rounded-xl border border-white/10 bg-[#070C12] overflow-hidden flex flex-col justify-between ${
            activeProvDetail ? (isDecisionLayer ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-8') : 'lg:col-span-12'
          }`}
        >
          {/* Floating Status Header inside map */}
          <div className="absolute top-4 left-4 right-4 z-[450] flex flex-wrap items-start justify-between gap-3 pointer-events-none">
            <div className="bg-[#0A1016]/90 backdrop-blur-md border border-white/10 rounded-lg px-4 py-2.5 pointer-events-auto max-w-md transition-all duration-200">
              {isChirps ? (
                <>
                  <div className="text-[11px] text-[#9AA5B4]">
                    Cumul mensuel · Estimation satellitaire
                  </div>
                  {chirps.monthlyStatus === 'error' && !activeChirpsMonthly ? (
                    <div className="mt-1 text-xs text-[#FBBF24]">
                      Données CHIRPS indisponibles (API /api/chirps/monthly inaccessible).
                    </div>
                  ) : activeChirpsMonthly ? (
                    <>
                      <div className="flex items-baseline gap-3 mt-0.5">
                        <span className="font-serif text-xl font-medium capitalize text-[#F2F0EA]">
                          {formatMonthFr(activeChirpsMonthly.period_month)}
                        </span>
                        <span className="font-mono text-sm text-[#38BDF8] tabular-nums">
                          {activeChirpsMonthly.regional_summary.rainfall_mm !== null
                            ? `${formatNumberFr(activeChirpsMonthly.regional_summary.rainfall_mm, 1)} mm`
                            : 'Indisponible'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#CBD5E1] tabular-nums">
                        <CloudRain className="w-3.5 h-3.5 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                        <span>
                          {activeChirpsMonthly.regional_summary.anomaly_pct !== null
                            ? `Écart ${formatPercentFr(activeChirpsMonthly.regional_summary.anomaly_pct, 1)}`
                            : 'Grille 0,05°'}{' '}
                          · {activeChirpsMonthly.grid_stats.day_count} j agrégés
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 text-xs text-[#9AA5B4]">Chargement des données CHIRPS…</div>
                  )}
                </>
              ) : isViirs ? (
                <>
                  <div className="text-[11px] text-[#9AA5B4]">
                    Observation mensuelle · Dérivé (non officiel)
                  </div>
                  {nightlights.monthlyStatus === 'error' && !activeViirsMonthly ? (
                    <div className="mt-1 text-xs text-[#FBBF24]">
                      Données VIIRS indisponibles (API /api/nightlights/monthly inaccessible).
                    </div>
                  ) : activeViirsMonthly ? (
                    <>
                      <div className="flex items-baseline gap-3 mt-0.5">
                        <span className="font-serif text-xl font-medium capitalize text-[#F2F0EA]">
                          {formatMonthFr(activeViirsMonthly.period_month)}
                        </span>
                        <span className="font-mono text-sm text-[#FBBF24] tabular-nums">
                          {viirsScreenedOnly
                            ? activeViirsMonthly.regional_summary.mean_screened_radiance !== null
                              ? `${formatNumberFr(activeViirsMonthly.regional_summary.mean_screened_radiance, 2)} nW/cm²/sr`
                              : 'Aucune province ≥ 80 %'
                            : `${formatNumberFr(activeViirsMonthly.regional_summary.mean_unscreened_radiance, 2)} nW/cm²/sr`}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#CBD5E1] tabular-nums">
                        <Cloud className="w-3.5 h-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                        <span>
                          {activeViirsMonthly.regional_summary.accepted_count}/
                          {activeViirsMonthly.regional_summary.territory_count} provinces valides (≥ 80 % pixels) ·{' '}
                          {formatNumberFr(activeViirsMonthly.regional_summary.mean_good_share * 100, 1)} % moy.
                        </span>
                      </div>
                      {viirsScreenedOnly &&
                        activeViirsMonthly.regional_summary.accepted_count === 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setViirsScreenedOnly(false)}
                              className="px-2 py-0.5 rounded bg-[#9C6B19]/40 border border-[#FBBF24]/40 text-[#FDE68A] hover:bg-[#9C6B19]/60 cursor-pointer"
                            >
                              Afficher valeurs brutes
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setViirsPeriod(
                                  activeViirsMonthly.latest_valid_period ?? '2025-10-01'
                                )
                              }
                              className="px-2 py-0.5 rounded bg-[#0F5C5E]/50 border border-[#5EEAD4]/40 text-[#5EEAD4] hover:bg-[#0F5C5E]/70 cursor-pointer"
                            >
                              Dernier mois complet ({formatMonthFr(activeViirsMonthly.latest_valid_period ?? '2025-10-01', true)})
                            </button>
                          </div>
                        )}
                    </>
                  ) : (
                    <div className="mt-1 text-xs text-[#9AA5B4]">Chargement des données VIIRS…</div>
                  )}
                </>
              ) : isEmployeeFlows ? (
                <>
                  <div className="text-[11px] text-[#9AA5B4]">Projection des déplacements domicile–travail · CEE {employeeFlows.generatedAt}</div>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
                    <span className="font-serif text-xl font-medium text-[#F2F0EA]">{formatIntegerFr(flowStats.ceePermanentJobs)}</span>
                    <span className="font-mono text-sm text-[#FBBF24]">emplois CEE modélisés</span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#CBD5E1]">Prise de poste {selectedShift} · {formatIntegerFr(shiftPeakJobs)} emplois industriels affectés ({shiftSharePct} % · scénario ajustable)</div>
                </>
              ) : isIndustryPort ? (
                <>
                  <div className="text-[11px] text-[#9AA5B4]">Concentration des emplois industriels · HCP CEE {industryData.provinces[0]?.period}</div>
                  <div className="flex items-baseline gap-3 mt-0.5">
                    <span className="font-serif text-xl font-medium text-[#F2F0EA]">{formatIntegerFr(industryData.totalIndustrialJobs)}</span>
                    <span className="font-mono text-sm text-[#FBBF24]">emplois industriels</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-[#CBD5E1]">
                    Tanger-Assilah + Fahs-Anjra : {formatNumberFr(industryData.provinces.filter((row) => ['tangerassilah', 'fahsanjra'].includes(industryKey(row.province))).reduce((sum, row) => sum + row.regionalIndustrialJobsSharePct, 0), 1)} % des emplois régionaux · Tanger Med : {formatNumberFr(portData.ttaShareNationalGlobalPct, 1)} % du trafic portuaire national global
                  </div>
                </>
              ) : themeGroup === 'economic' ? (
                <>
                  <div className="text-[11px] text-[#9AA5B4]">Observation mensuelle</div>
                  <div className="flex items-baseline gap-3 mt-0.5">
                    <span className="font-serif text-xl font-medium capitalize text-[#F2F0EA]">
                      {formatMonthFr(currentRecord.ym)}
                    </span>
                    <span className="font-mono text-sm text-[#5EEAD4] tabular-nums">
                      IAR-TTA {formatNumberFr(currentRecord.iar)}
                    </span>
                  </div>
                  {currentRecord.cloudCover && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#FBBF24]">
                      <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Nébulosité {currentRecord.cloudCover.pct}&nbsp;% — données optiques interpolées</span>
                    </div>
                  )}
                </>
              ) : isPopulation ? (
                <div role="status" className="space-y-1 text-xs text-[#CBD5E1]">
                  <div className="font-medium text-[#5EEAD4]">
                    {currentRaster?.metadata?.name ??
                      (rasterProvince
                        ? `${activeProvDetail?.meta.name ?? ''} · Grille 100 m`
                        : 'Tanger–Tétouan–Al Hoceïma · Grille 1 km')}
                  </div>
                  {!currentRaster ? (
                    <p>Chargement de la grille…</p>
                  ) : currentRaster.status === 'ready' && currentRaster.metadata ? (
                    <>
                      <p>
                        {formatIntegerFr(currentRaster.metadata.population)} hab. · WorldPop 2024
                        calibré sur le RGPH 2024 · Expérimental
                      </p>
                      <p className="pointer-events-auto">
                        {rasterProvince
                          ? 'Source du maillage provincial'
                          : 'Cliquez sur une province pour afficher la grille 100 m'}
                        {' · '}
                        <a className="underline" href={rasterUrl + '/raster.tif'}>
                          GeoTIFF
                        </a>
                      </p>
                    </>
                  ) : rasterProvince ? (
                    <>
                      <p>
                        {formatIntegerFr(PROVINCE_SERVICES_DATA[rasterProvince].population.worldPop2025)} hab. estimés (
                        {PROVINCE_100M_POPULATION[rasterProvince].cells100m.length} mailles actives · 100 m)
                      </p>
                      <p className="text-[#9AA5B4]">
                        RGPH 2024 : {formatIntegerFr(PROVINCE_SERVICES_DATA[rasterProvince].population.rgph2024)} hab. · Pic{' '}
                        {formatIntegerFr(PROVINCE_100M_POPULATION[rasterProvince].maxHabPerHa)} hab./ha
                      </p>
                    </>
                  ) : (
                    <p>
                      WorldPop 2025 calibré (1 km) · Cliquez sur une province pour zoomer en 100 m
                    </p>
                  )}
                </div>
              ) : null}
            </div>

            {/* Layer Color Legend */}
            {isPopulation ? (
              currentRaster?.metadata ? (
                <div className="bg-[#0A1016]/90 border border-white/10 rounded-lg px-3.5 py-2.5 text-[11px]">
                  <div>Habitants estimés par maille</div>
                  <div className="flex gap-3 mt-1">
                    <span className="text-[#50B6C8]">&gt;0 à &lt;{formatIntegerFr(currentRaster.metadata.class_breaks[0])}</span>
                    <span className="text-[#64D2AA]">{formatIntegerFr(currentRaster.metadata.class_breaks[0])} à &lt;{formatIntegerFr(currentRaster.metadata.class_breaks[1])}</span>
                    <span className="text-[#FEE75C]">{formatIntegerFr(currentRaster.metadata.class_breaks[1])} et plus</span>
                  </div>
                </div>
              ) : (
                <div className="bg-[#0A1016]/90 backdrop-blur-md border border-white/10 rounded-lg px-3.5 py-2.5 pointer-events-auto">
                  <div className="text-[11px] font-medium text-[#D1D5DB] mb-1.5 tabular-nums">
                    {`${layerMeta.label} (${layerMeta.unit})`}
                  </div>
                  <div className="flex items-center gap-1 w-44">
                    {layerMeta.legendColors.map((col, idx) => (
                      <span
                        key={idx}
                        className="h-2 flex-1 first:rounded-l-xs last:rounded-r-xs"
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                  <div className="flex justify-between text-[10px] text-[#9AA5B4] mt-1 tabular-nums">
                    <span>{layerMeta.legendMin}</span>
                    <span>{layerMeta.legendMax}</span>
                  </div>
                </div>
              )
            ) : <div className="bg-[#0A1016]/90 backdrop-blur-md border border-white/10 rounded-lg px-3.5 py-2.5 pointer-events-auto">
              <div className="text-[11px] font-medium text-[#D1D5DB] mb-1.5 tabular-nums">
                {`${layerMeta.label} (${layerMeta.unit})`}
              </div>
              <div className="flex items-center gap-1 w-44">
                {layerMeta.legendColors.map((col, idx) => (
                  <span
                    key={idx}
                    className="h-2 flex-1 first:rounded-l-xs last:rounded-r-xs"
                    style={{ backgroundColor: col }}
                  />
                ))}
              </div>
              <div className="flex justify-between text-[10px] text-[#9AA5B4] mt-1 tabular-nums">
                <span>
                  {isViirs
                    ? `Faible (< ${formatNumberFr(viirsBreaks[0], 1)})`
                    : layerMeta.legendMin}
                </span>
                <span>
                  {isViirs
                    ? `Élevé (≥ ${formatNumberFr(viirsBreaks[3], 1)})`
                    : layerMeta.legendMax}
                </span>
              </div>
              {isViirs && viirsScreenedOnly && (
                <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center gap-1.5 text-[10px] text-[#9AA5B4]">
                  <span
                    className="inline-block w-3 h-2 rounded-xs border border-white/20 shrink-0"
                    style={{ backgroundColor: '#1A2330' }}
                  />
                  <span>Rejeté (&lt; 80 % pixels valides)</span>
                </div>
              )}
            </div>}
          </div>

          {/* Switch between Schematic Polygon SVG and Real Geographic Leaflet Map */}
          {useGeographicMap ? (
            <RealLeafletMap
              showBasemap={mapType === 'real' || isIndustryPort || isEmployeeFlows}
              populationRaster={isChirps ? chirps.overlay : currentRaster?.overlay}
              showCommuneBoundaries={isPopulation}
              zoomedProvince={activeLayer === 'population' ? zoomedProvince : null}
              onSelectProvince={(provId) => {
                if (activeLayer === 'population') {
                  if (zoomedProvince === provId && popResolutionMode === '100m') {
                    setSelectedProvince(provId);
                  } else {
                    zoomIntoProvince(provId);
                  }
                } else {
                  setSelectedProvince(provId);
                }
              }}
              basemapStyle={realBasemap}
              onChangeBasemapStyle={setRealBasemap}
              showProvinceLabels={!(activeLayer === 'population' && zoomedProvince)}
              heightClass={isDecisionLayer ? 'h-[570px] sm:h-[640px] xl:h-[700px]' : 'h-[470px] sm:h-[550px]'}
              cells100m={
                isPopulation && !hasLiveRaster && rasterProvince
                  ? PROVINCE_100M_POPULATION[rasterProvince].cells100m.map((cell) => ({
                      id: cell.id,
                      x: cell.x,
                      y: cell.y,
                      size: cell.size,
                      fillColor:
                        cell.habPerHa >= 110
                          ? '#FEF08A'
                          : cell.habPerHa >= 45
                          ? '#5EEAD4'
                          : cell.habPerHa >= 18
                          ? '#14B8A6'
                          : '#0F5C5E',
                      fillOpacity: 0.28 + cell.intensity * 0.56,
                      tooltip: `${formatIntegerFr(cell.habPerHa)} hab./ha`,
                    }))
                  : []
              }
              provinceStyles={provinceMetrics.reduce((acc, { meta, localIndex, yoyPct, services }) => {
                const isSel = selectedProvince === meta.id;
                if (activeLayer === 'chirps') {
                  const chirpsRow = chirps.byProvince[meta.id];
                  const rain = chirpsRow?.rainfall_mm;
                  acc[meta.id] = {
                    fillColor: '#101821',
                    fillOpacity: 0.08,
                    strokeColor: isSel ? '#5EEAD4' : '#334155',
                    weight: isSel ? 2.2 : 1.0,
                    label:
                      rain !== null && rain !== undefined
                        ? `${formatNumberFr(rain, 1)} mm`
                        : '—',
                  };
                  return acc;
                }
                if (activeLayer === 'viirs') {
                  const viirsRow = activeViirsByProvince[meta.id];
                  const val = getNightlightsValue(viirsRow, viirsScreenedOnly);
                  const isRejected = Boolean(viirsRow && !viirsRow.quality_screen);
                  acc[meta.id] = {
                    fillColor: '#101821',
                    fillOpacity: 0.16,
                    strokeColor: isSel ? '#5EEAD4' : '#334155',
                    weight: isSel ? 2.2 : 1.0,
                    label: !viirsRow
                      ? '—'
                      : val !== null
                      ? `${formatNumberFr(val, 2)} nW${isRejected ? ' (!)' : ''}`
                      : `Rejeté (${Math.round(viirsRow.ntl_quality_prop_0_good * 100)} %)`,
                  };
                  return acc;
                }
                if (activeLayer === 'industry-port') {
                  const row = getIndustryDiagnostic(meta.name);
                  acc[meta.id] = {
                    fillColor: row ? industryLqColor(row.industryLq) : '#101821',
                    fillOpacity: row ? 0.48 : 0.08,
                    strokeColor: isSel ? '#5EEAD4' : '#334155',
                    weight: isSel ? 2.2 : 1.0,
                    label: row ? `LQ industrie ${formatNumberFr(row.industryLq, 2)}` : 'n.d.',
                  };
                  return acc;
                }
                if (isEmployeeFlows) {
                  const row = workplaceByProvince.get(industryKey(meta.name));
                  const share = row ? (row.permanentJobs / flowStats.ceePermanentJobs) * 100 : 0;
                  acc[meta.id] = {
                    fillColor: share >= 35 ? '#D97706' : share >= 10 ? '#0F766E' : '#164E63',
                    fillOpacity: row ? 0.48 : 0.08,
                    strokeColor: isSel ? '#FDE68A' : '#334155',
                    weight: isSel ? 2.2 : 1.0,
                  };
                  return acc;
                }
                acc[meta.id] = {
                  fillColor: getProvinceFill(meta.id),
                  fillOpacity: activeLayer === 'ndvi' ? 0.36 : 0.2,
                  strokeColor: isSel ? '#5EEAD4' : '#38BDF8',
                  weight: isSel ? 2.2 : 1.1,
                  label:
                    activeLayer === 'population'
                      ? `${formatIntegerFr(Math.round(services.population.worldPop2025 / 1000))} k hab.`
                      : `${formatNumberFr(localIndex)} (${formatPercentFr(yoyPct)})`,
                };
                return acc;
              }, {} as Partial<Record<ProvinceId, RealMapProvinceStyle>>)}
              circles={[
                ...(activeLayer === 'viirs'
                  ? URBAN_LIGHT_NODES.flatMap((node): RealMapCircle[] => {
                      const viirsRow = activeViirsByProvince[node.province];
                      const val = getNightlightsValue(viirsRow, viirsScreenedOnly);
                      if (val === null) return [];
                      const nodeScale = Math.max(0.32, Math.min(1.45, Math.sqrt(val / 6.0)));
                      return [
                        {
                          id: `viirs-${node.name}`,
                          x: node.x,
                          y: node.y,
                          radiusMeters: node.baseRadius * 420 * nodeScale,
                          fillColor: '#FBBF24',
                          fillOpacity: Math.min(0.55, 0.24 + 0.18 * nodeScale) * node.intensity,
                          strokeColor: '#FDE68A',
                          weight: 1,
                          tooltip: `${node.name} · ${formatNumberFr(val, 2)} nW/cm²/sr`,
                        },
                      ];
                    })
                  : []),
                ...(activeLayer === 'no2'
                  ? [
                      { x: 302, y: 118, r: 58 * no2Scale, name: 'Panache Tanger Med' },
                      { x: 220, y: 158, r: 52 * no2Scale, name: 'Panache Tanger / TFZ' },
                      { x: 288, y: 156, r: 36 * no2Scale, name: 'Tanger Automotive City' },
                      { x: 374, y: 196, r: 38 * no2Scale, name: 'Tétouan' },
                      { x: 382, y: 128, r: 28 * no2Scale, name: 'Fnideq' },
                    ].map(
                      (p, i): RealMapCircle => ({
                        id: `no2-${i}`,
                        x: p.x,
                        y: p.y,
                        radiusMeters: p.r * 360,
                        fillColor: '#F59E0B',
                        fillOpacity: 0.34,
                        strokeColor: '#14B8A6',
                        weight: 1,
                        tooltip: p.name,
                      })
                    )
                  : []),
              ]}
              lines={
                isEmployeeFlows
                  ? employeeFlows.gravityFlows.slice(0, flowLimit).map((flow, index): RealMapLine => ({
                      id: `work-flow-${index}`,
                      points: [],
                      latLngs: [flow.from as [number, number], flow.to as [number, number]],
                      color: flow.workers >= 10000 ? '#FBBF24' : flow.workers >= 2500 ? '#2DD4BF' : '#38BDF8',
                      weight: Math.max(1, Math.min(4, Math.sqrt(flow.workers) / 45)),
                      opacity: 0.38,
                      tooltip: `${flow.origin} → ${flow.destination} · ≈ ${formatIntegerFr(flow.workers)} emplois · ${formatNumberFr(flow.distanceKm, 1)} km en ligne droite · modèle gravitaire`,
                    }))
                  : activeLayer === 'ais'
                  ? ([
                      {
                        id: 'ais-corridor-1',
                        points: [
                          [75, 112],
                          [224, 92],
                          [320, 86],
                          [520, 108],
                          [730, 136],
                        ],
                        color: '#38BDF8',
                        weight: 2.5 * aisScale,
                        dashArray: '8 6',
                        opacity: 0.8,
                      },
                      {
                        id: 'ais-link-med',
                        points: [
                          [302, 118],
                          [348, 64],
                        ],
                        color: '#BAE6FD',
                        weight: 1.8 * aisScale,
                        dashArray: '4 3',
                      },
                    ] satisfies RealMapLine[])
                  : []
              }
              markers={[
                ...(isPopulation && !hasLiveRaster && rasterProvince
                  ? PROVINCE_100M_POPULATION[rasterProvince].nuclei.map(
                      (nuc): RealMapMarker => ({
                        id: nuc.id,
                        x: nuc.x,
                        y: nuc.y,
                        color: '#FEF08A',
                        radiusPx: 4,
                        label: `${nuc.name} (${formatIntegerFr(nuc.peakHabPerHa)} hab./ha)`,
                        showLabel: true,
                      })
                    )
                  : []),
                ...(activeLayer === 'ais'
                  ? [
                      {
                        id: 'port-tanger-med',
                        x: 302,
                        y: 118,
                        color: '#38BDF8',
                        radiusPx: 7,
                        label: `Tanger Med (${formatIntegerFr(currentRecord.drivers.containerTeuK)} k EVP)`,
                        showLabel: true,
                      },
                      {
                        id: 'port-tanger-ville',
                        x: 224,
                        y: 140,
                        color: '#7DD3FC',
                        radiusPx: 5,
                        label: 'Tanger Ville',
                        showLabel: true,
                      },
                      {
                        id: 'port-al-hoceima',
                        x: 598,
                        y: 284,
                        color: '#7DD3FC',
                        radiusPx: 5,
                        label: 'Port Al Hoceïma',
                        showLabel: true,
                      },
                    ]
                  : []),
                ...(activeLayer === 'industry-port'
                  ? economyResults.industryPort.sites.map((site): RealMapMarker => {
                      const province = PROVINCES.find((item) => industryKey(item.name) === industryKey(site.province));
                      return {
                        id: `industry-port-${site.id}`,
                        latLng: [site.lat, site.lon],
                        color: site.type === 'port' ? '#38BDF8' : '#FBBF24',
                        shape: site.type === 'port' ? 'square' : 'diamond',
                        radiusPx: site.type === 'port' ? 8 : 6,
                        label: site.name,
                        showLabel: false,
                        tooltip: `${site.name} · ${site.stat} · ${site.substat} · ${site.coordinateNote}`,
                        onClick: () => { if (province) setSelectedProvince(province.id); },
                      };
                    })
                  : []),
                ...(isEmployeeFlows
                  ? [
                      ...(showCommuneOrigins ? employeeFlows.communes.map((commune): RealMapMarker => ({
                        id: `workers-origin-${commune.code}`,
                        latLng: [commune.lat, commune.lon],
                        color: '#5EEAD4', strokeColor: '#082F36', radiusPx: Math.max(2, Math.min(9, Math.sqrt(commune.employedResidents) / 115)),
                        opacity: 0.68,
                        tooltip: `${commune.name} · ${formatIntegerFr(commune.employedResidents)} actifs occupés résidents · centroïde pondéré WorldPop`,
                      })) : []),
                      ...employeeFlows.workplaces.map((workplace): RealMapMarker => ({
                        id: `workplace-${workplace.province}`,
                        latLng: [workplace.lat, workplace.lon],
                        color: '#FBBF24', strokeColor: '#451A03', shape: 'diamond',
                        radiusPx: Math.max(7, Math.min(17, Math.sqrt(workplace.permanentJobs) / 36)),
                        tooltip: `${workplace.province} · ${formatIntegerFr(workplace.permanentJobs)} emplois permanents CEE · ${formatIntegerFr(workplace.industrialJobs)} industrie`,
                        onClick: () => {
                          const province = PROVINCES.find((item) => industryKey(item.name) === industryKey(workplace.province));
                          if (province) setSelectedProvince(province.id);
                        },
                      })),
                      ...(showFuelStations ? employeeFlows.fuelStations.map((station, index): RealMapMarker => ({
                        id: `fuel-station-${index}`,
                        latLng: [station.lat, station.lon],
                        color: '#CBD5E1', strokeColor: '#0F172A', shape: 'ring', radiusPx: 2.3, opacity: 0.5,
                        tooltip: `${station.name} · point OpenStreetMap, aucune donnée de ventes ou fréquentation`,
                      })) : []),
                      ...employeeFlows.industrialSites.map((site): RealMapMarker => ({
                        id: `work-industry-${site.id}`,
                        latLng: [site.lat, site.lon], color: '#FB923C', strokeColor: '#431407', shape: 'square', radiusPx: 8,
                        tooltip: `${site.name} · ancre industrielle indicative · effectifs locaux non disponibles`,
                      })),
                    ]
                  : []),
              ]}
            />
          ) : (
          /* Interactive SVG Map with Smooth Animated ViewBox */
          <svg
            viewBox={`${animatedViewBox[0]} ${animatedViewBox[1]} ${animatedViewBox[2]} ${animatedViewBox[3]}`}
            className="w-full h-[470px] sm:h-[550px] select-none"
            role="img"
            aria-label="Carte interactive de Tanger-Tétouan-Al Hoceïma et du détroit de Gibraltar"
          >
            <defs>
              <radialGradient id="viirs-glow">
                <stop offset="0%" stopColor="#FFF3C4" stopOpacity="0.95" />
                <stop offset="30%" stopColor="#F59E0B" stopOpacity="0.62" />
                <stop offset="68%" stopColor="#B45309" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#B45309" stopOpacity="0" />
              </radialGradient>

              <radialGradient id="no2-plume">
                <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.58" />
                <stop offset="45%" stopColor="#14B8A6" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#0F5C5E" stopOpacity="0" />
              </radialGradient>

              <radialGradient id="ais-glow">
                <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.9" />
                <stop offset="35%" stopColor="#38BDF8" stopOpacity="0.52" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0" />
              </radialGradient>


              <pattern
                id="dark-cloud-hatch"
                width="10"
                height="10"
                patternTransform="rotate(35 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="10" stroke="#94A3B8" strokeWidth="1.2" opacity="0.22" />
              </pattern>
            </defs>

            {/* Cartographic Grid */}
            <g stroke="#182432" strokeWidth="0.6" strokeDasharray="3 5">
              <line x1="70" y1="120" x2="740" y2="120" />
              <line x1="70" y1="240" x2="740" y2="240" />
              <line x1="70" y1="360" x2="740" y2="360" />
              <line x1="200" y1="20" x2="200" y2="520" />
              <line x1="400" y1="20" x2="400" y2="520" />
              <line x1="600" y1="20" x2="600" y2="520" />
            </g>

            {/* Southern Spain / Gibraltar reference */}
            <path
              d="M 100,20 L 420,20 L 408,42 L 352,66 L 315,64 L 260,54 L 185,36 L 100,25 Z"
              fill="#0E1721"
              stroke="#1E2C3B"
              strokeWidth="1"
            />
            <text x="278" y="42" fill="#526071" fontSize="9.5" letterSpacing="1.5">
              ESPAGNE · ALGÉSIRAS
            </text>

            {/* Sea Labels */}
            <text x="115" y="125" fill="#41556B" fontSize="10" fontStyle="italic">
              Océan Atlantique
            </text>
            <text x="275" y="88" fill="#4F6B88" fontSize="10.5" fontStyle="italic">
              Détroit de Gibraltar
            </text>
            <text x="560" y="165" fill="#41556B" fontSize="10.5" fontStyle="italic">
              Mer Méditerranée
            </text>

            {/* Southern Morocco context */}
            <path
              d="M 154,368 L 222,382 L 210,442 L 256,488 L 352,474 L 368,366 L 502,386 L 584,414 L 672,392 L 730,420 L 730,520 L 115,520 L 136,390 Z"
              fill="#0B121A"
              stroke="#172330"
              strokeWidth="0.8"
            />

            {/* 8 TTA Province Polygons */}
            {provinceMetrics.map(({ meta }) => {
              const isSelected = selectedProvince === meta.id;
              const isDimmed = Boolean(zoomedProvince && zoomedProvince !== meta.id);
              const isZoomTarget = zoomedProvince === meta.id;
              return (
                <path
                  key={meta.id}
                  d={meta.path}
                  fill={isZoomTarget ? '#0B1722' : getProvinceFill(meta.id)}
                  stroke={isSelected ? '#5EEAD4' : '#26384B'}
                  strokeWidth={(isSelected ? 2.2 : 1.1) * zoomScale}
                  opacity={isDimmed ? 0.16 : 1}
                  className="cursor-pointer transition-opacity duration-300 hover:brightness-125"
                  onClick={() => {
                    if (isPopulation) {
                      zoomIntoProvince(meta.id);
                    } else {
                      setSelectedProvince(meta.id);
                    }
                  }}
                />
              );
            })}

            {/* POPULATION 100 m FALLBACK GRID (SVG Polygon mode) */}
            {isPopulation && rasterProvince && (
              <g pointerEvents="none">
                {PROVINCE_100M_POPULATION[rasterProvince].cells100m.map((cell) => (
                  <rect
                    key={cell.id}
                    x={cell.x}
                    y={cell.y}
                    width={cell.size}
                    height={cell.size}
                    rx={0.5 * zoomScale}
                    fill={
                      cell.habPerHa >= 110
                        ? '#FEF08A'
                        : cell.habPerHa >= 45
                        ? '#5EEAD4'
                        : cell.habPerHa >= 18
                        ? '#14B8A6'
                        : '#0F5C5E'
                    }
                    fillOpacity={0.25 + cell.intensity * 0.6}
                  >
                    <title>{`${formatIntegerFr(cell.habPerHa)} hab./ha`}</title>
                  </rect>
                ))}
                {PROVINCE_100M_POPULATION[rasterProvince].nuclei.map((nuc) => (
                  <g key={nuc.id}>
                    <circle
                      cx={nuc.x}
                      cy={nuc.y}
                      r={2.5 * zoomScale}
                      fill="#FEF08A"
                      stroke="#0A1016"
                      strokeWidth={0.8 * zoomScale}
                    />
                    <text
                      x={nuc.x}
                      y={nuc.y - 5 * zoomScale}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize={8 * zoomScale}
                      fontWeight="600"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {nuc.name}
                    </text>
                  </g>
                ))}
              </g>
            )}

            {/* ECONOMIC LAYERS */}
            {activeLayer === 'ndvi' && (
              <g pointerEvents="none">
                <ellipse
                  cx="206"
                  cy="308"
                  rx="44"
                  ry="52"
                  fill="none"
                  stroke="#FDE68A"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.6"
                />
                <text x="206" y="372" textAnchor="middle" fill="#FDE68A" fontSize="9.5" opacity="0.85">
                  Plaine du Loukkos (NDVI {formatNumberFr(currentRecord.drivers.ndviLoukkos, 2)})
                </text>
              </g>
            )}

            {activeLayer === 'viirs' &&
              URBAN_LIGHT_NODES.map((node) => {
                const viirsRow = activeViirsByProvince[node.province];
                const val = getNightlightsValue(viirsRow, viirsScreenedOnly);
                if (val === null) return null;
                const nodeScale = Math.max(0.32, Math.min(1.45, Math.sqrt(val / 6.0)));
                const r = node.baseRadius * (0.55 + 0.45 * nodeScale);
                return (
                  <g key={node.name} pointerEvents="none">
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={r}
                      fill="url(#viirs-glow)"
                      opacity={Math.min(1, 0.65 * node.intensity * nodeScale)}
                    />
                    <circle cx={node.x} cy={node.y} r={2.2} fill="#FFFBEB" opacity="0.9" />
                  </g>
                );
              })}

            {activeLayer === 'no2' && (
              <g pointerEvents="none">
                {[
                  { x: 302, y: 118, r: 58 * no2Scale },
                  { x: 220, y: 158, r: 52 * no2Scale },
                  { x: 288, y: 156, r: 36 * no2Scale },
                  { x: 374, y: 196, r: 38 * no2Scale },
                  { x: 382, y: 128, r: 28 * no2Scale },
                  { x: 220, y: 84, r: 44 * no2Scale },
                  { x: 420, y: 92, r: 42 * no2Scale },
                ].map((plume, i) => (
                  <circle key={i} cx={plume.x} cy={plume.y} r={plume.r} fill="url(#no2-plume)" />
                ))}
              </g>
            )}

            {activeLayer === 'ais' && (
              <g pointerEvents="none">
                <path
                  d="M 75,112 C 165,98 245,86 320,86 C 410,86 520,108 730,136"
                  fill="none"
                  stroke="#38BDF8"
                  strokeWidth={2.5 * aisScale}
                  strokeDasharray="8 6"
                  opacity="0.65"
                />
                <path
                  d="M 75,126 C 170,112 250,98 322,98 C 410,98 525,124 730,154"
                  fill="none"
                  stroke="#0EA5E9"
                  strokeWidth={2.0 * aisScale}
                  opacity="0.45"
                />
                <line
                  x1="302"
                  y1="118"
                  x2="348"
                  y2="64"
                  stroke="#BAE6FD"
                  strokeWidth={1.6 * aisScale}
                  strokeDasharray="4 3"
                  opacity="0.7"
                />
                <line
                  x1="224"
                  y1="140"
                  x2="258"
                  y2="56"
                  stroke="#7DD3FC"
                  strokeWidth={1.2 * aisScale}
                  strokeDasharray="3 3"
                  opacity="0.55"
                />
                <circle cx="302" cy="118" r={38 * aisScale} fill="url(#ais-glow)" />
                <circle cx="224" cy="140" r={22 * aisScale} fill="url(#ais-glow)" />
                <circle cx="598" cy="284" r={16 * aisScale} fill="url(#ais-glow)" />
                <text x="302" y="106" textAnchor="middle" fill="#E0F2FE" fontSize="9.5" fontWeight="600">
                  Tanger Med ({formatIntegerFr(currentRecord.drivers.containerTeuK)} k EVP)
                </text>
                <text x="210" y="132" textAnchor="end" fill="#BAE6FD" fontSize="9">
                  Tanger Ville
                </text>
                <text x="606" y="274" textAnchor="start" fill="#BAE6FD" fontSize="9">
                  Port Al Hoceïma
                </text>
              </g>
            )}

            {/* Cloud Cover Hatched Overlay when economic month has heavy clouds (non-VIIRS layers) */}
            {themeGroup === 'economic' && !isViirs && currentRecord.cloudCover && (
              <g pointerEvents="none">
                <path
                  d="M 135,104 L 690,104 L 690,488 L 135,488 Z"
                  fill="url(#dark-cloud-hatch)"
                />
              </g>
            )}

            {/* Province labels */}
            {provinceMetrics.map(({ meta, localIndex, yoyPct, services }) => {
                if (isPopulation && zoomedProvince) return null;
                const isSelected = selectedProvince === meta.id;
                let subLabel = isPopulation
                  ? `${formatIntegerFr(Math.round(services.population.worldPop2025 / 1000))} k hab.`
                  : `${formatNumberFr(localIndex)} (${formatPercentFr(yoyPct)})`;
                if (activeLayer === 'chirps') {
                  const chirpsRow = chirps.byProvince[meta.id];
                  const rain = chirpsRow?.rainfall_mm;
                  subLabel =
                    rain !== null && rain !== undefined
                      ? `${formatNumberFr(rain, 1)} mm`
                      : '—';
                }
                if (activeLayer === 'viirs') {
                  const viirsRow = activeViirsByProvince[meta.id];
                  const val = getNightlightsValue(viirsRow, viirsScreenedOnly);
                  subLabel = !viirsRow
                    ? '—'
                    : val !== null
                    ? `${formatNumberFr(val, 2)} nW${!viirsRow.quality_screen ? ' (!)' : ''}`
                    : `Rejeté (${Math.round(viirsRow.ntl_quality_prop_0_good * 100)} %)`;
                }

                return (
                  <g key={`lbl-${meta.id}`} pointerEvents="none" opacity={isSelected ? 1 : 0.88}>
                    <text
                      x={meta.labelPos[0]}
                      y={meta.labelPos[1] - 2}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="10.5"
                      fontWeight="600"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
                    >
                      {meta.name}
                    </text>
                    <text
                      x={meta.labelPos[0]}
                      y={meta.labelPos[1] + 11}
                      textAnchor="middle"
                      fill={isSelected ? '#5EEAD4' : '#CBD5E1'}
                      fontSize="9.5"
                      fontFamily="IBM Plex Mono, monospace"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
                    >
                      {subLabel}
                    </text>
                  </g>
                );
              })}
          </svg>
          )}

          {isEmployeeFlows && (
            <section className="hidden" aria-label="Ancien panneau mobilité remplacé par l’observatoire détaillé">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg text-[#F2F0EA]">Mobilité des actifs et demande de transport</h2>
                  <p className="text-[11px] text-[#9AA5B4]">Estimations bâties à partir des marges communales du RGPH et des emplois CEE, pondérées par WorldPop.</p>
                </div>
                <div className="flex items-center gap-1.5" role="group" aria-label="Scénario d'horaire d'équipe">
                  {(['06:00', '14:00', '22:00'] as const).map((shift) => (
                    <button key={shift} type="button" onClick={() => setSelectedShift(shift)} aria-pressed={selectedShift === shift}
                      className={`px-3 py-1.5 rounded border text-xs font-mono ${selectedShift === shift ? 'bg-[#0F5C5E] border-[#5EEAD4] text-white' : 'bg-white/5 border-white/10 text-[#CBD5E1] hover:bg-white/10'}`}>
                      {shift}
                    </button>
                  ))}
                  <span className="mx-1 text-[#475569]">|</span>
                  {([0, 10, 20] as const).map((shock) => (
                    <button key={shock} type="button" onClick={() => setFuelShockPct(shock)} aria-pressed={fuelShockPct === shock}
                      className={`px-2.5 py-1.5 rounded border text-[11px] font-mono ${fuelShockPct === shock ? 'bg-[#7C2D12] border-[#FB923C] text-white' : 'bg-white/5 border-white/10 text-[#CBD5E1] hover:bg-white/10'}`}>
                      Diesel +{shock}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid md:grid-cols-2 gap-3 rounded-lg border border-white/10 bg-[#091018] p-3">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <label htmlFor="shift-share" className="text-[#CBD5E1]">Part des emplois industriels affectée au poste {selectedShift}</label>
                    <span className="font-mono text-[#FBBF24]">{shiftSharePct} % · ≈ {formatIntegerFr(shiftPeakJobs)} personnes</span>
                  </div>
                  <input id="shift-share" type="range" min={0} max={100} step={1} value={shiftSharePct}
                    onChange={(event) => setShiftSharePct(Number(event.target.value))}
                    className="mt-2 w-full accent-[#FBBF24] cursor-pointer" />
                  <div className="text-[9px] text-[#64748B]">Ajuste l’hypothèse faute d’horaires réels par entreprise.</div>
                </div>
                <div className="flex flex-wrap items-center justify-start md:justify-end gap-2">
                  <span className="text-[10px] text-[#94A3B8]">Flux sur la carte</span>
                  {([10, 20, 40] as const).map((count) => (
                    <button key={count} type="button" onClick={() => setFlowLimit(count)} aria-pressed={flowLimit === count}
                      className={`px-2 py-1 rounded border text-[10px] font-mono ${flowLimit === count ? 'bg-[#0F5C5E] border-[#5EEAD4] text-white' : 'bg-white/5 border-white/10 text-[#CBD5E1]'}`}>
                      {count}
                    </button>
                  ))}
                  <button type="button" onClick={() => setShowCommuneOrigins((value) => !value)} aria-pressed={showCommuneOrigins}
                    className={`px-2 py-1 rounded border text-[10px] ${showCommuneOrigins ? 'border-[#5EEAD4]/50 text-[#5EEAD4]' : 'border-white/10 text-[#94A3B8]'}`}>
                    Origines {showCommuneOrigins ? 'on' : 'off'}
                  </button>
                  <button type="button" onClick={() => setShowFuelStations((value) => !value)} aria-pressed={showFuelStations}
                    className={`px-2 py-1 rounded border text-[10px] ${showFuelStations ? 'border-[#CBD5E1]/40 text-[#CBD5E1]' : 'border-white/10 text-[#94A3B8]'}`}>
                    Stations {showFuelStations ? 'on' : 'off'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  ['Actifs occupés résidents', formatIntegerFr(flowStats.rgphEmployedResidents), 'HCP RGPH 2024 · observé'],
                  ['Emplois permanents CEE', formatIntegerFr(flowStats.ceePermanentJobs), 'HCP CEE 2023–2024 · observé'],
                  ['Emplois industriels', formatIntegerFr(flowStats.ceeIndustrialJobs), 'HCP CEE · observé'],
                  ['Distance domicile–travail', `${formatNumberFr(flowStats.modeledAvgDistanceKm, 1)} km`, 'moyenne aller · modèle gravitaire'],
                  ['Voiture · km/jour', `≈ ${formatIntegerFr(flowStats.modeledCarVehicleKmDay)} km`, 'aller-retour · part modale et occupation supposée'],
                  ['Actifs utilisant une voiture', `≈ ${formatIntegerFr(flowStats.modeledCarCommuters)}`, 'part modale RGPH appliquée aux emplois CEE'],
                  ['Carburant voiture estimé', `≈ ${formatIntegerFr(flowStats.modeledCarLitresDay)} L/j`, 'aller-retour · 7 L/100 km · 1,3 pers./voiture'],
                  ['Trafic routier CNER', `${formatIntegerFr(flowStats.cnerRoadSections)} tronçons`, `TMJA 2024 · moyenne ${formatIntegerFr(flowStats.cnerTmjaMean)} véh./j`],
                  ['Stations-service OSM', formatIntegerFr(flowStats.osmFuelStations), 'emplacements · sans ventes ni passages'],
                  ['Surcoût diesel simulé', flowStats.dieselRetailSnapshot ? `${formatIntegerFr(flowStats.modeledCarLitresDay * (flowStats.dieselRetailSnapshot.min + flowStats.dieselRetailSnapshot.max) / 2 * fuelShockPct / 100)} DH/j` : 'n.d.', `choc +${fuelShockPct}% · prix national ${flowStats.dieselRetailSnapshot?.date ?? 'n.d.'}`],
                ].map(([label, value, note]) => (
                  <div key={label} className="rounded-lg border border-white/10 bg-[#091018] p-3 min-h-[82px]">
                    <div className="text-[10px] text-[#9AA5B4]">{label}</div>
                    <div className="mt-1 font-mono text-lg text-[#F2F0EA] tabular-nums">{value}</div>
                    <div className="mt-1 text-[9px] text-[#64748B]">{note}</div>
                  </div>
                ))}
              </div>
              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 text-[11px]">
                <div className="rounded-lg border border-white/10 bg-[#091018] p-3 space-y-1.5 text-[#CBD5E1]">
                  <div className="font-medium text-[#F2F0EA]">Signaux économiques liés</div>
                  <div>Carburant — IPC HCP {flowStats.fuelCpiLatest}: {flowStats.fuelCpiSeries.map((x) => `${x.city} ${formatNumberFr(x.value, 1)}`).join(' · ')}</div>
                  <div>Diesel au détail (Sadiqi, national) — {flowStats.dieselRetailSnapshot?.date}: {formatNumberFr(flowStats.dieselRetailSnapshot?.min, 2)}–{formatNumberFr(flowStats.dieselRetailSnapshot?.max, 2)} DH/L</div>
                  <div>Recherche « offre emploi » — Google Trends {flowStats.googleTrendsOffer?.week}: indice {flowStats.googleTrendsOffer?.index ?? 'n.d.'}/100 · région héritée « {flowStats.googleTrendsOffer?.legacyRegion ?? 'n.d.'} »</div>
                  <div>Chômage TTA — {flowStats.unemploymentPeriod}: {formatNumberFr(flowStats.unemploymentPct, 1)} %</div>
                  <div>Port Tanger Med — S1 2026: {formatNumberFr(flowStats.portTonnesS1 / 1e6, 1)} Mt ({formatPercentFr(flowStats.portGrowthPct)})</div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#091018] p-3 space-y-1.5 text-[#CBD5E1]">
                  <div className="font-medium text-[#F2F0EA]">Activité portuaire et spatiale</div>
                  <div>PortWatch/AIS — {flowStats.portWatchLatest?.date}: {formatIntegerFr(flowStats.portWatchLatest?.calls ?? 0)} escales estimées</div>
                  <div>Tanger Med ANP S1 2026: {formatNumberFr(flowStats.portTonnesS1 / 1e6, 1)} Mt · {formatPercentFr(flowStats.portGrowthPct)}</div>
                  <div>Sentinel‑5P NO₂: {flowStats.no2Latest?.date ?? 'n.d.'} · moyenne observée sur la zone analysée</div>
                  <div>VIIRS: {flowStats.viirsLatest?.date ?? 'n.d.'} · radiance moyenne QA0 {flowStats.viirsLatest ? `${formatNumberFr(flowStats.viirsLatest.value, 2)} nW/cm²/sr` : 'n.d.'}</div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#091018] p-3 space-y-2 text-[#CBD5E1]">
                  <div className="font-medium text-[#F2F0EA]">Trafic et sécurité routière</div>
                  <div>CNER RN2 — moyennes par jour de semaine aux postes instrumentés, 2024</div>
                  <div className="flex items-end gap-1 h-12 pt-1">
                    {Object.entries(flowStats.cnerWeekdayProfile).map(([day, value]) => (
                      <div key={day} className="flex-1 flex flex-col items-center gap-1" title={`${day}: ${formatIntegerFr(value)} véhicules/jour`}>
                        <div className="w-full rounded-t bg-[#38BDF8]/80" style={{ height: `${Math.max(5, (value / Math.max(...Object.values(flowStats.cnerWeekdayProfile)))*34)}px` }} />
                        <span className="text-[8px] text-[#94A3B8]">{day.slice(0, 2)}</span>
                      </div>
                    ))}
                  </div>
                  <div>Accidents 2024: {formatIntegerFr(flowStats.roadAccidents2024)} · décès: {formatIntegerFr(flowStats.roadDeaths2024)} (HCP/CNER)</div>
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-[#7F8B99]">Le trait représente un flux gravitaire entre centroïdes; survolez-le pour lire la paire et son volume estimé. La distance est une ligne droite, pas un itinéraire routier. L’effectif du poste est une hypothèse ajustable; les horaires d’entreprise, GPS de navettes, vitesses en temps réel et ventes de carburant ne sont pas disponibles. Le carburant simule un aller-retour (7 L/100 km, 1,3 personne/voiture), pas une consommation mesurée; le choc de coût suppose que tous les véhicules simulés roulent au diesel et applique le prix national indicatif Sadiqi. Google Trends est un indice relatif d’une ancienne région qui n’inclut pas toute la TTA.</p>
            </section>
          )}

          {/* Bottom Bar: Time Slider for Economic Layers OR Analytical Distinction Strip for Service Layers */}
          {isChirps ? (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={chirpsPeriods.length === 0}
                    onClick={() => {
                      if (chirpsPeriods.length === 0) return;
                      if (chirpsMonthIdx >= chirpsPeriods.length - 1 && !isPlaying) {
                        setChirpsPeriod(chirpsPeriods[0]);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#0F5C5E] text-white hover:bg-[#147477] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Lecture 1981–2026</span>
                      </>
                    )}
                  </button>
                  <span className="text-xs text-[#9AA5B4] capitalize font-mono tabular-nums">
                    {activeChirpsPeriod ? formatMonthFr(activeChirpsPeriod) : '—'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {CHIRPS_MILESTONES.map((ms) => {
                    const isAvailable = chirpsPeriods.includes(ms.period);
                    const isCurrent = activeChirpsPeriod === ms.period;
                    return (
                      <button
                        key={ms.period}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => {
                          setIsPlaying(false);
                          if (isAvailable) setChirpsPeriod(ms.period);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
                          isCurrent
                            ? 'bg-white/15 text-[#5EEAD4]'
                            : 'bg-white/5 text-[#9AA5B4] hover:text-[#F2F0EA]'
                        }`}
                      >
                        {ms.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="range"
                aria-label="Sélectionner le mois CHIRPS entre janvier 1981 et octobre 2026"
                min={0}
                max={Math.max(0, chirpsPeriods.length - 1)}
                disabled={chirpsPeriods.length === 0}
                value={chirpsMonthIdx}
                onChange={(e) => {
                  setIsPlaying(false);
                  const nextPeriod = chirpsPeriods[Number(e.target.value)];
                  if (nextPeriod) setChirpsPeriod(nextPeriod);
                }}
                className="w-full accent-[#38BDF8] cursor-pointer h-1.5 bg-white/15 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-[#64748B] font-mono mt-1">
                <span>janv. 1981</span>
                <span>1990</span>
                <span>2000</span>
                <span>2010</span>
                <span>2020</span>
                <span>oct. 2026</span>
              </div>
            </div>
          ) : isViirs ? (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={viirsPeriods.length === 0}
                    onClick={() => {
                      if (viirsPeriods.length === 0) return;
                      if (viirsMonthIdx >= viirsPeriods.length - 1 && !isPlaying) {
                        setViirsPeriod(viirsPeriods[0]);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#0F5C5E] text-white hover:bg-[#147477] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Lecture 2012–2025</span>
                      </>
                    )}
                  </button>
                  <span className="text-xs text-[#9AA5B4] capitalize font-mono tabular-nums">
                    {activeViirsPeriod ? formatMonthFr(activeViirsPeriod) : '—'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {VIIRS_MILESTONES.map((ms) => {
                    const isAvailable = viirsPeriods.includes(ms.period);
                    const isCurrent = activeViirsPeriod === ms.period;
                    return (
                      <button
                        key={ms.period}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => {
                          setIsPlaying(false);
                          if (isAvailable) setViirsPeriod(ms.period);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
                          isCurrent
                            ? 'bg-white/15 text-[#5EEAD4]'
                            : 'bg-white/5 text-[#9AA5B4] hover:text-[#F2F0EA]'
                        }`}
                      >
                        {ms.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="range"
                aria-label="Sélectionner le mois d'observation VIIRS entre janvier 2012 et décembre 2025"
                min={0}
                max={Math.max(0, viirsPeriods.length - 1)}
                disabled={viirsPeriods.length === 0}
                value={viirsMonthIdx}
                onChange={(e) => {
                  setIsPlaying(false);
                  const nextPeriod = viirsPeriods[Number(e.target.value)];
                  if (nextPeriod) setViirsPeriod(nextPeriod);
                }}
                className="w-full accent-[#FBBF24] cursor-pointer h-1.5 bg-white/15 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-[#64748B] font-mono mt-1">
                <span>janv. 2012</span>
                <span>2014</span>
                <span>2016</span>
                <span>2018</span>
                <span>2020</span>
                <span>2022</span>
                <span>2024</span>
                <span>déc. 2025</span>
              </div>
            </div>
          ) : isEmployeeFlows ? (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9AA5B4]">
              <div className="flex flex-wrap items-center gap-3">
                <span><i className="inline-block w-2.5 h-2.5 mr-1.5 rounded-full bg-[#5EEAD4]" />Actifs occupés résidents · taille = effectif communal</span>
                <span><i className="inline-block w-3 h-3 mr-1.5 bg-[#FBBF24] rotate-45" />Emplois CEE par province</span>
                <span><i className="inline-block w-2 h-2 mr-1.5 rounded-full border border-[#CBD5E1]" />Station OSM</span>
              </div>
              <div className="text-[11px]">Flux gravitaires · CNER annuel · stations OSM · sites industriels indicatifs</div>
            </div>
          ) : isIndustryPort ? (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9AA5B4]">
              <div className="flex flex-wrap items-center gap-3">
                <span><i className="inline-block w-3 h-3 mr-1.5 bg-[#FBBF24] rotate-45" />Zone industrielle (repère indicatif)</span>
                <span><i className="inline-block w-3 h-3 mr-1.5 bg-[#38BDF8]" />Port</span>
                <span>Couleur des provinces : part des emplois industriels TTA</span>
              </div>
              <div className="text-[11px]">HCP CEE 2023–2024 · ANP S1 2026 · trafic global incluant le transbordement</div>
            </div>
          ) : themeGroup === 'economic' ? (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-2.5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (monthIdx >= MONTHLY_SERIES.length - 1 && !isPlaying) {
                        setMonthIdx(0);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#0F5C5E] text-white hover:bg-[#147477] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Lecture 2019–2026</span>
                      </>
                    )}
                  </button>
                  <span className="text-xs text-[#9AA5B4] capitalize font-mono tabular-nums">
                    {formatMonthFr(currentRecord.ym)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {MILESTONES.map((ms) => {
                    const targetIdx = MONTHLY_SERIES.findIndex((m) => m.ym === ms.ym);
                    const isCurrent = targetIdx === monthIdx;
                    return (
                      <button
                        key={ms.ym}
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          if (targetIdx >= 0) setMonthIdx(targetIdx);
                        }}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isCurrent
                            ? 'bg-white/15 text-[#5EEAD4]'
                            : 'bg-white/5 text-[#9AA5B4] hover:text-[#F2F0EA]'
                        }`}
                      >
                        {ms.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="range"
                aria-label="Sélectionner le mois d'observation entre janvier 2019 et octobre 2026"
                min={0}
                max={MONTHLY_SERIES.length - 1}
                value={monthIdx}
                onChange={(e) => {
                  setIsPlaying(false);
                  setMonthIdx(Number(e.target.value));
                }}
                className="w-full accent-[#2DD4BF] cursor-pointer h-1.5 bg-white/15 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-[#64748B] font-mono mt-1">
                <span>janv. 2019</span>
                <span>2020</span>
                <span>2021</span>
                <span>2022</span>
                <span>2023</span>
                <span>2024</span>
                <span>2025</span>
                <span>oct. 2026</span>
              </div>
            </div>
          ) : (
            <div className="border-t border-white/10 bg-[#0D151D] px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9AA5B4]">
              <div className="flex flex-wrap items-center gap-1.5">
                {PROVINCES.map((prov) => {
                  const isZoomed = zoomedProvince === prov.id;
                  return (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => zoomIntoProvince(prov.id)}
                      className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isZoomed
                          ? 'bg-[#0F5C5E] text-white'
                          : 'bg-white/5 text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {prov.name}
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-[#9AA5B4]">
                {zoomedProvince
                  ? 'Échap ou « Vue régionale » pour dézoomer'
                  : 'Grille 1 km régionale · Cliquez pour charger 100 m'}
              </div>
            </div>
          )}
        </div>

        {/* Province / Facility Inspector Side Panel */}
        {activeProvDetail && (
          <aside className={`${isDecisionLayer ? 'lg:col-span-4 xl:col-span-3' : 'lg:col-span-4'} bg-[#0D151D] border border-white/10 rounded-xl p-5 sm:p-6 flex flex-col justify-between`}>
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#5EEAD4] font-medium">
                    Province · Chef-lieu {activeProvDetail.meta.capital}
                  </div>
                  <h2 className="font-serif text-2xl font-medium text-[#F2F0EA] mt-1">
                    {activeProvDetail.meta.name}
                  </h2>
                  <div className="text-xs text-[#9AA5B4] mt-1 tabular-nums">
                    {isIndustryPort
                      ? `HCP CEE ${selectedIndustryRow?.period ?? '2023–2024'} · établissements industriels`
                      : `RGPH 2024 (recensé) : ${formatIntegerFr(activeProvDetail.services.population.rgph2024)} hab.`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProvince(null);
                  }}
                  aria-label="Fermer le panneau provincial"
                  className="p-1.5 text-[#9AA5B4] hover:text-[#F2F0EA] rounded-md hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isChirps ? (
                <ChirpsSidePanel
                  provinceName={activeProvDetail.meta.name}
                  monthRow={chirps.byProvince[activeProvDetail.meta.id]}
                  monthlyData={activeChirpsMonthly}
                  monthlyStatus={chirps.monthlyStatus}
                  seriesData={chirps.series}
                  seriesStatus={chirps.seriesStatus}
                  selectedPeriod={activeChirpsPeriod}
                  onSelectPeriod={(period) => {
                    setIsPlaying(false);
                    setChirpsPeriod(period);
                  }}
                />
              ) : isViirs ? (
                <NightlightsSidePanel
                  provinceName={activeProvDetail.meta.name}
                  monthRow={activeViirsByProvince[activeProvDetail.meta.id]}
                  seriesData={nightlights.series}
                  seriesStatus={nightlights.seriesStatus}
                  monthlyStatus={nightlights.monthlyStatus}
                  screenedOnly={viirsScreenedOnly}
                  selectedPeriod={activeViirsPeriod}
                  onSelectPeriod={(period) => {
                    setIsPlaying(false);
                    setViirsPeriod(period);
                  }}
                />
              ) : isEmployeeFlows ? (
                <>
                  <div className="grid grid-cols-2 gap-4 pb-4 border-b border-white/10">
                    <div>
                      <div className="text-xs text-[#9AA5B4]">Emplois permanents CEE</div>
                      <div className="font-mono text-2xl font-medium text-[#FBBF24] mt-1 tabular-nums">{selectedWorkplace ? formatIntegerFr(selectedWorkplace.permanentJobs) : 'n.d.'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#9AA5B4]">Industrie CEE</div>
                      <div className="font-mono text-2xl font-medium text-[#5EEAD4] mt-1 tabular-nums">{selectedWorkplace ? formatIntegerFr(selectedWorkplace.industrialJobs) : 'n.d.'}</div>
                    </div>
                  </div>
                  <div className="text-sm text-[#CBD5E1]">Établissements industriels: <strong className="text-[#F2F0EA]">{selectedWorkplace ? formatIntegerFr(selectedWorkplace.establishments) : 'n.d.'}</strong></div>
                  <div className="rounded-lg bg-[#070C12] border border-white/10 p-3 space-y-2 text-xs text-[#CBD5E1]">
                    <div className="font-medium text-[#F2F0EA]">Origines et modes de déplacement</div>
                    <div>Effectif RGPH de la commune d’origine géographique affichée sur la carte; les destinations sont allouées au niveau provincial.</div>
                    <div>Voiture: {formatNumberFr(flowStats.modeSharesPct['Voiture privée'], 1)} % · transport employeur: {formatNumberFr(flowStats.modeSharesPct['Transport employeur'], 1)} % · marche: {formatNumberFr(flowStats.modeSharesPct['À pied'], 1)} %</div>
                  </div>
                  <p className="text-[11px] text-[#9AA5B4] leading-relaxed">Le chiffre provincial est observé dans le CEE; la répartition domicile–travail est une simulation contrainte par les emplois, la distance et la localisation résidentielle WorldPop.</p>
                </>
              ) : isIndustryPort ? (
                <>
                  <div className="grid grid-cols-2 gap-4 pb-4 border-b border-white/10">
                    <div>
                      <div className="text-xs text-[#9AA5B4]">Emplois industriels</div>
                      <div className="font-mono text-2xl font-medium text-[#FBBF24] mt-1 tabular-nums">{selectedIndustryRow ? formatIntegerFr(selectedIndustryRow.industrialJobs) : 'n.d.'}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#9AA5B4]">Part des emplois TTA</div>
                      <div className="font-mono text-2xl font-medium text-[#5EEAD4] mt-1 tabular-nums">{selectedIndustryRow ? `${formatNumberFr(selectedIndustryRow.regionalIndustrialJobsSharePct, 1)} %` : 'n.d.'}</div>
                    </div>
                  </div>
                  <div className="text-sm text-[#CBD5E1]">Établissements industriels : <strong className="text-[#F2F0EA]">{selectedIndustryRow ? formatIntegerFr(selectedIndustryRow.industrialEstablishments) : 'n.d.'}</strong></div>
                  <div className="rounded-lg bg-[#070C12] border border-white/10 p-3 space-y-2 text-xs text-[#CBD5E1]">
                    <div className="font-medium text-[#F2F0EA]">Contexte portuaire régional · ANP S1 2026</div>
                    <div>Part du trafic national global : <strong>{formatNumberFr(portData.ttaShareNationalGlobalPct, 1)} %</strong></div>
                    <div>Part du trafic national domestique : <strong>{formatNumberFr(portData.ttaShareNationalDomesticPct, 1)} %</strong></div>
                    <div>Tanger Med : <strong>{formatNumberFr(portData.tangerMedTrafficTonnes / 1e6, 1)} Mt</strong> · {formatPercentFr(portData.tangerMedGrowthPct)} sur un an</div>
                  </div>
                  <p className="text-[11px] text-[#9AA5B4] leading-relaxed">Les emplois sont localisés à l’échelle provinciale. Les points indiquent les sites (centroïdes approximatifs) ; le tonnage portuaire, qui inclut le transbordement, ne mesure pas la production régionale.</p>
                </>
              ) : themeGroup === 'economic' ? (
                <>
                  <div className="grid grid-cols-2 gap-4 pb-4 border-b border-white/10">
                    <div>
                      <div className="text-xs text-[#9AA5B4]">
                        Indice local ({formatMonthFr(currentRecord.ym, true)})
                      </div>
                      <div className="font-mono text-3xl font-medium text-[#5EEAD4] mt-1 tabular-nums">
                        {formatNumberFr(activeProvDetail.localIndex)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#9AA5B4]">Glissement sur un an</div>
                      <div
                        className={`font-mono text-2xl font-medium mt-1.5 tabular-nums ${
                          activeProvDetail.yoyPct >= 0 ? 'text-[#5EEAD4]' : 'text-[#F59E0B]'
                        }`}
                      >
                        {formatPercentFr(activeProvDetail.yoyPct)}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    {activeProvDetail.meta.economicProfile}
                  </p>

                  <div className="space-y-2.5">
                    <div className="text-xs font-medium text-[#D1D5DB]">
                      Poids des 4 piliers dans la province
                    </div>
                    {PILLAR_LIST.map((pil) => {
                      const w = Math.round(activeProvDetail.meta.weights[pil.id] * 100);
                      const isDom = activeProvDetail.meta.dominantPillar === pil.id;
                      return (
                        <div key={pil.id} className="space-y-1">
                          <div className="flex justify-between text-xs tabular-nums">
                            <span className={isDom ? 'text-[#5EEAD4] font-medium' : 'text-[#9AA5B4]'}>
                              {pil.name} {isDom ? '(dominant)' : ''}
                            </span>
                            <span className="font-mono text-[#E2E8F0]">{w}&nbsp;%</span>
                          </div>
                          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isDom ? 'bg-[#2DD4BF]' : 'bg-[#64748B]'
                              }`}
                              style={{ width: `${w}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                /* Services & Territorial Side Panel Details (Observed vs Modelled clearly separated) */
                <div className="space-y-4 text-xs">
                  {/* Population (with 1 km -> 100 m Zoom Controls & Sub-center Breakdown) */}
                  <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-[#5EEAD4]">
                        Population : recensé vs estimé
                      </div>
                      {zoomedProvince === activeProvDetail.meta.id ? (
                        <button
                          type="button"
                          onClick={zoomOutToRegion}
                          className="inline-flex items-center gap-1 text-[11px] text-[#FBBF24] hover:underline cursor-pointer shrink-0"
                        >
                          <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                          <span>Vue 1 km</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => zoomIntoProvince(activeProvDetail.meta.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#5EEAD4] hover:underline cursor-pointer shrink-0"
                        >
                          <ZoomIn className="w-3 h-3" aria-hidden="true" />
                          <span>Charger 100 m</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 tabular-nums">
                      <div>
                        <div className="text-[#9AA5B4]">RGPH 2014 → 2024</div>
                        <div className="font-mono text-[#F2F0EA]">
                          {formatIntegerFr(activeProvDetail.services.population.rgph2014)} →{' '}
                          {formatIntegerFr(activeProvDetail.services.population.rgph2024)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#9AA5B4]">WorldPop 2024 calibré (100 m)</div>
                        <div className="font-mono text-[#FBBF24]">
                          {rasterProvince === activeProvDetail.meta.id && currentRaster?.metadata
                            ? formatIntegerFr(currentRaster.metadata.population)
                            : formatIntegerFr(activeProvDetail.services.population.worldPop2025)}
                        </div>
                      </div>
                    </div>
                    <div className="text-[#9AA5B4] tabular-nums">
                      Eau courante : {formatNumberFr(activeProvDetail.services.population.pipedWaterAccessPct)}&nbsp;% ·
                      À plus de 30 min des soins primaires (voiture, estimé) :{' '}
                      <span className="text-[#FBBF24] font-mono">
                        {formatResult(accessByGeo.get(territoryIds[activeProvDetail.meta.id])?.population_beyond_30min_primary_care, 'résidents')}
                      </span>
                    </div>

                  </div>

                  {/* Santé & Éducation */}
                  <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2 tabular-nums">
                    <div className="font-medium text-[#5EEAD4]">
                      Santé &amp; Éducation : sites vs trajets modélisés
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9AA5B4]">Registre santé (hôp. / ESSP)</span>
                      <span className="font-mono text-[#F2F0EA]">
                        {activeProvDetail.services.sante.hospitalsCount} hôp. ·{' '}
                        {activeProvDetail.services.sante.registryFacilitiesCount} sites
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9AA5B4]">Trajet modélisé (prim. / hôp.)</span>
                      <span className="font-mono text-[#FBBF24]">
                        {formatResult(accessByGeo.get(territoryIds[activeProvDetail.meta.id])?.health_primary_time_median_min, 'min')} /{' '}
                        {formatResult(accessByGeo.get(territoryIds[activeProvDetail.meta.id])?.hospital_time_median_min, 'min')}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-white/10">
                      <span className="text-[#9AA5B4]">Écoles (public / privé)</span>
                      <span className="font-mono text-[#F2F0EA]">
                        {activeProvDetail.services.education.publicCount} pub. ·{' '}
                        {activeProvDetail.services.education.privateCount} priv.
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9AA5B4]">Sites partagés / sans coord.</span>
                      <span className="font-mono text-[#CBD5E1]">
                        {activeProvDetail.services.education.sharedSiteListings} partagés ·{' '}
                        {activeProvDetail.services.education.unlocalizedCount} sans GPS
                      </span>
                    </div>
                  </div>

                  {/* Bâtiments */}
                  <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-1.5 tabular-nums">
                    <div className="font-medium text-[#5EEAD4]">
                      Bâtiments Overture &amp; GHSL
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9AA5B4]">Empreintes / Lieux (observés)</span>
                      <span className="font-mono text-[#F2F0EA]">
                        {formatIntegerFr(activeProvDetail.services.batiments.overtureBuildings)} ·{' '}
                        {formatIntegerFr(activeProvDetail.services.batiments.overturePois)} POI
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9AA5B4]">Scénario de tendance 2030</span>
                      <span className="font-mono text-[#FBBF24]">
                        {formatResult(builtByGeo.get(territoryIds[activeProvDetail.meta.id])?.new_urban_ha, 'ha')}
                      </span>
                    </div>
                    <div className="text-[#9AA5B4] pt-1">Surfaces nouvellement urbanisées · modèle GHSL / Overture</div>
                  </div>
                </div>
              )}
            </div>

            
          </aside>
        )}
      </div>
      )}
      {isIndustryPort && (
        <IndustryPortObservatory
          selectedProvince={activeProvDetail?.meta.name ?? industryPortDiagnostics.provinces[0].province}
          onSelectProvince={(name) => {
            const match = PROVINCES.find((row) => industryKey(row.name) === industryKey(name));
            if (match) setSelectedProvince(match.id);
          }}
        />
      )}
      {isEmployeeFlows && (
        <EmployeeMobilityObservatory
          selectedProvince={activeProvDetail?.meta.name ?? employeeFlows.originByProvince[0].province}
          onSelectProvince={(name) => {
            const match = PROVINCES.find((row) => industryKey(row.name) === industryKey(name));
            if (match) setSelectedProvince(match.id);
          }}
          selectedShift={selectedShift}
          onSelectShift={setSelectedShift}
          shiftSharePct={shiftSharePct}
          onShiftShareChange={setShiftSharePct}
          fuelShockPct={fuelShockPct}
          onFuelShockChange={setFuelShockPct}
          flowLimit={flowLimit}
          onFlowLimitChange={setFlowLimit}
          showCommuneOrigins={showCommuneOrigins}
          onToggleOrigins={() => setShowCommuneOrigins((value) => !value)}
          showFuelStations={showFuelStations}
          onToggleStations={() => setShowFuelStations((value) => !value)}
        />
      )}
    </div>
  );
};
