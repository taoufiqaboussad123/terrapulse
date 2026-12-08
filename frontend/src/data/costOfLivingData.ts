import { ProvinceId } from './ttaData';

export type IndicatorType = 'Estimation' | 'Prévision' | 'Calcul';
export type TargetCityId = 'tanger' | 'tetouan' | 'al-hoceima';

export interface CityOption {
  id: TargetCityId;
  name: string;
  provinceId: ProvinceId;
}

export const TARGET_CITIES: CityOption[] = [
  { id: 'tanger', name: 'Tanger', provinceId: 'tanger-assilah' },
  { id: 'tetouan', name: 'Tétouan', provinceId: 'tetouan' },
  { id: 'al-hoceima', name: 'Al Hoceïma', provinceId: 'al-hoceima' },
];

// ============================================================================
// 1. CARBURANT CE MOIS-CI (Prix à la pompe x IPC carburants HCP I4166)
// ============================================================================
export interface FuelCityData {
  cityId: TargetCityId;
  cityName: string;
  prevPumpDh: number;
  currPumpDh: number;
  lastOfficialIpc: number; // Octobre 2026
  ipcOneYearAgo: number; // Novembre 2025
  sensitivity: number; // Élasticité apprise IPC / pompe
  maePoints: number; // Erreur moyenne en points
  monthlySeries: {
    ym: string;
    label: string;
    hcpIpc: number | null; // null pour le mois en cours (Nov 2026)
    estimatedIpc: number;
  }[];
}

export function computeFuelNowcast(city: FuelCityData) {
  const pumpChangePct = ((city.currPumpDh - city.prevPumpDh) / city.prevPumpDh) * 100;
  const estRatio = 1 + city.sensitivity * (pumpChangePct / 100);
  const estimatedIpc = city.lastOfficialIpc * estRatio;
  const momChangePct = ((estimatedIpc - city.lastOfficialIpc) / city.lastOfficialIpc) * 100;
  const yoyChangePct = (estimatedIpc / city.ipcOneYearAgo - 1) * 100;
  return {
    pumpChangePct,
    estimatedIpc,
    momChangePct,
    yoyChangePct,
  };
}

export const FUEL_NOWCAST_CITIES: Record<TargetCityId, FuelCityData> = {
  tanger: {
    cityId: 'tanger',
    cityName: 'Tanger',
    prevPumpDh: 15.73,
    currPumpDh: 15.93,
    lastOfficialIpc: 168.8,
    ipcOneYearAgo: 117.4,
    sensitivity: 1.14,
    maePoints: 1.3,
    monthlySeries: [
      { ym: '2025-11', label: 'Nov 25', hcpIpc: 117.4, estimatedIpc: 118.1 },
      { ym: '2025-12', label: 'Déc 25', hcpIpc: 121.6, estimatedIpc: 122.4 },
      { ym: '2026-01', label: 'Jan 26', hcpIpc: 127.8, estimatedIpc: 126.9 },
      { ym: '2026-02', label: 'Fév 26', hcpIpc: 133.4, estimatedIpc: 134.1 },
      { ym: '2026-03', label: 'Mar 26', hcpIpc: 141.2, estimatedIpc: 140.3 },
      { ym: '2026-04', label: 'Avr 26', hcpIpc: 147.6, estimatedIpc: 148.9 },
      { ym: '2026-05', label: 'Mai 26', hcpIpc: 152.3, estimatedIpc: 151.4 },
      { ym: '2026-06', label: 'Jun 26', hcpIpc: 158.0, estimatedIpc: 159.1 },
      { ym: '2026-07', label: 'Jul 26', hcpIpc: 161.5, estimatedIpc: 160.6 },
      { ym: '2026-08', label: 'Aoû 26', hcpIpc: 164.2, estimatedIpc: 164.8 },
      { ym: '2026-09', label: 'Sep 26', hcpIpc: 166.7, estimatedIpc: 166.0 },
      { ym: '2026-10', label: 'Oct 26', hcpIpc: 168.8, estimatedIpc: 168.5 },
      { ym: '2026-11', label: 'Nov 26', hcpIpc: null, estimatedIpc: 171.3 },
    ],
  },
  tetouan: {
    cityId: 'tetouan',
    cityName: 'Tétouan',
    prevPumpDh: 15.81,
    currPumpDh: 16.01,
    lastOfficialIpc: 170.1,
    ipcOneYearAgo: 117.5,
    sensitivity: 1.16,
    maePoints: 2.1,
    monthlySeries: [
      { ym: '2025-11', label: 'Nov 25', hcpIpc: 117.5, estimatedIpc: 118.9 },
      { ym: '2025-12', label: 'Déc 25', hcpIpc: 122.1, estimatedIpc: 123.5 },
      { ym: '2026-01', label: 'Jan 26', hcpIpc: 128.4, estimatedIpc: 127.0 },
      { ym: '2026-02', label: 'Fév 26', hcpIpc: 134.8, estimatedIpc: 135.7 },
      { ym: '2026-03', label: 'Mar 26', hcpIpc: 142.0, estimatedIpc: 140.4 },
      { ym: '2026-04', label: 'Avr 26', hcpIpc: 148.9, estimatedIpc: 150.2 },
      { ym: '2026-05', label: 'Mai 26', hcpIpc: 153.6, estimatedIpc: 152.1 },
      { ym: '2026-06', label: 'Jun 26', hcpIpc: 159.2, estimatedIpc: 160.8 },
      { ym: '2026-07', label: 'Jul 26', hcpIpc: 162.8, estimatedIpc: 161.5 },
      { ym: '2026-08', label: 'Aoû 26', hcpIpc: 165.4, estimatedIpc: 166.9 },
      { ym: '2026-09', label: 'Sep 26', hcpIpc: 167.9, estimatedIpc: 166.8 },
      { ym: '2026-10', label: 'Oct 26', hcpIpc: 170.1, estimatedIpc: 169.4 },
      { ym: '2026-11', label: 'Nov 26', hcpIpc: null, estimatedIpc: 172.6 },
    ],
  },
  'al-hoceima': {
    cityId: 'al-hoceima',
    cityName: 'Al Hoceïma',
    prevPumpDh: 15.96,
    currPumpDh: 16.17,
    lastOfficialIpc: 171.6,
    ipcOneYearAgo: 118.5,
    sensitivity: 1.15,
    maePoints: 2.2,
    monthlySeries: [
      { ym: '2025-11', label: 'Nov 25', hcpIpc: 118.5, estimatedIpc: 119.8 },
      { ym: '2025-12', label: 'Déc 25', hcpIpc: 123.0, estimatedIpc: 124.2 },
      { ym: '2026-01', label: 'Jan 26', hcpIpc: 129.5, estimatedIpc: 127.9 },
      { ym: '2026-02', label: 'Fév 26', hcpIpc: 135.9, estimatedIpc: 137.1 },
      { ym: '2026-03', label: 'Mar 26', hcpIpc: 143.2, estimatedIpc: 141.6 },
      { ym: '2026-04', label: 'Avr 26', hcpIpc: 150.4, estimatedIpc: 152.0 },
      { ym: '2026-05', label: 'Mai 26', hcpIpc: 155.1, estimatedIpc: 153.5 },
      { ym: '2026-06', label: 'Jun 26', hcpIpc: 160.8, estimatedIpc: 162.1 },
      { ym: '2026-07', label: 'Jul 26', hcpIpc: 164.2, estimatedIpc: 162.9 },
      { ym: '2026-08', label: 'Aoû 26', hcpIpc: 166.9, estimatedIpc: 168.4 },
      { ym: '2026-09', label: 'Sep 26', hcpIpc: 169.3, estimatedIpc: 168.0 },
      { ym: '2026-10', label: 'Oct 26', hcpIpc: 171.6, estimatedIpc: 171.0 },
      { ym: '2026-11', label: 'Nov 26', hcpIpc: null, estimatedIpc: 174.2 },
    ],
  },
};

// ============================================================================
// 2. CARBURANT LE MOIS PROCHAIN (Brent en DH décalé d'un mois x IPC HCP)
// ============================================================================
export interface BrentCityModel {
  cityId: TargetCityId;
  cityName: string;
  intercept: number;
  slope: number;
  correlation: number;
  maePoints: number;
  intervalHalfWidthPct: number;
}

export const BRENT_LATEST_OBSERVATION = {
  monthLabel: 'Novembre 2026',
  forecastMonthLabel: 'Décembre 2026',
  prevBrentUsd: 89.4,
  currBrentUsd: 69.1,
  prevUsdMad: 9.86,
  currUsdMad: 9.82,
};

export function computeBrentForecast(model: BrentCityModel, observation = BRENT_LATEST_OBSERVATION) {
  const prevBrentDh = observation.prevBrentUsd * observation.prevUsdMad;
  const currBrentDh = observation.currBrentUsd * observation.currUsdMad;
  const brentDhChangePct = ((currBrentDh - prevBrentDh) / prevBrentDh) * 100;
  const expectedIpcChangePct = model.intercept + model.slope * brentDhChangePct;
  const minPct = expectedIpcChangePct - model.intervalHalfWidthPct;
  const maxPct = expectedIpcChangePct + model.intervalHalfWidthPct;
  const signal: 'baisse' | 'stable' | 'hausse' =
    expectedIpcChangePct <= -1.0 ? 'baisse' : expectedIpcChangePct >= 1.0 ? 'hausse' : 'stable';

  return {
    prevBrentDh,
    currBrentDh,
    brentDhChangePct,
    expectedIpcChangePct,
    minPct,
    maxPct,
    signal,
  };
}

export const BRENT_CITY_MODELS: Record<TargetCityId, BrentCityModel> = {
  tanger: {
    cityId: 'tanger',
    cityName: 'Tanger',
    intercept: 0.2,
    slope: 0.24,
    correlation: 0.73,
    maePoints: 2.9,
    intervalHalfWidthPct: 2.1,
  },
  tetouan: {
    cityId: 'tetouan',
    cityName: 'Tétouan',
    intercept: 0.25,
    slope: 0.22,
    correlation: 0.66,
    maePoints: 3.1,
    intervalHalfWidthPct: 2.3,
  },
  'al-hoceima': {
    cityId: 'al-hoceima',
    cityName: 'Al Hoceïma',
    intercept: 0.22,
    slope: 0.25,
    correlation: 0.74,
    maePoints: 2.8,
    intervalHalfWidthPct: 2.0,
  },
};

export const BRENT_LAG_SERIES = [
  { label: 'Jan 26', brentDhLagged: 742, ipcFuel: 127.8 },
  { label: 'Fév 26', brentDhLagged: 768, ipcFuel: 133.4 },
  { label: 'Mar 26', brentDhLagged: 815, ipcFuel: 141.2 },
  { label: 'Avr 26', brentDhLagged: 838, ipcFuel: 147.6 },
  { label: 'Mai 26', brentDhLagged: 854, ipcFuel: 152.3 },
  { label: 'Jun 26', brentDhLagged: 882, ipcFuel: 158.0 },
  { label: 'Jul 26', brentDhLagged: 896, ipcFuel: 161.5 },
  { label: 'Aoû 26', brentDhLagged: 904, ipcFuel: 164.2 },
  { label: 'Sep 26', brentDhLagged: 912, ipcFuel: 166.7 },
  { label: 'Oct 26', brentDhLagged: 881, ipcFuel: 168.8 },
  { label: 'Nov 26', brentDhLagged: 881, ipcFuel: 171.3 },
  { label: 'Déc 26*', brentDhLagged: 679, ipcFuel: null },
];

// ============================================================================
// 3. LES 100 € D'UN MRE (Cours EUR/MAD BAM x IPC général HCP)
// ============================================================================
export const MRE_FX_REFERENCE = {
  rateEurMad: 10.979,
  fxDateLabel: '3 décembre 2026',
  ipcDateLabel: 'octobre 2026',
  cities: {
    tanger: { cityId: 'tanger' as TargetCityId, name: 'Tanger', ipcGeneral: 121.4 },
    tetouan: { cityId: 'tetouan' as TargetCityId, name: 'Tétouan', ipcGeneral: 123.2 },
    'al-hoceima': { cityId: 'al-hoceima' as TargetCityId, name: 'Al Hoceïma', ipcGeneral: 125.6 },
  },
};

export function computeEuroPurchasingPower(amountEur: number, ipcGeneral: number, reference = MRE_FX_REFERENCE) {
  const dirhamsReceived = amountEur * reference.rateEurMad;
  const realValue2017Dh = (dirhamsReceived / ipcGeneral) * 100;
  const inflationErosionPct = ((realValue2017Dh - dirhamsReceived) / dirhamsReceived) * 100;
  return {
    dirhamsReceived,
    realValue2017Dh,
    inflationErosionPct,
  };
}

// ============================================================================
// 4. OFFRES D'EMPLOI (ANAPEC x Population active HCP)
// ============================================================================
export interface RegionalJobStanding {
  regionName: string;
  isTta?: boolean;
  offersCount: number;
  activePopulation: number; // en personnes
}

export const ANAPEC_JOB_SNAPSHOT = {
  dateLabel: '3 décembre 2026',
  ttaOffers: 993,
  moroccoTotalOffers: 11557,
  regions: [
    { regionName: 'Casablanca-Settat', offersCount: 4180, activePopulation: 2490000 },
    { regionName: 'Rabat-Salé-Kénitra', offersCount: 2210, activePopulation: 1620000 },
    { regionName: 'Tanger-Tétouan-Al Hoceïma', isTta: true, offersCount: 993, activePopulation: 1324000 },
    { regionName: 'Marrakech-Safi', offersCount: 1120, activePopulation: 1580000 },
    { regionName: 'Fès-Meknès', offersCount: 890, activePopulation: 1390000 },
    { regionName: 'Souss-Massa', offersCount: 740, activePopulation: 980000 },
    { regionName: 'Oriental', offersCount: 510, activePopulation: 760000 },
  ] as RegionalJobStanding[],
};

export function computeJobDensity(row: RegionalJobStanding) {
  return (row.offersCount / row.activePopulation) * 1000;
}

// ============================================================================
// 5. JOURS D'EAU EN RÉSERVE (Barrages Maa Dialna + Sentinel-2 x HCP)
// ============================================================================
export type WaterZoneId = 'al-hoceima' | 'tanger' | 'tetouan-mdiq' | 'larache-ouezzane';

export interface WaterZoneData {
  id: WaterZoneId;
  name: string;
  snapshotDate: string;
  damsLabel: string;
  reserveMm3: number;
  populationServed: number;
  annualNeedMm3: number;
  litersPerPersonDay: number;
  validationStatus: string;
  dailyReserveSeries: { day: string; mm3: number }[];
  sentinelDamName: string;
  sentinelNovemberShare: { year: number; pct: number }[];
}

export function computeWaterReserveDays(zone: WaterZoneData) {
  const dailyNeedM3 = (zone.annualNeedMm3 * 1_000_000) / 365;
  const reserveM3 = zone.reserveMm3 * 1_000_000;
  const days = reserveM3 / dailyNeedM3;
  const monthsApprox = days / 30.4;
  return {
    dailyNeedM3,
    days,
    monthsApprox,
  };
}

export const WATER_ZONES: WaterZoneData[] = [
  {
    id: 'al-hoceima',
    name: 'Al Hoceïma',
    snapshotDate: '23 novembre 2026',
    damsLabel: 'Barrages Abdelkrim El Khattabi (3,81 Mm³) + Joumoua (0,95 Mm³)',
    reserveMm3: 4.76,
    populationServed: 416000,
    annualNeedMm3: 6.97, // ≈ 19 100 m³/jour
    litersPerPersonDay: 46,
    validationStatus: 'À valider : raccordement station de dessalement & part agricole',
    dailyReserveSeries: [
      { day: '29 oct', mm3: 4.18 },
      { day: '02 nov', mm3: 4.24 },
      { day: '06 nov', mm3: 4.35 },
      { day: '10 nov', mm3: 4.49 },
      { day: '14 nov', mm3: 4.62 },
      { day: '18 nov', mm3: 4.71 },
      { day: '23 nov', mm3: 4.76 },
    ],
    sentinelDamName: 'Lac Khattabi en eau en novembre (Sentinel-2)',
    sentinelNovemberShare: [
      { year: 2021, pct: 93 },
      { year: 2024, pct: 57 },
      { year: 2025, pct: 39 },
      { year: 2026, pct: 71 },
    ],
  },
  {
    id: 'tanger',
    name: 'Tanger-Assilah & Fahs',
    snapshotDate: '23 novembre 2026',
    damsLabel: 'Barrages 9 Avril 1947 (46,2 Mm³) + Ibn Battouta (10,4 Mm³) + Tanger Med',
    reserveMm3: 61.8,
    populationServed: 1478500,
    annualNeedMm3: 69.4,
    litersPerPersonDay: 128,
    validationStatus: 'Bonne : réseau d’interconnexion 9 Avril / Dar Khrofa actif',
    dailyReserveSeries: [
      { day: '29 oct', mm3: 57.4 },
      { day: '02 nov', mm3: 58.1 },
      { day: '06 nov', mm3: 59.0 },
      { day: '10 nov', mm3: 59.8 },
      { day: '14 nov', mm3: 60.6 },
      { day: '18 nov', mm3: 61.3 },
      { day: '23 nov', mm3: 61.8 },
    ],
    sentinelDamName: 'Lac 9 Avril 1947 en eau en novembre (Sentinel-2)',
    sentinelNovemberShare: [
      { year: 2021, pct: 64 },
      { year: 2024, pct: 28 },
      { year: 2025, pct: 34 },
      { year: 2026, pct: 48 },
    ],
  },
  {
    id: 'tetouan-mdiq',
    name: "Tétouan & M'diq-Fnideq",
    snapshotDate: '23 novembre 2026',
    damsLabel: 'Barrages Charif Al Idrissi (38,4 Mm³) + Smir (14,1 Mm³) + Nakhla',
    reserveMm3: 55.2,
    populationServed: 860000,
    annualNeedMm3: 41.2,
    litersPerPersonDay: 131,
    validationStatus: 'Bonne : transfert Smir / Charif Al Idrissi confirmé',
    dailyReserveSeries: [
      { day: '29 oct', mm3: 51.8 },
      { day: '02 nov', mm3: 52.3 },
      { day: '06 nov', mm3: 53.0 },
      { day: '10 nov', mm3: 53.7 },
      { day: '14 nov', mm3: 54.4 },
      { day: '18 nov', mm3: 54.9 },
      { day: '23 nov', mm3: 55.2 },
    ],
    sentinelDamName: 'Lac Charif Al Idrissi en eau en novembre (Sentinel-2)',
    sentinelNovemberShare: [
      { year: 2021, pct: 79 },
      { year: 2024, pct: 52 },
      { year: 2025, pct: 46 },
      { year: 2026, pct: 66 },
    ],
  },
  {
    id: 'larache-ouezzane',
    name: 'Larache & Ouezzane',
    snapshotDate: '23 novembre 2026',
    damsLabel: 'Barrage Oued El Makhazine (386,5 Mm³, usage mixte AEP + irrigation)',
    reserveMm3: 386.5,
    populationServed: 846000,
    annualNeedMm3: 28.4, // Part eau potable hors dotation périmètre irrigué
    litersPerPersonDay: 92,
    validationStatus: 'À valider : isoler la dotation stricte AEP hors irrigation Loukkos',
    dailyReserveSeries: [
      { day: '29 oct', mm3: 368.0 },
      { day: '02 nov', mm3: 371.5 },
      { day: '06 nov', mm3: 375.2 },
      { day: '10 nov', mm3: 379.0 },
      { day: '14 nov', mm3: 382.1 },
      { day: '18 nov', mm3: 384.8 },
      { day: '23 nov', mm3: 386.5 },
    ],
    sentinelDamName: 'Lac Oued El Makhazine en eau en novembre (Sentinel-2)',
    sentinelNovemberShare: [
      { year: 2021, pct: 81 },
      { year: 2024, pct: 41 },
      { year: 2025, pct: 49 },
      { year: 2026, pct: 62 },
    ],
  },
];

// ============================================================================
// 6. RÉCOLTE AVANT L'HEURE (Pluie CHIRPS x Rendement céréales HCP)
// ============================================================================
export interface CerealProvinceModel {
  provinceId: ProvinceId;
  provinceName: string;
  avgYieldQxHa: number;
  rainNovMarMm: number;
  rainHistoricalMeanMm: number;
  modelConst: number;
  modelSlope: number;
}

export function computeCerealYield(p: CerealProvinceModel) {
  const rainDeviation = p.rainNovMarMm / p.rainHistoricalMeanMm - 1;
  const estimatedYield = p.avgYieldQxHa * (1 + p.modelConst + p.modelSlope * rainDeviation);
  const yieldDeviationPct = (estimatedYield / p.avgYieldQxHa - 1) * 100;
  return {
    rainDeviationPct: rainDeviation * 100,
    estimatedYield,
    yieldDeviationPct,
  };
}

export const CEREAL_CAMPAIGN_INFO = {
  campaignLabel: 'Campagne 2024-2025',
  regionEstimatedQxHa: 16.8,
  regionAverageQxHa: 18.9,
  correlation: 0.82,
  errorReductionPct: 19,
  outOfBoundsNote:
    'Avertissement 2025-2026 : aucune estimation n’est produite lorsque la pluie sort de la plage déjà observée sur les 10 campagnes d’apprentissage.',
};

export const CEREAL_PROVINCES: CerealProvinceModel[] = [
  {
    provinceId: 'larache',
    provinceName: 'Larache',
    avgYieldQxHa: 23.8,
    rainNovMarMm: 386.4,
    rainHistoricalMeanMm: 460.0, // -16.0 %
    modelConst: -0.005,
    modelSlope: 0.62,
  },
  {
    provinceId: 'tanger-assilah',
    provinceName: 'Tanger-Assilah',
    avgYieldQxHa: 20.4,
    rainNovMarMm: 412.0,
    rainHistoricalMeanMm: 475.0,
    modelConst: -0.004,
    modelSlope: 0.58,
  },
  {
    provinceId: 'fahs-anjra',
    provinceName: 'Fahs-Anjra',
    avgYieldQxHa: 18.1,
    rainNovMarMm: 428.0,
    rainHistoricalMeanMm: 482.0,
    modelConst: -0.004,
    modelSlope: 0.54,
  },
  {
    provinceId: 'mdiq-fnideq',
    provinceName: "M'diq-Fnideq",
    avgYieldQxHa: 15.6,
    rainNovMarMm: 410.0,
    rainHistoricalMeanMm: 458.0,
    modelConst: -0.003,
    modelSlope: 0.51,
  },
  {
    provinceId: 'tetouan',
    provinceName: 'Tétouan',
    avgYieldQxHa: 17.5,
    rainNovMarMm: 392.0,
    rainHistoricalMeanMm: 455.0,
    modelConst: -0.004,
    modelSlope: 0.57,
  },
  {
    provinceId: 'ouezzane',
    provinceName: 'Ouezzane',
    avgYieldQxHa: 19.6,
    rainNovMarMm: 356.0,
    rainHistoricalMeanMm: 432.0,
    modelConst: -0.006,
    modelSlope: 0.65,
  },
  {
    provinceId: 'chefchaouen',
    provinceName: 'Chefchaouen',
    avgYieldQxHa: 16.4,
    rainNovMarMm: 446.0,
    rainHistoricalMeanMm: 515.0,
    modelConst: -0.005,
    modelSlope: 0.56,
  },
  {
    provinceId: 'al-hoceima',
    provinceName: 'Al Hoceïma',
    avgYieldQxHa: 13.8,
    rainNovMarMm: 218.0,
    rainHistoricalMeanMm: 274.0,
    modelConst: -0.007,
    modelSlope: 0.61,
  },
];

export const CEREAL_HISTORICAL_SERIES = [
  { campaign: '15-16', hcpQxHa: 11.4, estQxHa: 12.6 },
  { campaign: '16-17', hcpQxHa: 21.8, estQxHa: 20.5 },
  { campaign: '17-18', hcpQxHa: 24.6, estQxHa: 23.1 },
  { campaign: '18-19', hcpQxHa: 17.9, estQxHa: 18.4 },
  { campaign: '19-20', hcpQxHa: 13.2, estQxHa: 14.5 },
  { campaign: '20-21', hcpQxHa: 23.4, estQxHa: 22.0 },
  { campaign: '21-22', hcpQxHa: 15.1, estQxHa: 15.8 },
  { campaign: '22-23', hcpQxHa: 14.4, estQxHa: 14.9 },
  { campaign: '23-24', hcpQxHa: 19.5, estQxHa: 18.8 },
  { campaign: '24-25', hcpQxHa: null, estQxHa: 16.8 },
];

// ============================================================================
// 7. TERRES CONSOMMÉES PAR LA VILLE (GHSL 2015-2025 x RGPH 2014-2024, ODD 11.3.1)
// ============================================================================
export interface LandConsumptionTerritory {
  id: string;
  provinceId?: ProvinceId;
  name: string;
  builtStartKm2: number;
  builtEndKm2: number;
  popStart: number;
  popEnd: number;
  note: string;
}

export function computeLandConsumptionRatio(t: LandConsumptionTerritory) {
  const builtTotalPct = ((t.builtEndKm2 - t.builtStartKm2) / t.builtStartKm2) * 100;
  const popTotalPct = ((t.popEnd - t.popStart) / t.popStart) * 100;
  const builtAnnualRate = Math.log(t.builtEndKm2 / t.builtStartKm2) / 10;
  const popAnnualRate = Math.log(t.popEnd / t.popStart) / 10;
  const ratio = popAnnualRate > 0.0005 ? builtAnnualRate / popAnnualRate : null;

  let regime: 'densification' | 'equilibre' | 'etalement' | 'baisse-pop' = 'equilibre';
  if (ratio === null) {
    regime = 'baisse-pop';
  } else if (ratio < 0.85) {
    regime = 'densification';
  } else if (ratio > 1.15) {
    regime = 'etalement';
  }

  return {
    builtTotalPct,
    popTotalPct,
    builtAnnualPct: builtAnnualRate * 100,
    popAnnualPct: popAnnualRate * 100,
    ratio,
    regime,
  };
}

export const LAND_CONSUMPTION_REGION: LandConsumptionTerritory = {
  id: 'region-tta',
  name: 'Région Tanger-Tétouan-Al Hoceïma',
  builtStartKm2: 242.0,
  builtEndKm2: 275.05, // +1.28%/an ln/10 -> ~+13.66% sur 10 ans
  popStart: 3598200,
  popEnd: 4078500, // +1.25%/an ln/10
  note: 'Croissance quasi équilibrée à l’échelle régionale (ratio ≈ 1,03), masquant des contrastes marqués entre Tanger et le Rif.',
};

export const LAND_CONSUMPTION_PROVINCES: LandConsumptionTerritory[] = [
  {
    id: 'tanger-assilah',
    provinceId: 'tanger-assilah',
    name: 'Tanger-Assilah',
    builtStartKm2: 88.0,
    builtEndKm2: 100.32, // +14 %
    popStart: 988570,
    popEnd: 1384000, // +40 % -> ratio ~0.39
    note: 'La ville se densifie : la population croît bien plus vite (+40 %) que la surface bâtie (+14 %).',
  },
  {
    id: 'fahs-anjra',
    provinceId: 'fahs-anjra',
    name: 'Fahs-Anjra',
    builtStartKm2: 14.2,
    builtEndKm2: 17.75, // +25 %
    popStart: 76447,
    popEnd: 94500, // +23.6 %
    note: 'Extension portuaire et industrielle autour de Tanger Med et Melloussa alignée sur la poussée démographique.',
  },
  {
    id: 'mdiq-fnideq',
    provinceId: 'mdiq-fnideq',
    name: "M'diq-Fnideq",
    builtStartKm2: 21.5,
    builtEndKm2: 26.23, // +22 %
    popStart: 209897,
    popEnd: 248000, // +18.2 %
    note: 'Étalement résidentiel et touristique côtier légèrement supérieur à la croissance des résidents permanents.',
  },
  {
    id: 'tetouan',
    provinceId: 'tetouan',
    name: 'Tétouan',
    builtStartKm2: 38.4,
    builtEndKm2: 43.78, // +14 %
    popStart: 550374,
    popEnd: 612000, // +11.2 %
    note: 'Expansion modérée le long des axes Martil et Oued Laou.',
  },
  {
    id: 'larache',
    provinceId: 'larache',
    name: 'Larache',
    builtStartKm2: 28.0,
    builtEndKm2: 31.36, // +12 %
    popStart: 496687,
    popEnd: 534000, // +7.5 %
    note: 'Consommation foncière périurbaine à Larache et Ksar El Kébir supérieure à la croissance démographique.',
  },
  {
    id: 'chefchaouen',
    provinceId: 'chefchaouen',
    name: 'Chefchaouen',
    builtStartKm2: 21.8,
    builtEndKm2: 23.98, // +10 %
    popStart: 457432,
    popEnd: 478000, // +4.5 %
    note: 'Étalement dispersé sur les piémonts et le long des axes routiers ruraux.',
  },
  {
    id: 'ouezzane',
    provinceId: 'ouezzane',
    name: 'Ouezzane',
    builtStartKm2: 13.4,
    builtEndKm2: 14.74, // +10 %
    popStart: 300637,
    popEnd: 312000, // +3.8 %
    note: 'Croissance bâtie continue malgré une progression démographique lente.',
  },
  {
    id: 'al-hoceima',
    provinceId: 'al-hoceima',
    name: 'Al Hoceïma',
    builtStartKm2: 16.7,
    builtEndKm2: 18.70, // +12 %
    popStart: 447312,
    popEnd: 416000, // -7 %
    note: 'Le bâti s’étend (+12 %) alors que la population recensement baisse (−7 %) : indicateur affiché sans ratio.',
  },
];

export interface LandCommunePoint {
  id: string;
  name: string;
  provinceId: ProvinceId;
  x: number;
  y: number;
  builtPct10y: number;
  popPct10y: number;
}

export const LAND_COMMUNE_POINTS: LandCommunePoint[] = [
  { id: 'c-tanger', name: 'Tanger (Médina/Charf/Mghogha)', provinceId: 'tanger-assilah', x: 212, y: 158, builtPct10y: 12, popPct10y: 38 },
  { id: 'c-gueznaia', name: 'Gueznaïa', provinceId: 'tanger-assilah', x: 192, y: 184, builtPct10y: 26, popPct10y: 68 },
  { id: 'c-assilah', name: 'Assilah', provinceId: 'tanger-assilah', x: 184, y: 214, builtPct10y: 15, popPct10y: 18 },
  { id: 'c-melloussa', name: 'Melloussa / Ksar Majaz', provinceId: 'fahs-anjra', x: 306, y: 136, builtPct10y: 29, popPct10y: 28 },
  { id: 'c-anjra', name: 'Anjra', provinceId: 'fahs-anjra', x: 318, y: 168, builtPct10y: 18, popPct10y: 16 },
  { id: 'c-fnideq', name: "Fnideq / M'diq", provinceId: 'mdiq-fnideq', x: 380, y: 136, builtPct10y: 21, popPct10y: 15 },
  { id: 'c-martil', name: 'Martil', provinceId: 'mdiq-fnideq', x: 392, y: 176, builtPct10y: 25, popPct10y: 26 },
  { id: 'c-tetouan', name: 'Tétouan', provinceId: 'tetouan', x: 344, y: 222, builtPct10y: 13, popPct10y: 12 },
  { id: 'c-ouedlaou', name: 'Oued Laou', provinceId: 'tetouan', x: 408, y: 252, builtPct10y: 19, popPct10y: 7 },
  { id: 'c-larache', name: 'Larache', provinceId: 'larache', x: 178, y: 274, builtPct10y: 11, popPct10y: 9 },
  { id: 'c-ksar', name: 'Ksar El Kébir', provinceId: 'larache', x: 226, y: 342, builtPct10y: 13, popPct10y: 7 },
  { id: 'c-chefchaouen', name: 'Chefchaouen', provinceId: 'chefchaouen', x: 376, y: 302, builtPct10y: 11, popPct10y: 9 },
  { id: 'c-babberred', name: 'Bab Berred', provinceId: 'chefchaouen', x: 446, y: 332, builtPct10y: 14, popPct10y: 1 },
  { id: 'c-ouezzane', name: 'Ouezzane', provinceId: 'ouezzane', x: 286, y: 416, builtPct10y: 10, popPct10y: 5 },
  { id: 'c-alhoceima', name: 'Al Hoceïma / Ajdir', provinceId: 'al-hoceima', x: 586, y: 294, builtPct10y: 11, popPct10y: -6 },
  { id: 'c-imzouren', name: 'Imzouren / Bni Bouayach', provinceId: 'al-hoceima', x: 602, y: 332, builtPct10y: 15, popPct10y: -4 },
  { id: 'c-targuist', name: 'Targuist', provinceId: 'al-hoceima', x: 540, y: 356, builtPct10y: 9, popPct10y: -11 },
];

// ============================================================================
// 8. CHANTIERS PUBLICS ANNONCÉS (Appels d'offres ouverts x Population HCP)
// ============================================================================
export interface ProcurementProvinceStat {
  provinceId: ProvinceId;
  provinceName: string;
  population: number;
  tendersCount: number;
  estimatedAmountMDh: number; // Millions de DH
  largestProjectSharePct: number;
  largestProjectNote?: string;
}

export function computePublicProcurementStats(p: ProcurementProvinceStat) {
  const dhPerCapita = (p.estimatedAmountMDh * 1_000_000) / p.population;
  const tendersPer100k = (p.tendersCount / p.population) * 100_000;
  return {
    dhPerCapita,
    tendersPer100k,
  };
}

export const PROCUREMENT_SUMMARY = {
  dateLabel: '3 décembre 2026',
  totalTenders: 506,
  totalAmountBdh: 1.49, // Milliard DH (monoprovinciaux)
  travauxSharePct: 82,
  fournituresSharePct: 10,
  servicesSharePct: 5,
  etudesSharePct: 3,
  avgDhPerCapita: 367,
  dailyTendersSeries: [
    { day: '18 nov', count: 468 },
    { day: '20 nov', count: 474 },
    { day: '23 nov', count: 482 },
    { day: '25 nov', count: 489 },
    { day: '27 nov', count: 495 },
    { day: '30 nov', count: 498 },
    { day: '02 déc', count: 503 },
    { day: '03 déc', count: 506 },
  ],
};

export const PROCUREMENT_PROVINCES: ProcurementProvinceStat[] = [
  {
    provinceId: 'fahs-anjra',
    provinceName: 'Fahs-Anjra',
    population: 94500,
    tendersCount: 38,
    estimatedAmountMDh: 89.7, // 949 DH/hab
    largestProjectSharePct: 57,
    largestProjectNote: '57 % du montant sur 1 lot routier',
  },
  {
    provinceId: 'al-hoceima',
    provinceName: 'Al Hoceïma',
    population: 416000,
    tendersCount: 76,
    estimatedAmountMDh: 346.1, // 832 DH/hab
    largestProjectSharePct: 19,
  },
  {
    provinceId: 'larache',
    provinceName: 'Larache',
    population: 534000,
    tendersCount: 77,
    estimatedAmountMDh: 366.9, // 687 DH/hab
    largestProjectSharePct: 34,
    largestProjectNote: 'Barrage Tfer (34 %)',
  },
  {
    provinceId: 'chefchaouen',
    provinceName: 'Chefchaouen',
    population: 478000,
    tendersCount: 74,
    estimatedAmountMDh: 224.2, // 469 DH/hab
    largestProjectSharePct: 22,
  },
  {
    provinceId: 'tetouan',
    provinceName: 'Tétouan',
    population: 612000,
    tendersCount: 68,
    estimatedAmountMDh: 162.8, // 266 DH/hab
    largestProjectSharePct: 14,
  },
  {
    provinceId: 'ouezzane',
    provinceName: 'Ouezzane',
    population: 312000,
    tendersCount: 38,
    estimatedAmountMDh: 77.4, // 248 DH/hab
    largestProjectSharePct: 26,
  },
  {
    provinceId: 'mdiq-fnideq',
    provinceName: "M'diq-Fnideq",
    population: 248000,
    tendersCount: 26,
    estimatedAmountMDh: 55.4, // 223 DH/hab
    largestProjectSharePct: 21,
  },
  {
    provinceId: 'tanger-assilah',
    provinceName: 'Tanger-Assilah',
    population: 1384000,
    tendersCount: 109,
    estimatedAmountMDh: 167.5, // 121 DH/hab
    largestProjectSharePct: 5,
  },
];

// ============================================================================
// 9. L'ÉPARGNE PRÊTÉE SUR PLACE (Dépôts & crédits Bank Al-Maghrib x HCP)
// ============================================================================
export interface BankingZoneData {
  id: 'tanger' | 'tetouan' | 'larache' | 'al-hoceima';
  targetCityId?: TargetCityId;
  name: string;
  depositsBDh: number;
  creditsBDh: number;
  ratio2014: number;
}

export function computeCreditDepositRatio(z: { depositsBDh: number; creditsBDh: number }) {
  return (z.creditsBDh / z.depositsBDh) * 100;
}

export const BANKING_ZONES_JUNE_2026: BankingZoneData[] = [
  { id: 'tanger', targetCityId: 'tanger', name: 'Tanger', depositsBDh: 70.5, creditsBDh: 25.8, ratio2014: 58 },
  { id: 'tetouan', targetCityId: 'tetouan', name: 'Tétouan', depositsBDh: 29.9, creditsBDh: 8.0, ratio2014: 34 },
  { id: 'larache', name: 'Larache', depositsBDh: 13.9, creditsBDh: 4.9, ratio2014: 39 },
  { id: 'al-hoceima', targetCityId: 'al-hoceima', name: 'Al Hoceïma', depositsBDh: 12.4, creditsBDh: 1.5, ratio2014: 18 },
];

export const BANKING_REGION_SUMMARY = {
  dateLabel: 'Juin 2026 (délai ~4 mois)',
  totalDepositsBDh: 126.7,
  totalCreditsBDh: 40.3,
  regionRatio2014: 43,
  moroccoExCasaRabatRatio: 36,
  depositsPerCapitaDh: 31200,
  historicalSeries: [
    { year: '2014', ttaRatio: 43, moroccoExCR: 45 },
    { year: '2016', ttaRatio: 41, moroccoExCR: 43 },
    { year: '2018', ttaRatio: 39, moroccoExCR: 41 },
    { year: '2020', ttaRatio: 37, moroccoExCR: 40 },
    { year: '2022', ttaRatio: 35, moroccoExCR: 38 },
    { year: '2024', ttaRatio: 33, moroccoExCR: 37 },
    { year: '2026', ttaRatio: 32, moroccoExCR: 36 },
  ],
};

// ============================================================================
// SYNTHÈSE MÉTHODOLOGIQUE & FIABILITÉ (TABLEAU DES 9 INDICATEURS)
// ============================================================================
export interface IndicatorReliabilityRow {
  num: number;
  title: string;
  fastSource: string;
  fastSourceUrl: string;
  hcpSource: string;
  hcpSourceUrl: string;
  type: IndicatorType;
  reliability: string;
  formulaSummary: string;
}

export const INDICATORS_RELIABILITY_MATRIX: IndicatorReliabilityRow[] = [
  {
    num: 1,
    title: 'Carburant ce mois-ci',
    fastSource: 'Prix à la pompe (Sadiqi Station)',
    fastSourceUrl: 'https://sadiqistation.com/historique',
    hcpSource: 'IPC carburants (I4166)',
    hcpSourceUrl: 'https://bds.hcp.ma/api/v1/indicators/I4166',
    type: 'Estimation',
    reliability: 'Bonne (erreur moy. 1,3 à 2,2 pts)',
    formulaSummary: 'dernier IPC × (1 + sensibilité × Δ pompe)',
  },
  {
    num: 2,
    title: 'Carburant le mois prochain',
    fastSource: 'Pétrole Brent (World Bank) × USD/MAD',
    fastSourceUrl: 'https://www.worldbank.org/en/research/commodity-markets',
    hcpSource: 'IPC carburants (I4166)',
    hcpSourceUrl: 'https://bds.hcp.ma/api/v1/indicators/I4166',
    type: 'Prévision',
    reliability: 'Moyenne (erreur ~3 pts · r = 0,66 à 0,74)',
    formulaSummary: 'constante + coeff × Δ Brent en DH (M−1)',
  },
  {
    num: 3,
    title: "Les 100 € d'un MRE",
    fastSource: 'Cours EUR/MAD (Bank Al-Maghrib)',
    fastSourceUrl: 'https://www.bkam.ma/Marches/Principaux-indicateurs/Marche-des-changes/Cours-de-change/Cours-de-reference',
    hcpSource: 'IPC général par ville',
    hcpSourceUrl: 'https://bds.hcp.ma/api/v1/indicators/I4166',
    type: 'Calcul',
    reliability: 'Très bonne (sans modèle)',
    formulaSummary: '(montant € × cours EUR) ÷ IPC × 100',
  },
  {
    num: 4,
    title: "Offres d'emploi",
    fastSource: 'Offres en ligne ANAPEC',
    fastSourceUrl: 'https://anapec.ma/chercheurs/offres',
    hcpSource: 'Population active régionale',
    hcpSourceUrl: 'https://bds.hcp.ma',
    type: 'Calcul',
    reliability: 'À construire (historique en cours)',
    formulaSummary: 'offres ÷ population active × 1 000',
  },
  {
    num: 5,
    title: "Jours d'eau en réserve",
    fastSource: 'Maa Dialna + surface Sentinel-2',
    fastSourceUrl: 'https://dataspace.copernicus.eu/data-collections/copernicus-sentinel-data/sentinel-2',
    hcpSource: 'Population & eau potable livrée',
    hcpSourceUrl: 'https://bds.hcp.ma',
    type: 'Calcul',
    reliability: 'Bonne, à valider par barrage',
    formulaSummary: 'réserve barrages ÷ (pop. × dotation/j)',
  },
  {
    num: 6,
    title: "Récolte avant l'heure",
    fastSource: 'Pluie satellite CHIRPS v3',
    fastSourceUrl: 'https://www.chc.ucsb.edu/data/chirps3',
    hcpSource: 'Rendement céréales (I4341 ÷ I4343)',
    hcpSourceUrl: 'https://bds.hcp.ma/api/v1/indicators/I4341',
    type: 'Estimation',
    reliability: 'Moyenne (r = 0,82 · −19 % erreur)',
    formulaSummary: 'rendement moy. × (1 + c + b × écart pluie)',
  },
  {
    num: 7,
    title: 'Terres consommées par la ville',
    fastSource: 'Surface bâtie satellite GHSL',
    fastSourceUrl: 'https://ghsl.jrc.ec.europa.eu/download.php',
    hcpSource: 'Recensements RGPH 2014 & 2024',
    hcpSourceUrl: 'https://www.hcp.ma/region-tanger/RGPH-2024_r25.html',
    type: 'Calcul',
    reliability: 'Bonne pour la tendance (ODD 11.3.1)',
    formulaSummary: '(ln(bâti₂/bâti₁)/10) ÷ (ln(pop₂/pop₁)/10)',
  },
  {
    num: 8,
    title: 'Chantiers publics annoncés',
    fastSource: 'Portail des marchés publics',
    fastSourceUrl: 'https://www.marchespublics.gov.ma',
    hcpSource: 'Population par province',
    hcpSourceUrl: 'https://bds.hcp.ma',
    type: 'Calcul',
    reliability: 'Bonne (comptage) · historique à bâtir',
    formulaSummary: 'montant estimé AO ÷ population',
  },
  {
    num: 9,
    title: "L'épargne prêtée sur place",
    fastSource: 'Dépôts & crédits Bank Al-Maghrib',
    fastSourceUrl: 'https://www.bkam.ma/Supervision-bancaire/Statistiques-bancaires',
    hcpSource: 'Population régionale & zones',
    hcpSourceUrl: 'https://bds.hcp.ma',
    type: 'Calcul',
    reliability: 'Très bonne (délai ~4 mois)',
    formulaSummary: 'crédits ÷ dépôts × 100',
  },
];
