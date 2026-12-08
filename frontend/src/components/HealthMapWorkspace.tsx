import { HealthAccessMode, HospitalCategoryLayer, isGeneralHospital, ministryCategory, useHealthMapData } from './useHealthMapData';
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Loader2,
  Navigation,
  RotateCcw,
  Search,
  ZoomIn,
} from 'lucide-react';
import { PROVINCES, ProvinceId } from '../data/ttaData';
import {
  COMMUNE_ACCESS_PROFILES,
  CommuneAccessProfile,
  DISCIPLINE_OPTIONS,
  EQUIPMENT_OPTIONS,
  FacilityCategory,
  HEALTH_FACILITIES,
  HealthFacility,
  SPECIALTY_OPTIONS,
  estimateTravelTimeMinutes,
} from '../data/healthRegistryData';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import { AccessWatchlist } from './AccessWatchlist';
import { useProvinceZoom } from '../hooks/useProvinceZoom';
import {
  MapViewType,
  RealBasemapStyle,
  RealLeafletMap,
  RealMapCircle,
  RealMapMarker,
} from './RealLeafletMap';

interface HealthMapWorkspaceProps {
  initialCommuneId?: string;
  initialFacilityId?: string;
  mapType?: MapViewType;
  realBasemap?: RealBasemapStyle;
  onChangeRealBasemap?: (style: RealBasemapStyle) => void;
}

const CATEGORY_FILTERS: { id: 'all' | FacilityCategory; label: string }[] = [
  { id: 'all', label: 'Toutes catégories' },
  { id: 'Hôpital régional', label: 'Hôpital régional' },
  { id: 'Hôpital provincial/préfectoral', label: 'Hôpital provincial' },
  { id: 'Hôpital de proximité', label: 'Hôpital de proximité' },
  { id: 'Centre spécialisé', label: 'Centre spécialisé' },
  { id: 'Centre de santé (CSU/CSR)', label: 'Centre de santé (CSU/CSR)' },
  { id: 'Dispensaire rural', label: 'Dispensaire rural' },
];

const HOSPITAL_CATEGORY_LAYERS: Partial<Record<FacilityCategory | 'all', HospitalCategoryLayer>> = {
  'Hôpital régional': 'hospital_regional',
  'Hôpital provincial/préfectoral': 'hospital_provincial',
  'Hôpital de proximité': 'hospital_proximity',
};

const THRESHOLD_OPTIONS = [15, 30, 45, 60];

function formatRegistryValue(val: number | null, unit = ''): { text: string; state: 'value' | 'zero' | 'missing' } {
  if (val === null) {
    return { text: 'Non renseigné', state: 'missing' };
  }
  if (val === 0) {
    return { text: `0${unit ? ` ${unit}` : ''} (zéro déclaré)`, state: 'zero' };
  }
  return { text: `${formatIntegerFr(val)}${unit ? ` ${unit}` : ''}`, state: 'value' };
}

export const HealthMapWorkspace: React.FC<HealthMapWorkspaceProps> = ({
  initialCommuneId,
  initialFacilityId,
  mapType = 'polygon',
  realBasemap = 'dark',
  onChangeRealBasemap,
}) => {
  const [localBasemap, setLocalBasemap] = useState<RealBasemapStyle>(realBasemap);
  const effectiveBasemap = onChangeRealBasemap ? realBasemap : localBasemap;
  const handleBasemapChange = onChangeRealBasemap ?? setLocalBasemap;
  // Search & Filter states
  const [categoryFilter, setCategoryFilter] = useState<'all' | FacilityCategory>('all');
  const [showCandidates, setShowCandidates] = useState<boolean>(true);
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>('Toutes disciplines');
  const [selectedSpecialty, setSelectedSpecialty] = useState<string>('Toutes spécialités / effectifs');
  const [specialtySearch, setSpecialtySearch] = useState<string>('');
  const [selectedEquipment, setSelectedEquipment] = useState<string>('Tous équipements');
  const [equipmentSearch, setEquipmentSearch] = useState<string>('');

  // Travel-time & Commune origin states
  const [healthMode, setHealthMode] = useState<HealthAccessMode>('primary_walk');
  const [thresholdMin, setThresholdMin] = useState<number>(30);
  const [referenceCommuneId, setReferenceCommuneId] = useState<string>(
    initialCommuneId || 'c-bab-berred'
  );

  // Selection & Side Panel states
  const [selectedFacilityId, setSelectedFacilityId] = useState<string>(
    initialFacilityId || 'chu-tanger'
  );
  const [sideTab, setSideTab] = useState<'facility' | 'access'>('facility');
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

  const hospitalCategoryLayer = HOSPITAL_CATEGORY_LAYERS[categoryFilter];
  const health = useHealthMapData(zoomedProvince, hospitalCategoryLayer ?? healthMode, thresholdMin);
  const accessLabel = hospitalCategoryLayer ? categoryFilter + ' · en voiture'
    : healthMode === 'hospital_car' ? 'Hôpitaux généraux · en voiture' : 'Soins primaires à pied (4,5 km/h)';
  const access = health.access?.data;
  const hasLiveAccess = Boolean(health.calibratedScope && access);
  const hasLiveRegistry = Boolean(health.registry?.data);
  const liveFacilities = health.facilities.map((facility) => ({
    ...facility,
    hospital: isGeneralHospital(facility.properties.source_category_code, facility.properties.source_category),
  })).filter(({ properties, hospital }) =>
    (healthMode !== 'hospital_car' || hospital) &&
    (categoryFilter === 'all' || ministryCategory(properties.source_category_code, properties.source_category) === categoryFilter),
  ).sort((left, right) => Number(left.hospital) - Number(right.hospital));
  const showCells = Boolean(hasLiveAccess && health.cells && showPop100mLayer);

  const accessAreaName = zoomedProvince
    ? PROVINCES.find(({ id }) => id === zoomedProvince)?.name
    : 'Tanger–Tétouan–Al Hoceïma';

  const referenceCommune: CommuneAccessProfile =
    COMMUNE_ACCESS_PROFILES.find((c) => c.id === referenceCommuneId) ?? COMMUNE_ACCESS_PROFILES[0];

  const activeSpecialtyQuery =
    specialtySearch.trim() !== ''
      ? specialtySearch.trim()
      : selectedSpecialty !== 'Toutes spécialités / effectifs'
      ? selectedSpecialty
      : '';

  const activeEquipmentQuery =
    equipmentSearch.trim() !== ''
      ? equipmentSearch.trim()
      : selectedEquipment !== 'Tous équipements'
      ? selectedEquipment
      : '';

  const hasResourceFilter =
    selectedDiscipline !== 'Toutes disciplines' ||
    activeSpecialtyQuery !== '' ||
    activeEquipmentQuery !== '';

  // Evaluate every existing facility against active filters and compute reported quantity for display
  const evaluatedFacilities = useMemo(() => {
    return HEALTH_FACILITIES.map((fac) => {
      if (fac.isCandidate) {
        const matchesCat = categoryFilter === 'all';
        const show = showCandidates && matchesCat && !hasResourceFilter;
        return {
          facility: fac,
          matches: show,
          reportedSummary: 'Proposition modélisée',
          reportedCount: null as number | null,
          travelMin: estimateTravelTimeMinutes(referenceCommune, fac),
        };
      }

      // 1. Category check
      if (categoryFilter !== 'all' && fac.category !== categoryFilter) {
        return { facility: fac, matches: false, reportedSummary: '', reportedCount: null, travelMin: 999 };
      }

      const summaryParts: string[] = [];
      let primaryCount: number | null = null;

      // 2. Discipline / beds check
      if (selectedDiscipline !== 'Toutes disciplines') {
        const matchDisc = fac.disciplinesBeds.find(
          (d) => d.discipline.toLowerCase() === selectedDiscipline.toLowerCase()
        );
        if (!matchDisc || matchDisc.beds === null || matchDisc.beds <= 0) {
          return { facility: fac, matches: false, reportedSummary: '', reportedCount: null, travelMin: 999 };
        }
        primaryCount = matchDisc.beds;
        summaryParts.push(`${matchDisc.beds} lits`);
      }

      // 3. Medical / paramedical / admin specialty check
      if (activeSpecialtyQuery !== '') {
        const q = activeSpecialtyQuery.toLowerCase();
        const allStaff = [...fac.medicalStaff, ...fac.paramedicalStaff, ...fac.adminTechStaff];
        const matchedStaff = allStaff.filter(
          (s) => s.role.toLowerCase().includes(q) && s.count !== null && s.count > 0
        );
        if (matchedStaff.length === 0) {
          return { facility: fac, matches: false, reportedSummary: '', reportedCount: null, travelMin: 999 };
        }
        const totalStaffCount = matchedStaff.reduce((acc, s) => acc + (s.count ?? 0), 0);
        if (primaryCount === null) primaryCount = totalStaffCount;
        summaryParts.push(`${totalStaffCount} pers.`);
      }

      // 4. Biomedical equipment check
      if (activeEquipmentQuery !== '') {
        const q = activeEquipmentQuery.toLowerCase();
        const matchedEq = fac.equipment.filter(
          (e) => e.type.toLowerCase().includes(q) && e.quantity !== null && e.quantity > 0
        );
        if (matchedEq.length === 0) {
          return { facility: fac, matches: false, reportedSummary: '', reportedCount: null, travelMin: 999 };
        }
        const totalEq = matchedEq.reduce((acc, e) => acc + (e.quantity ?? 0), 0);
        if (primaryCount === null) primaryCount = totalEq;
        summaryParts.push(`${totalEq} équip. (${matchedEq[0].condition})`);
      }

      const travelMin = estimateTravelTimeMinutes(referenceCommune, fac);

      return {
        facility: fac,
        matches: true,
        reportedSummary: summaryParts.join(' · '),
        reportedCount: primaryCount,
        travelMin,
      };
    });
  }, [
    categoryFilter,
    showCandidates,
    hasResourceFilter,
    selectedDiscipline,
    activeSpecialtyQuery,
    activeEquipmentQuery,
    referenceCommune,
  ]);

  // Existing matching facilities sorted by travel time from selected reference commune
  const matchingExisting = useMemo(() => {
    return evaluatedFacilities
      .filter((e) => e.matches && !e.facility.isCandidate)
      .sort((a, b) => a.travelMin - b.travelMin);
  }, [evaluatedFacilities]);

  const nearestMatch = matchingExisting[0] ?? null;
  const hospitalCount = hasLiveRegistry
    ? liveFacilities.filter(({ hospital }) => hospital).length
    : matchingExisting.filter((m) => m.facility.category.startsWith('Hôpital')).length;

  // Compute commune-level access & residents beyond threshold against matching EXISTING facilities
  const communeAccessStats = useMemo(() => {
    const existingPool = evaluatedFacilities
      .filter((e) => e.matches && !e.facility.isCandidate)
      .map((e) => e.facility);

    return COMMUNE_ACCESS_PROFILES.map((commune) => {
      if (existingPool.length === 0) {
        return {
          commune,
          nearestFacility: null as HealthFacility | null,
          travelMin: null as number | null,
          beyondSharePct: 100,
          beyondPop: commune.worldPop2025,
        };
      }

      let bestFac = existingPool[0];
      let bestMin = estimateTravelTimeMinutes(commune, bestFac);
      for (let i = 1; i < existingPool.length; i++) {
        const t = estimateTravelTimeMinutes(commune, existingPool[i]);
        if (t < bestMin) {
          bestMin = t;
          bestFac = existingPool[i];
        }
      }

      // Intra-commune population dispersion curve around centroid travel time
      const ratio = bestMin / thresholdMin;
      let beyondSharePct = 0;
      if (ratio >= 1.45) {
        beyondSharePct = commune.setting === 'Rural' ? 92 : 76;
      } else if (ratio >= 1.0) {
        beyondSharePct = Math.round(48 + (ratio - 1) * 85);
      } else if (ratio >= 0.65) {
        beyondSharePct = Math.round((ratio - 0.55) * 65);
      } else {
        beyondSharePct = commune.setting === 'Rural' ? 12 : 4;
      }
      beyondSharePct = Math.max(0, Math.min(96, beyondSharePct));
      const beyondPop = Math.round((commune.worldPop2025 * beyondSharePct) / 100);

      return {
        commune,
        nearestFacility: bestFac,
        travelMin: bestMin,
        beyondSharePct,
        beyondPop,
      };
    }).sort((a, b) => b.beyondSharePct - a.beyondSharePct || b.beyondPop - a.beyondPop);
  }, [evaluatedFacilities, thresholdMin]);

  const totalPopAnalyzed = communeAccessStats.reduce((acc, c) => acc + c.commune.worldPop2025, 0);
  const totalPopBeyond = communeAccessStats.reduce((acc, c) => acc + c.beyondPop, 0);
  const regionalBeyondShare =
    totalPopAnalyzed > 0 ? (totalPopBeyond / totalPopAnalyzed) * 100 : 0;

  const activeFacility: HealthFacility =
    HEALTH_FACILITIES.find((f) => f.id === selectedFacilityId) ?? HEALTH_FACILITIES[0];

  const handleZoomProvince = (provId: ProvinceId) => {
    health.setSelectedId(null);
    zoomIntoProvince(provId);
    const currentRef = COMMUNE_ACCESS_PROFILES.find((c) => c.id === referenceCommuneId);
    if (!currentRef || currentRef.province !== provId) {
      const provCommune = COMMUNE_ACCESS_PROFILES.find((c) => c.province === provId);
      if (provCommune) setReferenceCommuneId(provCommune.id);
    }
    const currentFac = HEALTH_FACILITIES.find((f) => f.id === selectedFacilityId);
    if (!currentFac || currentFac.province !== provId) {
      const provFac = HEALTH_FACILITIES.find((f) => f.province === provId && !f.isCandidate);
      if (provFac) setSelectedFacilityId(provFac.id);
    }
  };

  const resetFilters = () => {
    setCategoryFilter('all');
    setHealthMode('primary_walk');
    health.setSelectedId(null);
    setSelectedDiscipline('Toutes disciplines');
    setSelectedSpecialty('Toutes spécialités / effectifs');
    setSpecialtySearch('');
    setSelectedEquipment('Tous équipements');
    setEquipmentSearch('');
    setShowCandidates(true);
    zoomOutToRegion();
  };

  return (
    <div className="space-y-4">
      {/* Compact Multi-Criteria Health Filter Bar */}
      <div className="bg-[#0D151D] border border-white/10 rounded-xl p-4 space-y-3">
        {/* Row 1: Facility Categories + Candidate Toggle + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_FILTERS.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat.id);
                    health.setSelectedId(null);
                    if (HOSPITAL_CATEGORY_LAYERS[cat.id]) setHealthMode('hospital_car');
                    else if (cat.id !== 'all') setHealthMode('primary_walk');
                  }}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F5C5E] border-[#2DD4BF] text-white'
                      : 'bg-[#070C12] border-white/10 text-[#9AA5B4] hover:text-[#F2F0EA]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCandidates((s) => !s)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showCandidates
                  ? 'bg-[#2B2112] border-[#F59E0B] text-[#FBBF24]'
                  : 'bg-[#070C12] border-white/10 text-[#9AA5B4]'
              }`}
            >
              Sites candidats (modèle) : {showCandidates ? 'Visibles' : 'Masqués'}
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

        <p className="text-[11px] text-[#9AA5B4]">Les filtres de ressources servent à la simulation. Les fiches des marqueurs affichent les données du registre.</p>
        {/* Row 2: Discipline (Beds), Specialty (Staffing), Equipment, Reference Commune & Threshold */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-white/10 text-xs">
          {/* Discipline (lits fonctionnels) */}
          <div>
            <label htmlFor="health-disc" className="block text-[11px] text-[#9AA5B4] mb-1">
              Discipline (lits fonctionnels)
            </label>
            <select
              id="health-disc"
              value={selectedDiscipline}
              onChange={(e) => setSelectedDiscipline(e.target.value)}
              className="w-full bg-[#070C12] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F2F0EA] focus:outline-none focus:border-[#5EEAD4]"
            >
              {DISCIPLINE_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          {/* Spécialité médicale / effectif (searchable) */}
          <div>
            <label htmlFor="health-spec" className="block text-[11px] text-[#9AA5B4] mb-1">
              Spécialité / effectif déclaré
            </label>
            <div className="space-y-1">
              <select
                id="health-spec"
                value={selectedSpecialty}
                onChange={(e) => {
                  setSelectedSpecialty(e.target.value);
                  setSpecialtySearch('');
                }}
                className="w-full bg-[#070C12] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F2F0EA] focus:outline-none focus:border-[#5EEAD4]"
              >
                {SPECIALTY_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3 h-3 text-[#64748B] absolute left-2 top-2" aria-hidden="true" />
                <input
                  type="text"
                  value={specialtySearch}
                  onChange={(e) => setSpecialtySearch(e.target.value)}
                  placeholder="Rechercher un rôle..."
                  aria-label="Rechercher une spécialité ou un rôle"
                  className="w-full bg-[#070C12] border border-white/10 rounded-md pl-6 pr-2 py-1 text-[11px] text-[#F2F0EA] placeholder-[#64748B] focus:outline-none focus:border-[#5EEAD4]"
                />
              </div>
            </div>
          </div>

          {/* Équipement biomédical (searchable) */}
          <div>
            <label htmlFor="health-equip" className="block text-[11px] text-[#9AA5B4] mb-1">
              Équipement biomédical
            </label>
            <div className="space-y-1">
              <select
                id="health-equip"
                value={selectedEquipment}
                onChange={(e) => {
                  setSelectedEquipment(e.target.value);
                  setEquipmentSearch('');
                }}
                className="w-full bg-[#070C12] border border-white/15 rounded-md px-2.5 py-1.5 text-xs text-[#F2F0EA] focus:outline-none focus:border-[#5EEAD4]"
              >
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <option key={eq} value={eq}>
                    {eq}
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3 h-3 text-[#64748B] absolute left-2 top-2" aria-hidden="true" />
                <input
                  type="text"
                  value={equipmentSearch}
                  onChange={(e) => setEquipmentSearch(e.target.value)}
                  placeholder="Rechercher un équipement..."
                  aria-label="Rechercher un équipement biomédical"
                  className="w-full bg-[#070C12] border border-white/10 rounded-md pl-6 pr-2 py-1 text-[11px] text-[#F2F0EA] placeholder-[#64748B] focus:outline-none focus:border-[#5EEAD4]"
                />
              </div>
            </div>
          </div>

          {/* Commune de référence pour calcul du plus proche établissement */}
          <div>
            <label htmlFor="health-commune" className="block text-[11px] text-[#9AA5B4] mb-1">
              Commune de départ (trajet)
            </label>
            <select
              id="health-commune"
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

          {/* Seuil de temps de trajet */}
          <div>
            <span className="block text-[11px] text-[#9AA5B4] mb-1">
              Seuil d&apos;accessibilité (population)
            </span>
            <select className="mb-1 w-full rounded border border-white/15 bg-[#070C12] px-2 py-1 text-xs text-[#F2F0EA]"
              aria-label="Mode d’accès aux soins" value={healthMode}
              onChange={(event) => {
                setHealthMode(event.target.value as HealthAccessMode);
                setCategoryFilter('all');
                health.setSelectedId(null);
              }}>
              <option value="primary_walk">Soins primaires · à pied</option>
              <option value="hospital_car">Hôpital général · en voiture</option>
            </select>
            <div className="flex items-center gap-1 bg-[#070C12] border border-white/15 rounded-md p-0.5">
              {THRESHOLD_OPTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setThresholdMin(t)}
                  className={`flex-1 py-1 text-[11px] font-mono rounded transition-colors cursor-pointer ${
                    thresholdMin === t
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

      {/* Main Split: Health Map + 2-Tab Detail/Comparison Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Dark Health Map */}
        <div className="lg:col-span-7 xl:col-span-8 relative rounded-xl border border-white/10 bg-[#070C12] overflow-hidden flex flex-col justify-between">
          {/* Top Map Readout Banner: Live Calibrated Access OR Nearest Facility Fallback */}
          <div className="p-4 border-b border-white/10 bg-[#0A1016]/90 flex flex-wrap items-center justify-between gap-3">
            {hasLiveAccess && access ? (
              <div role="status" className="space-y-1 text-xs text-[#CBD5E1]">
                <div className="font-medium text-[#5EEAD4]">{accessAreaName} · WorldPop 2024 calibré RGPH 2024</div>
                <p>{accessLabel} · Temps modélisé sur OpenStreetMap</p>
                <p>{formatIntegerFr(access.territory.beyond_population)} habitants au-delà de {thresholdMin} min · {formatIntegerFr(access.territory.unknown_population)} sans trajet résolu</p>
                {showCells
                  ? <p>100 m · turquoise : dans le seuil · orange : au-delà · gris : trajet non résolu.</p>
                  : <p>Communes · du turquoise au rouge selon la part de population au-delà du seuil.</p>}
              </div>
            ) : health.calibratedScope && !health.access ? (
              <div role="status" className="space-y-1 text-xs text-[#CBD5E1]">
                <div className="font-medium text-[#5EEAD4]">{accessAreaName} · WorldPop 2024 calibré RGPH 2024</div>
                <p>Chargement des estimations d’accès…</p>
              </div>
            ) : nearestMatch ? (
              <div className="flex items-start gap-2.5 text-xs">
                <Navigation className="w-4 h-4 text-[#5EEAD4] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="text-[#9AA5B4]">
                    Établissement correspondant le plus proche depuis <strong className="text-[#F2F0EA]">{referenceCommune.name}</strong> :
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFacilityId(nearestMatch.facility.id);
                        setSideTab('facility');
                      }}
                      className="font-semibold text-[#5EEAD4] hover:underline cursor-pointer text-left"
                    >
                      {nearestMatch.facility.name}
                    </button>
                    <span className="font-mono text-[#FBBF24] tabular-nums">
                      ~{nearestMatch.travelMin} min (trajet modélisé)
                    </span>
                    {nearestMatch.reportedSummary && (
                      <span className="text-[#CBD5E1]">· {nearestMatch.reportedSummary}</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 text-xs text-[#FBBF24]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Aucun établissement du registre ne déclare cette ressource dans l&apos;instantané mars 2025.
                </span>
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
                    {hasLiveAccess ? 'Accès 100 m' : 'Pop. 100 m'}
                  </button>
                </>
              ) : (
                <span className="text-[11px] text-[#5EEAD4]">
                  Cliquez une province pour zoomer (100 m)
                </span>
              )}
              <div className="text-xs text-[#9AA5B4] tabular-nums">
                <strong className="text-[#F2F0EA] font-mono">
                  {hasLiveRegistry ? liveFacilities.length : matchingExisting.length}
                </strong>{' '}
                site(s) · <strong className="text-[#F9A8D4]">{hospitalCount}</strong> hôpital(aux) ·{' '}
                <strong className="text-[#FBBF24] font-mono">
                  {hasLiveAccess
                    ? access?.territory.beyond_pct == null
                      ? '—'
                      : formatNumberFr(access.territory.beyond_pct) + ' %'
                    : formatNumberFr(regionalBeyondShare) + ' %'}
                </strong>{' '}
                &gt; {thresholdMin} min
              </div>
            </div>
          </div>

          {zoomedProvince && isLoadingDetail && (
            <div className="px-4 py-1.5 bg-[#0B1722] border-b border-white/10 flex items-center gap-2 text-[11px] text-[#FBBF24]">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>
                Chargement du détail sanitaire et de la grille 100 m ·{' '}
                {PROVINCES.find((p) => p.id === zoomedProvince)?.name}...
              </span>
            </div>
          )}

          {/* SVG Health & Isochrone Map OR Real Geographic Leaflet Map */}
          {hasLiveRegistry || hasLiveAccess || mapType === 'real' ? (
            <RealLeafletMap
              zoomedProvince={zoomedProvince}
              showBasemap={mapType === 'real'}
              communeAccess={hasLiveAccess ? access?.communes : undefined}
              showCommuneAccessFill={!showCells}
              populationRaster={showCells ? health.overlay : undefined}
              onSelectProvince={handleZoomProvince}
              basemapStyle={effectiveBasemap}
              onChangeBasemapStyle={handleBasemapChange}
              showProvinceLabels={!zoomedProvince}
              heightClass="h-[460px] sm:h-[520px]"
              cells100m={
                !hasLiveAccess && zoomedDetail && showPop100mLayer && !isLoadingDetail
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
              circles={hasLiveAccess ? [] : communeAccessStats
                .filter(({ commune }) => !zoomedProvince || commune.province === zoomedProvince || commune.id === referenceCommuneId)
                .map(({ commune, travelMin, beyondSharePct }): RealMapCircle => {
                  const isSelectedOrigin = commune.id === referenceCommuneId;
                  const isWeak = travelMin === null || travelMin > thresholdMin;
                  return {
                    id: commune.id,
                    x: commune.x,
                    y: commune.y,
                    radiusMeters: Math.max(2400, Math.sqrt(commune.worldPop2025 / 1200) * 320),
                    fillColor: isWeak ? '#DC2626' : '#0D9488',
                    fillOpacity: isWeak ? 0.22 : 0.14,
                    strokeColor: isSelectedOrigin ? '#FFFFFF' : isWeak ? '#F87171' : '#2DD4BF',
                    weight: isSelectedOrigin ? 2 : 1.1,
                    dashArray: isSelectedOrigin ? undefined : '3 3',
                    label: zoomedProvince && commune.province === zoomedProvince ? commune.name : undefined,
                    tooltip: `${commune.name} (${commune.setting}) · ${formatIntegerFr(commune.worldPop2025)} hab. · ${
                      travelMin !== null ? `${travelMin} min` : 'aucun site'
                    } · ${beyondSharePct} % > ${thresholdMin} min`,
                    onClick: () => setReferenceCommuneId(commune.id),
                  };
                })}
              lines={
                !hasLiveAccess && nearestMatch
                  ? [
                      {
                        id: 'nearest-health-vector',
                        points: [
                          [referenceCommune.x, referenceCommune.y],
                          [nearestMatch.facility.x, nearestMatch.facility.y],
                        ],
                        color: '#FBBF24',
                        weight: 2.2,
                        dashArray: '6 4',
                        midLabel: `${nearestMatch.travelMin} min`,
                      },
                    ]
                  : []
              }
              markers={[
                ...(hasLiveRegistry
                  ? liveFacilities.map(({ id, geometry, hospital }): RealMapMarker => ({
                      id,
                      latLng: [geometry.coordinates[1], geometry.coordinates[0]],
                      color: hospital ? '#F9A8D4' : '#93C5FD',
                      strokeColor: '#0A1016',
                      shape: hospital ? 'square' : 'circle',
                      radiusPx: health.selected?.id === id ? 9 : hospital ? 8 : 4.8,
                      badgeText: hospital ? '+' : undefined,
                      isSelected: health.selected?.id === id,
                      onClick: () => {
                        health.setSelectedId(id);
                        setSideTab('facility');
                      },
                    }))
                  : []),
                ...evaluatedFacilities
                  .filter((e) =>
                    hasLiveRegistry
                      ? healthMode !== 'hospital_car' && e.matches && e.facility.isCandidate
                      : e.matches
                  )
                  .map(({ facility, reportedCount }): RealMapMarker => {
                  const isSelected = facility.id === selectedFacilityId;
                  const isCandidate = !!facility.isCandidate;
                  const isOutsideZoom =
                    Boolean(zoomedProvince) &&
                    facility.province !== zoomedProvince &&
                    nearestMatch?.facility.id !== facility.id;

                  const color = isCandidate
                    ? '#F59E0B'
                    : facility.category === 'Hôpital régional'
                    ? '#5EEAD4'
                    : facility.category === 'Hôpital provincial/préfectoral'
                    ? '#2DD4BF'
                    : facility.category === 'Centre spécialisé'
                    ? '#C084FC'
                    : facility.category === 'Hôpital de proximité'
                    ? '#38BDF8'
                    : facility.category === 'Centre de santé (CSU/CSR)'
                    ? '#93C5FD'
                    : '#CBD5E1';

                  return {
                    id: facility.id,
                    x: facility.x,
                    y: facility.y,
                    color,
                    shape: isCandidate
                      ? 'diamond'
                      : facility.category === 'Hôpital régional'
                      ? 'square'
                      : facility.category === 'Dispensaire rural'
                      ? 'ring'
                      : 'circle',
                    radiusPx:
                      facility.category === 'Hôpital régional' ||
                      facility.category === 'Hôpital provincial/préfectoral' ||
                      facility.category === 'Centre spécialisé'
                        ? 6
                        : 4.8,
                    isSelected,
                    opacity: isOutsideZoom ? 0.2 : 1,
                    label:
                      facility.name.length > 26
                        ? `${facility.name.slice(0, 24)}…`
                        : facility.name,
                    showLabel: Boolean(zoomedProvince && facility.province === zoomedProvince),
                    badgeText: hasResourceFilter && reportedCount !== null ? String(reportedCount) : undefined,
                    tooltip: `${facility.name} · ${facility.category} (${facility.commune})`,
                    onClick: () => {
                      health.setSelectedId(null);
                      setSelectedFacilityId(facility.id);
                      setSideTab('facility');
                    },
                  };
                })]}
            />
          ) : (
          <svg
            viewBox={`${animatedViewBox[0]} ${animatedViewBox[1]} ${animatedViewBox[2]} ${animatedViewBox[3]}`}
            className="w-full h-[460px] sm:h-[520px] select-none"
            role="img"
            aria-label="Carte sanitaire des établissements de santé et accessibilité communale"
          >
            <g stroke="#182432" strokeWidth={0.6 * zoomScale} strokeDasharray={`${3 * zoomScale} ${5 * zoomScale}`}>
              <line x1="70" y1="120" x2="740" y2="120" />
              <line x1="70" y1="240" x2="740" y2="240" />
              <line x1="70" y1="360" x2="740" y2="360" />
              <line x1="200" y1="20" x2="200" y2="520" />
              <line x1="400" y1="20" x2="400" y2="520" />
              <line x1="600" y1="20" x2="600" y2="520" />
            </g>

            {/* Spain north shore */}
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
                  key={`health-100m-${zoomedDetail.provinceId}`}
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

            {/* Commune Population Grid Access Overlay */}
            {communeAccessStats.map(({ commune, travelMin, beyondSharePct }) => {
              const isSelectedOrigin = commune.id === referenceCommuneId;
              const isInZoomed = !zoomedProvince || commune.province === zoomedProvince;
              if (!isInZoomed && !isSelectedOrigin) return null;
              const isWeak = travelMin === null || travelMin > thresholdMin;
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
                    fill={isWeak ? '#DC2626' : '#0D9488'}
                    fillOpacity={isWeak ? 0.18 : 0.10}
                    stroke={isSelectedOrigin ? '#FFFFFF' : isWeak ? '#F87171' : '#2DD4BF'}
                    strokeWidth={(isSelectedOrigin ? 1.8 : 0.9) * zoomScale}
                    strokeDasharray={isSelectedOrigin ? 'none' : `${2 * zoomScale} ${2 * zoomScale}`}
                  >
                    <title>
                      {`${commune.name} (${commune.setting}) · ${formatIntegerFr(commune.worldPop2025)} hab. · ${
                        travelMin !== null ? `${travelMin} min` : 'aucun site'
                      } · ${beyondSharePct} % > ${thresholdMin} min`}
                    </title>
                  </circle>
                  {isSelectedOrigin && (
                    <circle cx={commune.x} cy={commune.y} r={3 * zoomScale} fill="#FFFFFF" />
                  )}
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

            {/* Vector line from Reference Commune to Nearest Matching Facility */}
            {nearestMatch && (
              <g pointerEvents="none">
                <line
                  x1={referenceCommune.x}
                  y1={referenceCommune.y}
                  x2={nearestMatch.facility.x}
                  y2={nearestMatch.facility.y}
                  stroke="#FBBF24"
                  strokeWidth={1.8 * zoomScale}
                  strokeDasharray={`${5 * zoomScale} ${3 * zoomScale}`}
                />
                <text
                  x={(referenceCommune.x + nearestMatch.facility.x) / 2}
                  y={(referenceCommune.y + nearestMatch.facility.y) / 2 - 6 * zoomScale}
                  textAnchor="middle"
                  fill="#FBBF24"
                  fontSize={9.5 * zoomScale}
                  fontFamily="IBM Plex Mono, monospace"
                  style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                >
                  {nearestMatch.travelMin} min
                </text>
              </g>
            )}

            {/* Health Facilities Markers */}
            {evaluatedFacilities.map(({ facility, matches, reportedCount }) => {
              if (!matches) return null;
              const isSelected = facility.id === selectedFacilityId;
              const isCandidate = !!facility.isCandidate;
              const isOutsideZoom =
                Boolean(zoomedProvince) &&
                facility.province !== zoomedProvince &&
                nearestMatch?.facility.id !== facility.id;

              const color = isCandidate
                ? '#F59E0B'
                : facility.category === 'Hôpital régional'
                ? '#5EEAD4'
                : facility.category === 'Hôpital provincial/préfectoral'
                ? '#2DD4BF'
                : facility.category === 'Centre spécialisé'
                ? '#C084FC'
                : facility.category === 'Hôpital de proximité'
                ? '#38BDF8'
                : facility.category === 'Centre de santé (CSU/CSR)'
                ? '#93C5FD'
                : '#CBD5E1';

              const mScale = zoomedProvince ? Math.max(zoomScale * 1.35, 0.42) : 1;

              return (
                <g
                  key={facility.id}
                  className="cursor-pointer"
                  opacity={isOutsideZoom ? 0.16 : 1}
                  onClick={() => {
                    setSelectedFacilityId(facility.id);
                    setSideTab('facility');
                  }}
                >
                  {/* Selection halo */}
                  {isSelected && (
                    <circle
                      cx={facility.x}
                      cy={facility.y}
                      r={13 * mScale}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={1.6 * mScale}
                      opacity="0.9"
                    />
                  )}

                  {isCandidate ? (
                    <polygon
                      points={`${facility.x},${facility.y - 6 * mScale} ${facility.x + 6 * mScale},${facility.y} ${facility.x},${facility.y + 6 * mScale} ${facility.x - 6 * mScale},${facility.y}`}
                      fill="#F59E0B"
                      stroke="#0A1016"
                      strokeWidth={1.4 * mScale}
                    />
                  ) : facility.category === 'Hôpital régional' ? (
                    <rect
                      x={facility.x - 5.5 * mScale}
                      y={facility.y - 5.5 * mScale}
                      width={11 * mScale}
                      height={11 * mScale}
                      rx={2 * mScale}
                      fill={color}
                      stroke="#0A1016"
                      strokeWidth={1.5 * mScale}
                    />
                  ) : facility.category === 'Dispensaire rural' ? (
                    <circle
                      cx={facility.x}
                      cy={facility.y}
                      r={4 * mScale}
                      fill="#0A1016"
                      stroke={color}
                      strokeWidth={1.8 * mScale}
                    />
                  ) : (
                    <circle
                      cx={facility.x}
                      cy={facility.y}
                      r={
                        (facility.category === 'Hôpital provincial/préfectoral' ||
                        facility.category === 'Centre spécialisé'
                          ? 5.5
                          : 4.2) * mScale
                      }
                      fill={color}
                      stroke="#0A1016"
                      strokeWidth={1.4 * mScale}
                    />
                  )}

                  {/* Facility name label inside zoomed province */}
                  {zoomedProvince && facility.province === zoomedProvince && (
                    <text
                      x={facility.x}
                      y={facility.y - 8 * mScale}
                      textAnchor="middle"
                      fill={isSelected ? '#FFFFFF' : '#CBD5E1'}
                      fontSize={8.5 * zoomScale}
                      fontWeight={isSelected ? '600' : '500'}
                      pointerEvents="none"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {facility.name.length > 26 ? `${facility.name.slice(0, 24)}…` : facility.name}
                    </text>
                  )}

                  {/* Reported count label next to matching facility when resource filter is active */}
                  {hasResourceFilter && reportedCount !== null && (
                    <text
                      x={facility.x + 8 * mScale}
                      y={facility.y + 3 * mScale}
                      fill="#F8FAFC"
                      fontSize={9 * zoomScale}
                      fontFamily="IBM Plex Mono, monospace"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}
                    >
                      {reportedCount}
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
            <div className="flex flex-wrap items-center gap-3.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#5EEAD4]" /> Hôpital régional
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2DD4BF]" /> Provincial
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]" /> Proximité
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C084FC]" /> Spécialisé
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#93C5FD]" /> CSU/CSR
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full border border-[#CBD5E1]" /> Dispensaire
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FBBF24]">
                <span className="w-2 h-2 rotate-45 bg-[#F59E0B]" /> Site candidat (modèle)
              </span>
            </div>
            <span>Carte sanitaire, mars 2025{health.registry?.data ? ' · ' + formatIntegerFr(health.registry.data.unmapped_records) + ' fiches sans coordonnées dans la région' : ''}</span>
          </div>
        </div>

        {/* Right: 2-Tab Side Panel (Facility Detail vs Commune Access & Comparison) */}
        <aside className="lg:col-span-5 xl:col-span-4 bg-[#0D151D] border border-white/10 rounded-xl flex flex-col max-h-[680px]">
          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-white/10 p-1 bg-[#070C12] rounded-t-xl shrink-0">
            <button
              type="button"
              onClick={() => setSideTab('facility')}
              className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                sideTab === 'facility'
                  ? 'bg-[#0F5C5E] text-white'
                  : 'text-[#9AA5B4] hover:text-[#F2F0EA]'
              }`}
            >
              Fiche établissement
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
              Accès communes &amp; comparatif
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
            {sideTab === 'facility' && health.selected ? (
              <div className="space-y-3">
                <h2 className="font-serif text-lg text-[#F2F0EA]">{health.selected.properties.facility_name}</h2>
                <p>{health.selected.properties.source_category} · {health.selected.properties.source_network}</p>
                <p className="text-[#9AA5B4]">Carte sanitaire · {health.selected.properties.observation_period}</p>
                {!health.details ? <p>Chargement de la fiche…</p> : !health.details.data ? <p>Fiche indisponible.</p> : (() => {
                  const f = health.details.data.facility;
                  const groups = [
                    ['Soins primaires', f.primary_care], ['Services techniques', f.technical_services],
                    ['Équipements biomédicaux', f.biomedical_equipment], ['Mobilité', f.mobility_resources],
                    ['Personnel médical', f.medical_staff], ['Personnel paramédical', f.paramedical_staff],
                    ['Personnel administratif', f.administrative_staff], ['Personnel technique', f.technical_staff],
                  ] as const;
                  return <>
                    <p>{[f.source_commune, f.source_province].filter(Boolean).join(' · ')}</p>
                    {groups.map(([label, records]) => (
                      <details key={label} className="rounded border border-white/10 p-2">
                        <summary className="cursor-pointer font-medium">{label}</summary>
                        {records?.length ? (
                          <ul className="mt-2 space-y-1">
                            {records.map((record, index) => (
                              <li key={index}>{Object.entries(record)
                                .filter(([key, value]) => key !== 'source_row_ref' && !key.startsWith('id') && !key.startsWith('cat_') && value != null)
                                .map(([, value]) => value).join(' · ')}</li>
                            ))}
                          </ul>
                        ) : <p className="mt-1 text-[#9AA5B4]">Non renseigné dans le registre.</p>}
                      </details>
                    ))}
                  </>;
                })()}
              </div>
            ) : sideTab === 'access' && hasLiveAccess && access ? (
              <div className="space-y-2">
                <p>Part des résidents au-delà de {thresholdMin} min</p>
                <ol className="space-y-1">
                  {[...access.communes.features].sort((a, b) => (b.properties.beyond_pct ?? -1) - (a.properties.beyond_pct ?? -1)).map(({ id, properties }) => (
                    <li className="flex justify-between gap-2" key={id}><span>{properties.name}</span><span>{properties.beyond_pct == null ? 'Inconnue' : formatNumberFr(properties.beyond_pct) + ' %'}</span></li>
                  ))}
                </ol>
              </div>
            ) : sideTab === 'facility' && hasLiveRegistry && !activeFacility.isCandidate ? (
              <p className="text-[#CBD5E1]">Sélectionnez un établissement sur la carte.</p>
            ) : sideTab === 'facility' ? (
              <>
                {/* Facility Identity Header */}
                <div className="pb-3 border-b border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={activeFacility.isCandidate ? 'text-[#FBBF24] font-medium' : 'text-[#5EEAD4] font-medium'}>
                      {activeFacility.category}
                    </span>
                    <span className="text-[#9AA5B4]">{activeFacility.setting}</span>
                  </div>
                  <h2 className="font-serif text-lg font-medium text-[#F2F0EA] leading-snug">
                    {activeFacility.name}
                  </h2>
                  <div className="text-[#CBD5E1]">{activeFacility.network}</div>
                  <div className="text-[#9AA5B4] pt-0.5 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Province : <strong className="text-[#E2E8F0]">{PROVINCES.find((p) => p.id === activeFacility.province)?.name}</strong> · Commune :{' '}
                      <strong className="text-[#E2E8F0]">{activeFacility.commune}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleZoomProvince(activeFacility.province)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#5EEAD4] hover:underline cursor-pointer shrink-0"
                    >
                      <ZoomIn className="w-3 h-3" aria-hidden="true" />
                      <span>Zoomer province</span>
                    </button>
                  </div>
                  <div className="text-[#9AA5B4]">
                    Circonscription sanitaire : {activeFacility.healthDistrict}
                  </div>
                  <div className="text-[11px] font-mono text-[#5EEAD4] pt-0.5">
                    Source : {activeFacility.sourceDate}
                  </div>
                </div>

                {activeFacility.missingNote && (
                  <div className="bg-[#231B10] border border-[#F59E0B]/40 rounded-md p-2.5 text-[11px] text-[#FDE68A]">
                    {activeFacility.missingNote}
                  </div>
                )}

                {/* Primary care details if RESSP */}
                {activeFacility.primaryCareDetails && (
                  <div className="bg-[#070C12] border border-white/10 rounded-lg p-3 space-y-1">
                    <div className="text-[#5EEAD4] font-medium">Détails soins primaires (RESSP)</div>
                    <div className="text-[#E2E8F0]">{activeFacility.primaryCareDetails.classification}</div>
                    <div className="text-[#9AA5B4]">{activeFacility.primaryCareDetails.hospitalAffiliation}</div>
                    <div className="text-[#9AA5B4] font-mono tabular-nums">
                      Population desservie estimée : {formatIntegerFr(activeFacility.primaryCareDetails.catchmentPopEstimate)} hab.
                    </div>
                  </div>
                )}

                {/* Disciplines & Functional Beds */}
                {activeFacility.disciplinesBeds.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-[#E2E8F0]">
                      Disciplines et lits fonctionnels
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {activeFacility.disciplinesBeds.map((d) => {
                        const fmt = formatRegistryValue(d.beds, 'lits');
                        return (
                          <div key={d.discipline} className="px-3 py-2 flex justify-between gap-2 tabular-nums">
                            <span className="text-[#CBD5E1]">{d.discipline}</span>
                            <span
                              className={`font-mono ${
                                fmt.state === 'missing'
                                  ? 'text-[#F87171] italic'
                                  : fmt.state === 'zero'
                                  ? 'text-[#9AA5B4]'
                                  : 'text-[#5EEAD4] font-medium'
                              }`}
                            >
                              {fmt.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Doctors & Medical Staff */}
                {activeFacility.medicalStaff.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-[#E2E8F0]">
                      Médecins et personnel médical
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {activeFacility.medicalStaff.map((s) => {
                        const fmt = formatRegistryValue(s.count);
                        return (
                          <div key={s.role} className="px-3 py-1.5 flex justify-between gap-2 tabular-nums">
                            <span className="text-[#CBD5E1]">{s.role}</span>
                            <span
                              className={`font-mono ${
                                fmt.state === 'missing'
                                  ? 'text-[#F87171] italic'
                                  : fmt.state === 'zero'
                                  ? 'text-[#9AA5B4]'
                                  : 'text-[#F2F0EA]'
                              }`}
                            >
                              {fmt.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Paramedical & Admin/Tech Staff */}
                {(activeFacility.paramedicalStaff.length > 0 || activeFacility.adminTechStaff.length > 0) && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-[#E2E8F0]">
                      Personnel paramédical, administratif et technique
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {[...activeFacility.paramedicalStaff, ...activeFacility.adminTechStaff].map((s) => {
                        const fmt = formatRegistryValue(s.count);
                        return (
                          <div key={s.role} className="px-3 py-1.5 flex justify-between gap-2 tabular-nums">
                            <span className="text-[#9AA5B4]">{s.role}</span>
                            <span
                              className={`font-mono ${
                                fmt.state === 'missing' ? 'text-[#F87171] italic' : 'text-[#E2E8F0]'
                              }`}
                            >
                              {fmt.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Biomedical Equipment */}
                {activeFacility.equipment.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-[#E2E8F0]">
                      Équipements biomédicaux (quantité et état)
                    </div>
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {activeFacility.equipment.map((eq) => {
                        const fmt = formatRegistryValue(eq.quantity);
                        return (
                          <div key={eq.type} className="px-3 py-2 flex items-center justify-between gap-2 tabular-nums">
                            <div>
                              <div className="text-[#CBD5E1]">{eq.type}</div>
                              <div
                                className={`text-[10.5px] ${
                                  eq.condition === 'Fonctionnel'
                                    ? 'text-[#34D399]'
                                    : eq.condition === 'Maintenance requise'
                                    ? 'text-[#FBBF24]'
                                    : eq.condition === 'Hors service'
                                    ? 'text-[#F87171]'
                                    : 'text-[#64748B]'
                                }`}
                              >
                                {eq.condition}
                              </div>
                            </div>
                            <span className="font-mono text-[#F2F0EA]">{fmt.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Mobility Resources */}
                {activeFacility.mobility.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-medium text-[#E2E8F0]">Moyens de mobilité</div>
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {activeFacility.mobility.map((m) => {
                        const fmt = formatRegistryValue(m.quantity);
                        return (
                          <div key={m.type} className="px-3 py-1.5 flex justify-between gap-2 tabular-nums">
                            <span className="text-[#CBD5E1]">{m.type}</span>
                            <span
                              className={`font-mono ${
                                fmt.state === 'missing' ? 'text-[#F87171] italic' : 'text-[#F2F0EA]'
                              }`}
                            >
                              {fmt.text}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              /* TAB 2: Weakest Access Communes & Facility Comparison */
              <div className="space-y-5">
                {/* Summary KPI for selected threshold */}
                <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[#FBBF24] font-medium">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Population au-delà de {thresholdMin} min (grille WorldPop)</span>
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

                {/* Weakest Access Communes Table */}
                <div className="space-y-2">
                  <div className="font-medium text-[#E2E8F0]">
                    Communes les plus éloignées (cliquez pour recalculer)
                  </div>
                  <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                    {communeAccessStats.slice(0, 8).map((row) => {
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
                              <span className="text-[10.5px] text-[#9AA5B4]">({row.commune.setting})</span>
                            </div>
                            <div className="text-[10.5px] text-[#9AA5B4] tabular-nums">
                              {formatIntegerFr(row.beyondPop)} hab. &gt; {thresholdMin} min
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div
                              className={
                                row.travelMin === null || row.travelMin > thresholdMin
                                  ? 'text-[#F87171]'
                                  : 'text-[#5EEAD4]'
                              }
                            >
                              {row.travelMin !== null ? `${row.travelMin} min` : '—'}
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

                {/* Matching Facilities Comparison List */}
                <div className="space-y-2">
                  <div className="font-medium text-[#E2E8F0]">
                    Établissements correspondants ({matchingExisting.length})
                  </div>
                  {matchingExisting.length === 0 ? (
                    <div className="bg-[#070C12] border border-[#F59E0B]/40 rounded-lg p-3 text-[#FDE68A]">
                      Aucun établissement ne déclare cette ressource dans l&apos;instantané Carte sanitaire (mars 2025).
                    </div>
                  ) : (
                    <div className="bg-[#070C12] border border-white/10 rounded-lg divide-y divide-white/10">
                      {matchingExisting.map(({ facility, travelMin, reportedSummary }) => (
                        <button
                          key={facility.id}
                          type="button"
                          onClick={() => {
                            setSelectedFacilityId(facility.id);
                            setSideTab('facility');
                          }}
                          className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/5 cursor-pointer"
                        >
                          <div>
                            <div className="font-medium text-[#E2E8F0]">{facility.name}</div>
                            <div className="text-[10.5px] text-[#9AA5B4]">
                              {facility.category} · {facility.commune}
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <div className="text-[#5EEAD4]">{travelMin} min</div>
                            {reportedSummary && (
                              <div className="text-[10.5px] text-[#CBD5E1]">{reportedSummary}</div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Side Panel Footer Action */}
          
        </aside>
      </div>

      <AccessWatchlist mode="health" onOpenProvince={handleZoomProvince} />
    </div>
  );
};
