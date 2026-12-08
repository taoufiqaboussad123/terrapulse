import React, { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { showEconomicResearch } from '../presentation';
import {
  MONTHLY_SERIES,
  PILLAR_LIST,
  PROVINCES,
  PillarId,
  ProvinceId,
  getProvinceValueAtMonth,
} from '../data/ttaData';
import { formatNumberFr, formatPercentFr } from '../utils/formatters';
import { MainIndexChart } from './MainIndexChart';
import { TerritorialChallengesSection } from './TerritorialChallengesSection';

interface OverviewViewProps {
  onOpenMap: () => void;
  onOpenCostOfLiving: () => void;
  onOpenPillar: (pillar: PillarId) => void;
  onOpenProvince: (province: ProvinceId) => void;
  onInspectInHealthMap: (opts: { communeId?: string; facilityId?: string }) => void;
  onInspectInEducationMap: (opts: { communeId?: string }) => void;
  onInspectInBuildingsMap: (opts: { communeId?: string }) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onOpenMap,
  onOpenCostOfLiving,
  onOpenPillar,
  onOpenProvince,
  onInspectInHealthMap,
  onInspectInEducationMap,
  onInspectInBuildingsMap,
}) => {
  const latest = MONTHLY_SERIES[MONTHLY_SERIES.length - 1];
  const prevMonth = MONTHLY_SERIES[MONTHLY_SERIES.length - 2];
  const prevYear = MONTHLY_SERIES[MONTHLY_SERIES.length - 13];

  const yoyIar = ((latest.iar - prevYear.iar) / prevYear.iar) * 100;
  const momPts = latest.iar - prevMonth.iar;

  const [hoveredProv, setHoveredProv] = useState<ProvinceId | null>(null);

  const provinceStats = PROVINCES.map((p) => {
    const val = getProvinceValueAtMonth(p.id, latest.ym);
    return { meta: p, ...val };
  });

  const activeMiniProv =
    provinceStats.find((p) => p.meta.id === hoveredProv) ??
    provinceStats.find((p) => p.meta.id === 'fahs-anjra')!;

  const fillForYoy = (yoy: number) => {
    if (yoy >= 6.5) return '#0B4648';
    if (yoy >= 4.5) return '#0F5C5E';
    if (yoy >= 2.5) return '#2B7A7C';
    if (yoy >= 0.5) return '#6FA8A9';
    return '#C8B89E';
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {!showEconomicResearch && (
        <section className="flex flex-wrap items-end justify-between gap-5 border-b border-[#E2DDD2] pb-6">
          <div className="space-y-2">
            <p className="text-sm text-[#5C5952]">Région Tanger-Tétouan-Al Hoceïma</p>
            <h1 className="font-serif text-3xl font-medium sm:text-4xl">Observatoire territorial</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#5C5952]">
              Explorez les huit provinces et préfectures de la région, l’accès aux services
              et l’évolution du bâti.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F5C5E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B4648]"
          >
            Ouvrir la carte des territoires
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </section>
      )}

      {showEconomicResearch && (
        <>
          {/* Headline Institutional Section */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end pb-6 border-b border-[#E2DDD2]">
            <div className="lg:col-span-7 space-y-3">
              <div className="text-xs text-[#5C5952] font-medium">
                <span>Note conjoncturelle mensuelle</span>
                <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
                <span>Région Tanger-Tétouan-Al Hoceïma</span>
                <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
                <span className="text-[#1A1917] font-semibold">Octobre 2026</span>
              </div>
              <h1
                className="font-serif text-3xl sm:text-4xl lg:text-[2.65rem] font-medium tracking-tight text-[#1A1917] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Mesurer l&apos;économie réelle chaque mois, avant les comptes officiels.
              </h1>
              <p className="text-sm sm:text-[15px] text-[#5C5952] max-w-2xl leading-relaxed">
                L&apos;indice composite IAR-TTA agrège l&apos;imagerie nocturne VIIRS, le dioxyde d&apos;azote
                Sentinel-5P, le trafic portuaire PortWatch, le climat ERA5 et la végétation NDVI pour
                suivre les huit provinces avec 16 mois d&apos;avance sur le PIB régional du HCP.
              </p>
            </div>

            {/* Single Dominant Numerical Anchor + Validation Proof */}
            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:justify-end gap-6 sm:gap-10">
              <div>
                <div className="text-xs font-medium text-[#5C5952]">
                  IAR-TTA · Octobre 2026 (base 100 = 2019)
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono text-4xl sm:text-5xl font-medium tracking-tight text-[#0F5C5E] tabular-nums">
                    {formatNumberFr(latest.iar)}
                  </span>
                  <span className="font-mono text-base font-medium text-[#0F5C5E] tabular-nums">
                    {formatPercentFr(yoyIar)} / 1 an
                  </span>
                </div>
                <div className="mt-1 text-xs text-[#5C5952] tabular-nums">
                  Variation mensuelle : {formatPercentFr((momPts / prevMonth.iar) * 100)} (
                  {momPts >= 0 ? '+' : ''}
                  {formatNumberFr(momPts)} pt)
                </div>
              </div>

              <div className="sm:border-l sm:border-[#E2DDD2] sm:pl-6 flex flex-col justify-center">
                <div className="text-xs font-medium text-[#5C5952]">Validation PIB régional HCP</div>
                <div className="mt-1 font-mono text-2xl font-medium text-[#B4690E] tabular-nums">
                  r = 0,94
                </div>
                <div className="mt-1 text-xs text-[#5C5952]">Avance moyenne : 16 mois</div>
              </div>
            </div>
          </section>

          {/* Main Chart + Mini Provincial Map */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-8">
              <MainIndexChart />
            </div>

            {/* Right Column: Mini TTA Choropleth Map */}
            <aside className="lg:col-span-4 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EAE5DA]">
                  <div>
                    <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                      Dynamique provinciale
                    </h2>
                    <p className="text-xs text-[#5C5952] mt-0.5">
                      Glissement annuel en octobre 2026
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenMap}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C5E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Carte détaillée</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Interactive SVG Map */}
                <div className="mt-3 relative bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-2">
                  <svg
                    viewBox="120 85 590 420"
                    className="w-full h-auto"
                    role="img"
                    aria-label="Carte des 8 provinces de Tanger-Tétouan-Al Hoceïma"
                  >
                    {/* Sea water subtle label */}
                    <text
                      x="310"
                      y="98"
                      fill="#7C776E"
                      fontSize="10"
                      fontStyle="italic"
                      textAnchor="middle"
                    >
                      Détroit de Gibraltar
                    </text>
                    <text
                      x="565"
                      y="210"
                      fill="#7C776E"
                      fontSize="10"
                      fontStyle="italic"
                      textAnchor="middle"
                    >
                      Mer Méditerranée
                    </text>

                    {provinceStats.map(({ meta, yoyPct }) => {
                      const isActive = activeMiniProv.meta.id === meta.id;
                      return (
                        <g
                          key={meta.id}
                          className="cursor-pointer transition-opacity"
                          onMouseEnter={() => setHoveredProv(meta.id)}
                          onClick={() => onOpenProvince(meta.id)}
                        >
                          <path
                            d={meta.path}
                            fill={fillForYoy(yoyPct)}
                            stroke={isActive ? '#1A1917' : '#FAF8F4'}
                            strokeWidth={isActive ? '2.4' : '1.4'}
                            opacity={hoveredProv && !isActive ? 0.82 : 1}
                          />
                          <text
                            x={meta.labelPos[0]}
                            y={meta.labelPos[1]}
                            textAnchor="middle"
                            fill={yoyPct >= 2.5 ? '#FFFFFF' : '#1A1917'}
                            fontSize="10.5"
                            fontWeight="600"
                            pointerEvents="none"
                          >
                            {meta.name.split('-')[0]}
                          </text>
                          <text
                            x={meta.labelPos[0]}
                            y={meta.labelPos[1] + 13}
                            textAnchor="middle"
                            fill={yoyPct >= 2.5 ? '#E6F1F1' : '#1A1917'}
                            fontSize="9.5"
                            fontFamily="IBM Plex Mono, monospace"
                            pointerEvents="none"
                          >
                            {formatPercentFr(yoyPct)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Color scale legend */}
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#5C5952] tabular-nums">
                  <span>+0,5 %</span>
                  <div className="flex items-center gap-1 flex-1 mx-3">
                    <span className="h-2 flex-1 bg-[#C8B89E] rounded-l-xs" />
                    <span className="h-2 flex-1 bg-[#6FA8A9]" />
                    <span className="h-2 flex-1 bg-[#2B7A7C]" />
                    <span className="h-2 flex-1 bg-[#0F5C5E]" />
                    <span className="h-2 flex-1 bg-[#0B4648] rounded-r-xs" />
                  </div>
                  <span>+8 %</span>
                </div>
              </div>

              {/* Hovered Province Micro-Readout */}
              <div className="mt-4 pt-3 border-t border-[#EAE5DA]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1917]">
                    <MapPin className="w-3.5 h-3.5 text-[#0F5C5E]" aria-hidden="true" />
                    <span>{activeMiniProv.meta.name}</span>
                  </div>
                  <span className="font-mono text-sm font-medium text-[#0F5C5E] tabular-nums">
                    {formatNumberFr(activeMiniProv.localIndex)} ({formatPercentFr(activeMiniProv.yoyPct)})
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#5C5952] leading-relaxed">
                  {activeMiniProv.meta.keyDriverNote}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenProvince(activeMiniProv.meta.id)}
                  className="mt-3 w-full py-2 px-3 text-xs font-medium text-[#1A1917] bg-[#FAF8F4] hover:bg-[#F2EFE8] border border-[#E2DDD2] rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Ouvrir la fiche {activeMiniProv.meta.name}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </aside>
          </section>

          {/* Four Pillars Compact Row */}
          <section aria-labelledby="pillars-heading">
            <div className="flex items-baseline justify-between mb-3">
              <h2 id="pillars-heading" className="font-serif text-lg font-medium text-[#1A1917]">
                Décomposition sectorielle de l&apos;indice
              </h2>
              <span className="text-xs text-[#5C5952]">
                Cliquez sur un pilier pour analyser ses sources et le classement provincial
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2DDD2] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E2DDD2]">
              {PILLAR_LIST.map((pillar) => {
                const currentVal = latest.pillars[pillar.id];
                const prevYearVal = prevYear.pillars[pillar.id];
                const yoy = ((currentVal - prevYearVal) / prevYearVal) * 100;

                // Last 24 months sparkline
                const recent = MONTHLY_SERIES.slice(-24).map((m) => m.pillars[pillar.id]);
                const minS = Math.min(...recent);
                const maxS = Math.max(...recent);
                const sparkPath = recent
                  .map((v, i) => {
                    const sx = (i / (recent.length - 1)) * 120;
                    const sy = 26 - ((v - minS) / Math.max(0.1, maxS - minS)) * 22;
                    return `${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)},${sy.toFixed(1)}`;
                  })
                  .join(' ');

                return (
                  <button
                    key={pillar.id}
                    type="button"
                    onClick={() => onOpenPillar(pillar.id)}
                    className="text-left p-5 hover:bg-[#FAF8F4] transition-colors flex flex-col justify-between gap-3 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0F5C5E]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#5C5952]">
                        <span className="font-medium text-[#1A1917] group-hover:text-[#0F5C5E] transition-colors">
                          {pillar.name}
                        </span>
                        <span className="font-mono tabular-nums">
                          Poids {Math.round(pillar.weight * 100)}&nbsp;%
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-baseline justify-between gap-2">
                        <span className="font-mono text-2xl font-medium text-[#1A1917] tabular-nums">
                          {formatNumberFr(currentVal)}
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            yoy >= 0 ? 'text-[#0F5C5E]' : 'text-[#B4690E]'
                          }`}
                        >
                          {formatPercentFr(yoy)} / 1 an
                        </span>
                      </div>
                    </div>

                    {/* Mini sparkline */}
                    <svg viewBox="0 0 120 28" className="w-full h-7 overflow-visible" aria-hidden="true">
                      <path
                        d={sparkPath}
                        fill="none"
                        stroke={yoy >= 0 ? '#0F5C5E' : '#B4690E'}
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>

                    <p className="text-xs text-[#5C5952] leading-relaxed">
                      {pillar.headlineSentence}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Cost of Living & Resources Research Entry Strip */}
          <section className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-[#5C5952]">
                Volet recherche · 9 indicateurs rapides &amp; satellites × HCP
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-medium text-[#1A1917]">
                Le coût de la vie et les ressources avant les chiffres officiels
              </h2>
              <p className="text-xs sm:text-sm text-[#5C5952] max-w-3xl">
                Carburants (pompe &amp; Brent), pouvoir d&apos;achat des 100&nbsp;€ MRE, offres ANAPEC,
                jours d&apos;eau en réserve, récolte céréalière CHIRPS, consommation foncière GHSL,
                chantiers publics et épargne prêtée sur place.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCostOfLiving}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#0F5C5E] hover:bg-[#0B4648] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ouvrir le volet recherche</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </section>

        </>
      )}

      {/* Bottom Territorial Problems & Population Challenges Explorer */}
      <TerritorialChallengesSection
        onOpenProvince={onOpenProvince}
        onInspectInHealthMap={onInspectInHealthMap}
        onInspectInEducationMap={onInspectInEducationMap}
        onInspectInBuildingsMap={onInspectInBuildingsMap}
      />
    </main>
  );
};
