import { ProvinceId } from './ttaData';

export interface ProvinceServicesProfile {
  provinceId: ProvinceId;
  population: {
    rgph2014: number;
    rgph2024: number;
    urbanShare2024Pct: number;
    households2024: number;
    pipedWaterAccessPct: number;
    sanitationAccessPct: number;
    worldPop2025: number; // Estimation spatiale grille 1 km
    beyond30MinServicePct: number; // Estimation hors seuil d'accès 30 min
    ghslDensityChangePct: number;
  };
  sante: {
    registryFacilitiesCount: number; // Réseau officiel Ministère de la Santé
    hospitalsCount: number;
    candidateHospitalsCount: number; // Sites candidats proposés (modèle)
    medianTravelPrimaryMin: number; // Temps de trajet modélisé soins primaires
    medianTravelHospitalMin: number; // Temps de trajet modélisé hôpital
    catchmentCoveragePct: number;
  };
  education: {
    totalRosterCount: number;
    publicCount: number;
    privateCount: number;
    byLevel: {
      primaire: number;
      college: number;
      lycee: number;
    };
    sharedSiteListings: number; // Établissements partageant un même site cartographié
    unlocalizedCount: number; // Établissements sans coordonnées GPS
    medianWalkAccessMin: number; // Temps d'accès pédestre modélisé
  };
  batiments: {
    overtureBuildings: number; // Empreintes détectées Overture Maps
    overturePois: number; // Lieux et POI catégorisés Overture
    ghslBuiltGrowth2015_2025Pct: number; // Évolution historique surface/volume GHSL
    futureScenario2035Pct: number; // Scénario modélisé d'expansion future
    growthDirection: string;
  };
}

export const PROVINCE_SERVICES_DATA: Record<ProvinceId, ProvinceServicesProfile> = {
  'tanger-assilah': {
    provinceId: 'tanger-assilah',
    population: {
      rgph2014: 1065601,
      rgph2024: 1384000,
      urbanShare2024Pct: 94.2,
      households2024: 348500,
      pipedWaterAccessPct: 96.8,
      sanitationAccessPct: 94.5,
      worldPop2025: 1412500,
      beyond30MinServicePct: 4.8,
      ghslDensityChangePct: 24.6,
    },
    sante: {
      registryFacilitiesCount: 68,
      hospitalsCount: 5,
      candidateHospitalsCount: 2,
      medianTravelPrimaryMin: 9,
      medianTravelHospitalMin: 18,
      catchmentCoveragePct: 93.4,
    },
    education: {
      totalRosterCount: 612,
      publicCount: 334,
      privateCount: 278,
      byLevel: { primaire: 348, college: 158, lycee: 106 },
      sharedSiteListings: 42,
      unlocalizedCount: 19,
      medianWalkAccessMin: 11,
    },
    batiments: {
      overtureBuildings: 238000,
      overturePois: 6420,
      ghslBuiltGrowth2015_2025Pct: 26.4,
      futureScenario2035Pct: 19.2,
      growthDirection: 'Axe Sud-Ouest (Gzenaya, Aïn Dalia, Chrafate)',
    },
  },
  'fahs-anjra': {
    provinceId: 'fahs-anjra',
    population: {
      rgph2014: 76447,
      rgph2024: 94500,
      urbanShare2024Pct: 21.4,
      households2024: 22800,
      pipedWaterAccessPct: 71.2,
      sanitationAccessPct: 62.5,
      worldPop2025: 96400,
      beyond30MinServicePct: 24.5,
      ghslDensityChangePct: 31.8,
    },
    sante: {
      registryFacilitiesCount: 18,
      hospitalsCount: 1,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 19,
      medianTravelHospitalMin: 32,
      catchmentCoveragePct: 72.0,
    },
    education: {
      totalRosterCount: 108,
      publicCount: 102,
      privateCount: 6,
      byLevel: { primaire: 79, college: 20, lycee: 9 },
      sharedSiteListings: 8,
      unlocalizedCount: 11,
      medianWalkAccessMin: 23,
    },
    batiments: {
      overtureBuildings: 33000,
      overturePois: 460,
      ghslBuiltGrowth2015_2025Pct: 38.2,
      futureScenario2035Pct: 28.5,
      growthDirection: 'Corridor logistique Ksar Sghir – Melloussa (TAC)',
    },
  },
  'mdiq-fnideq': {
    provinceId: 'mdiq-fnideq',
    population: {
      rgph2014: 209897,
      rgph2024: 248000,
      urbanShare2024Pct: 91.6,
      households2024: 64200,
      pipedWaterAccessPct: 94.1,
      sanitationAccessPct: 91.2,
      worldPop2025: 252800,
      beyond30MinServicePct: 6.2,
      ghslDensityChangePct: 19.4,
    },
    sante: {
      registryFacilitiesCount: 21,
      hospitalsCount: 2,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 10,
      medianTravelHospitalMin: 19,
      catchmentCoveragePct: 90.8,
    },
    education: {
      totalRosterCount: 132,
      publicCount: 86,
      privateCount: 46,
      byLevel: { primaire: 78, college: 33, lycee: 21 },
      sharedSiteListings: 11,
      unlocalizedCount: 5,
      medianWalkAccessMin: 12,
    },
    batiments: {
      overtureBuildings: 54000,
      overturePois: 1450,
      ghslBuiltGrowth2015_2025Pct: 21.8,
      futureScenario2035Pct: 14.6,
      growthDirection: 'Façade littorale Cabo Negro – Martil Nord',
    },
  },
  tetouan: {
    provinceId: 'tetouan',
    population: {
      rgph2014: 550374,
      rgph2024: 612000,
      urbanShare2024Pct: 74.8,
      households2024: 156400,
      pipedWaterAccessPct: 89.5,
      sanitationAccessPct: 84.3,
      worldPop2025: 620400,
      beyond30MinServicePct: 13.4,
      ghslDensityChangePct: 16.5,
    },
    sante: {
      registryFacilitiesCount: 54,
      hospitalsCount: 3,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 13,
      medianTravelHospitalMin: 24,
      catchmentCoveragePct: 84.2,
    },
    education: {
      totalRosterCount: 416,
      publicCount: 304,
      privateCount: 112,
      byLevel: { primaire: 254, college: 98, lycee: 64 },
      sharedSiteListings: 29,
      unlocalizedCount: 24,
      medianWalkAccessMin: 15,
    },
    batiments: {
      overtureBuildings: 124000,
      overturePois: 2940,
      ghslBuiltGrowth2015_2025Pct: 18.4,
      futureScenario2035Pct: 13.8,
      growthDirection: 'Plaine de Martil – Oued Laou et sortie Ouest',
    },
  },
  larache: {
    provinceId: 'larache',
    population: {
      rgph2014: 496687,
      rgph2024: 534000,
      urbanShare2024Pct: 55.6,
      households2024: 129600,
      pipedWaterAccessPct: 78.4,
      sanitationAccessPct: 71.0,
      worldPop2025: 539200,
      beyond30MinServicePct: 21.8,
      ghslDensityChangePct: 11.2,
    },
    sante: {
      registryFacilitiesCount: 47,
      hospitalsCount: 2,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 17,
      medianTravelHospitalMin: 31,
      catchmentCoveragePct: 76.5,
    },
    education: {
      totalRosterCount: 368,
      publicCount: 318,
      privateCount: 50,
      byLevel: { primaire: 246, college: 78, lycee: 44 },
      sharedSiteListings: 21,
      unlocalizedCount: 31,
      medianWalkAccessMin: 21,
    },
    batiments: {
      overtureBuildings: 102000,
      overturePois: 1780,
      ghslBuiltGrowth2015_2025Pct: 12.6,
      futureScenario2035Pct: 10.4,
      growthDirection: 'Périphérie de Ksar El Kebir et axe côtier Sud',
    },
  },
  chefchaouen: {
    provinceId: 'chefchaouen',
    population: {
      rgph2014: 457432,
      rgph2024: 478000,
      urbanShare2024Pct: 14.8,
      households2024: 103200,
      pipedWaterAccessPct: 61.2,
      sanitationAccessPct: 48.6,
      worldPop2025: 480500,
      beyond30MinServicePct: 41.2,
      ghslDensityChangePct: 8.4,
    },
    sante: {
      registryFacilitiesCount: 58,
      hospitalsCount: 1,
      candidateHospitalsCount: 2,
      medianTravelPrimaryMin: 26,
      medianTravelHospitalMin: 52,
      catchmentCoveragePct: 58.0,
    },
    education: {
      totalRosterCount: 492,
      publicCount: 476,
      privateCount: 16,
      byLevel: { primaire: 382, college: 76, lycee: 34 },
      sharedSiteListings: 18,
      unlocalizedCount: 58,
      medianWalkAccessMin: 32,
    },
    batiments: {
      overtureBuildings: 84000,
      overturePois: 920,
      ghslBuiltGrowth2015_2025Pct: 9.8,
      futureScenario2035Pct: 7.5,
      growthDirection: 'Noyaux de Chefchaouen-ville et Bab Berred (N2)',
    },
  },
  ouezzane: {
    provinceId: 'ouezzane',
    population: {
      rgph2014: 300637,
      rgph2024: 312000,
      urbanShare2024Pct: 21.8,
      households2024: 73400,
      pipedWaterAccessPct: 64.8,
      sanitationAccessPct: 52.1,
      worldPop2025: 313800,
      beyond30MinServicePct: 36.4,
      ghslDensityChangePct: 7.2,
    },
    sante: {
      registryFacilitiesCount: 39,
      hospitalsCount: 1,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 24,
      medianTravelHospitalMin: 46,
      catchmentCoveragePct: 62.4,
    },
    education: {
      totalRosterCount: 334,
      publicCount: 322,
      privateCount: 12,
      byLevel: { primaire: 256, college: 52, lycee: 26 },
      sharedSiteListings: 14,
      unlocalizedCount: 41,
      medianWalkAccessMin: 28,
    },
    batiments: {
      overtureBuildings: 56000,
      overturePois: 640,
      ghslBuiltGrowth2015_2025Pct: 8.1,
      futureScenario2035Pct: 6.2,
      growthDirection: 'Extension Sud-Est d’Ouezzane et bourgs ruraux',
    },
  },
  'al-hoceima': {
    provinceId: 'al-hoceima',
    population: {
      rgph2014: 399654,
      rgph2024: 416000,
      urbanShare2024Pct: 38.4,
      households2024: 96800,
      pipedWaterAccessPct: 76.5,
      sanitationAccessPct: 68.4,
      worldPop2025: 419200,
      beyond30MinServicePct: 29.6,
      ghslDensityChangePct: 11.9,
    },
    sante: {
      registryFacilitiesCount: 52,
      hospitalsCount: 2,
      candidateHospitalsCount: 1,
      medianTravelPrimaryMin: 20,
      medianTravelHospitalMin: 38,
      catchmentCoveragePct: 71.8,
    },
    education: {
      totalRosterCount: 388,
      publicCount: 356,
      privateCount: 32,
      byLevel: { primaire: 274, college: 74, lycee: 40 },
      sharedSiteListings: 19,
      unlocalizedCount: 36,
      medianWalkAccessMin: 24,
    },
    batiments: {
      overtureBuildings: 79000,
      overturePois: 1390,
      ghslBuiltGrowth2015_2025Pct: 13.4,
      futureScenario2035Pct: 9.8,
      growthDirection: 'Corridor Imzouren – Bni Bouayach et Ajdir',
    },
  },
};

export interface HealthMarker {
  id: string;
  name: string;
  type: 'hopital' | 'essp' | 'candidat';
  province: ProvinceId;
  x: number;
  y: number;
  services: string;
  travelTimeNote: string;
}

export const HEALTH_MARKERS: HealthMarker[] = [
  { id: 'h1', name: 'CHU Mohammed VI Tanger', type: 'hopital', province: 'tanger-assilah', x: 214, y: 162, services: 'Urgences, chirurgie, réanimation, imagerie IRM', travelTimeNote: 'Temps médian d’accès urbain : 14 min' },
  { id: 'h2', name: 'Hôpital Mohammed V Tanger', type: 'hopital', province: 'tanger-assilah', x: 228, y: 146, services: 'Médecine interne, maternité, pédiatrie', travelTimeNote: 'Zone centrale densément couverte (< 12 min)' },
  { id: 'h3', name: 'Hôpital Sania R’mel Tétouan', type: 'hopital', province: 'tetouan', x: 365, y: 204, services: 'Urgences provinciales, bloc opératoire, dialyse', travelTimeNote: 'Bassin Tétouan–Martil : 18–26 min' },
  { id: 'h4', name: 'Hôpital Lalla Meryem Larache', type: 'hopital', province: 'larache', x: 168, y: 280, services: 'Médecine générale, maternité, urgences', travelTimeNote: 'Desserte littoral Larache : 16–30 min' },
  { id: 'h5', name: 'Hôpital Mohammed V Chefchaouen', type: 'hopital', province: 'chefchaouen', x: 388, y: 304, services: 'Soins hospitaliers de proximité, urgences', travelTimeNote: 'Communes d’altitude > 50 min' },
  { id: 'h6', name: 'Hôpital Mohammed V Al Hoceïma', type: 'hopital', province: 'al-hoceima', x: 598, y: 288, services: 'Plateau médico-technique régional, oncologie', travelTimeNote: 'Corridor Imzouren–Al Hoceïma : 19–35 min' },
  { id: 'h7', name: 'Hôpital Provincial Ouezzane', type: 'hopital', province: 'ouezzane', x: 282, y: 426, services: 'Médecine générale, chirurgie, maternité', travelTimeNote: 'Communes rurales périphériques > 45 min' },
  { id: 'h8', name: 'Hôpital de Proximité M’diq', type: 'hopital', province: 'mdiq-fnideq', x: 390, y: 158, services: 'Urgences littorales, soins généraux', travelTimeNote: 'Temps médian : 15 min' },
  // Primary care centers (ESSP)
  { id: 'e1', name: 'CS Ksar Sghir (ESSP)', type: 'essp', province: 'fahs-anjra', x: 304, y: 124, services: 'Soins primaires, suivi mère-enfant', travelTimeNote: 'Couverture bassin portuaire : 14 min' },
  { id: 'e2', name: 'CS Assilah', type: 'essp', province: 'tanger-assilah', x: 175, y: 214, services: 'Soins primaires, urgences de base', travelTimeNote: 'Accès communal : 11 min' },
  { id: 'e3', name: 'CS Ksar El Kebir', type: 'essp', province: 'larache', x: 224, y: 344, services: 'Soins primaires urbains et ruraux', travelTimeNote: 'Plaine du Loukkos : 18 min' },
  { id: 'e4', name: 'CS Bab Berred (Rif)', type: 'essp', province: 'chefchaouen', x: 454, y: 322, services: 'Dispensation primaire, accouchement', travelTimeNote: 'Zone enclavée : 28 min' },
  { id: 'e5', name: 'CS Targuist', type: 'essp', province: 'al-hoceima', x: 544, y: 344, services: 'Soins primaires, laboratoire de base', travelTimeNote: 'Rif central-est : 24 min' },
  // Proposed Candidate Hospital Facilities (Modélisés)
  { id: 'c1', name: 'Site candidat Fahs-Anjra (Anjra)', type: 'candidat', province: 'fahs-anjra', x: 316, y: 156, services: 'Proposition modèle : réduction du trajet > 30 min', travelTimeNote: 'Gain estimé : -14 min pour 62 000 hab.' },
  { id: 'c2', name: 'Site candidat Bab Taza / Bab Berred', type: 'candidat', province: 'chefchaouen', x: 438, y: 336, services: 'Proposition modèle : désenclavement Rif central', travelTimeNote: 'Gain estimé : -22 min pour 115 000 hab.' },
  { id: 'c3', name: 'Site candidat Gzenaya Sud', type: 'candidat', province: 'tanger-assilah', x: 204, y: 186, services: 'Proposition modèle : absorption croissance TFZ', travelTimeNote: 'Gain estimé : -9 min en heure de pointe' },
];

export interface SchoolClusterMarker {
  id: string;
  name: string;
  province: ProvinceId;
  level: 'primaire' | 'college' | 'lycee';
  sector: 'public' | 'prive';
  sharedCount: number; // >1 means multiple listings share this mapped site
  walkAccessMin: number;
  x: number;
  y: number;
}

export const SCHOOL_CLUSTERS: SchoolClusterMarker[] = [
  { id: 's1', name: 'Groupe scolaire Tanger Centre (site partagé)', province: 'tanger-assilah', level: 'primaire', sector: 'public', sharedCount: 3, walkAccessMin: 9, x: 224, y: 142 },
  { id: 's2', name: 'Lycée Technique TFZ / Gzenaya', province: 'tanger-assilah', level: 'lycee', sector: 'public', sharedCount: 2, walkAccessMin: 14, x: 202, y: 170 },
  { id: 's3', name: 'Complexe scolaire privé Malabata', province: 'tanger-assilah', level: 'college', sector: 'prive', sharedCount: 3, walkAccessMin: 12, x: 244, y: 146 },
  { id: 's4', name: 'Collège Ksar Sghir', province: 'fahs-anjra', level: 'college', sector: 'public', sharedCount: 1, walkAccessMin: 19, x: 300, y: 128 },
  { id: 's5', name: 'École rurale Anjra', province: 'fahs-anjra', level: 'primaire', sector: 'public', sharedCount: 1, walkAccessMin: 24, x: 318, y: 154 },
  { id: 's6', name: 'Lycée Abi Rabii Sebti Fnideq', province: 'mdiq-fnideq', level: 'lycee', sector: 'public', sharedCount: 2, walkAccessMin: 13, x: 382, y: 130 },
  { id: 's7', name: 'Pôle éducatif privé M’diq', province: 'mdiq-fnideq', level: 'primaire', sector: 'prive', sharedCount: 2, walkAccessMin: 10, x: 392, y: 164 },
  { id: 's8', name: 'Lycée Kadi Ayad Tétouan', province: 'tetouan', level: 'lycee', sector: 'public', sharedCount: 2, walkAccessMin: 13, x: 364, y: 202 },
  { id: 's9', name: 'Collège Martil Plaine', province: 'tetouan', level: 'college', sector: 'public', sharedCount: 1, walkAccessMin: 16, x: 388, y: 214 },
  { id: 's10', name: 'Écoles privées Tétouan Ouest', province: 'tetouan', level: 'primaire', sector: 'prive', sharedCount: 3, walkAccessMin: 11, x: 344, y: 212 },
  { id: 's11', name: 'Lycée Oued El Makhazine Ksar El Kebir', province: 'larache', level: 'lycee', sector: 'public', sharedCount: 2, walkAccessMin: 18, x: 224, y: 342 },
  { id: 's12', name: 'Écoles primaires Loukkos', province: 'larache', level: 'primaire', sector: 'public', sharedCount: 1, walkAccessMin: 23, x: 184, y: 298 },
  { id: 's13', name: 'Collège Chefchaouen Médina', province: 'chefchaouen', level: 'college', sector: 'public', sharedCount: 2, walkAccessMin: 18, x: 388, y: 306 },
  { id: 's14', name: 'Secteur scolaire Bab Berred', province: 'chefchaouen', level: 'primaire', sector: 'public', sharedCount: 1, walkAccessMin: 34, x: 452, y: 326 },
  { id: 's15', name: 'Lycée Ibn Zohr Ouezzane', province: 'ouezzane', level: 'lycee', sector: 'public', sharedCount: 2, walkAccessMin: 24, x: 282, y: 426 },
  { id: 's16', name: 'Pôle scolaire Imzouren–Al Hoceïma', province: 'al-hoceima', level: 'college', sector: 'public', sharedCount: 2, walkAccessMin: 21, x: 596, y: 296 },
];

// 1 km WorldPop density grid hotspots inside TTA viewBox
export const WORLDPOP_GRID_CELLS: { x: number; y: number; density: number; province: ProvinceId }[] = [
  { x: 216, y: 146, density: 1.0, province: 'tanger-assilah' },
  { x: 230, y: 148, density: 0.96, province: 'tanger-assilah' },
  { x: 204, y: 164, density: 0.88, province: 'tanger-assilah' },
  { x: 218, y: 174, density: 0.72, province: 'tanger-assilah' },
  { x: 174, y: 212, density: 0.52, province: 'tanger-assilah' },
  { x: 302, y: 122, density: 0.45, province: 'fahs-anjra' },
  { x: 314, y: 152, density: 0.34, province: 'fahs-anjra' },
  { x: 382, y: 128, density: 0.76, province: 'mdiq-fnideq' },
  { x: 392, y: 162, density: 0.78, province: 'mdiq-fnideq' },
  { x: 366, y: 204, density: 0.92, province: 'tetouan' },
  { x: 384, y: 214, density: 0.80, province: 'tetouan' },
  { x: 342, y: 232, density: 0.48, province: 'tetouan' },
  { x: 168, y: 278, density: 0.68, province: 'larache' },
  { x: 224, y: 344, density: 0.72, province: 'larache' },
  { x: 202, y: 312, density: 0.38, province: 'larache' },
  { x: 388, y: 306, density: 0.46, province: 'chefchaouen' },
  { x: 446, y: 326, density: 0.32, province: 'chefchaouen' },
  { x: 282, y: 426, density: 0.44, province: 'ouezzane' },
  { x: 598, y: 288, density: 0.72, province: 'al-hoceima' },
  { x: 584, y: 306, density: 0.60, province: 'al-hoceima' },
  { x: 544, y: 344, density: 0.36, province: 'al-hoceima' },
];
