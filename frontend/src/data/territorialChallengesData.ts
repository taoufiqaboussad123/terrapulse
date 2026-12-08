import { ProvinceId } from './ttaData';

export type ChallengeDomain = 'Santé & accès' | 'Eau & climat' | 'Éducation & bâti' | 'Registre & lacunes';

export interface TerritorialChallengeSpot {
  id: string;
  zoneName: string;
  provinceId: ProvinceId;
  provinceName: string;
  communeId?: string;
  facilityId?: string;
  domain: ChallengeDomain;
  severity: 'Critique' | 'Élevée' | 'Vigilance';
  headlineMetric: string;
  headlineContext: string;
  shortSummary: string;
  populationAffected: string;
  observedFacts: string[];
  modelledSignals: string[];
  populationHardships: string[];
  dataGaps: string[];
}

export const TERRITORIAL_CHALLENGES: TerritorialChallengeSpot[] = [
  {
    id: 'rif-central-bab-berred',
    zoneName: 'Rif central · Bab Berred & Issaguen',
    provinceId: 'chefchaouen',
    provinceName: 'Chefchaouen / Al Hoceïma',
    communeId: 'c-bab-berred',
    facilityId: 'csr-bab-berred',
    domain: 'Santé & accès',
    severity: 'Critique',
    headlineMetric: '52 min',
    headlineContext: 'trajet médian modélisé vers un hôpital (province de Chefchaouen)',
    shortSummary:
      'Enclavement montagneux sévère, éloignement hospitalier critique et déficit d’eau courante dans les communes d’altitude.',
    populationAffected: '141 000 résidents estimés (Bab Berred + Issaguen, WorldPop 2025)',
    observedFacts: [
      'Taux d’accès à l’eau potable courante limité à 61,2 % et assainissement à 48,6 % (RGPH 2024).',
      'Échographe du CSR-2 de Bab Berred signalé en « Maintenance requise » dans l’instantané Carte sanitaire (mars 2025).',
      'Zéro (0) chirurgien pédiatrique déclaré à l’Hôpital Mohammed V de Chefchaouen.',
    ],
    modelledSignals: [
      '41,2 % de la population provinciale vit à plus de 30 min d’un pôle de services (grille WorldPop 1 km).',
      'Temps d’accès pédestre médian aux écoles de 34 min à Bab Berred (contre 11 min à Tanger).',
      'Un site hospitalier candidat modélisé à Bab Berred / Bab Taza réduirait le trajet de 22 min pour 115 000 habitants.',
    ],
    populationHardships: [
      'Retard critique de prise en charge des urgences obstétricales et traumatologiques sur routes sinueuses vers Chefchaouen ou Al Hoceïma.',
      'Rupture locale d’imagerie de base obligeant les femmes enceintes à des déplacements longs et coûteux hors commune.',
      'Abandon scolaire ou fatigue quotidienne des élèves ruraux soumis à plus d’une heure de marche aller-retour.',
    ],
    dataGaps: [
      '58 établissements scolaires de la province ne disposent pas de coordonnées GPS exploitables dans le registre.',
    ],
  },
  {
    id: 'fahs-anjra-decalage',
    zoneName: 'Corridor Tanger Med · Anjra & Melloussa',
    provinceId: 'fahs-anjra',
    provinceName: 'Fahs-Anjra',
    communeId: 'c-anjra',
    facilityId: 'cand-fahs-anjra',
    domain: 'Éducation & bâti',
    severity: 'Élevée',
    headlineMetric: '+38,2 %',
    headlineContext: 'expansion du bâti GHSL (2015–2025), mais 0 hôpital existant dans la province',
    shortSummary:
      'Contraste marqué entre le pôle portuaire/industriel le plus dynamique du pays et une offre locale encore rurale.',
    populationAffected: '94 500 habitants recensés (RGPH 2024, +23,6 % depuis 2014)',
    observedFacts: [
      'Aucun hôpital implanté dans la province en mars 2025 : seuls 18 établissements de soins primaires (RESSP), dont le CSR-2 Ksar Sghir (6 lits maternité).',
      'Seuls 21,4 % de la population résident en milieu urbain, avec 71,2 % d’accès à l’eau courante et 62,5 % à l’assainissement.',
      '102 écoles publiques contre seulement 6 privées sur un territoire en forte mutation foncière.',
    ],
    modelledSignals: [
      'Trajet hospitalier médian modélisé de 32 min vers Tanger ou Tétouan ; 24,5 % de la population au-delà du seuil de 30 min.',
      'Expansion bâtie projetée à +28,5 % d’ici 2035 sur le corridor Ksar Sghir – Melloussa (scénario GHSL).',
      'Site candidat d’hôpital de proximité modélisé à Anjra pour absorber la croissance démographique et industrielle.',
    ],
    populationHardships: [
      'Dépendance systématique des familles et des salariés des zones industrielles (TAC) envers les hôpitaux saturés de Tanger.',
      'Temps de marche scolaire élevé (23 min médiane) dans les douars intercalaires entre zones logistiques et bourgs.',
      'Risque d’étalement résidentiel non raccordé aux réseaux d’eau potable et d’assainissement.',
    ],
    dataGaps: [
      '11 fiches d’établissements scolaires sans coordonnées géographiques sur un total de 108.',
    ],
  },
  {
    id: 'ouezzane-mokrisset-desert',
    zoneName: 'Piémont d’Ouezzane · Mokrisset & Zoumi',
    provinceId: 'ouezzane',
    provinceName: 'Ouezzane',
    communeId: 'c-mokrisset',
    facilityId: 'dr-mokrisset',
    domain: 'Santé & accès',
    severity: 'Critique',
    headlineMetric: '0 médecin',
    headlineContext: 'permanent déclaré au Dispensaire Rural de Mokrisset (Carte sanitaire, mars 2025)',
    shortSummary:
      'Sous-dotation médicale rurale, équipements hospitaliers vieillissants et forte vulnérabilité aux sécheresses.',
    populationAffected: '52 600 habitants à Mokrisset & Zoumi (sur 312 000 dans la province)',
    observedFacts: [
      'Le Dispensaire Rural de Mokrisset déclare 0 médecin généraliste permanent et seulement 2 infirmiers polyvalents (mars 2025).',
      'Table de radiologie de l’Hôpital Provincial d’Ouezzane classée en « Maintenance requise », et 0 chirurgien pédiatrique déclaré.',
      '81,5 % des terres cultivées sont en régime pluvial (ESA WorldCover), sans irrigation pérenne.',
    ],
    modelledSignals: [
      '36,4 % de la population provinciale réside hors du seuil d’accès de 30 min aux services essentiels (WorldPop).',
      'Trajet modélisé supérieur à 45 min vers l’Hôpital Provincial d’Ouezzane depuis les communes rurales du Nord-Est.',
      'Chute marquée du NDVI et de la biomasse FAO WaPOR lors du stress hydrique 2022–2023 (-42 % de pluies CHIRPS).',
    ],
    populationHardships: [
      'Renoncement aux soins de première ligne ou attente des passages itinérants faute de médecin présent au dispensaire.',
      'Double vulnérabilité : perte de revenus agricoles lors des années sèches et coût élevé du transport vers Ouezzane pour les soins spécialisés.',
      'Sous-équipement sanitaire des ménages ruraux (52,1 % d’accès à l’assainissement).',
    ],
    dataGaps: [
      'Fréquence et volume des passages de l’Unité Médicale Mobile (UMM) non chiffrés dans le registre à Mokrisset ; 41 écoles sans coordonnées GPS.',
    ],
  },
  {
    id: 'loukkos-ksar-el-kebir',
    zoneName: 'Plaine du Loukkos · Ksar El Kebir & Larache',
    provinceId: 'larache',
    provinceName: 'Larache',
    communeId: 'c-ksar-kebir',
    facilityId: 'hop-ksar-el-kebir',
    domain: 'Eau & climat',
    severity: 'Élevée',
    headlineMetric: 'Hors service',
    headlineContext: 'table de radiologie à l’Hôpital de Ksar El Kebir · Scanner en maintenance',
    shortSummary:
      'Pannes d’équipements d’imagerie dans un bassin urbain de 154 000 habitants couplées à une forte tension hydrique agricole.',
    populationAffected: '154 000 habitants à Ksar El Kebir · 534 000 dans la province',
    observedFacts: [
      'À l’Hôpital de Proximité de Ksar El Kebir, la table de radiologie est déclarée « Hors service » et le scanner TDM en « Maintenance requise » (mars 2025).',
      'Le remplissage du barrage Oued El Makhazine (bulletin Loukkos) a chuté jusqu’à 31 % durant la sécheresse 2023 avant de remonter à 58,4 % en octobre 2026.',
      'Un seul chirurgien pédiatrique déclaré pour toute la province de Larache.',
    ],
    modelledSignals: [
      '21,8 % de la population provinciale dépasse le seuil de 30 min vers les pôles de services (communes rurales de Tatoft / Loukkos).',
      'Repli sensible du NDVI sur le périmètre irrigué lors des étés déficitaires, impactant directement la demande de main-d’œuvre saisonnière.',
    ],
    populationHardships: [
      'Transferts systématiques de patients de Ksar El Kebir vers Larache ou Tanger pour des examens radiologiques simples ou un scanner d’urgence.',
      'Instabilité des revenus des ouvriers agricoles et petits exploitants du Loukkos face aux restrictions d’irrigation.',
      'Exposition aux crues hivernales ponctuelles (pics GPM IMERG / GloFAS) dans la basse plaine.',
    ],
    dataGaps: [
      '31 établissements scolaires sans coordonnées géographiques sur 368 dans le registre provincial.',
    ],
  },
  {
    id: 'tanger-gzenaya-saturation',
    zoneName: 'Périphérie métropolitaine · Gzenaya / Tanger Sud-Ouest',
    provinceId: 'tanger-assilah',
    provinceName: 'Tanger-Assilah',
    communeId: 'c-tanger',
    facilityId: 'cro-tanger',
    domain: 'Éducation & bâti',
    severity: 'Vigilance',
    headlineMetric: '+318 400 hab.',
    headlineContext: 'gagnés entre 2014 et 2024 (+29,9 %) · 42 sites scolaires partagés',
    shortSummary:
      'Croissance démographique et industrielle très rapide saturant les écoles existantes et les accès hospitaliers périurbains.',
    populationAffected: '1 384 000 habitants recensés (RGPH 2024) · 238 000 empreintes bâties Overture',
    observedFacts: [
      'Plus forte concentration de bâti de la région (238 000 empreintes et 6 420 points d’intérêt Overture Maps).',
      '42 fiches d’établissements scolaires partagent un même site cartographié pour absorber la pression démographique.',
      'IRM de l’Hôpital Mohammed V Tanger déclarée à 0 avec état non renseigné, concentrant la demande sur le CHU Mohammed VI.',
    ],
    modelledSignals: [
      'Expansion bâtie GHSL de +26,4 % sur l’axe Sud-Ouest (Gzenaya, Aïn Dalia, Chrafate) et +19,2 % projetés à horizon 2035.',
      'Panaches de dioxyde d’azote (Sentinel-5P NO₂) les plus denses de la région autour de TFZ et des axes logistiques.',
    ],
    populationHardships: [
      'Classes surchargées et recours à l’alternance sur des sites scolaires partagés dans les quartiers périphériques ouvriers.',
      'Allongement des temps d’attente au CHU Mohammed VI et congestion routière aux heures d’entrée/sortie des zones franches.',
      'Exposition chronique des riverains aux émissions NO₂ liées au fret routier et à l’activité industrielle.',
    ],
    dataGaps: [
      '19 établissements scolaires sans coordonnées GPS dans le registre urbain.',
    ],
  },
  {
    id: 'targuist-lacunes-registre',
    zoneName: 'Rif oriental · Targuist & Haut-Rif',
    provinceId: 'al-hoceima',
    provinceName: 'Al Hoceïma',
    communeId: 'c-issaguen',
    facilityId: 'hop-targuist',
    domain: 'Registre & lacunes',
    severity: 'Élevée',
    headlineMetric: 'Non renseigné',
    headlineContext: 'lits de réanimation et respirateurs absents du registre à Targuist (mars 2025)',
    shortSummary:
      'Zones blanches d’information sur les capacités critiques à Targuist et forte asymétrie d’accès avec le littoral d’Al Hoceïma.',
    populationAffected: '416 000 habitants dans la province, dont 29,6 % à plus de 30 min des services',
    observedFacts: [
      'L’Hôpital de Proximité de Targuist ne renseigne ni ses lits d’anesthésie-réanimation ni la dotation en respirateurs dans l’instantané mars 2025.',
      'Le Dispensaire Rural d’Issaguen / Ketama ne dispose d’aucun échographe (0) pour desservir 14 900 habitants d’altitude.',
      'Aucun spécialiste en anesthésie-réanimation déclaré à Targuist (seulement 1 gynécologue et 1 pédiatre).',
    ],
    modelledSignals: [
      'Trajet hospitalier médian de 38 min au niveau provincial, dépassant 50 min depuis Issaguen vers Al Hoceïma.',
      'Temps d’accès pédestre médian scolaire de 24 min dans la province.',
    ],
    populationHardships: [
      'Incertitude sur la possibilité de stabiliser un patient critique à Targuist avant transfert vers l’Hôpital Mohammed V d’Al Hoceïma.',
      'Isolement hivernal des douars du Haut-Rif lors des épisodes pluvieux et neigeux.',
      'Dépendance accrue aux transferts privés ou aux ambulances de liaison sur de longues distances.',
    ],
    dataGaps: [
      'Données critiques manquantes (null) à Targuist ; 36 fiches scolaires sans coordonnées GPS dans la province.',
    ],
  },
];
