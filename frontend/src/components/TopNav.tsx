import React from 'react';
import { Download } from 'lucide-react';
import { showEconomicResearch } from '../presentation';
import { MONTHLY_SERIES } from '../data/ttaData';
import { formatMonthFr } from '../utils/formatters';

export type ScreenId =
  | 'economie'
  | 'cross-economy'
  | 'overview'
  | 'cost-living'
  | 'map'
  | 'pillars'
  | 'wa-mvp'
  | 'methodology';

interface TopNavProps {
  activeScreen: ScreenId;
  onNavigate: (screen: ScreenId) => void;
  isDarkMap?: boolean;
}

const NAV_ITEMS: { id: ScreenId; label: string }[] = [
  { id: 'overview', label: "Vue d'ensemble" },
  { id: 'economie', label: 'Économie territoriale' },
  { id: 'cost-living', label: 'Coût de la vie' },
  { id: 'cross-economy', label: 'Croisement économique' },
  { id: 'map', label: 'Carte des territoires' },
  { id: 'pillars', label: 'Eau & agriculture' },
  { id: 'wa-mvp', label: 'MVP P1–P9' },
  { id: 'methodology', label: 'Méthodologie' },
];

const economicNavScreens: ScreenId[] = ['methodology', 'wa-mvp'];
const visibleNavItems = NAV_ITEMS.filter(({ id }) =>
  showEconomicResearch || !economicNavScreens.includes(id),
);

export const TopNav: React.FC<TopNavProps> = ({
  activeScreen,
  onNavigate,
  isDarkMap = false,
}) => {
  const handleExportCsv = () => {
    const header = [
      'Mois',
      'Date_ISO',
      'IAR_TTA_Base100_2019',
      'PIB_Regional_HCP_Base100_2019',
      'Pilier_Commerce_Logistique',
      'Pilier_Industrie_Energie',
      'Pilier_Activite_Urbaine',
      'Pilier_Agriculture_Climat',
      'Couverture_Nuageuse_Pct',
    ].join(';');

    const rows = MONTHLY_SERIES.map((r) =>
      [
        formatMonthFr(r.ym),
        r.ym,
        r.iar.toFixed(1).replace('.', ','),
        r.hcpGdp !== null ? r.hcpGdp.toFixed(1).replace('.', ',') : 'Non publie (Nowcast)',
        r.pillars.commerce.toFixed(1).replace('.', ','),
        r.pillars.industrie.toFixed(1).replace('.', ','),
        r.pillars.urbain.toFixed(1).replace('.', ','),
        r.pillars.agriculture.toFixed(1).replace('.', ','),
        r.cloudCover ? String(r.cloudCover.pct) : '0',
      ].join(';')
    );

    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'observatoire-tta-iar-2019-2026.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
        isDarkMap
          ? 'bg-[#0A1016]/95 border-white/10 text-[#F2F0EA] backdrop-blur-md'
          : 'bg-[#FAF8F4]/95 border-[#E2DDD2] text-[#1A1917] backdrop-blur-md'
      }`}
    >
      <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(showEconomicResearch ? 'economie' : 'overview')}
          className={`font-serif text-lg sm:text-xl font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 ${
            isDarkMap
              ? 'text-[#F2F0EA] focus-visible:outline-[#2DD4BF]'
              : 'text-[#1A1917] focus-visible:outline-[#0F5C5E]'
          }`}
        >
          Terrapulse
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 overflow-x-auto"
        >
          {visibleNavItems.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 ${
                  isDarkMap
                    ? isActive
                      ? 'text-[#5EEAD4]'
                      : 'text-[#A3ACB9] hover:text-[#F2F0EA]'
                    : isActive
                    ? 'text-[#0F5C5E]'
                    : 'text-[#5C5952] hover:text-[#1A1917]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 right-0 -bottom-[19px] h-[2px] ${
                      isDarkMap ? 'bg-[#5EEAD4]' : 'bg-[#0F5C5E]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {showEconomicResearch && (
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isDarkMap
                  ? 'bg-[#16222E] text-[#F2F0EA] border border-white/15 hover:bg-[#1E2E3E]'
                  : 'bg-[#0F5C5E] text-white hover:bg-[#0B4648]'
              }`}
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exporter CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* Compact mobile navigation strip */}
      <nav
        aria-label="Navigation mobile"
        className={`md:hidden flex items-center gap-4 px-4 py-2 border-t overflow-x-auto ${
          isDarkMap ? 'border-white/10' : 'border-[#E2DDD2]'
        }`}
      >
        {visibleNavItems.map((item) => {
          const isActive = activeScreen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                isDarkMap
                  ? isActive
                    ? 'text-[#5EEAD4] underline underline-offset-4'
                    : 'text-[#A3ACB9]'
                  : isActive
                  ? 'text-[#0F5C5E] underline underline-offset-4'
                  : 'text-[#5C5952]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
