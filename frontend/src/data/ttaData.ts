export type PillarId = 'commerce' | 'industrie' | 'urbain' | 'agriculture';

export type ProvinceId =
  | 'tanger-assilah'
  | 'fahs-anjra'
  | 'mdiq-fnideq'
  | 'tetouan'
  | 'larache'
  | 'chefchaouen'
  | 'ouezzane'
  | 'al-hoceima';

export interface CloudCoverNote {
  pct: number;
  note: string;
}

export interface MonthlyRecord {
  ym: string; // YYYY-MM
  year: number;
  month: number;
  iar: number;
  hcpGdp: number | null; // null after 2025-06 (Nowcast zone)
  pillars: Record<PillarId, number>;
  drivers: {
    portCalls: number; // Escales mensuelles PortWatch (Tanger Med + Tanger Ville + Al Hoceima)
    containerTeuK: number; // Milliers EVP estimés
    no2Column: number; // µmol/m² colonne troposphérique Sentinel-5P
    viirsRadiance: number; // nW/cm²/sr moyenne zones urbaines/industrielles
    rainfallMm: number; // mm mensuel régional CHIRPS v3
    rainfallAnomalyPct: number; // % vs normale 1991-2020
    ndviLoukkos: number; // Indice NDVI 0-1 plaine du Loukkos
    builtUpIndex: number; // Base 100 = 2019 (GHSL / Sentinel-2)
  };
  cloudCover?: CloudCoverNote;
}

export interface AnnotatedEvent {
  ym: string;
  shortLabel: string;
  title: string;
  description: string;
  impact: string;
}

export interface PillarMeta {
  id: PillarId;
  name: string;
  shortName: string;
  weight: number;
  headlineSentence: string;
  primarySources: string[];
  complementaryDatasets: {
    name: string;
    role: string;
    cadence: string;
  }[];
  driverLabel: string;
  driverUnit: string;
  driverKey: keyof MonthlyRecord['drivers'];
}

export interface ProvinceMeta {
  id: ProvinceId;
  name: string;
  capital: string;
  population2024: number; // RGPH 2024 approx
  areaKm2: number;
  dominantPillar: PillarId;
  weights: Record<PillarId, number>;
  path: string; // SVG path in 800x540 Strait+TTA viewBox
  labelPos: [number, number];
  center: [number, number];
  economicProfile: string;
  keyDriverNote: string;
  waterOrInfraMetricLabel: string;
  waterOrInfraMetricValue: string;
  // Base trend modifiers relative to regional average
  structuralAlpha: number; // annual drift vs region
  droughtSensitivity: number; // 0..1
  maritimeSensitivity: number; // 0..1
  tourismSeasonality: number; // 0..1
}

export const PILLAR_LIST: PillarMeta[] = [
  {
    id: 'commerce',
    name: 'Commerce & logistique',
    shortName: 'Commerce',
    weight: 0.30,
    headlineSentence: 'Escales Tanger Med et flux du détroit en hausse de +8,1 % sur un an.',
    primarySources: ['IMF PortWatch', 'AIS Détroit', 'Tanger Med / ANP'],
    complementaryDatasets: [
      { name: 'IMF PortWatch & AIS', role: 'Escales quotidiennes et tonnage estimé (Tanger Med, Tanger Ville, Al Hoceïma)', cadence: 'Quotidienne' },
      { name: 'Tanger Med & ANP', role: 'Trafic conteneurs (EVP), rouliers TIR et passagers Marhaba', cadence: 'Mensuelle' },
      { name: 'Observatoire du Tourisme', role: 'Nuitées hôtelières et taux d’occupation littoral', cadence: 'Mensuelle' },
      { name: 'Douanes & Aéroports (ONDA)', role: 'Fréquentation Tanger Ibn Battouta et Tétouan Sania R’mel', cadence: 'Mensuelle' },
    ],
    driverLabel: 'Escales portuaires estimées (PortWatch)',
    driverUnit: 'escales / mois',
    driverKey: 'portCalls',
  },
  {
    id: 'industrie',
    name: 'Industrie & énergie',
    shortName: 'Industrie',
    weight: 0.28,
    headlineSentence: 'Activité nocturne et panaches NO₂ soutenus à TAC, TFZ et Tétouan Shore.',
    primarySources: ['Sentinel-5P NO₂', 'VIIRS Black Marble'],
    complementaryDatasets: [
      { name: 'Copernicus Sentinel-5P', role: 'Densité troposphérique de NO₂ sur les pôles industriels et corridors logistiques', cadence: 'Quotidienne' },
      { name: 'NASA VIIRS Black Marble', role: 'Luminosité nocturne des zones franches (TFZ, TAC, Tétouan Park)', cadence: 'Mensuelle' },
      { name: 'OMPIC & Bank Al-Maghrib', role: 'Créations d’entreprises industrielles et encours de crédit équipement', cadence: 'Trimestrielle' },
      { name: 'Ministère des Finances', role: 'Suivi des projets d’investissement public et infrastructures', cadence: 'Annuelle' },
    ],
    driverLabel: 'Concentration NO₂ troposphérique (Sentinel-5P)',
    driverUnit: 'µmol/m²',
    driverKey: 'no2Column',
  },
  {
    id: 'urbain',
    name: 'Activité urbaine & services',
    shortName: 'Urbain',
    weight: 0.24,
    headlineSentence: 'Extension du bâti et radiance nocturne en progression à Tétouan et Tanger.',
    primarySources: ['VIIRS Lumières nocturnes', 'Sentinel-2 Bâti / GHSL'],
    complementaryDatasets: [
      { name: 'NASA VIIRS Black Marble', role: 'Intensité lumineuse urbaine corrigée de la lune et de la nébulosité', cadence: 'Mensuelle' },
      { name: 'GHSL & Overture Maps', role: 'Expansion des surfaces bâties et densité des points d’intérêt commerciaux', cadence: 'Annuelle / Continue' },
      { name: 'HCP RGPH 2014/2024 & WorldPop', role: 'Profil démographique fin, accès à l’eau potable et temps d’accès aux services', cadence: 'Décennale / Annuelle' },
      { name: 'ANCFCC & HCP IPC', role: 'Indices des prix des actifs immobiliers et inflation urbaine locale', cadence: 'Mensuelle / Trimestrielle' },
    ],
    driverLabel: 'Indice d’expansion bâtie & radiance (VIIRS/GHSL)',
    driverUnit: 'indice (2019 = 100)',
    driverKey: 'builtUpIndex',
  },
  {
    id: 'agriculture',
    name: 'Agriculture & climat',
    shortName: 'Agriculture',
    weight: 0.18,
    headlineSentence: 'Reprise hydrique modérée dans le Loukkos après le déficit pluviométrique 2022–2023.',
    primarySources: ['ECMWF ERA5-Land', 'Sentinel-2 / MODIS NDVI', 'CHIRPS v3'],
    complementaryDatasets: [
      { name: 'CHIRPS v3 & NASA GPM IMERG', role: 'Précipitations journalières, anomalies saisonnières et pics pluvieux', cadence: 'Journalière / 30 min' },
      { name: 'ECMWF ERA5-Land & GloFAS', role: 'Humidité des sols multi-profondeurs, températures et débits simulés', cadence: 'Journalière' },
      { name: 'FAO WaPOR & MODIS / WorldCover', role: 'Évapotranspiration, biomasse agricole et NDVI ciblé sur terres cultivées', cadence: 'Décadaire (10 j)' },
      { name: 'Agence du Bassin du Loukkos & ONEE', role: 'Taux de remplissage des barrages (Oued El Makhazine) et dotations eau potable', cadence: 'Mensuelle' },
    ],
    driverLabel: 'NDVI moyen sur les terres cultivées du Loukkos',
    driverUnit: 'indice NDVI',
    driverKey: 'ndviLoukkos',
  },
];

export const ANNOTATED_EVENTS: AnnotatedEvent[] = [
  {
    ym: '2020-04',
    shortLabel: 'COVID-19',
    title: 'Choc sanitaire et confinement (mars–mai 2020)',
    description:
      'Arrêt du trafic passagers dans le détroit, ralentissement temporaire des chaînes automobiles (TAC/TFZ) et recul de -19,4 % de l’IAR-TTA.',
    impact: '-19,4 % sur un an',
  },
  {
    ym: '2022-08',
    shortLabel: 'Marhaba',
    title: 'Saison Marhaba 2022–2025',
    description:
      'Reprise complète des traversées estivales entre Algésiras, Tanger Med et Tanger Ville, générant un pic saisonnier sur les services et le commerce.',
    impact: '+5,2 pts estivaux',
  },
  {
    ym: '2023-05',
    shortLabel: 'Sécheresse',
    title: 'Stress hydrique sévère du Loukkos (2022–2023)',
    description:
      'Déficit pluviométrique CHIRPS de -42 % sur la campagne agricole et repli du barrage Oued El Makhazine à 31 %, pesant sur Larache et Ouezzane.',
    impact: '-11,8 % pilier agricole',
  },
  {
    ym: '2025-07',
    shortLabel: 'Nowcast HCP',
    title: 'Dernier compte régional publié (T2 2025)',
    description:
      'Les comptes régionaux officiels du HCP s’arrêtent à juin 2025. Au-delà, l’IAR-TTA fournit 16 mois d’avance conjoncturelle.',
    impact: '16 mois d’avance',
  },
];

export const PROVINCES: ProvinceMeta[] = [
  {
    id: 'tanger-assilah',
    name: 'Tanger-Assilah',
    capital: 'Tanger',
    population2024: 1384000,
    areaKm2: 952,
    dominantPillar: 'industrie',
    weights: { commerce: 0.28, industrie: 0.36, urbain: 0.30, agriculture: 0.06 },
    path: 'M 176,136 L 220,124 L 266,120 L 274,174 L 246,222 L 194,234 L 164,196 Z',
    labelPos: [215, 180],
    center: [218, 178],
    economicProfile:
      'Cœur industriel et métropolitain de la région, porté par Tanger Free Zone, l’écosystème automobile et les services tertiaires.',
    keyDriverNote: 'Radiances VIIRS et panaches NO₂ soutenus autour de Gzenaya et TFZ (+6,1 % sur un an).',
    waterOrInfraMetricLabel: 'Taux d’urbanisation (RGPH 2024)',
    waterOrInfraMetricValue: '94,2 %',
    structuralAlpha: 0.011,
    droughtSensitivity: 0.12,
    maritimeSensitivity: 0.65,
    tourismSeasonality: 0.55,
  },
  {
    id: 'fahs-anjra',
    name: 'Fahs-Anjra',
    capital: 'Anjra',
    population2024: 94500,
    areaKm2: 733,
    dominantPillar: 'commerce',
    weights: { commerce: 0.50, industrie: 0.32, urbain: 0.10, agriculture: 0.08 },
    path: 'M 266,120 L 315,104 L 358,116 L 356,176 L 314,194 L 274,174 Z',
    labelPos: [314, 148],
    center: [314, 148],
    economicProfile:
      'Plateforme logistique mondiale abritant le complexe portuaire Tanger Med et la zone industrielle Tanger Automotive City (TAC).',
    keyDriverNote: 'Plus forte croissance régionale (+8,9 % sur un an), tirée par le transbordement EVP et TAC.',
    waterOrInfraMetricLabel: 'Capacité conteneurs Tanger Med',
    waterOrInfraMetricValue: '9,8 M EVP/an',
    structuralAlpha: 0.024,
    droughtSensitivity: 0.10,
    maritimeSensitivity: 0.96,
    tourismSeasonality: 0.35,
  },
  {
    id: 'mdiq-fnideq',
    name: "M'diq-Fnideq",
    capital: "M'diq",
    population2024: 248000,
    areaKm2: 240,
    dominantPillar: 'urbain',
    weights: { commerce: 0.24, industrie: 0.14, urbain: 0.56, agriculture: 0.06 },
    path: 'M 358,116 L 398,118 L 414,158 L 398,196 L 356,176 Z',
    labelPos: [385, 156],
    center: [386, 156],
    economicProfile:
      'Corridor littoral touristique et résidentiel à forte saisonnalité estivale, en reconversion vers les services et le commerce formel.',
    keyDriverNote: 'Amplitude saisonnière marquée (+14 % entre juin et août sur la radiance nocturne VIIRS).',
    waterOrInfraMetricLabel: 'Capacité d’accueil estivale',
    waterOrInfraMetricValue: '76 % taux d’occ. été',
    structuralAlpha: 0.005,
    droughtSensitivity: 0.14,
    maritimeSensitivity: 0.42,
    tourismSeasonality: 0.92,
  },
  {
    id: 'tetouan',
    name: 'Tétouan',
    capital: 'Tétouan',
    population2024: 612000,
    areaKm2: 2541,
    dominantPillar: 'urbain',
    weights: { commerce: 0.18, industrie: 0.26, urbain: 0.42, agriculture: 0.14 },
    path: 'M 274,174 L 314,194 L 356,176 L 398,196 L 444,246 L 418,284 L 336,276 L 284,244 L 246,222 Z',
    labelPos: [348, 232],
    center: [348, 232],
    economicProfile:
      'Deuxième pôle urbain de la région : services numériques (Tétouan Shore), artisanat, matériaux de construction et agro-industrie.',
    keyDriverNote: 'Preuve de diffusion territoriale : expansion du bâti GHSL +4,8 % et dynamique tertiaire continue.',
    waterOrInfraMetricLabel: 'Taux d’accès eau potable (ONEE)',
    waterOrInfraMetricValue: '96,4 % urbain',
    structuralAlpha: 0.008,
    droughtSensitivity: 0.28,
    maritimeSensitivity: 0.30,
    tourismSeasonality: 0.68,
  },
  {
    id: 'larache',
    name: 'Larache',
    capital: 'Larache',
    population2024: 534000,
    areaKm2: 2783,
    dominantPillar: 'agriculture',
    weights: { commerce: 0.16, industrie: 0.16, urbain: 0.22, agriculture: 0.46 },
    path: 'M 164,196 L 194,234 L 246,222 L 284,244 L 288,334 L 222,382 L 154,368 L 136,276 Z',
    labelPos: [208, 304],
    center: [212, 304],
    economicProfile:
      'Grenier agricole du périmètre irrigué du Loukkos (fruits rouges, agrumes, betterave) complété par la pêche et la zone agro-industrielle.',
    keyDriverNote: 'Forte sensibilité au climat : net repli en 2022–2023 suivi d’un rebond progressif du NDVI en 2025–2026.',
    waterOrInfraMetricLabel: 'Remplissage barrage Oued El Makhazine',
    waterOrInfraMetricValue: '58,4 % (oct. 2026)',
    structuralAlpha: -0.004,
    droughtSensitivity: 0.88,
    maritimeSensitivity: 0.24,
    tourismSeasonality: 0.40,
  },
  {
    id: 'ouezzane',
    name: 'Ouezzane',
    capital: 'Ouezzane',
    population2024: 312000,
    areaKm2: 1861,
    dominantPillar: 'agriculture',
    weights: { commerce: 0.08, industrie: 0.10, urbain: 0.24, agriculture: 0.58 },
    path: 'M 222,382 L 288,334 L 368,366 L 352,474 L 256,488 L 210,442 Z',
    labelPos: [288, 422],
    center: [288, 422],
    economicProfile:
      'Province agricole de piémont dominée par l’oléiculture pluviale, les céréales, l’élevage et l’économie rurale de proximité.',
    keyDriverNote: 'Dépendance directe aux pluies CHIRPS ; reprise progressive de la biomasse WaPOR en 2026.',
    waterOrInfraMetricLabel: 'Part des cultures pluviales (WorldCover)',
    waterOrInfraMetricValue: '81,5 %',
    structuralAlpha: -0.010,
    droughtSensitivity: 0.94,
    maritimeSensitivity: 0.08,
    tourismSeasonality: 0.15,
  },
  {
    id: 'chefchaouen',
    name: 'Chefchaouen',
    capital: 'Chefchaouen',
    population2024: 478000,
    areaKm2: 3457,
    dominantPillar: 'agriculture',
    weights: { commerce: 0.10, industrie: 0.10, urbain: 0.34, agriculture: 0.46 },
    path: 'M 284,244 L 336,276 L 418,284 L 444,246 L 510,276 L 502,386 L 368,366 L 288,334 Z',
    labelPos: [396, 326],
    center: [396, 326],
    economicProfile:
      'Territoire montagneux du Rif alliant arboriculture, tourisme culturel et fort enclavement routier dans les communes d’altitude.',
    keyDriverNote: 'Croissance urbaine localisée à Chefchaouen-ville et Bab Berred, freinée par la pluviométrie irrégulière.',
    waterOrInfraMetricLabel: 'Temps médian d’accès centre de santé',
    waterOrInfraMetricValue: '34 min (WorldPop)',
    structuralAlpha: -0.005,
    droughtSensitivity: 0.72,
    maritimeSensitivity: 0.12,
    tourismSeasonality: 0.58,
  },
  {
    id: 'al-hoceima',
    name: 'Al Hoceïma',
    capital: 'Al Hoceïma',
    population2024: 416000,
    areaKm2: 3550,
    dominantPillar: 'urbain',
    weights: { commerce: 0.24, industrie: 0.14, urbain: 0.38, agriculture: 0.24 },
    path: 'M 510,276 L 598,256 L 686,286 L 672,392 L 584,414 L 502,386 Z',
    labelPos: [596, 336],
    center: [596, 336],
    economicProfile:
      'Pôle méditerranéen oriental articulé autour de la pêche, du port d’Al Hoceïma, des services publics et des transferts de la diaspora.',
    keyDriverNote: 'Hausse régulière des lumières nocturnes à Imzouren–Bni Bouayach et reprise portuaire (+3,8 % sur un an).',
    waterOrInfraMetricLabel: 'Trafic portuaire Al Hoceïma (ANP)',
    waterOrInfraMetricValue: '+4,1 % sur un an',
    structuralAlpha: 0.001,
    droughtSensitivity: 0.52,
    maritimeSensitivity: 0.44,
    tourismSeasonality: 0.74,
  },
];

// Deterministic pseudo-random generator for reproducible telemetry
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x) - 0.5;
}

function buildMonthlySeries(): MonthlyRecord[] {
  const records: MonthlyRecord[] = [];
  const startYear = 2019;
  const endYear = 2026;
  const endMonth = 10; // Octobre 2026

  for (let year = startYear; year <= endYear; year++) {
    const maxM = year === endYear ? endMonth : 12;
    for (let month = 1; month <= maxM; month++) {
      const ym = `${year}-${String(month).padStart(2, '0')}`;
      const t = (year - 2019) * 12 + (month - 1); // 0 to 93

      // Macro shock curves
      // COVID-19 trough in Apr-May 2020
      const covidCenter = 15.5; // Apr-May 2020
      const covidShock = Math.exp(-Math.pow((t - covidCenter) / 2.2, 2));
      const covidTail = t >= 14 && t <= 28 ? Math.exp(-(t - 15) / 8) * 0.35 : 0;

      // Drought curve 2022-2023 (t=36 to 58)
      const droughtDepth =
        t >= 34 && t <= 62
          ? Math.exp(-Math.pow((t - 49) / 11, 2))
          : 0;

      // Marhaba summer pulse (July-August), muted in 2020
      const isSummer = month === 7 || month === 8;
      const isShoulderSummer = month === 6 || month === 9;
      const marhabaStrength = year === 2020 ? 0.15 : year === 2021 ? 0.55 : 1.0;
      const summerPulse =
        (isSummer ? 1.0 : isShoulderSummer ? 0.45 : 0) * marhabaStrength;

      // 1. Commerce & logistique (strong structural ramp Tanger Med II + PortWatch)
      const commerceTrend = 100 + t * 0.34;
      const commerceVal =
        commerceTrend -
        covidShock * 21.5 -
        covidTail * 6 +
        summerPulse * 4.2 +
        Math.sin((month - 3) * (Math.PI / 6)) * 1.6 +
        seededNoise(t * 3 + 1) * 1.4;

      // 2. Industrie & énergie (TAC, TFZ, NO2)
      const indTrend = 100 + t * 0.245;
      const indVal =
        indTrend -
        covidShock * 27.0 -
        covidTail * 5 -
        (year === 2022 && month >= 9 ? 1.4 : 0) + // energy cost bump
        Math.cos((month - 2) * (Math.PI / 6)) * 1.1 +
        seededNoise(t * 3 + 2) * 1.2;

      // 3. Activité urbaine & services (VIIRS + GHSL)
      const urbTrend = 100 + t * 0.195;
      const urbVal =
        urbTrend -
        covidShock * 16.5 -
        covidTail * 4 +
        summerPulse * 5.8 +
        seededNoise(t * 3 + 3) * 0.9;

      // 4. Agriculture & climat (CHIRPS + NDVI + Loukkos)
      const agriBase = 100 + Math.sin(((month - 3) * Math.PI) / 6) * 4.2;
      const agriTrend = t * 0.03;
      const agriRecovery = t > 62 ? (t - 62) * 0.16 : 0;
      const agriVal =
        agriBase +
        agriTrend -
        droughtDepth * 14.8 -
        covidShock * 3.5 +
        agriRecovery +
        seededNoise(t * 3 + 4) * 1.8;

      const iar =
        0.30 * commerceVal +
        0.28 * indVal +
        0.24 * urbVal +
        0.18 * agriVal;

      // Official HCP Regional GDP (stops at 2025-06)
      let hcpGdp: number | null = null;
      if (year < 2025 || (year === 2025 && month <= 6)) {
        // Smoother quarterly-like official series tracking the real composite with slight lag
        const smoothBase =
          0.30 * commerceTrend +
          0.28 * indTrend +
          0.24 * urbTrend +
          0.18 * 100 -
          covidShock * 18.2 -
          covidTail * 4.2 -
          droughtDepth * 3.1 +
          summerPulse * 1.4 +
          (t > 62 ? (t - 62) * 0.04 : 0) +
          seededNoise(Math.floor(t / 3) * 7) * 0.7;
        hcpGdp = Number(smoothBase.toFixed(1));
      }

      // Physical drivers
      const portCalls = Math.round(
        1180 * (commerceVal / 100) + summerPulse * 140 + seededNoise(t + 40) * 28
      );
      const containerTeuK = Math.round(
        410 * (1 + t * 0.0098) * (1 - covidShock * 0.14) + seededNoise(t + 55) * 16
      );
      const no2Column = Number(
        (46.5 * (indVal / 100) + (month <= 2 || month >= 11 ? 3.4 : -1.2) + seededNoise(t + 70) * 1.6).toFixed(1)
      );
      const viirsRadiance = Number(
        (24.8 * (urbVal / 100) + seededNoise(t + 85) * 0.6).toFixed(1)
      );

      // Mediterranean winter rainfall seasonality (Nov-Mar wet, Jun-Aug dry)
      const seasonalRainNormal =
        month === 11 || month === 12 || month === 1
          ? 112
          : month === 2 || month === 3
          ? 88
          : month === 4 || month === 10
          ? 58
          : month === 5 || month === 9
          ? 24
          : 4;
      const rainFactor =
        1 - droughtDepth * 0.52 + (year === 2026 && month <= 4 ? 0.12 : 0) + seededNoise(t + 99) * 0.26;
      const rainfallMm = Math.max(0, Math.round(seasonalRainNormal * rainFactor));
      const rainfallAnomalyPct =
        seasonalRainNormal > 8
          ? Number((((rainfallMm - seasonalRainNormal) / seasonalRainNormal) * 100).toFixed(1))
          : 0;

      const ndviBase = 0.44 + Math.sin(((month - 1) * Math.PI) / 6) * 0.14;
      const ndviLoukkos = Number(
        Math.max(0.18, Math.min(0.72, ndviBase - droughtDepth * 0.13 + (agriRecovery * 0.004))).toFixed(2)
      );
      const builtUpIndex = Number((100 + t * 0.22 + seededNoise(t + 120) * 0.2).toFixed(1));

      let cloudCover: CloudCoverNote | undefined;
      if (ym === '2021-01') {
        cloudCover = {
          pct: 78,
          note: 'Couverture nuageuse de 78 % sur le Rif (Sentinel-2 / VIIRS) — série complétée par filtrage de Kalman et données AIS/ERA5.',
        };
      } else if (ym === '2023-02') {
        cloudCover = {
          pct: 84,
          note: 'Forte nébulosité hivernale (84 %) sur Tanger-Tétouan — valeurs optiques interpolées via trafic portuaire et réanalyse ERA5.',
        };
      } else if (ym === '2025-12') {
        cloudCover = {
          pct: 76,
          note: 'Couverture nuageuse méditerranéenne (76 %) — continuité assurée par les signaux radar, climatiques et maritimes.',
        };
      }

      records.push({
        ym,
        year,
        month,
        iar: Number(iar.toFixed(1)),
        hcpGdp,
        pillars: {
          commerce: Number(commerceVal.toFixed(1)),
          industrie: Number(indVal.toFixed(1)),
          urbain: Number(urbVal.toFixed(1)),
          agriculture: Number(agriVal.toFixed(1)),
        },
        drivers: {
          portCalls,
          containerTeuK,
          no2Column,
          viirsRadiance,
          rainfallMm,
          rainfallAnomalyPct,
          ndviLoukkos,
          builtUpIndex,
        },
        cloudCover,
      });
    }
  }

  return records;
}

export const MONTHLY_SERIES: MonthlyRecord[] = buildMonthlySeries();

export function getProvinceMonthlySeries(provinceId: ProvinceId) {
  const prov = PROVINCES.find((p) => p.id === provinceId) ?? PROVINCES[0];

  return MONTHLY_SERIES.map((m, idx) => {
    const yearsElapsed = idx / 12;
    const isSummer = m.month === 7 || m.month === 8;
    const isShoulder = m.month === 6 || m.month === 9;
    const seasonBump = (isSummer ? 3.2 : isShoulder ? 1.4 : 0) * prov.tourismSeasonality;

    const weightedPillars =
      prov.weights.commerce * m.pillars.commerce +
      prov.weights.industrie * m.pillars.industrie +
      prov.weights.urbain * m.pillars.urbain +
      prov.weights.agriculture * m.pillars.agriculture;

    // Amplify drought impact for agriculture-heavy provinces
    const droughtDelta =
      m.pillars.agriculture < 96
        ? (m.pillars.agriculture - 96) * prov.droughtSensitivity * 0.45
        : 0;

    // Amplify maritime boom for Fahs-Anjra / Tanger-Assilah
    const maritimeDelta =
      (m.pillars.commerce - 100) * (prov.maritimeSensitivity - 0.35) * 0.18;

    const localIndex = Number(
      (
        weightedPillars +
        prov.structuralAlpha * yearsElapsed * 100 +
        seasonBump +
        droughtDelta +
        maritimeDelta
      ).toFixed(1)
    );

    return {
      ym: m.ym,
      localIndex,
      regionalIndex: m.iar,
      hcpGdp: m.hcpGdp,
      pillars: m.pillars,
      cloudCover: m.cloudCover,
    };
  });
}

export function getProvinceValueAtMonth(provinceId: ProvinceId, ym: string) {
  const series = getProvinceMonthlySeries(provinceId);
  const idx = series.findIndex((s) => s.ym === ym);
  const current = series[idx >= 0 ? idx : series.length - 1];
  const prevYear = idx >= 12 ? series[idx - 12] : series[0];
  const yoyPct = ((current.localIndex - prevYear.localIndex) / prevYear.localIndex) * 100;
  return {
    ...current,
    yoyPct: Number(yoyPct.toFixed(1)),
  };
}

export const METHODOLOGY_SOURCES = [
  {
    name: 'NASA VIIRS Black Marble (VNP46A3)',
    category: 'Satellitaire optique',
    resolution: '500 m',
    frequency: 'Mensuelle',
    delay: '12 jours',
    pillars: 'Activité urbaine, Industrie',
    detail: 'Luminosité nocturne corrigée des cycles lunaires et de l’angle d’observation.',
  },
  {
    name: 'Copernicus Sentinel-5P (TROPOMI)',
    category: 'Satellitaire atmosphérique',
    resolution: '3,5 × 5,5 km',
    frequency: 'Quotidienne',
    delay: '2 jours',
    pillars: 'Industrie & énergie',
    detail: 'Colonne troposphérique de NO₂ sur TFZ, Tanger Automotive City et le détroit.',
  },
  {
    name: 'IMF PortWatch & AIS Détroit',
    category: 'Trafic maritime',
    resolution: 'Port / Polygone AIS',
    frequency: 'Quotidienne',
    delay: '3 jours',
    pillars: 'Commerce & logistique',
    detail: 'Escales et tonnage estimé à Tanger Med, Tanger Ville et Al Hoceïma.',
  },
  {
    name: 'ECMWF ERA5-Land & CHIRPS v3',
    category: 'Climat & hydrologie',
    resolution: '5–9 km',
    frequency: 'Journalière / Mensuelle',
    delay: '5 jours',
    pillars: 'Agriculture & climat',
    detail: 'Précipitations, anomalies thermiques et humidité des sols multi-profondeurs.',
  },
  {
    name: 'MODIS / Sentinel-2 NDVI & GHSL',
    category: 'Occupation des sols',
    resolution: '10–250 m',
    frequency: 'Décadaire / Annuelle',
    delay: '5 jours',
    pillars: 'Agriculture, Urbain',
    detail: 'Vigueur végétale des terres cultivées (WorldCover) et extension du bâti.',
  },
  {
    name: 'FAO WaPOR & Bulletins Loukkos / ONEE',
    category: 'Eau & biomasse',
    resolution: '100 m / Barrages',
    frequency: 'Décadaire / Mensuelle',
    delay: '15 jours',
    pillars: 'Agriculture & climat',
    detail: 'Productivité de l’eau, évapotranspiration et stocks du barrage Oued El Makhazine.',
  },
  {
    name: 'HCP Comptes régionaux, RGPH 2024, IPC',
    category: 'Référentiel officiel',
    resolution: 'Région / Province',
    frequency: 'Annuelle / Trimestrielle',
    delay: '12–18 mois',
    pillars: 'Validation & pondérations',
    detail: 'Série étalon pour le calage économétrique et les profils démographiques.',
  },
  {
    name: 'OMPIC, Bank Al-Maghrib, ANCFCC, Tourisme',
    category: 'Registres administratifs',
    resolution: 'Province / Ville',
    frequency: 'Mensuelle / Trimestrielle',
    delay: '30–60 jours',
    pillars: 'Corroboration sectorielle',
    detail: 'Créations d’entreprises, crédits bancaires, transactions foncières et nuitées.',
  },
];
