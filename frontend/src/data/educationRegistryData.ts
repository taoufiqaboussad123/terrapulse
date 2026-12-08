import { ProvinceId } from './ttaData';
import { CommuneAccessProfile, COMMUNE_ACCESS_PROFILES } from './healthRegistryData';

export type SchoolLevel = 'Primaire' | 'Collège' | 'Lycée qualifiant';
export type SchoolSector = 'Public' | 'Privé';

export interface SchoolListing {
  codeGresa: string;
  name: string;
  level: SchoolLevel;
  sector: SchoolSector;
  pupilsCount: number | null; // null = non renseigné dans l'annuaire
  classesCount: number | null;
  hasBoardingOrCanteen: boolean | null; // Internat ou Dar Talib / Cantine
}

export interface SchoolMappedSite {
  id: string;
  siteName: string;
  province: ProvinceId;
  commune: string;
  setting: 'Urbain' | 'Rural';
  x: number;
  y: number;
  sourceDate: string;
  // Several listings can share one mapped site
  listings: SchoolListing[];
  unlocalizedCommuneCount: number; // Établissements de la commune sans coordonnées GPS
  siteNote?: string;
}

export const SCHOOL_MAPPED_SITES: SchoolMappedSite[] = [
  {
    id: 'site-tanger-centre',
    siteName: 'Complexe scolaire Tanger Centre (site partagé ×3)',
    province: 'tanger-assilah',
    commune: 'Tanger-Médina',
    setting: 'Urbain',
    x: 224,
    y: 142,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 7,
    siteNote: 'Site urbain mutualisé hébergeant trois unités administratives distinctes.',
    listings: [
      { codeGresa: '01142A', name: 'École Primaire Moulay Youssef', level: 'Primaire', sector: 'Public', pupilsCount: 740, classesCount: 22, hasBoardingOrCanteen: false },
      { codeGresa: '01142B', name: 'École Primaire Ibn Khaldoun (Annexe)', level: 'Primaire', sector: 'Public', pupilsCount: 510, classesCount: 16, hasBoardingOrCanteen: false },
      { codeGresa: '01189C', name: 'Collège Al Qods', level: 'Collège', sector: 'Public', pupilsCount: 890, classesCount: 24, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-gzenaya-tfz',
    siteName: 'Pôle scolaire Gzenaya / TFZ (site partagé ×2)',
    province: 'tanger-assilah',
    commune: 'Gzenaya',
    setting: 'Urbain',
    x: 202,
    y: 170,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 12,
    siteNote: 'Forte pression démographique liée aux zones industrielles ; alternance horaire signalée.',
    listings: [
      { codeGresa: '01204L', name: 'Lycée Technique Gzenaya', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1120, classesCount: 28, hasBoardingOrCanteen: false },
      { codeGresa: '01204P', name: 'École Primaire Chrafate-Gzenaya', level: 'Primaire', sector: 'Public', pupilsCount: 980, classesCount: 26, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-malabata-prive',
    siteName: 'Groupement scolaire privé Malabata (site partagé ×3)',
    province: 'tanger-assilah',
    commune: 'Tanger-Charf',
    setting: 'Urbain',
    x: 244,
    y: 146,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 0,
    listings: [
      { codeGresa: '01901P', name: 'Institution Détroit — Primaire', level: 'Primaire', sector: 'Privé', pupilsCount: 420, classesCount: 16, hasBoardingOrCanteen: true },
      { codeGresa: '01901C', name: 'Institution Détroit — Collège', level: 'Collège', sector: 'Privé', pupilsCount: 310, classesCount: 12, hasBoardingOrCanteen: false },
      { codeGresa: '01901L', name: 'Institution Détroit — Lycée', level: 'Lycée qualifiant', sector: 'Privé', pupilsCount: 265, classesCount: 10, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-assilah',
    siteName: 'Cité scolaire d’Assilah',
    province: 'tanger-assilah',
    commune: 'Assilah',
    setting: 'Urbain',
    x: 175,
    y: 214,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 2,
    listings: [
      { codeGresa: '01310L', name: 'Lycée Ouad Eddahab Assilah', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 940, classesCount: 26, hasBoardingOrCanteen: true },
    ],
  },
  {
    id: 'site-ksar-sghir',
    siteName: 'Collège Ksar Sghir (Fahs-Anjra)',
    province: 'fahs-anjra',
    commune: 'Ksar Sghir',
    setting: 'Rural',
    x: 300,
    y: 128,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 5,
    listings: [
      { codeGresa: '02104C', name: 'Collège Ksar Sghir', level: 'Collège', sector: 'Public', pupilsCount: 680, classesCount: 18, hasBoardingOrCanteen: true },
    ],
  },
  {
    id: 'site-anjra',
    siteName: 'Secteur scolaire rural d’Anjra',
    province: 'fahs-anjra',
    commune: 'Anjra',
    setting: 'Rural',
    x: 318,
    y: 156,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 6,
    siteNote: 'Aucun lycée qualifiant localisé dans le bourg d’Anjra ; déplacement requis vers Melloussa ou Tanger.',
    listings: [
      { codeGresa: '02018P', name: 'Secteur Scolaire Anjra Centre', level: 'Primaire', sector: 'Public', pupilsCount: 540, classesCount: 18, hasBoardingOrCanteen: true },
      { codeGresa: '02019C', name: 'Collège Al Majd Anjra', level: 'Collège', sector: 'Public', pupilsCount: 410, classesCount: null, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-fnideq',
    siteName: 'Pôle scolaire Fnideq (site partagé ×2)',
    province: 'mdiq-fnideq',
    commune: 'Fnideq',
    setting: 'Urbain',
    x: 382,
    y: 130,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 3,
    listings: [
      { codeGresa: '03112L', name: 'Lycée Abi Rabii Sebti', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1080, classesCount: 29, hasBoardingOrCanteen: false },
      { codeGresa: '03112C', name: 'Collège Ibn Rochd Fnideq', level: 'Collège', sector: 'Public', pupilsCount: 820, classesCount: 22, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-mdiq-prive',
    siteName: 'Écoles M’diq Littoral (site partagé ×2)',
    province: 'mdiq-fnideq',
    commune: "M'diq",
    setting: 'Urbain',
    x: 392,
    y: 162,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 2,
    listings: [
      { codeGresa: '03208P', name: 'École Al Massira M’diq', level: 'Primaire', sector: 'Public', pupilsCount: 590, classesCount: 18, hasBoardingOrCanteen: false },
      { codeGresa: '03814P', name: 'Groupe Scolaire Cabo Negro', level: 'Primaire', sector: 'Privé', pupilsCount: 340, classesCount: 14, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-tetouan-kadi',
    siteName: 'Lycée & Collège Kadi Ayad Tétouan (site partagé ×2)',
    province: 'tetouan',
    commune: 'Tétouan',
    setting: 'Urbain',
    x: 364,
    y: 202,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 14,
    listings: [
      { codeGresa: '04101L', name: 'Lycée Qualifiant Kadi Ayad', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1340, classesCount: 36, hasBoardingOrCanteen: true },
      { codeGresa: '04101C', name: 'Collège Mohamed Zerktouni', level: 'Collège', sector: 'Public', pupilsCount: 910, classesCount: 25, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-tetouan-prive',
    siteName: 'Complexe privé Tétouan Ouest (site partagé ×3)',
    province: 'tetouan',
    commune: 'Tétouan',
    setting: 'Urbain',
    x: 344,
    y: 212,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 0,
    listings: [
      { codeGresa: '04910P', name: 'Institut Tétouan — Primaire', level: 'Primaire', sector: 'Privé', pupilsCount: 390, classesCount: 15, hasBoardingOrCanteen: false },
      { codeGresa: '04910C', name: 'Institut Tétouan — Collège', level: 'Collège', sector: 'Privé', pupilsCount: 280, classesCount: 11, hasBoardingOrCanteen: false },
      { codeGresa: '04910L', name: 'Institut Tétouan — Lycée', level: 'Lycée qualifiant', sector: 'Privé', pupilsCount: 215, classesCount: 9, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-oued-laou',
    siteName: 'Collège & Secteur Oued Laou',
    province: 'tetouan',
    commune: 'Oued Laou',
    setting: 'Rural',
    x: 428,
    y: 256,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 10,
    listings: [
      { codeGresa: '04322C', name: 'Collège Oued Laou', level: 'Collège', sector: 'Public', pupilsCount: 520, classesCount: 15, hasBoardingOrCanteen: true },
      { codeGresa: '04322P', name: 'École Centre Oued Laou', level: 'Primaire', sector: 'Public', pupilsCount: 410, classesCount: 13, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-larache-ville',
    siteName: 'Pôle scolaire Larache Centre',
    province: 'larache',
    commune: 'Larache',
    setting: 'Urbain',
    x: 168,
    y: 280,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 9,
    listings: [
      { codeGresa: '05105L', name: 'Lycée Moulay Abdelaziz Larache', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1160, classesCount: 32, hasBoardingOrCanteen: true },
      { codeGresa: '05804P', name: 'École Privée Loukkos', level: 'Primaire', sector: 'Privé', pupilsCount: 310, classesCount: 12, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-ksar-kebir',
    siteName: 'Lycée & Collège Ksar El Kebir (site partagé ×2)',
    province: 'larache',
    commune: 'Ksar El Kebir',
    setting: 'Urbain',
    x: 224,
    y: 342,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 22,
    siteNote: '22 unités rurales annexes de la circonscription de Ksar El Kebir n’ont pas de coordonnées GPS distinctes.',
    listings: [
      { codeGresa: '05212L', name: 'Lycée Oued El Makhazine', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1280, classesCount: 34, hasBoardingOrCanteen: true },
      { codeGresa: '05212C', name: 'Collège Al Mohammadiya', level: 'Collège', sector: 'Public', pupilsCount: 840, classesCount: 22, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-chefchaouen-medina',
    siteName: 'Pôle éducatif Chefchaouen-Ville (site partagé ×2)',
    province: 'chefchaouen',
    commune: 'Chefchaouen',
    setting: 'Urbain',
    x: 388,
    y: 306,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 14,
    listings: [
      { codeGresa: '06101L', name: 'Lycée Prince Moulay Rachid', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 960, classesCount: 26, hasBoardingOrCanteen: true },
      { codeGresa: '06101C', name: 'Collège Al Khawarizmi', level: 'Collège', sector: 'Public', pupilsCount: 710, classesCount: 20, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-bab-berred',
    siteName: 'Secteur scolaire rural Bab Berred',
    province: 'chefchaouen',
    commune: 'Bab Berred',
    setting: 'Rural',
    x: 454,
    y: 326,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 44,
    siteNote: '44 satellites primaires ruraux de Bab Berred et Talambote sont rattachés administrativement sans coordonnées propres.',
    listings: [
      { codeGresa: '06412P', name: 'Secteur Scolaire Bab Berred Centre', level: 'Primaire', sector: 'Public', pupilsCount: 620, classesCount: 21, hasBoardingOrCanteen: true },
      { codeGresa: '06413C', name: 'Collège Bab Berred (avec Dar Talib)', level: 'Collège', sector: 'Public', pupilsCount: 480, classesCount: 14, hasBoardingOrCanteen: true },
    ],
  },
  {
    id: 'site-ouezzane',
    siteName: 'Lycée & Collège Ibn Zohr Ouezzane (site partagé ×2)',
    province: 'ouezzane',
    commune: 'Ouezzane',
    setting: 'Urbain',
    x: 282,
    y: 426,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 15,
    listings: [
      { codeGresa: '07102L', name: 'Lycée Qualifiant Ibn Zohr', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1040, classesCount: 28, hasBoardingOrCanteen: true },
      { codeGresa: '07102C', name: 'Collège Abou Kacem Echabbi', level: 'Collège', sector: 'Public', pupilsCount: 690, classesCount: 19, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-mokrisset',
    siteName: 'Secteur scolaire Mokrisset / Zoumi',
    province: 'ouezzane',
    commune: 'Mokrisset',
    setting: 'Rural',
    x: 326,
    y: 392,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 26,
    siteNote: 'Aucun lycée qualifiant à Mokrisset ; internat requis à Ouezzane ou Zoumi pour le secondaire qualifiant.',
    listings: [
      { codeGresa: '07308P', name: 'Secteur Scolaire Mokrisset', level: 'Primaire', sector: 'Public', pupilsCount: 430, classesCount: null, hasBoardingOrCanteen: true },
      { codeGresa: '07309C', name: 'Collège Mokrisset', level: 'Collège', sector: 'Public', pupilsCount: 310, classesCount: 9, hasBoardingOrCanteen: true },
    ],
  },
  {
    id: 'site-al-hoceima',
    siteName: 'Cité scolaire Imzouren–Al Hoceïma (site partagé ×2)',
    province: 'al-hoceima',
    commune: 'Al Hoceïma & Imzouren',
    setting: 'Urbain',
    x: 596,
    y: 294,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 12,
    listings: [
      { codeGresa: '08103L', name: 'Lycée Al Badissi Al Hoceïma', level: 'Lycée qualifiant', sector: 'Public', pupilsCount: 1180, classesCount: 32, hasBoardingOrCanteen: true },
      { codeGresa: '08902P', name: 'École Privée Rif Al Hoceïma', level: 'Primaire', sector: 'Privé', pupilsCount: 285, classesCount: 11, hasBoardingOrCanteen: false },
    ],
  },
  {
    id: 'site-issaguen',
    siteName: 'Pôle scolaire rural Issaguen / Targuist',
    province: 'al-hoceima',
    commune: 'Issaguen',
    setting: 'Rural',
    x: 514,
    y: 356,
    sourceDate: 'Registre scolaire & géolocalisation, 2025',
    unlocalizedCommuneCount: 24,
    siteNote: 'Effectifs de classes non renseignés pour l’annexe primaire ; 24 satellites ruraux sans coordonnées.',
    listings: [
      { codeGresa: '08405P', name: 'Secteur Scolaire Issaguen', level: 'Primaire', sector: 'Public', pupilsCount: 390, classesCount: null, hasBoardingOrCanteen: true },
      { codeGresa: '08406C', name: 'Collège Ketama–Issaguen', level: 'Collège', sector: 'Public', pupilsCount: 340, classesCount: 10, hasBoardingOrCanteen: true },
    ],
  },
];

export function estimateWalkingTimeMinutes(
  commune: CommuneAccessProfile,
  site: SchoolMappedSite
): number {
  const dx = commune.x - site.x;
  const dy = commune.y - site.y;
  const distKm = Math.sqrt(dx * dx + dy * dy) * 0.44;
  if (distKm < 1.8) {
    return commune.setting === 'Rural' ? 16 : 9;
  }
  // Walking speed ~4.5 km/h adjusted by Rif slope/terrain
  const walkSpeedKmh = 4.6 / (1 + (commune.terrainFactor - 1) * 0.65);
  return Math.max(10, Math.round((distKm / walkSpeedKmh) * 60));
}

export { COMMUNE_ACCESS_PROFILES };
