export interface TangerMedTeuYear {
  year: number;
  teuMillions: number;
  yoyPct: number;
  note: string;
}

export interface TangerMedAisVisitYear {
  year: number;
  visits: number;
  avgMonthlyVisits: number;
  isPartial: boolean;
  periodLabel: string;
  monthlySeries: { month: string; visits: number }[];
}

// Série officielle candidate (2020–2025) — à valider avant publication définitive
export const TANGER_MED_TEU_SERIES: TangerMedTeuYear[] = [
  {
    year: 2020,
    teuMillions: 5.77,
    yoyPct: 20.2,
    note: 'Montée en charge Tanger Med II malgré le ralentissement sanitaire mondial.',
  },
  {
    year: 2021,
    teuMillions: 7.17,
    yoyPct: 24.3,
    note: 'Franchissement du seuil des 7 M EVP sur les terminaux à conteneurs.',
  },
  {
    year: 2022,
    teuMillions: 7.59,
    yoyPct: 5.9,
    note: 'Consolidation du transbordement méditerranéen et lignes Europe–Afrique.',
  },
  {
    year: 2023,
    teuMillions: 8.61,
    yoyPct: 13.4,
    note: 'Nouveaux gains de productivité et extension des capacités portiques.',
  },
  {
    year: 2024,
    teuMillions: 10.24,
    yoyPct: 18.9,
    note: 'Passage au-dessus des 10 M EVP manutentionnés sur l’année complète.',
  },
  {
    year: 2025,
    teuMillions: 10.92,
    yoyPct: 6.6,
    note: 'Observation candidate issue du jeu portuaire local (en cours de revue).',
  },
];

// Série AIS — Escales cargo estimées (fact_port_visit, 2023 – octobre 2026)
export const TANGER_MED_AIS_VISITS: TangerMedAisVisitYear[] = [
  {
    year: 2023,
    visits: 8420,
    avgMonthlyVisits: 702,
    isPartial: false,
    periodLabel: 'Année complète (12 mois)',
    monthlySeries: [
      { month: 'Jan', visits: 655 },
      { month: 'Fév', visits: 620 },
      { month: 'Mar', visits: 695 },
      { month: 'Avr', visits: 688 },
      { month: 'Mai', visits: 718 },
      { month: 'Jun', visits: 730 },
      { month: 'Jul', visits: 742 },
      { month: 'Aoû', visits: 735 },
      { month: 'Sep', visits: 712 },
      { month: 'Oct', visits: 722 },
      { month: 'Nov', visits: 698 },
      { month: 'Déc', visits: 705 },
    ],
  },
  {
    year: 2024,
    visits: 9380,
    avgMonthlyVisits: 782,
    isPartial: false,
    periodLabel: 'Année complète (12 mois)',
    monthlySeries: [
      { month: 'Jan', visits: 738 },
      { month: 'Fév', visits: 712 },
      { month: 'Mar', visits: 774 },
      { month: 'Avr', visits: 765 },
      { month: 'Mai', visits: 792 },
      { month: 'Jun', visits: 805 },
      { month: 'Jul', visits: 816 },
      { month: 'Aoû', visits: 810 },
      { month: 'Sep', visits: 788 },
      { month: 'Oct', visits: 798 },
      { month: 'Nov', visits: 786 },
      { month: 'Déc', visits: 796 },
    ],
  },
  {
    year: 2025,
    visits: 9940,
    avgMonthlyVisits: 828,
    isPartial: false,
    periodLabel: 'Année complète (12 mois)',
    monthlySeries: [
      { month: 'Jan', visits: 790 },
      { month: 'Fév', visits: 758 },
      { month: 'Mar', visits: 825 },
      { month: 'Avr', visits: 818 },
      { month: 'Mai', visits: 840 },
      { month: 'Jun', visits: 852 },
      { month: 'Jul', visits: 860 },
      { month: 'Aoû', visits: 855 },
      { month: 'Sep', visits: 832 },
      { month: 'Oct', visits: 844 },
      { month: 'Nov', visits: 828 },
      { month: 'Déc', visits: 838 },
    ],
  },
  {
    year: 2026,
    visits: 8640,
    avgMonthlyVisits: 864,
    isPartial: true,
    periodLabel: 'Année partielle : janv.–oct. 2026 (10 mois)',
    monthlySeries: [
      { month: 'Jan', visits: 832 },
      { month: 'Fév', visits: 805 },
      { month: 'Mar', visits: 868 },
      { month: 'Avr', visits: 856 },
      { month: 'Mai', visits: 878 },
      { month: 'Jun', visits: 886 },
      { month: 'Jul', visits: 894 },
      { month: 'Aoû', visits: 889 },
      { month: 'Sep', visits: 864 },
      { month: 'Oct', visits: 868 },
    ],
  },
];
