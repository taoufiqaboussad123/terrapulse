import { ProvinceId } from './ttaData';

export type HealthNetwork =
  | 'Réseau Hospitalier (RH)'
  | 'Réseau Soins de Santé Primaires (RESSP)'
  | 'Centres Spécialisés (CS)'
  | 'Modélisation territoriale (Site candidat)';

export type FacilityCategory =
  | 'Hôpital régional'
  | 'Hôpital provincial/préfectoral'
  | 'Hôpital de proximité'
  | 'Centre spécialisé'
  | 'Centre de santé (CSU/CSR)'
  | 'Dispensaire rural'
  | 'Site candidat (modèle)';

export type EquipmentCondition =
  | 'Fonctionnel'
  | 'Maintenance requise'
  | 'Hors service'
  | 'Non renseigné';

export interface DisciplineBedRecord {
  discipline: string;
  beds: number | null; // 0 = zéro déclaré, null = non renseigné dans le registre
}

export interface StaffRecord {
  role: string;
  count: number | null;
}

export interface EquipmentRecord {
  type: string;
  quantity: number | null;
  condition: EquipmentCondition;
}

export interface MobilityRecord {
  type: string;
  quantity: number | null;
}

export interface HealthFacility {
  id: string;
  name: string;
  network: HealthNetwork;
  category: FacilityCategory;
  province: ProvinceId;
  commune: string;
  healthDistrict: string; // Circonscription sanitaire
  setting: 'Urbain' | 'Rural';
  sourceDate: string; // "Carte sanitaire, mars 2025" or modelled
  isCandidate?: boolean;
  x: number; // Map viewBox coordinate
  y: number;
  disciplinesBeds: DisciplineBedRecord[];
  medicalStaff: StaffRecord[];
  paramedicalStaff: StaffRecord[];
  adminTechStaff: StaffRecord[];
  equipment: EquipmentRecord[];
  mobility: MobilityRecord[];
  primaryCareDetails?: {
    classification: string;
    hospitalAffiliation: string;
    catchmentPopEstimate: number;
  };
  missingNote?: string;
}

export interface CommuneAccessProfile {
  id: string;
  name: string;
  province: ProvinceId;
  setting: 'Urbain' | 'Rural';
  worldPop2025: number;
  x: number;
  y: number;
  terrainFactor: number; // 1.0 coastal highway, 1.85 mountain Rif roads
}

export const HEALTH_FACILITIES: HealthFacility[] = [
  {
    id: 'chu-tanger',
    name: 'CHU Mohammed VI Tanger',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital régional',
    province: 'tanger-assilah',
    commune: 'Tanger (Médina / Gzenaya)',
    healthDistrict: 'Préfecture de Tanger-Assilah',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 214,
    y: 162,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 148 },
      { discipline: 'Chirurgie générale', beds: 124 },
      { discipline: 'Anesthésie-réanimation', beds: 44 },
      { discipline: 'Pédiatrie', beds: 76 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 82 },
      { discipline: 'Cardiologie', beds: 38 },
      { discipline: 'Oncologie', beds: 32 },
      { discipline: 'Urgences', beds: 28 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 18 },
      { role: 'Chirurgie pédiatrique', count: 7 },
      { role: 'Cardiologie', count: 11 },
      { role: 'Gynécologie-obstétrique', count: 16 },
      { role: 'Radiologie', count: 12 },
      { role: 'Pédiatrie', count: 19 },
      { role: 'Médecine générale', count: 24 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 286 },
      { role: 'Infirmier en anesthésie-réanimation', count: 48 },
      { role: 'Sage-femme', count: 42 },
      { role: 'Technicien de radiologie', count: 31 },
      { role: 'Technicien de laboratoire', count: 38 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 46 },
      { role: 'Technicien maintenance biomédicale', count: 14 },
      { role: 'Agent et ambulancier', count: 58 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 3, condition: 'Fonctionnel' },
      { type: 'IRM', quantity: 2, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 42, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 14, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 24, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 6, condition: 'Fonctionnel' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 6 },
      { type: 'Ambulance de liaison', quantity: 4 },
    ],
  },
  {
    id: 'hop-mohammed-v-tanger',
    name: 'Hôpital Mohammed V Tanger',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital provincial/préfectoral',
    province: 'tanger-assilah',
    commune: 'Tanger-Ville',
    healthDistrict: 'Préfecture de Tanger-Assilah',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 229,
    y: 145,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 92 },
      { discipline: 'Chirurgie générale', beds: 68 },
      { discipline: 'Anesthésie-réanimation', beds: 14 },
      { discipline: 'Pédiatrie', beds: 44 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 58 },
      { discipline: 'Urgences', beds: 18 },
      { discipline: 'Oncologie', beds: 0 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 6 },
      { role: 'Chirurgie pédiatrique', count: 2 },
      { role: 'Gynécologie-obstétrique', count: 9 },
      { role: 'Radiologie', count: 4 },
      { role: 'Pédiatrie', count: 8 },
      { role: 'Médecine générale', count: 14 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 142 },
      { role: 'Infirmier en anesthésie-réanimation', count: 18 },
      { role: 'Sage-femme', count: 29 },
      { role: 'Technicien de radiologie', count: 11 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 21 },
      { role: 'Technicien maintenance biomédicale', count: 4 },
      { role: 'Agent et ambulancier', count: 22 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'IRM', quantity: 0, condition: 'Non renseigné' },
      { type: 'Respirateur de réanimation', quantity: 14, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 7, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 3, condition: 'Maintenance requise' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 3 },
      { type: 'Ambulance de liaison', quantity: 2 },
    ],
  },
  {
    id: 'cro-tanger',
    name: 'Centre Régional d’Oncologie Tanger',
    network: 'Centres Spécialisés (CS)',
    category: 'Centre spécialisé',
    province: 'tanger-assilah',
    commune: 'Gzenaya',
    healthDistrict: 'Préfecture de Tanger-Assilah',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 199,
    y: 170,
    disciplinesBeds: [
      { discipline: 'Oncologie', beds: 46 },
      { discipline: 'Anesthésie-réanimation', beds: 4 },
      { discipline: 'Médecine interne', beds: 12 },
    ],
    medicalStaff: [
      { role: 'Oncologie médicale', count: 9 },
      { role: 'Radiologie', count: 3 },
      { role: 'Anesthésie-réanimation', count: 2 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 42 },
      { role: 'Technicien de radiologie', count: 14 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 12 },
      { role: 'Technicien maintenance biomédicale', count: 3 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 4, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 4, condition: 'Fonctionnel' },
    ],
    mobility: [{ type: 'Ambulance de liaison', quantity: 2 }],
  },
  {
    id: 'hop-sania-rmel',
    name: 'Hôpital Sania R’mel Tétouan',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital régional',
    province: 'tetouan',
    commune: 'Tétouan',
    healthDistrict: 'Province de Tétouan',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 365,
    y: 204,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 108 },
      { discipline: 'Chirurgie générale', beds: 84 },
      { discipline: 'Anesthésie-réanimation', beds: 20 },
      { discipline: 'Pédiatrie', beds: 52 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 64 },
      { discipline: 'Cardiologie', beds: 22 },
      { discipline: 'Urgences', beds: 22 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 9 },
      { role: 'Chirurgie pédiatrique', count: 3 },
      { role: 'Cardiologie', count: 5 },
      { role: 'Gynécologie-obstétrique', count: 10 },
      { role: 'Radiologie', count: 5 },
      { role: 'Pédiatrie', count: 11 },
      { role: 'Médecine générale', count: 16 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 184 },
      { role: 'Infirmier en anesthésie-réanimation', count: 24 },
      { role: 'Sage-femme', count: 34 },
      { role: 'Technicien de radiologie', count: 15 },
      { role: 'Technicien de laboratoire', count: 19 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 28 },
      { role: 'Technicien maintenance biomédicale', count: 5 },
      { role: 'Agent et ambulancier', count: 31 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 2, condition: 'Fonctionnel' },
      { type: 'IRM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 20, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 9, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 18, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 4, condition: 'Fonctionnel' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 4 },
      { type: 'Ambulance de liaison', quantity: 3 },
    ],
  },
  {
    id: 'hop-mdiq',
    name: 'Hôpital Mohammed VI M’diq',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital provincial/préfectoral',
    province: 'mdiq-fnideq',
    commune: "M'diq",
    healthDistrict: "Préfecture de M'diq-Fnideq",
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 390,
    y: 158,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 38 },
      { discipline: 'Chirurgie générale', beds: 26 },
      { discipline: 'Anesthésie-réanimation', beds: 8 },
      { discipline: 'Pédiatrie', beds: 18 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 24 },
      { discipline: 'Urgences', beds: 12 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 4 },
      { role: 'Chirurgie pédiatrique', count: 0 },
      { role: 'Gynécologie-obstétrique', count: 4 },
      { role: 'Radiologie', count: 2 },
      { role: 'Pédiatrie', count: 4 },
      { role: 'Médecine générale', count: 10 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 72 },
      { role: 'Infirmier en anesthésie-réanimation', count: 9 },
      { role: 'Sage-femme', count: 16 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 12 },
      { role: 'Agent et ambulancier', count: 11 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 8, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 4, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 2, condition: 'Fonctionnel' },
    ],
    mobility: [{ type: 'Ambulance médicalisée', quantity: 2 }],
  },
  {
    id: 'hop-fnideq',
    name: 'Hôpital Hassan II Fnideq',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital de proximité',
    province: 'mdiq-fnideq',
    commune: 'Fnideq',
    healthDistrict: "Préfecture de M'diq-Fnideq",
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 381,
    y: 128,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 18 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 14 },
      { discipline: 'Pédiatrie', beds: 10 },
      { discipline: 'Urgences', beds: 8 },
      { discipline: 'Anesthésie-réanimation', beds: 0 },
    ],
    medicalStaff: [
      { role: 'Médecine générale', count: 9 },
      { role: 'Gynécologie-obstétrique', count: 2 },
      { role: 'Pédiatrie', count: 2 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 38 },
      { role: 'Sage-femme', count: 11 },
      { role: 'Technicien de radiologie', count: 3 },
    ],
    adminTechStaff: [{ role: 'Cadre administratif', count: null }],
    equipment: [
      { type: 'Échographe', quantity: 2, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 1, condition: 'Maintenance requise' },
    ],
    mobility: [{ type: 'Ambulance de liaison', quantity: 2 }],
    missingNote: 'Effectifs administratifs non renseignés au dernier pointage mars 2025.',
  },
  {
    id: 'hop-larache',
    name: 'Hôpital Lalla Meryem Larache',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital provincial/préfectoral',
    province: 'larache',
    commune: 'Larache',
    healthDistrict: 'Province de Larache',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 168,
    y: 280,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 64 },
      { discipline: 'Chirurgie générale', beds: 48 },
      { discipline: 'Anesthésie-réanimation', beds: 10 },
      { discipline: 'Pédiatrie', beds: 30 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 38 },
      { discipline: 'Urgences', beds: 14 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 4 },
      { role: 'Chirurgie pédiatrique', count: 1 },
      { role: 'Gynécologie-obstétrique', count: 6 },
      { role: 'Radiologie', count: 3 },
      { role: 'Pédiatrie', count: 5 },
      { role: 'Médecine générale', count: 12 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 104 },
      { role: 'Infirmier en anesthésie-réanimation', count: 11 },
      { role: 'Sage-femme', count: 22 },
      { role: 'Technicien de radiologie', count: 7 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 14 },
      { role: 'Agent et ambulancier', count: 16 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 10, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 5, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 14, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 2, condition: 'Fonctionnel' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 2 },
      { type: 'Ambulance de liaison', quantity: 3 },
    ],
  },
  {
    id: 'hop-ksar-el-kebir',
    name: 'Hôpital de Proximité Ksar El Kebir',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital de proximité',
    province: 'larache',
    commune: 'Ksar El Kebir',
    healthDistrict: 'Circonscription de Ksar El Kebir',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 225,
    y: 344,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 28 },
      { discipline: 'Chirurgie générale', beds: 16 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 24 },
      { discipline: 'Pédiatrie', beds: 14 },
      { discipline: 'Anesthésie-réanimation', beds: 4 },
      { discipline: 'Urgences', beds: 10 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 2 },
      { role: 'Gynécologie-obstétrique', count: 3 },
      { role: 'Médecine générale', count: 11 },
      { role: 'Pédiatrie', count: 2 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 52 },
      { role: 'Sage-femme', count: 15 },
    ],
    adminTechStaff: [{ role: 'Cadre administratif', count: 9 }],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Maintenance requise' },
      { type: 'Respirateur de réanimation', quantity: 4, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 3, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 1, condition: 'Hors service' },
    ],
    mobility: [{ type: 'Ambulance de liaison', quantity: 3 }],
  },
  {
    id: 'hop-chefchaouen',
    name: 'Hôpital Mohammed V Chefchaouen',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital provincial/préfectoral',
    province: 'chefchaouen',
    commune: 'Chefchaouen',
    healthDistrict: 'Province de Chefchaouen',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 388,
    y: 304,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 46 },
      { discipline: 'Chirurgie générale', beds: 32 },
      { discipline: 'Anesthésie-réanimation', beds: 6 },
      { discipline: 'Pédiatrie', beds: 22 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 28 },
      { discipline: 'Urgences', beds: 12 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 3 },
      { role: 'Chirurgie pédiatrique', count: 0 },
      { role: 'Gynécologie-obstétrique', count: 4 },
      { role: 'Radiologie', count: 2 },
      { role: 'Pédiatrie', count: 3 },
      { role: 'Médecine générale', count: 10 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 78 },
      { role: 'Infirmier en anesthésie-réanimation', count: 7 },
      { role: 'Sage-femme', count: 18 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 11 },
      { role: 'Agent et ambulancier', count: 14 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 6, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 4, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 10, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 2, condition: 'Fonctionnel' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 2 },
      { type: 'Véhicule tout-terrain', quantity: 2 },
    ],
  },
  {
    id: 'hop-al-hoceima',
    name: 'Hôpital Mohammed V Al Hoceïma',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital régional',
    province: 'al-hoceima',
    commune: 'Al Hoceïma',
    healthDistrict: "Province d'Al Hoceïma",
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 598,
    y: 288,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 82 },
      { discipline: 'Chirurgie générale', beds: 64 },
      { discipline: 'Anesthésie-réanimation', beds: 16 },
      { discipline: 'Pédiatrie', beds: 38 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 44 },
      { discipline: 'Cardiologie', beds: 16 },
      { discipline: 'Oncologie', beds: 22 },
      { discipline: 'Urgences', beds: 18 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 7 },
      { role: 'Chirurgie pédiatrique', count: 2 },
      { role: 'Cardiologie', count: 4 },
      { role: 'Gynécologie-obstétrique', count: 7 },
      { role: 'Radiologie', count: 4 },
      { role: 'Pédiatrie', count: 7 },
      { role: 'Médecine générale', count: 13 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 146 },
      { role: 'Infirmier en anesthésie-réanimation', count: 18 },
      { role: 'Sage-femme', count: 26 },
      { role: 'Technicien de radiologie', count: 12 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 19 },
      { role: 'Technicien maintenance biomédicale', count: 4 },
      { role: 'Agent et ambulancier', count: 21 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 2, condition: 'Fonctionnel' },
      { type: 'IRM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 16, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 7, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 16, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 3, condition: 'Fonctionnel' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 3 },
      { type: 'Ambulance de liaison', quantity: 3 },
    ],
  },
  {
    id: 'hop-targuist',
    name: 'Hôpital de Proximité Targuist',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital de proximité',
    province: 'al-hoceima',
    commune: 'Targuist',
    healthDistrict: 'Circonscription de Targuist',
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 544,
    y: 344,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 20 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 14 },
      { discipline: 'Pédiatrie', beds: 10 },
      { discipline: 'Urgences', beds: 8 },
      { discipline: 'Anesthésie-réanimation', beds: null },
    ],
    medicalStaff: [
      { role: 'Médecine générale', count: 8 },
      { role: 'Gynécologie-obstétrique', count: 1 },
      { role: 'Pédiatrie', count: 1 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 34 },
      { role: 'Sage-femme', count: 10 },
    ],
    adminTechStaff: [{ role: 'Agent et ambulancier', count: 8 }],
    equipment: [
      { type: 'Échographe', quantity: 2, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: null, condition: 'Non renseigné' },
    ],
    mobility: [
      { type: 'Ambulance de liaison', quantity: 2 },
      { type: 'Véhicule tout-terrain', quantity: 1 },
    ],
    missingNote: 'Capacité en lits de réanimation et respirateurs non renseignée dans le fichier mars 2025.',
  },
  {
    id: 'hop-ouezzane',
    name: 'Hôpital Provincial Abou Al Qacem Zahraoui Ouezzane',
    network: 'Réseau Hospitalier (RH)',
    category: 'Hôpital provincial/préfectoral',
    province: 'ouezzane',
    commune: 'Ouezzane',
    healthDistrict: "Province d'Ouezzane",
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 282,
    y: 426,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: 44 },
      { discipline: 'Chirurgie générale', beds: 30 },
      { discipline: 'Anesthésie-réanimation', beds: 6 },
      { discipline: 'Pédiatrie', beds: 20 },
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 26 },
      { discipline: 'Urgences', beds: 12 },
    ],
    medicalStaff: [
      { role: 'Anesthésie-réanimation', count: 3 },
      { role: 'Chirurgie pédiatrique', count: 0 },
      { role: 'Gynécologie-obstétrique', count: 4 },
      { role: 'Radiologie', count: 2 },
      { role: 'Pédiatrie', count: 3 },
      { role: 'Médecine générale', count: 9 },
    ],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 74 },
      { role: 'Infirmier en anesthésie-réanimation', count: 6 },
      { role: 'Sage-femme', count: 17 },
    ],
    adminTechStaff: [
      { role: 'Cadre administratif', count: 10 },
      { role: 'Agent et ambulancier', count: 12 },
    ],
    equipment: [
      { type: 'Scanner TDM', quantity: 1, condition: 'Fonctionnel' },
      { type: 'Respirateur de réanimation', quantity: 6, condition: 'Fonctionnel' },
      { type: 'Échographe', quantity: 3, condition: 'Fonctionnel' },
      { type: "Générateur d'hémodialyse", quantity: 12, condition: 'Fonctionnel' },
      { type: 'Table de radiologie', quantity: 2, condition: 'Maintenance requise' },
    ],
    mobility: [
      { type: 'Ambulance médicalisée', quantity: 2 },
      { type: 'Ambulance de liaison', quantity: 2 },
    ],
  },
  // Primary Care Centres (RESSP) & Rural Dispensaries (DR)
  {
    id: 'csr-ksar-sghir',
    name: 'Centre de Santé Rural Ksar Sghir (CSR-2)',
    network: 'Réseau Soins de Santé Primaires (RESSP)',
    category: 'Centre de santé (CSU/CSR)',
    province: 'fahs-anjra',
    commune: 'Ksar Sghir',
    healthDistrict: 'Province de Fahs-Anjra',
    setting: 'Rural',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 304,
    y: 124,
    disciplinesBeds: [
      { discipline: 'Maternité / Gynéco-obstétrique', beds: 6 },
      { discipline: 'Urgences', beds: 2 },
    ],
    medicalStaff: [{ role: 'Médecine générale', count: 3 }],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 9 },
      { role: 'Sage-femme', count: 4 },
    ],
    adminTechStaff: [{ role: 'Agent et ambulancier', count: 3 }],
    equipment: [{ type: 'Échographe', quantity: 1, condition: 'Fonctionnel' }],
    mobility: [{ type: 'Ambulance de liaison', quantity: 1 }],
    primaryCareDetails: {
      classification: 'CSR-2 avec module d’accouchement',
      hospitalAffiliation: 'Rattaché à Hôpital Mohammed V Tanger',
      catchmentPopEstimate: 28400,
    },
  },
  {
    id: 'csu-assilah',
    name: 'Centre de Santé Urbain Assilah (CSU-2)',
    network: 'Réseau Soins de Santé Primaires (RESSP)',
    category: 'Centre de santé (CSU/CSR)',
    province: 'tanger-assilah',
    commune: 'Assilah',
    healthDistrict: "Circonscription d'Assilah",
    setting: 'Urbain',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 175,
    y: 214,
    disciplinesBeds: [{ discipline: 'Maternité / Gynéco-obstétrique', beds: 6 }],
    medicalStaff: [{ role: 'Médecine générale', count: 5 }],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 14 },
      { role: 'Sage-femme', count: 5 },
    ],
    adminTechStaff: [{ role: 'Agent et ambulancier', count: 3 }],
    equipment: [{ type: 'Échographe', quantity: 1, condition: 'Fonctionnel' }],
    mobility: [{ type: 'Ambulance de liaison', quantity: 1 }],
    primaryCareDetails: {
      classification: 'CSU-2 avec unité d’accouchement',
      hospitalAffiliation: 'Rattaché à CHU Mohammed VI Tanger',
      catchmentPopEstimate: 41200,
    },
  },
  {
    id: 'csr-bab-berred',
    name: 'Centre de Santé Rural Bab Berred (CSR-2)',
    network: 'Réseau Soins de Santé Primaires (RESSP)',
    category: 'Centre de santé (CSU/CSR)',
    province: 'chefchaouen',
    commune: 'Bab Berred',
    healthDistrict: 'Circonscription de Bab Berred',
    setting: 'Rural',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 454,
    y: 322,
    disciplinesBeds: [{ discipline: 'Maternité / Gynéco-obstétrique', beds: 6 }],
    medicalStaff: [{ role: 'Médecine générale', count: 2 }],
    paramedicalStaff: [
      { role: 'Infirmier polyvalent', count: 7 },
      { role: 'Sage-femme', count: 3 },
    ],
    adminTechStaff: [{ role: 'Agent et ambulancier', count: 2 }],
    equipment: [{ type: 'Échographe', quantity: 1, condition: 'Maintenance requise' }],
    mobility: [
      { type: 'Ambulance de liaison', quantity: 1 },
      { type: 'Unité médicale mobile (UMM)', quantity: 1 },
    ],
    primaryCareDetails: {
      classification: 'CSR-2 avec module d’accouchement',
      hospitalAffiliation: 'Rattaché à Hôpital Mohammed V Chefchaouen',
      catchmentPopEstimate: 36800,
    },
  },
  {
    id: 'dr-mokrisset',
    name: 'Dispensaire Rural Mokrisset (DR)',
    network: 'Réseau Soins de Santé Primaires (RESSP)',
    category: 'Dispensaire rural',
    province: 'ouezzane',
    commune: 'Mokrisset',
    healthDistrict: 'Circonscription de Zoumi',
    setting: 'Rural',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 326,
    y: 392,
    disciplinesBeds: [],
    medicalStaff: [{ role: 'Médecine générale', count: 0 }],
    paramedicalStaff: [{ role: 'Infirmier polyvalent', count: 2 }],
    adminTechStaff: [],
    equipment: [{ type: 'Échographe', quantity: 0, condition: 'Non renseigné' }],
    mobility: [{ type: 'Unité médicale mobile (UMM)', quantity: null }],
    primaryCareDetails: {
      classification: 'Dispensaire rural (DR) — soins de base',
      hospitalAffiliation: 'Rattaché au CSR Zoumi / Hôpital Ouezzane',
      catchmentPopEstimate: 11400,
    },
    missingNote: 'Aucun médecin permanent déclaré (0) ; passage UMM non chiffré au registre.',
  },
  {
    id: 'dr-issaguen',
    name: 'Dispensaire Rural Ketama / Issaguen (DR)',
    network: 'Réseau Soins de Santé Primaires (RESSP)',
    category: 'Dispensaire rural',
    province: 'al-hoceima',
    commune: 'Issaguen',
    healthDistrict: 'Circonscription de Targuist',
    setting: 'Rural',
    sourceDate: 'Carte sanitaire, mars 2025',
    x: 514,
    y: 356,
    disciplinesBeds: [],
    medicalStaff: [{ role: 'Médecine générale', count: 1 }],
    paramedicalStaff: [{ role: 'Infirmier polyvalent', count: 3 }],
    adminTechStaff: [],
    equipment: [{ type: 'Échographe', quantity: 0, condition: 'Non renseigné' }],
    mobility: [{ type: 'Ambulance de liaison', quantity: 1 }],
    primaryCareDetails: {
      classification: 'Dispensaire rural d’altitude',
      hospitalAffiliation: 'Rattaché à Hôpital de Proximité Targuist',
      catchmentPopEstimate: 14900,
    },
  },
  // Candidate Hospital Sites (Modelled)
  {
    id: 'cand-fahs-anjra',
    name: 'Site candidat — Hôpital de Proximité Anjra',
    network: 'Modélisation territoriale (Site candidat)',
    category: 'Site candidat (modèle)',
    province: 'fahs-anjra',
    commune: 'Anjra',
    healthDistrict: 'Province de Fahs-Anjra',
    setting: 'Rural',
    sourceDate: 'Proposition modélisée (non existant)',
    isCandidate: true,
    x: 316,
    y: 156,
    disciplinesBeds: [
      { discipline: 'Médecine interne', beds: null },
      { discipline: 'Urgences', beds: null },
    ],
    medicalStaff: [],
    paramedicalStaff: [],
    adminTechStaff: [],
    equipment: [],
    mobility: [],
    missingNote: 'Site candidat issu de la modélisation d’accessibilité (réduction de 14 min pour 62 000 hab.).',
  },
  {
    id: 'cand-bab-taza',
    name: 'Site candidat — Pôle hospitalier Bab Berred / Bab Taza',
    network: 'Modélisation territoriale (Site candidat)',
    category: 'Site candidat (modèle)',
    province: 'chefchaouen',
    commune: 'Bab Berred',
    healthDistrict: 'Circonscription de Bab Berred',
    setting: 'Rural',
    sourceDate: 'Proposition modélisée (non existant)',
    isCandidate: true,
    x: 438,
    y: 336,
    disciplinesBeds: [{ discipline: 'Urgences', beds: null }],
    medicalStaff: [],
    paramedicalStaff: [],
    adminTechStaff: [],
    equipment: [],
    mobility: [],
    missingNote: 'Site candidat modélisé pour désenclaver le Rif central (-22 min sur les communes > 45 min).',
  },
];

export const COMMUNE_ACCESS_PROFILES: CommuneAccessProfile[] = [
  { id: 'c-tanger', name: 'Tanger-Médina & Charf', province: 'tanger-assilah', setting: 'Urbain', worldPop2025: 1120000, x: 224, y: 148, terrainFactor: 1.0 },
  { id: 'c-assilah', name: 'Assilah', province: 'tanger-assilah', setting: 'Urbain', worldPop2025: 41200, x: 174, y: 214, terrainFactor: 1.05 },
  { id: 'c-anjra', name: 'Anjra (commune rurale)', province: 'fahs-anjra', setting: 'Rural', worldPop2025: 24800, x: 316, y: 156, terrainFactor: 1.28 },
  { id: 'c-ksar-sghir', name: 'Ksar Sghir', province: 'fahs-anjra', setting: 'Rural', worldPop2025: 28400, x: 304, y: 124, terrainFactor: 1.15 },
  { id: 'c-mdiq', name: "M'diq & Fnideq", province: 'mdiq-fnideq', setting: 'Urbain', worldPop2025: 218000, x: 386, y: 146, terrainFactor: 1.05 },
  { id: 'c-tetouan', name: 'Tétouan & Martil', province: 'tetouan', setting: 'Urbain', worldPop2025: 492000, x: 372, y: 208, terrainFactor: 1.05 },
  { id: 'c-oued-laou', name: 'Oued Laou (littoral Rif)', province: 'tetouan', setting: 'Rural', worldPop2025: 38600, x: 428, y: 256, terrainFactor: 1.48 },
  { id: 'c-larache', name: 'Larache', province: 'larache', setting: 'Urbain', worldPop2025: 162000, x: 168, y: 280, terrainFactor: 1.05 },
  { id: 'c-ksar-kebir', name: 'Ksar El Kebir', province: 'larache', setting: 'Urbain', worldPop2025: 154000, x: 225, y: 344, terrainFactor: 1.08 },
  { id: 'c-tatoft', name: 'Tatoft / Loukkos rural', province: 'larache', setting: 'Rural', worldPop2025: 44500, x: 256, y: 316, terrainFactor: 1.42 },
  { id: 'c-chefchaouen', name: 'Chefchaouen-Ville', province: 'chefchaouen', setting: 'Urbain', worldPop2025: 56400, x: 388, y: 304, terrainFactor: 1.20 },
  { id: 'c-bab-berred', name: 'Bab Berred & Talambote', province: 'chefchaouen', setting: 'Rural', worldPop2025: 94200, x: 454, y: 326, terrainFactor: 1.78 },
  { id: 'c-mokrisset', name: 'Mokrisset & Zoumi', province: 'ouezzane', setting: 'Rural', worldPop2025: 52600, x: 326, y: 392, terrainFactor: 1.62 },
  { id: 'c-ouezzane', name: 'Ouezzane', province: 'ouezzane', setting: 'Urbain', worldPop2025: 76400, x: 282, y: 426, terrainFactor: 1.18 },
  { id: 'c-issaguen', name: 'Issaguen / Ketama', province: 'al-hoceima', setting: 'Rural', worldPop2025: 46800, x: 514, y: 356, terrainFactor: 1.85 },
  { id: 'c-al-hoceima', name: 'Al Hoceïma & Imzouren', province: 'al-hoceima', setting: 'Urbain', worldPop2025: 194000, x: 594, y: 294, terrainFactor: 1.12 },
];

export const DISCIPLINE_OPTIONS = [
  'Toutes disciplines',
  'Anesthésie-réanimation',
  'Médecine interne',
  'Chirurgie générale',
  'Maternité / Gynéco-obstétrique',
  'Pédiatrie',
  'Cardiologie',
  'Oncologie',
  'Urgences',
];

export const SPECIALTY_OPTIONS = [
  'Toutes spécialités / effectifs',
  'Anesthésie-réanimation',
  'Chirurgie pédiatrique',
  'Cardiologie',
  'Gynécologie-obstétrique',
  'Radiologie',
  'Pédiatrie',
  'Médecine générale',
  'Infirmier polyvalent',
  'Infirmier en anesthésie-réanimation',
  'Sage-femme',
  'Chirurgie cardiaque', // Testable edge case: 0 reported in March 2025 snapshot
];

export const EQUIPMENT_OPTIONS = [
  'Tous équipements',
  'Scanner TDM',
  'IRM',
  'Respirateur de réanimation',
  'Échographe',
  "Générateur d'hémodialyse",
  'Table de radiologie',
  'PET-Scan', // Testable edge case: 0 reported in March 2025 snapshot
];

export function estimateTravelTimeMinutes(
  commune: CommuneAccessProfile,
  facility: HealthFacility
): number {
  const dx = commune.x - facility.x;
  const dy = commune.y - facility.y;
  const euclideanKmApprox = Math.sqrt(dx * dx + dy * dy) * 0.44; // ~0.44 km per SVG unit
  if (euclideanKmApprox < 2.5) return 7;
  const speedKmh = 58 / commune.terrainFactor;
  return Math.max(8, Math.round((euclideanKmApprox / speedKmh) * 60 + 5));
}
